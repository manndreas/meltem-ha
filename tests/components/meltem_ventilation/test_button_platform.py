"""Tests for the gateway button platform."""

from __future__ import annotations

from collections.abc import Iterable
from types import SimpleNamespace
from typing import Final, cast
from unittest.mock import patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
from homeassistant.const import STATE_UNAVAILABLE, EntityCategory
from homeassistant.core import Context, HomeAssistant, State
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import EntityPlatform
from pytest_homeassistant.common import mock_restore_cache

from custom_components.meltem_ventilation.button import (
    GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION,
    GATEWAY_SOFT_REBOOT_DESCRIPTION,
    PARALLEL_UPDATES,
    MeltemGatewayResetDiagnosticsButton,
    MeltemGatewaySoftRebootButton,
    async_setup_entry,
)
from custom_components.meltem_ventilation.const import DOMAIN, GATEWAY_NAME
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.models import MeltemIntegrationConfigEntry

from ._coordinator_test_helpers import build_coordinator
from .common import TEST_ENTRY_ID, mock_coordinator

_RESET_BUTTON_ENTITY_ID: Final = "button.meltem_gateway_m_wrg_gw_reset_diagnostic_counters"


async def test_setup_adds_disabled_diagnostic_reset_button_on_gateway_device() -> None:
    coordinator = mock_coordinator()
    entry = cast(
        MeltemIntegrationConfigEntry,
        SimpleNamespace(
            entry_id=TEST_ENTRY_ID,
            runtime_data=SimpleNamespace(coordinator=coordinator),
        ),
    )
    added: list[tuple[list[Entity], str | None]] = []

    def _add_entities(
        new_entities: Iterable[Entity],
        update_before_add: bool = False,
        *,
        config_subentry_id: str | None = None,
    ) -> None:
        assert update_before_add is False
        added.append((list(new_entities), config_subentry_id))

    await async_setup_entry(cast(HomeAssistant, None), entry, _add_entities)

    assert PARALLEL_UPDATES == 0
    assert len(added) == 1
    entities, subentry_id = added[0]
    assert subentry_id is None
    assert len(entities) == 2
    button, reboot_button = entities
    assert isinstance(button, MeltemGatewayResetDiagnosticsButton)
    assert isinstance(reboot_button, MeltemGatewaySoftRebootButton)
    assert reboot_button.coordinator is coordinator
    assert reboot_button.entity_description is GATEWAY_SOFT_REBOOT_DESCRIPTION
    assert reboot_button.entity_category is EntityCategory.CONFIG
    assert reboot_button.entity_registry_enabled_default is False
    assert reboot_button.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_gateway_soft_reboot"
    assert reboot_button.translation_key == "gateway_soft_reboot"
    assert reboot_button.available is True
    assert button.coordinator is coordinator
    assert button.entity_description is GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION
    assert button.entity_category is EntityCategory.DIAGNOSTIC
    assert button.entity_registry_enabled_default is False
    assert button.device_class is None
    assert button.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_gateway_reset_diagnostics"
    assert button.translation_key == "gateway_reset_diagnostics"
    assert button.has_entity_name is True
    assert button.should_poll is False
    assert button.state is None

    device_info = button.device_info
    assert isinstance(device_info, DeviceInfo)
    assert device_info.identifiers == {(DOMAIN, TEST_ENTRY_ID)}
    assert device_info.manufacturer == "Meltem"
    assert device_info.model == "M-WRG-GW"
    assert device_info.name == GATEWAY_NAME


def test_reset_button_stays_available_during_gateway_and_unit_outages() -> None:
    coordinator = mock_coordinator()
    coordinator.last_update_success = False
    coordinator.room_available.return_value = False

    button = MeltemGatewayResetDiagnosticsButton(coordinator, TEST_ENTRY_ID)

    assert button.available is True


async def test_press_delegates_to_coordinator_and_propagates_errors() -> None:
    coordinator = mock_coordinator()
    button = MeltemGatewayResetDiagnosticsButton(coordinator, TEST_ENTRY_ID)

    await button.async_press()
    coordinator.async_reset_cumulative_diagnostics.assert_awaited_once_with()

    coordinator.async_reset_cumulative_diagnostics.reset_mock()
    coordinator.async_reset_cumulative_diagnostics.side_effect = OSError("disk full")
    with pytest.raises(OSError, match="disk full"):
        await button.async_press()
    coordinator.async_reset_cumulative_diagnostics.assert_awaited_once_with()


async def test_press_action_resets_persisted_diagnostics_without_modbus_io(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
) -> None:
    freezer.move_to("2026-11-02T12:00:00+00:00")
    coordinator, client = build_coordinator(hass, allow_writes=False)
    try:
        diagnostics = await CumulativeDiagnostics.async_create(hass, coordinator.entry_id)
        coordinator.cumulative_diagnostics = diagnostics
        diagnostics.record_request("success")
        diagnostics.record_request("no_answer")
        diagnostics.record_link_recycle()
        diagnostics.record_read_failure("unit_1", "flow")
        diagnostics.record_write_issue("unit_1", "airflow_levels", "failed")
        await diagnostics.async_flush()
        coordinator.last_update_success = False

        notified = 0

        def _on_reset() -> None:
            nonlocal notified
            notified += 1

        remove_listener = coordinator.async_add_cumulative_diagnostic_listener(_on_reset)
        try:
            button = MeltemGatewayResetDiagnosticsButton(coordinator, coordinator.entry_id)
            assert button.available is True

            freezer.move_to("2026-11-02T12:05:00+00:00")
            with (
                patch.object(button, "async_write_ha_state") as write_state,
                patch(
                    "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
                ) as notify_frontend,
            ):
                await button._async_press_action()

            write_state.assert_called_once_with()
            assert button.state == "2026-11-02T12:05:00+00:00"
            assert notified == 1
            notify_frontend.assert_called_once_with(
                hass, entry_id=coordinator.entry_id, topic="diagnostics"
            )
            assert diagnostics.period_started_at == "2026-11-02T12:05:00+00:00"
            assert diagnostics.request_attempts == 0
            assert diagnostics.request_failures == 0
            assert diagnostics.link_recycles == 0
            assert diagnostics.failed_read_groups == 0
            assert diagnostics.write_issues == 0
            assert client.read_calls == []
            assert client.target_read_calls == []

            freezer.move_to("2026-11-02T12:06:00+00:00")
            reloaded = await CumulativeDiagnostics.async_create(hass, coordinator.entry_id)
            assert reloaded.period_started_at == "2026-11-02T12:05:00+00:00"
            assert reloaded.request_attempts == 0
            assert reloaded.request_failures == 0
            assert reloaded.link_recycles == 0
            assert reloaded.failed_read_groups == 0
            assert reloaded.write_issues == 0
        finally:
            remove_listener()
    finally:
        await coordinator.async_shutdown()


@pytest.mark.parametrize(
    ("last_state_value", "expected_state"),
    [
        pytest.param(
            "2026-11-02T12:05:00+00:00",
            "2026-11-02T12:05:00+00:00",
            id="restores-timestamp",
        ),
        pytest.param(STATE_UNAVAILABLE, None, id="ignores-unavailable"),
        pytest.param(None, None, id="no-previous-state"),
    ],
)
async def test_restores_last_pressed_timestamp_on_reload(
    hass: HomeAssistant,
    last_state_value: str | None,
    expected_state: str | None,
) -> None:
    if last_state_value is not None:
        mock_restore_cache(hass, [State(_RESET_BUTTON_ENTITY_ID, last_state_value)])

    button = MeltemGatewayResetDiagnosticsButton(mock_coordinator(), TEST_ENTRY_ID)
    button.hass = hass
    button.entity_id = _RESET_BUTTON_ENTITY_ID
    button.platform = cast(EntityPlatform, SimpleNamespace(platform_name=DOMAIN, config_entry=None))

    await button.async_internal_added_to_hass()
    try:
        assert button.state == expected_state
    finally:
        await button.async_internal_will_remove_from_hass()


async def test_unauthorized_press_hides_pre_auth_timestamp_until_authorized_press(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
) -> None:
    admin_user = await hass.auth.async_create_user("Admin", group_ids=[GROUP_ID_ADMIN])
    regular_user = await hass.auth.async_create_user("Viewer", group_ids=[GROUP_ID_USER])

    coordinator = mock_coordinator()
    button = MeltemGatewayResetDiagnosticsButton(coordinator, TEST_ENTRY_ID)
    button.hass = hass
    button.entity_id = _RESET_BUTTON_ENTITY_ID
    button.platform = cast(EntityPlatform, SimpleNamespace(platform_name=DOMAIN, config_entry=None))

    await button.async_internal_added_to_hass()
    try:
        with patch.object(Entity, "_async_write_ha_state") as super_write:
            # 1. Authorized admin press records timestamp T1.
            freezer.move_to("2026-11-02T12:00:00+00:00")
            button.async_set_context(Context(user_id=admin_user.id))
            await button._async_press_action()
            assert button.state == "2026-11-02T12:00:00+00:00"
            assert super_write.call_count == 1
            button.async_set_context(Context())

            # 2. Unauthorized user press at T2: while in flight and after rejection,
            # both ``state`` and unrelated state writes keep exposing T1 instead of T2.
            freezer.move_to("2026-11-02T12:05:00+00:00")
            unauth_ctx = Context(user_id=regular_user.id)
            button.async_set_context(unauth_ctx)
            assert button.state == "2026-11-02T12:00:00+00:00"
            in_flight_states: list[str | None] = []
            orig_get_user = hass.auth.async_get_user

            async def _spy_get_user(user_id: str) -> object:
                in_flight_states.append(button.state)
                return await orig_get_user(user_id)

            with (
                patch.object(hass.auth, "async_get_user", side_effect=_spy_get_user),
                pytest.raises(Unauthorized),
            ):
                await button._async_press_action()
            assert in_flight_states == ["2026-11-02T12:00:00+00:00"]
            assert super_write.call_count == 1
            button.async_set_context(Context())

            assert button._raw_button_state() == "2026-11-02T12:05:00+00:00"
            assert button.state == "2026-11-02T12:00:00+00:00"
            button.async_write_ha_state()
            assert super_write.call_count == 2
            assert button.state == "2026-11-02T12:00:00+00:00"

            # 3. Automation press at the same frozen timestamp T2 clears the rejected marker
            # and exposes T2 cleanly.
            await button._async_press_action()
            assert button.state == "2026-11-02T12:05:00+00:00"
            assert super_write.call_count == 4

            # 4. Subsequent unauthorized press at T3 followed by authorized admin press at
            # the same frozen timestamp T3 clears the rejected marker and updates state.
            freezer.move_to("2026-11-02T12:10:00+00:00")
            button.async_set_context(Context(user_id=regular_user.id))
            with pytest.raises(Unauthorized):
                await button._async_press_action()
            assert button.state == "2026-11-02T12:05:00+00:00"
            assert super_write.call_count == 4

            button.async_set_context(Context(user_id=admin_user.id))
            await button._async_press_action()
            button.async_set_context(Context())
            assert button.state == "2026-11-02T12:10:00+00:00"
            assert super_write.call_count == 5
    finally:
        await button.async_internal_will_remove_from_hass()


async def test_soft_reboot_button_press_and_auth_guard(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
) -> None:
    admin_user = await hass.auth.async_create_user("Admin", group_ids=[GROUP_ID_ADMIN])
    regular_user = await hass.auth.async_create_user("Viewer", group_ids=[GROUP_ID_USER])

    coordinator = mock_coordinator()
    coordinator.last_update_success = False
    button = MeltemGatewaySoftRebootButton(coordinator, TEST_ENTRY_ID)
    assert button.available is True
    button.hass = hass
    button.entity_id = "button.meltem_gateway_m_wrg_gw_soft_reboot_gateway"
    button.platform = cast(EntityPlatform, SimpleNamespace(platform_name=DOMAIN, config_entry=None))

    await button.async_internal_added_to_hass()
    try:
        with patch.object(Entity, "_async_write_ha_state"):
            freezer.move_to("2026-11-02T12:00:00+00:00")
            button.async_set_context(Context(user_id=regular_user.id))
            with pytest.raises(Unauthorized):
                await button._async_press_action()
            assert button.state is None
            coordinator.async_soft_reboot_gateway.assert_not_awaited()

            button.async_set_context(Context(user_id=admin_user.id))
            await button._async_press_action()
            assert button.state == "2026-11-02T12:00:00+00:00"
            coordinator.async_soft_reboot_gateway.assert_awaited_once_with()
    finally:
        await button.async_internal_will_remove_from_hass()
