"""Tests for integration setup, unload, and data migration in __init__.py."""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator, Callable, Iterator, Mapping, Sequence
from contextlib import asynccontextmanager, contextmanager, suppress
from copy import deepcopy
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, create_autospec, patch

import pytest
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import EVENT_HOMEASSISTANT_STOP, Platform
from homeassistant.core import HomeAssistant, State
from homeassistant.exceptions import (
    ConfigEntryError,
    ConfigEntryNotReady,
    HomeAssistantError,
)
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.typing import Undefined
from modbus_connection import (
    ClientClosedError,
    IllegalDataValueError,
    ModbusConnectionError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection, MockModbusUnit, WriteEvent
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import (
    async_migrate_entry,
    async_remove_entry,
    async_setup_entry,
    async_unload_entry,
)
from custom_components.meltem_ventilation.config_flow import MeltemVentilationConfigFlow
from custom_components.meltem_ventilation.const import (
    BASE_SUPPORTED_ENTITY_KEYS,
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONF_ROOMS,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DOMAIN,
    FIXED_TIMEOUT,
    MODE_MANUAL,
    MODE_UNBALANCED,
    NETWORK_TIMEOUT,
    PRESET_MODE_CODE_HIGH,
    PRESET_MODE_CODE_INTENSIVE,
    REGISTER_APPLY,
    REGISTER_CURRENT_LEVEL,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TARGET_LEVEL,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    Direction,
)
from custom_components.meltem_ventilation.coordinator import (
    PENDING_DEVICE_NAME_RESET_KEY,
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.cross_vent_favorites_store import (
    CrossVentFavoritesStore,
)
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.gateway_connection import SerialGatewayConnection
from custom_components.meltem_ventilation.identifiers import (
    gateway_entity_unique_id,
    gateway_identifier,
    legacy_room_entity_unique_id,
    room_entity_unique_id,
    room_identifiers,
)
from custom_components.meltem_ventilation.migration import (
    CONFIG_ENTRY_MINOR_VERSION,
    CONFIG_ENTRY_VERSION,
    _migrate_room_identity_fields,
)
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    MeltemRuntimeData,
    RoomConfig,
    WriteStatus,
)
from custom_components.meltem_ventilation.platforms import PLATFORMS
from custom_components.meltem_ventilation.units import (
    room_config,
    unit_subentry,
    unit_subentry_data,
)
from custom_components.meltem_ventilation.units import (
    unit_subentries as _units,
)

from .common import (
    TEST_ENTRY_ID,
    TEST_GATEWAY_MAC,
    allow_next_read,
    mock_coordinator,
    skip_startup,
)

# ---------------------------------------------------------------------------
#  Helpers
# ---------------------------------------------------------------------------

_INIT = "custom_components.meltem_ventilation"
_PORT = "/dev/serial/by-id/test-device"
# The first mode write after startup zeroes intensive registers of unknown state.
_STARTUP_INTENSIVE_CLEAR = ((REGISTER_PRESET_MODE, 0), (REGISTER_PRESET_VALUE, 0))
_ROOM: dict[str, object] = {
    "key": "unit_1",
    "name": "Unit 1",
    "slave": 2,
    "profile": "ii_plain",
    "preview": "ID 123 | basic",
    "supported_entity_keys": sorted(BASE_SUPPORTED_ENTITY_KEYS),
}


def _entry(
    hass: HomeAssistant,
    *,
    port: str = _PORT,
    rooms: Sequence[Mapping[str, object]] | None = None,
    options: Mapping[str, object] | None = None,
    entry_id: str = TEST_ENTRY_ID,
    minor_version: int = 2,
) -> MockConfigEntry:
    """Return a current entry whose units are config subentries."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        data={CONF_PORT: port},
        options=dict(options) if options else {},
        subentries_data=[unit_subentry_data(dict(room)) for room in deepcopy(rooms or [_ROOM])],
        entry_id=entry_id,
        version=2,
        minor_version=minor_version,
        source="user",
    )
    entry.add_to_hass(hass)
    return entry


def _legacy_entry(
    hass: HomeAssistant,
    *,
    rooms: Sequence[Mapping[str, object]] | None = None,
    options: Mapping[str, object] | None = None,
    minor_version: int = 4,
) -> MockConfigEntry:
    """Return an entry of version 1, which stored the units in its data."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        data={
            CONF_PORT: _PORT,
            CONF_MAX_REQUESTS_PER_SECOND: 2.0,
            CONF_ROOMS: [dict(room) for room in deepcopy(rooms or [_ROOM])],
        },
        options=dict(options) if options else {},
        entry_id=TEST_ENTRY_ID,
        version=1,
        minor_version=minor_version,
        source="user",
    )
    entry.add_to_hass(hass)
    return entry


def _register_entity(
    hass: HomeAssistant, entry: MockConfigEntry, platform: str, key: str
) -> er.RegistryEntry:
    unit = _units(entry)[0]
    return er.async_get(hass).async_get_or_create(
        platform,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", key),
        config_entry=entry,
        config_subentry_id=unit.subentry_id,
    )


def _register_legacy_entity(
    hass: HomeAssistant, entry: MockConfigEntry, platform: str, key: str
) -> er.RegistryEntry:
    return er.async_get(hass).async_get_or_create(
        platform, DOMAIN, legacy_room_entity_unique_id("unit_1", key), config_entry=entry
    )


@dataclass(frozen=True, slots=True)
class _SetupMocks:
    resolve_port: MagicMock
    client_cls: MagicMock
    coordinator_cls: MagicMock
    forward: AsyncMock


@pytest.fixture
async def setup_mocks(hass: HomeAssistant) -> AsyncIterator[_SetupMocks]:
    """Run async_setup_entry without a gateway and without platforms."""
    with (
        patch(
            "custom_components.meltem_ventilation.flow_helpers.resolve_preferred_port_path",
            side_effect=lambda port: port,
        ) as resolve,
        patch(f"{_INIT}.MeltemModbusClient", autospec=True) as client_cls,
        patch(f"{_INIT}.MeltemDataUpdateCoordinator", autospec=True) as coordinator_cls,
        patch.object(hass.config_entries, "async_forward_entry_setups", autospec=True) as forward,
    ):
        client_cls.return_value.async_read_gateway_mac.return_value = None
        coordinator_cls.return_value.polling_stopped = False

        async def _read_gateway_mac() -> str | None:
            result: str | None = await client_cls.return_value.async_read_gateway_mac()
            return result

        coordinator_cls.return_value.async_read_gateway_mac.side_effect = _read_gateway_mac
        try:
            yield _SetupMocks(resolve, client_cls, coordinator_cls, forward)
        finally:
            await hass.async_block_till_done(wait_background_tasks=True)


# ---------------------------------------------------------------------------
#  async_setup_entry
# ---------------------------------------------------------------------------


class TestAsyncSetupEntry:
    async def test_network_setup_builds_rtu_socket_client(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)
        data = {
            CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
            CONF_HOST: "bridge.local",
            CONF_NETWORK_PORT: 5020,
        }
        hass.config_entries.async_update_entry(entry, data=data)

        assert await async_setup_entry(hass, entry)

        unit_factory = setup_mocks.client_cls.call_args.args[0]
        assert unit_factory.args[2].device == "socket://bridge.local:5020"
        assert unit_factory.args[2].framer == "rtu"
        assert setup_mocks.client_cls.call_args.kwargs["timeout"] == NETWORK_TIMEOUT
        setup_mocks.resolve_port.assert_not_called()
        assert entry.runtime_data.setup_snapshot[CONF_HOST] == "bridge.local"

    async def test_modbus_tcp_setup_builds_mbap_client(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)
        data = {
            CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
            CONF_HOST: "bridge.local",
            CONF_NETWORK_PORT: 1502,
        }
        hass.config_entries.async_update_entry(entry, data=data)

        assert await async_setup_entry(hass, entry)

        params = setup_mocks.client_cls.call_args.args[0].args[2]
        assert params.host == "bridge.local"
        assert params.port == 1502
        assert params.framer == "socket"
        assert setup_mocks.client_cls.call_args.kwargs["timeout"] == NETWORK_TIMEOUT
        setup_mocks.resolve_port.assert_not_called()
        assert entry.runtime_data.setup_snapshot[CONF_HOST] == "bridge.local"

    async def test_setup_creates_coordinator_and_forwards_platforms(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        entry = _entry(hass)

        with patch.object(
            entry,
            "async_create_background_task",
            side_effect=lambda _hass, coro, _name, **_kwargs: coro.close(),
        ) as create_task:
            assert await async_setup_entry(hass, entry) is True

        setup_mocks.client_cls.assert_called_once()
        assert setup_mocks.client_cls.call_args.kwargs["timeout"] == FIXED_TIMEOUT
        setup_mocks.coordinator_cls.assert_called_once()
        setup_mocks.forward.assert_awaited_once_with(entry, PLATFORMS)
        # The first refresh runs in the background so setup stays fast.
        create_task.assert_called_once()
        assert create_task.call_args.args[2] == "meltem_first_refresh"
        setup_mocks.coordinator_cls.return_value.async_poll.assert_not_awaited()
        assert isinstance(entry.runtime_data, MeltemRuntimeData)
        assert entry.runtime_data.coordinator is setup_mocks.coordinator_cls.return_value
        assert len(entry.update_listeners) == 1
        assert hass.services.has_service(DOMAIN, "set_airflow")
        assert hass.services.has_service(DOMAIN, "set_cross_ventilation")
        assert hass.services.has_service(DOMAIN, "export_dashboard_config")

    @pytest.mark.parametrize("error", [RuntimeError("platform failed"), asyncio.CancelledError()])
    async def test_setup_failure_after_coordinator_removes_runtime_data(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
        error: BaseException,
    ) -> None:
        setup_mocks.forward.side_effect = error
        entry = _entry(hass)

        with pytest.raises(type(error)) as raised:
            await async_setup_entry(hass, entry)

        assert raised.value is error
        assert not hasattr(entry, "runtime_data")
        assert not entry.update_listeners
        setup_mocks.coordinator_cls.return_value.async_shutdown.assert_awaited_once()
        setup_mocks.client_cls.return_value.shutdown.assert_called_once()

    async def test_partial_platform_forward_failure_unloads_only_entry_loaded_platforms(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        entry = _entry(hass, entry_id="failing-entry")
        other_entry = _entry(hass, port="/dev/serial/by-id/other-device", entry_id="sibling-entry")
        setup_mocks.forward.side_effect = RuntimeError("fan platform failed")

        fake_platforms = [
            SimpleNamespace(domain=Platform.SENSOR, config_entry=entry),
            SimpleNamespace(domain=Platform.SENSOR, config_entry=entry),
            SimpleNamespace(domain=Platform.BINARY_SENSOR, config_entry=entry),
            SimpleNamespace(domain=Platform.FAN, config_entry=other_entry),
            SimpleNamespace(domain=Platform.SWITCH, config_entry=None),
        ]

        with (
            patch(
                f"{_INIT}.entity_platform.async_get_platforms",
                return_value=fake_platforms,
            ),
            patch.object(
                hass.config_entries,
                "async_unload_platforms",
                autospec=True,
                return_value=True,
            ) as unload_platforms,
            pytest.raises(RuntimeError, match="fan platform failed"),
        ):
            await async_setup_entry(hass, entry)

        unload_platforms.assert_awaited_once_with(entry, (Platform.SENSOR, Platform.BINARY_SENSOR))
        setup_mocks.coordinator_cls.return_value.async_shutdown.assert_awaited_once()
        setup_mocks.client_cls.return_value.shutdown.assert_called_once()
        assert not hasattr(entry, "runtime_data")

    async def test_partial_platform_rollback_error_does_not_mask_setup_failure(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        entry = _entry(hass)
        setup_mocks.forward.side_effect = RuntimeError("platform setup failed")
        fake_platforms = [SimpleNamespace(domain=Platform.SENSOR, config_entry=entry)]

        with (
            patch(
                f"{_INIT}.entity_platform.async_get_platforms",
                return_value=fake_platforms,
            ),
            patch.object(
                hass.config_entries,
                "async_unload_platforms",
                autospec=True,
                side_effect=RuntimeError("unload failed"),
            ) as unload_platforms,
            pytest.raises(RuntimeError, match="platform setup failed"),
        ):
            await async_setup_entry(hass, entry)

        unload_platforms.assert_awaited_once_with(entry, (Platform.SENSOR,))
        setup_mocks.coordinator_cls.return_value.async_shutdown.assert_awaited_once()
        setup_mocks.client_cls.return_value.shutdown.assert_called_once()
        assert not hasattr(entry, "runtime_data")

    def test_hass_config_dir_is_isolated_in_tmp_path(
        self, hass: HomeAssistant, tmp_path: Path
    ) -> None:
        config_dir = Path(hass.config.config_dir)
        assert config_dir == tmp_path / "ha_config"
        assert config_dir.is_dir()

    async def test_setup_cleanup_survives_coordinator_shutdown_failure(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        setup_mocks.forward.side_effect = RuntimeError("platform failed")
        coordinator = setup_mocks.coordinator_cls.return_value
        coordinator.async_shutdown.side_effect = RuntimeError("shutdown failed")
        entry = _entry(hass)

        with (
            patch(f"{_INIT}.async_sync_sidebar_dashboard", autospec=True) as sync_sidebar,
            pytest.raises(RuntimeError, match="shutdown failed") as raised,
        ):
            await async_setup_entry(hass, entry)

        assert isinstance(raised.value.__context__, RuntimeError)
        assert str(raised.value.__context__) == "platform failed"
        assert not hasattr(entry, "runtime_data")
        setup_mocks.client_cls.return_value.shutdown.assert_called_once()
        sync_sidebar.assert_awaited_once_with(hass)

    async def test_setup_cleanup_handles_filter_maintenance_store_creation_failure(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)

        with (
            patch(
                f"{_INIT}.FilterMaintenanceStore.async_create",
                new_callable=AsyncMock,
                side_effect=RuntimeError("filter store boom"),
            ),
            patch(f"{_INIT}.async_sync_sidebar_dashboard", autospec=True) as sync_sidebar,
            pytest.raises(RuntimeError, match="filter store boom"),
        ):
            await async_setup_entry(hass, entry)

        assert not hasattr(entry, "runtime_data")
        setup_mocks.client_cls.return_value.shutdown.assert_not_called()
        sync_sidebar.assert_awaited_once_with(hass)

    @pytest.mark.parametrize(
        ("error", "raised"),
        [
            (MeltemConnectionError("no answer"), ConfigEntryNotReady),
            (MeltemModbusError("invalid gateway response"), ConfigEntryNotReady),
            (
                HomeAssistantError("already in use with different link settings"),
                ConfigEntryError,
            ),
        ],
        ids=(
            "unreachable-gateway",
            "modbus-error",
            "port-held-with-other-link-settings",
        ),
    )
    async def test_failed_gateway_validation_shuts_the_client_down(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
        error: Exception,
        raised: type[Exception],
    ) -> None:
        client = setup_mocks.client_cls.return_value
        client.async_validate_gateway.side_effect = error
        entry = _entry(hass)

        with pytest.raises(raised) as err:
            await async_setup_entry(hass, entry)

        client.shutdown.assert_called_once()
        if isinstance(err.value, ConfigEntryNotReady):
            assert err.value.translation_domain == DOMAIN
            assert err.value.translation_key == "gateway_unavailable"
            assert err.value.translation_placeholders == {"port": _PORT}
        else:
            assert isinstance(err.value, ConfigEntryError)
            assert err.value.translation_domain == DOMAIN
            assert err.value.translation_key == "port_in_use"
            assert not err.value.translation_placeholders

    async def test_client_takes_its_units_from_the_modbus_integration(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        entry = _entry(hass)

        with patch(f"{_INIT}.async_get_unit", autospec=True) as get_unit:
            await async_setup_entry(hass, entry)
            unit_factory = setup_mocks.client_cls.call_args.args[0]
            unit_factory(2)

        get_unit.assert_called_once_with(
            hass, entry, SerialGatewayConnection(_PORT).modbus_params(), 2
        )

    @pytest.mark.parametrize("error", [RuntimeError("unexpected"), asyncio.CancelledError()])
    async def test_validation_unexpected_error_or_cancellation_cleans_up(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
        error: BaseException,
    ) -> None:
        client = setup_mocks.client_cls.return_value
        client.async_validate_gateway.side_effect = error
        entry = _entry(hass)

        with (
            patch.object(CumulativeDiagnostics, "close", autospec=True) as close,
            patch.object(CumulativeDiagnostics, "async_flush", autospec=True) as flush,
            pytest.raises(type(error)) as raised,
        ):
            await async_setup_entry(hass, entry)

        assert raised.value is error
        client.shutdown.assert_called_once()
        close.assert_called_once()
        flush.assert_awaited_once()
        assert not hasattr(entry, "runtime_data")

    async def test_coordinator_construction_error_cleans_up_client_and_diagnostics(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        client = setup_mocks.client_cls.return_value
        setup_mocks.coordinator_cls.side_effect = RuntimeError("coordinator init failed")
        entry = _entry(hass)

        with (
            patch.object(CumulativeDiagnostics, "close", autospec=True) as close,
            patch.object(CumulativeDiagnostics, "async_flush", autospec=True) as flush,
            pytest.raises(RuntimeError, match="coordinator init failed"),
        ):
            await async_setup_entry(hass, entry)

        client.shutdown.assert_called_once()
        close.assert_called_once()
        flush.assert_awaited_once()
        assert not hasattr(entry, "runtime_data")

    async def test_client_construction_error_cleans_up_diagnostics(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        setup_mocks.client_cls.side_effect = RuntimeError("client init failed")
        entry = _entry(hass)

        with (
            patch.object(CumulativeDiagnostics, "close", autospec=True) as close,
            patch.object(CumulativeDiagnostics, "async_flush", autospec=True) as flush,
            patch(f"{_INIT}.async_sync_sidebar_dashboard", autospec=True) as sync_sidebar,
            pytest.raises(RuntimeError, match="client init failed"),
        ):
            await async_setup_entry(hass, entry)

        close.assert_called_once()
        flush.assert_awaited_once()
        sync_sidebar.assert_awaited_once_with(hass)
        assert not hasattr(entry, "runtime_data")

    @pytest.mark.parametrize("error", [RuntimeError("sidebar failed"), asyncio.CancelledError()])
    async def test_post_forward_sidebar_sync_failure_rolls_back_setup(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
        error: BaseException,
    ) -> None:
        entry = _entry(hass)

        with (
            patch.object(
                hass.config_entries,
                "async_unload_platforms",
                autospec=True,
                return_value=True,
            ) as unload_platforms,
            patch(
                f"{_INIT}.async_sync_sidebar_dashboard",
                autospec=True,
                side_effect=error,
            ) as sync_sidebar,
            patch(f"{_INIT}.async_notify_frontend_update", autospec=True) as notify_frontend,
            pytest.raises(type(error)) as raised,
        ):
            await async_setup_entry(hass, entry)

        assert raised.value is error
        unload_platforms.assert_awaited_once_with(entry, PLATFORMS)
        setup_mocks.coordinator_cls.return_value.async_shutdown.assert_awaited_once()
        setup_mocks.client_cls.return_value.shutdown.assert_called_once()
        assert not hasattr(entry, "runtime_data")
        assert not entry.update_listeners
        sync_sidebar.assert_awaited_once_with(hass)
        notify_frontend.assert_not_called()

    async def test_post_forward_background_task_failure_rolls_back_platforms_and_sidebar(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        entry = _entry(hass)

        with (
            patch.object(
                hass.config_entries,
                "async_unload_platforms",
                autospec=True,
                return_value=True,
            ) as unload_platforms,
            patch(f"{_INIT}.async_sync_sidebar_dashboard", autospec=True) as sync_sidebar,
            patch(f"{_INIT}.async_notify_frontend_update", autospec=True) as notify_frontend,
            patch.object(
                entry,
                "async_create_background_task",
                side_effect=RuntimeError("task scheduling failed"),
            ),
            pytest.raises(RuntimeError, match="task scheduling failed"),
        ):
            await async_setup_entry(hass, entry)

        unload_platforms.assert_awaited_once_with(entry, PLATFORMS)
        setup_mocks.coordinator_cls.return_value.async_shutdown.assert_awaited_once()
        setup_mocks.client_cls.return_value.shutdown.assert_called_once()
        assert not hasattr(entry, "runtime_data")
        assert not entry.update_listeners
        assert sync_sidebar.await_count == 2
        notify_frontend.assert_not_called()

    @pytest.mark.parametrize(
        "data",
        [
            {CONF_PORT: "   "},
            {},
            {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_HOST: "bridge.local"},
            {CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP, CONF_NETWORK_PORT: 502},
        ],
    )
    async def test_invalid_stored_connection_raises_config_entry_error(
        self, hass: HomeAssistant, data: dict[str, object]
    ) -> None:
        entry = _entry(hass)
        hass.config_entries.async_update_entry(entry, data=data)

        with pytest.raises(
            ConfigEntryError, match="Invalid Meltem gateway connection configuration"
        ):
            await async_setup_entry(hass, entry)

    async def test_setup_normalizes_port_path(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        setup_mocks.resolve_port.side_effect = lambda _port: "/dev/serial/by-id/normalized"
        entry = _entry(hass, port=" /dev/ttyACM0 ")

        await async_setup_entry(hass, entry)

        setup_mocks.resolve_port.assert_called_once_with("/dev/ttyACM0")
        assert entry.data[CONF_PORT] == entry.unique_id == "/dev/serial/by-id/normalized"
        assert setup_mocks.client_cls.call_args.kwargs["port"] == "/dev/serial/by-id/normalized"

    async def test_setup_normalize_port_preserves_unique_id_on_collision(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        other = _entry(hass, port="/dev/serial/by-id/shared", entry_id="other-entry-id")
        hass.config_entries.async_update_entry(other, unique_id="/dev/serial/by-id/shared")
        entry = _entry(hass, port="/dev/ttyACM0", entry_id="primary-entry-id")
        hass.config_entries.async_update_entry(entry, unique_id="/dev/ttyACM0")
        setup_mocks.resolve_port.side_effect = lambda _port: "/dev/serial/by-id/shared"

        await async_setup_entry(hass, entry)

        assert entry.data[CONF_PORT] == "/dev/serial/by-id/shared"
        assert entry.unique_id == "/dev/ttyACM0"

    async def test_setup_normalizes_boolean_product_id_and_blank_app_setup_code(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        entry = _entry(
            hass,
            rooms=[{**_ROOM, "product_id": True, "app_setup_code": "   "}],
        )

        await async_setup_entry(hass, entry)

        room = setup_mocks.coordinator_cls.call_args.kwargs["rooms"][0]
        assert room.product_id is None
        assert room.app_setup_code is None
        assert room_identifiers(room) == {(DOMAIN, "unit_1")}
        assert room_identifiers(
            RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2, app_setup_code="")
        ) == {(DOMAIN, "unit_1")}

    @pytest.mark.usefixtures("setup_mocks")
    async def test_setup_removes_v6_legacy_external_input_sensor_for_number_replacement(
        self,
        hass: HomeAssistant,
    ) -> None:
        """v6.0.0 moved external_input_* from sensor to number with the same unique_id."""
        entry = _entry(hass, rooms=[{**_ROOM, "profile": "ii_plain"}])
        legacy_sensor = _register_entity(hass, entry, "sensor", "external_input_level")
        current_number = _register_entity(hass, entry, "number", "external_input_level")

        await async_setup_entry(hass, entry)

        registry = er.async_get(hass)
        assert registry.async_get(legacy_sensor.entity_id) is None
        assert registry.async_get(current_number.entity_id) is not None

    async def test_initial_refresh_skips_gateway_mac_when_coordinator_already_stopped(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        setup_mocks.coordinator_cls.return_value.polling_stopped = True
        setup_mocks.client_cls.return_value.async_read_gateway_mac.return_value = TEST_GATEWAY_MAC
        entry = _entry(hass)

        assert await async_setup_entry(hass, entry) is True
        await hass.async_block_till_done(wait_background_tasks=True)

        setup_mocks.coordinator_cls.return_value.async_poll.assert_awaited_once()
        setup_mocks.coordinator_cls.return_value.async_read_gateway_mac.assert_not_awaited()
        gateway = dr.async_get(hass).async_get_device_by_identifier(
            gateway_identifier(entry.entry_id), entry.entry_id
        )
        assert gateway is not None
        assert not gateway.connections

    async def test_initial_refresh_skips_gateway_mac_registration_if_stopped_mid_read(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        coordinator = setup_mocks.coordinator_cls.return_value

        async def _stop_while_reading_mac() -> str:
            coordinator.polling_stopped = True
            return TEST_GATEWAY_MAC

        coordinator.async_read_gateway_mac.side_effect = _stop_while_reading_mac
        entry = _entry(hass)

        assert await async_setup_entry(hass, entry) is True
        await hass.async_block_till_done(wait_background_tasks=True)

        coordinator.async_read_gateway_mac.assert_awaited_once()
        gateway = dr.async_get(hass).async_get_device_by_identifier(
            gateway_identifier(entry.entry_id), entry.entry_id
        )
        assert gateway is not None
        assert not gateway.connections

    async def test_setup_derives_missing_entity_keys_from_the_profile(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        """Legacy rooms without stored keys get their profile's entities, no probe."""
        entry = _entry(
            hass, rooms=[{"key": "unit_1", "name": "Unit 1", "slave": 2, "profile": "ii_fc"}]
        )

        await async_setup_entry(hass, entry)

        room = setup_mocks.coordinator_cls.call_args.kwargs["rooms"][0]
        assert room.supported_entity_keys == frozenset(supported_entity_keys_for_profile("ii_fc"))
        assert room.subentry_id == _units(entry)[0].subentry_id
        # The stored entry is not rewritten.
        assert "supported_entity_keys" not in _units(entry)[0].data

    async def test_setup_ignores_entity_keys_stored_by_older_releases(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
    ) -> None:
        """Probe keys beyond the profile would schedule reads the unit cannot answer."""
        stored_keys = ["extract_air_flow", "humidity_starting_point"]
        entry = _legacy_entry(
            hass,
            rooms=[{**_ROOM, "profile": "ii_plain", "supported_entity_keys": stored_keys}],
        )
        assert await async_migrate_entry(hass, entry) is True

        await async_setup_entry(hass, entry)

        room = setup_mocks.coordinator_cls.call_args.kwargs["rooms"][0]
        assert room.supported_entity_keys == frozenset(
            supported_entity_keys_for_profile("ii_plain")
        )
        assert "supported_entity_keys" not in _units(entry)[0].data

    @pytest.mark.parametrize(
        ("platform", "key"),
        [
            pytest.param("fan", "level", id="single-fan"),
            pytest.param("number", "supply_level", id="level-number"),
            pytest.param("button", "activate_intensive", id="intensive-button"),
            pytest.param("binary_sensor", "intensive_active", id="intensive-binary-sensor"),
            pytest.param("sensor", "co2_extract_air", id="previous-profile-sensor"),
            pytest.param("number", "co2_max_level", id="previous-profile-number"),
            pytest.param("binary_sensor", "time_program_active", id="removed-time-program-sensor"),
            pytest.param("switch", "two_sensor_voc_enabled", id="previous-profile-switch"),
        ],
    )
    @pytest.mark.usefixtures("setup_mocks")
    async def test_setup_removes_obsolete_entities(
        self,
        hass: HomeAssistant,
        platform: str,
        key: str,
    ) -> None:
        entry = _entry(hass)
        obsolete = _register_entity(hass, entry, platform, key)
        kept = [
            _register_entity(hass, entry, "sensor", "operating_hours"),
            _register_entity(hass, entry, "sensor", "exhaust_temperature"),
        ]

        await async_setup_entry(hass, entry)

        registry = er.async_get(hass)
        assert registry.async_get(obsolete.entity_id) is None
        assert all(registry.async_get(entity.entity_id) for entity in kept)

    @pytest.mark.usefixtures("setup_mocks")
    async def test_setup_keeps_obsolete_entities_of_other_entries(
        self,
        hass: HomeAssistant,
    ) -> None:
        """Room keys are only unique per gateway, and non-Meltem unique IDs stay untouched."""
        entry = _entry(hass)
        foreign = _register_entity(hass, _entry(hass, entry_id="other-entry-id"), "fan", "level")
        unprefixed = er.async_get(hass).async_get_or_create(
            "sensor", DOMAIN, "external_custom_id", config_entry=entry
        )

        await async_setup_entry(hass, entry)

        registry = er.async_get(hass)
        assert registry.async_get(foreign.entity_id) is not None
        assert registry.async_get(unprefixed.entity_id) is not None

    async def test_unit_changes_reload_the_entry_once(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)
        assert await async_setup_entry(hass, entry) is True
        (unit,) = _units(entry)

        with (
            patch.object(hass.config_entries, "async_schedule_reload", autospec=True) as reload,
            patch(f"{_INIT}.async_sync_sidebar_dashboard", autospec=True) as sync_sidebar,
            patch(f"{_INIT}.async_notify_frontend_update", autospec=True) as notify_frontend,
        ):
            # A new request rate applies without a reload.
            hass.config_entries.async_update_entry(
                entry, options={CONF_MAX_REQUESTS_PER_SECOND: 3.0}
            )
            await hass.async_block_till_done()
            reload.assert_not_called()
            sync_sidebar.assert_awaited_once_with(hass)
            notify_frontend.assert_called_once_with(hass, topic="config")

            hass.config_entries.async_update_subentry(
                entry, unit, data={**unit.data, "profile": "ii_f"}
            )
            await hass.async_block_till_done()
            # A rescan changes several units at once; one reload covers them all.
            hass.config_entries.async_update_subentry(
                entry, unit, data={**unit.data, "profile": "ii_fc"}
            )
            await hass.async_block_till_done()

        reload.assert_called_once_with(entry.entry_id)
        sync_sidebar.assert_awaited_once_with(hass)
        notify_frontend.assert_called_once_with(hass, topic="config")

    async def test_a_late_listener_call_after_unload_does_nothing(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)
        assert await async_setup_entry(hass, entry) is True
        (listener,) = entry.update_listeners
        del entry.runtime_data

        with (
            patch.object(hass.config_entries, "async_schedule_reload", autospec=True) as reload,
            patch(f"{_INIT}.async_sync_sidebar_dashboard", autospec=True) as sync_sidebar,
            patch(f"{_INIT}.async_notify_frontend_update", autospec=True) as notify_frontend,
        ):
            await listener(hass, entry)

        reload.assert_not_called()
        sync_sidebar.assert_not_awaited()
        notify_frontend.assert_not_called()

    @pytest.mark.parametrize(("configured_rate", "expected_rate"), [(5.0, 5.0), ("3.5", 3.5)])
    async def test_setup_respects_option_max_request_rate(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
        configured_rate: float | str,
        expected_rate: float,
    ) -> None:
        entry = _entry(hass, options={CONF_MAX_REQUESTS_PER_SECOND: configured_rate})

        await async_setup_entry(hass, entry)

        assert (
            setup_mocks.coordinator_cls.call_args.kwargs["max_requests_per_second"] == expected_rate
        )
        assert setup_mocks.client_cls.call_args.kwargs["max_requests_per_second"] == expected_rate

    @pytest.mark.parametrize(
        "invalid_rate",
        [None, False, True, 0, -2.5, "not-a-number", "1e400", float("nan"), float("inf")],
    )
    async def test_setup_falls_back_to_default_rate_when_option_is_invalid(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
        caplog: pytest.LogCaptureFixture,
        invalid_rate: object,
    ) -> None:
        entry = _entry(hass, options={CONF_MAX_REQUESTS_PER_SECOND: invalid_rate})

        await async_setup_entry(hass, entry)

        assert (
            setup_mocks.coordinator_cls.call_args.kwargs["max_requests_per_second"]
            == DEFAULT_MAX_REQUESTS_PER_SECOND
        )
        assert (
            setup_mocks.client_cls.call_args.kwargs["max_requests_per_second"]
            == DEFAULT_MAX_REQUESTS_PER_SECOND
        )
        assert "Invalid Meltem max request rate" in caplog.text


# ---------------------------------------------------------------------------
#  async_unload_entry
# ---------------------------------------------------------------------------


class TestAsyncUnloadEntry:
    @pytest.mark.parametrize("unloaded", [True, False])
    async def test_coordinator_and_client_shut_down_only_after_the_platforms(
        self,
        hass: HomeAssistant,
        unloaded: bool,
    ) -> None:
        entry = _entry(hass)
        events: list[str] = []
        coordinator = mock_coordinator()
        coordinator.client = create_autospec(MeltemModbusClient, instance=True)
        coordinator.async_shutdown.side_effect = lambda: events.append("coordinator_shutdown")
        coordinator.client.shutdown.side_effect = lambda: events.append("client_shutdown")
        entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)

        async def _unload_platforms(*_args: object, **_kwargs: object) -> bool:
            events.append("unload_platforms")
            return unloaded

        async def _sync_sidebar(*_args: object, **_kwargs: object) -> None:
            events.append("sync_sidebar")

        def _notify_frontend(*_args: object, **_kwargs: object) -> None:
            events.append("notify_frontend")

        with (
            patch.object(
                hass.config_entries,
                "async_unload_platforms",
                autospec=True,
                side_effect=_unload_platforms,
            ) as unload_platforms,
            patch(
                f"{_INIT}.async_sync_sidebar_dashboard",
                autospec=True,
                side_effect=_sync_sidebar,
            ) as sync_sidebar,
            patch(
                f"{_INIT}.async_notify_frontend_update",
                autospec=True,
                side_effect=_notify_frontend,
            ) as notify_frontend,
        ):
            assert await async_unload_entry(hass, entry) is unloaded

        unload_platforms.assert_awaited_once_with(entry, PLATFORMS)
        if unloaded:
            assert events == [
                "unload_platforms",
                "coordinator_shutdown",
                "client_shutdown",
                "sync_sidebar",
                "notify_frontend",
            ]
            sync_sidebar.assert_awaited_once_with(hass, unloading_entry_id=entry.entry_id)
            notify_frontend.assert_called_once_with(hass, topic="config")
        else:
            assert events == ["unload_platforms"]
            coordinator.async_shutdown.assert_not_awaited()
            coordinator.client.shutdown.assert_not_called()
            sync_sidebar.assert_not_awaited()
            notify_frontend.assert_not_called()

    @pytest.mark.parametrize("error", [RuntimeError("shutdown failed"), asyncio.CancelledError()])
    async def test_client_is_shutdown_when_coordinator_shutdown_fails(
        self, hass: HomeAssistant, error: BaseException
    ) -> None:
        entry = _entry(hass)
        coordinator = mock_coordinator()
        coordinator.client = create_autospec(MeltemModbusClient, instance=True)
        coordinator.async_shutdown.side_effect = error
        entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)

        with (
            patch.object(
                hass.config_entries,
                "async_unload_platforms",
                autospec=True,
                return_value=True,
            ),
            patch(f"{_INIT}.async_sync_sidebar_dashboard", autospec=True) as sync_sidebar,
            patch(f"{_INIT}.async_notify_frontend_update", autospec=True) as notify_frontend,
            pytest.raises(type(error)) as raised,
        ):
            await async_unload_entry(hass, entry)

        assert raised.value is error
        coordinator.client.shutdown.assert_called_once()
        sync_sidebar.assert_not_awaited()
        notify_frontend.assert_not_called()

    async def test_hass_stop_event_shuts_down_coordinator_and_client(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)
        coordinator = setup_mocks.coordinator_cls.return_value
        client = setup_mocks.client_cls.return_value
        coordinator.is_unloading = False
        coordinator.polling_stopped = False
        coordinator.pairing = SimpleNamespace(
            snapshot=SimpleNamespace(status="awaiting_completion"),
            cancel=AsyncMock(),
        )
        events: list[str] = []
        coordinator.async_shutdown.side_effect = lambda: events.append("coordinator_shutdown")
        coordinator.pairing.cancel.side_effect = lambda: events.append("pairing_cancel")
        client.shutdown.side_effect = lambda: events.append("client_shutdown")

        stop_before = hass.bus.async_listeners().get(EVENT_HOMEASSISTANT_STOP, 0)
        assert await async_setup_entry(hass, entry) is True
        stop_after_setup = hass.bus.async_listeners().get(EVENT_HOMEASSISTANT_STOP, 0)
        assert stop_after_setup > stop_before

        hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
        await hass.async_block_till_done()

        assert events == ["coordinator_shutdown", "pairing_cancel", "client_shutdown"]
        assert hass.bus.async_listeners().get(EVENT_HOMEASSISTANT_STOP, 0) <= stop_after_setup - 1

        # A second stop event must not re-run shutdown.
        hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
        await hass.async_block_till_done()
        assert events == ["coordinator_shutdown", "pairing_cancel", "client_shutdown"]

    async def test_unload_unsubscribes_hass_stop_listener_and_cancels_awaiting_pairing(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)
        coordinator = setup_mocks.coordinator_cls.return_value
        client = setup_mocks.client_cls.return_value
        coordinator.client = client
        coordinator.is_unloading = False
        coordinator.polling_stopped = False
        coordinator.pairing = SimpleNamespace(
            snapshot=SimpleNamespace(status="awaiting_completion"),
            cancel=AsyncMock(),
        )
        on_unload_callbacks: list[Callable[[], object]] = []
        orig_on_unload = entry.async_on_unload

        def _record_on_unload(func: Callable[[], object]) -> Callable[[], object]:
            on_unload_callbacks.append(func)
            orig_on_unload(func)
            return func

        stop_before = hass.bus.async_listeners().get(EVENT_HOMEASSISTANT_STOP, 0)
        with patch.object(entry, "async_on_unload", side_effect=_record_on_unload):
            assert await async_setup_entry(hass, entry) is True
        stop_after_setup = hass.bus.async_listeners().get(EVENT_HOMEASSISTANT_STOP, 0)
        assert stop_after_setup > stop_before

        # Simulating full HA entry unload runs async_unload_entry and entry.async_on_unload hooks.
        with patch.object(
            hass.config_entries, "async_unload_platforms", autospec=True, return_value=True
        ):
            assert await async_unload_entry(hass, entry) is True
            for callback in on_unload_callbacks:
                callback()

        assert hass.bus.async_listeners().get(EVENT_HOMEASSISTANT_STOP, 0) == stop_after_setup - 1
        coordinator.async_shutdown.assert_awaited_once()
        coordinator.pairing.cancel.assert_awaited_once()
        client.shutdown.assert_called_once()

        # Firing EVENT_HOMEASSISTANT_STOP after unload does not re-run shutdown.
        hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
        await hass.async_block_till_done()
        coordinator.async_shutdown.assert_awaited_once()
        client.shutdown.assert_called_once()

    async def test_hass_stop_listener_skips_when_coordinator_already_stopping(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)
        coordinator = setup_mocks.coordinator_cls.return_value
        client = setup_mocks.client_cls.return_value
        coordinator.is_unloading = False
        coordinator.polling_stopped = False
        assert await async_setup_entry(hass, entry) is True

        coordinator.is_unloading = True
        hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
        await hass.async_block_till_done()

        coordinator.async_shutdown.assert_not_awaited()
        client.shutdown.assert_not_called()


class TestAsyncRemoveEntry:
    async def test_removes_persisted_diagnostics(self, hass: HomeAssistant) -> None:
        entry = _entry(hass)
        diagnostics = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
        diagnostics.record_request("success")
        await diagnostics.async_flush()

        with (
            patch(f"{_INIT}.async_sync_sidebar_dashboard", autospec=True) as sync_sidebar,
            patch(f"{_INIT}.async_notify_frontend_update", autospec=True) as notify_frontend,
        ):
            await async_remove_entry(hass, entry)

        restored = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
        assert restored.request_attempts == 0
        sync_sidebar.assert_awaited_once_with(hass, removing_entry_id=entry.entry_id)
        notify_frontend.assert_called_once_with(hass, topic="config")

    async def test_syncs_sidebar_and_notifies_even_if_diagnostics_remove_fails(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass)

        with (
            patch.object(
                CumulativeDiagnostics,
                "async_remove",
                autospec=True,
                side_effect=OSError("storage unavailable"),
            ),
            patch(f"{_INIT}.async_sync_sidebar_dashboard", autospec=True) as sync_sidebar,
            patch(f"{_INIT}.async_notify_frontend_update", autospec=True) as notify_frontend,
            pytest.raises(OSError, match="storage unavailable"),
        ):
            await async_remove_entry(hass, entry)

        sync_sidebar.assert_awaited_once_with(hass, removing_entry_id=entry.entry_id)
        notify_frontend.assert_called_once_with(hass, topic="config")


# ---------------------------------------------------------------------------
#  async_migrate_entry
# ---------------------------------------------------------------------------


class TestAsyncMigrateEntry:
    async def test_migration_renames_the_airflow_health_entity(self, hass: HomeAssistant) -> None:
        entry = _legacy_entry(hass, minor_version=1)
        legacy = _register_legacy_entity(hass, entry, "binary_sensor", "airflow_data_stale")

        assert await async_migrate_entry(hass, entry) is True

        migrated = er.async_get(hass).async_get(legacy.entity_id)
        assert migrated is not None
        assert migrated.unique_id == room_entity_unique_id(entry.entry_id, "unit_1", "data_health")
        assert (entry.version, entry.minor_version) == (2, 2)
        assert CONF_MAX_REQUESTS_PER_SECOND not in entry.data
        assert entry.options[CONF_MAX_REQUESTS_PER_SECOND] == 2.0

    async def test_migration_keeps_an_existing_data_health_entity(
        self, hass: HomeAssistant
    ) -> None:
        entry = _legacy_entry(hass, minor_version=1)
        legacy = _register_legacy_entity(hass, entry, "binary_sensor", "airflow_data_stale")
        current = _register_legacy_entity(hass, entry, "binary_sensor", "data_health")

        assert await async_migrate_entry(hass, entry) is True

        registry = er.async_get(hass)
        migrated_legacy = registry.async_get(legacy.entity_id)
        migrated_current = registry.async_get(current.entity_id)
        assert migrated_legacy is not None
        assert migrated_current is not None
        # The setup cleanup removes the leftover legacy entity later.
        assert migrated_legacy.unique_id == legacy.unique_id
        assert migrated_current.unique_id == room_entity_unique_id(
            entry.entry_id, "unit_1", "data_health"
        )
        assert (entry.version, entry.minor_version) == (2, 2)

    async def test_migration_preserves_an_existing_request_rate_option(
        self, hass: HomeAssistant
    ) -> None:
        entry = _legacy_entry(
            hass,
            minor_version=2,
            options={CONF_MAX_REQUESTS_PER_SECOND: 5.0},
        )

        assert await async_migrate_entry(hass, entry) is True

        assert CONF_MAX_REQUESTS_PER_SECOND not in entry.data
        assert entry.options[CONF_MAX_REQUESTS_PER_SECOND] == 5.0
        assert (entry.version, entry.minor_version) == (2, 2)

    async def test_migration_moves_identity_values_from_preview(self, hass: HomeAssistant) -> None:
        entry = _legacy_entry(
            hass,
            minor_version=3,
            rooms=[{**_ROOM, "preview": "R-Code R000001 | ID 116852 | basic"}],
        )

        assert await async_migrate_entry(hass, entry) is True

        unit = _units(entry)[0].data
        assert unit["preview"] == "R-Code R000001 | ID 116852 | basic"
        assert unit["product_id"] == 116852
        assert unit["app_setup_code"] == "R000001"
        assert (entry.version, entry.minor_version) == (2, 2)

    @pytest.mark.parametrize(
        ("room", "expected"),
        [
            pytest.param({"preview": None}, {"preview": None}, id="no-preview"),
            pytest.param(
                {"preview": "R-Code R00000G | ID 11685x | basic"},
                {"preview": "R-Code R00000G | ID 11685x | basic"},
                id="malformed-values",
            ),
            pytest.param(
                {"preview": "R-Code R000001 | ID 116852", "product_id": 1, "app_setup_code": "R0"},
                {"preview": "R-Code R000001 | ID 116852", "product_id": 1, "app_setup_code": "R0"},
                id="stored-values-win",
            ),
            pytest.param(
                {
                    "preview": "R-Code R000001 | ID 116852",
                    "product_id": None,
                    "app_setup_code": None,
                },
                {
                    "preview": "R-Code R000001 | ID 116852",
                    "product_id": 116852,
                    "app_setup_code": "R000001",
                },
                id="none-values-filled-from-preview",
            ),
        ],
    )
    def test_identity_migration_keeps_what_it_cannot_parse(
        self, room: dict[str, object], expected: dict[str, object]
    ) -> None:
        assert _migrate_room_identity_fields(room) == expected

    async def test_migration_of_current_version_changes_nothing(self, hass: HomeAssistant) -> None:
        assert (CONFIG_ENTRY_VERSION, CONFIG_ENTRY_MINOR_VERSION) == (
            MeltemVentilationConfigFlow.VERSION,
            MeltemVentilationConfigFlow.MINOR_VERSION,
        )
        entry = _entry(hass, minor_version=CONFIG_ENTRY_MINOR_VERSION)
        before = (dict(entry.data), dict(entry.options), set(entry.subentries))

        assert await async_migrate_entry(hass, entry) is True

        assert (dict(entry.data), dict(entry.options), set(entry.subentries)) == before
        assert (entry.version, entry.minor_version) == (
            CONFIG_ENTRY_VERSION,
            CONFIG_ENTRY_MINOR_VERSION,
        )

    async def test_migration_renames_the_device_fault_entity(self, hass: HomeAssistant) -> None:
        entry = _entry(hass, minor_version=1)
        old = _register_entity(hass, entry, "binary_sensor", "rf_fault_status")
        registry = er.async_get(hass)
        registry.async_update_entity(old.entity_id, name="Fault")

        assert await async_migrate_entry(hass, entry) is True

        migrated = registry.async_get(old.entity_id)
        assert migrated is not None
        assert migrated.unique_id == room_entity_unique_id(entry.entry_id, "unit_1", "device_fault")
        assert migrated.name == "Fault"
        assert (entry.version, entry.minor_version) == (2, 2)

    async def test_migration_keeps_an_existing_device_fault_entity(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass, minor_version=1)
        old = _register_entity(hass, entry, "binary_sensor", "rf_fault_status")
        current = _register_entity(hass, entry, "binary_sensor", "device_fault")

        assert await async_migrate_entry(hass, entry) is True

        registry = er.async_get(hass)
        kept_old = registry.async_get(old.entity_id)
        kept_current = registry.async_get(current.entity_id)
        assert kept_old is not None
        assert kept_current is not None
        # The setup cleanup removes the leftover old entity later.
        assert kept_old.unique_id == old.unique_id
        assert kept_current.unique_id == current.unique_id
        assert (entry.version, entry.minor_version) == (2, 2)

    async def test_legacy_migration_renames_the_device_fault_entity(
        self, hass: HomeAssistant
    ) -> None:
        entry = _legacy_entry(hass)
        legacy = _register_legacy_entity(hass, entry, "binary_sensor", "rf_fault_status")

        assert await async_migrate_entry(hass, entry) is True

        migrated = er.async_get(hass).async_get(legacy.entity_id)
        assert migrated is not None
        assert migrated.unique_id == room_entity_unique_id(entry.entry_id, "unit_1", "device_fault")
        assert migrated.config_subentry_id == _units(entry)[0].subentry_id
        assert (entry.version, entry.minor_version) == (2, 2)

    async def test_legacy_migration_leaves_skipped_legacy_renamed_entity_untouched(
        self, hass: HomeAssistant
    ) -> None:
        entry = _legacy_entry(hass)
        registry = er.async_get(hass)
        legacy = _register_legacy_entity(hass, entry, "binary_sensor", "rf_fault_status")
        scoped = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_1", "rf_fault_status"),
            config_entry=entry,
        )

        assert await async_migrate_entry(hass, entry) is True

        kept_legacy = registry.async_get(legacy.entity_id)
        migrated_scoped = registry.async_get(scoped.entity_id)
        assert kept_legacy is not None and kept_legacy.unique_id == legacy.unique_id
        assert migrated_scoped is not None
        assert migrated_scoped.unique_id == room_entity_unique_id(
            entry.entry_id, "unit_1", "device_fault"
        )
        assert (entry.version, entry.minor_version) == (2, 2)

    async def test_migration_moves_units_with_their_devices_and_entities_to_subentries(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            {**_ROOM, "key": "unit_1", "name": "Bathroom", "slave": 2},
            {**_ROOM, "key": "unit_1_2", "name": "Kitchen", "slave": 3, "profile": "ii_fc"},
        ]
        entry = _legacy_entry(hass, rooms=rooms)
        devices = dr.async_get(hass)
        entities = er.async_get(hass)
        device = devices.async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={(DOMAIN, "unit_1")}, name="Bathroom"
        )
        fan = entities.async_get_or_create(
            "fan",
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", "supply_level"),
            config_entry=entry,
            device_id=device.id,
        )
        entities.async_update_entity(fan.entity_id, name="Bathroom supply")
        # The longer room key must not catch entities of the shorter one.
        kitchen_fan = entities.async_get_or_create(
            "fan",
            DOMAIN,
            legacy_room_entity_unique_id("unit_1_2", "supply_level"),
            config_entry=entry,
        )
        gateway = entities.async_get_or_create(
            "sensor",
            DOMAIN,
            gateway_entity_unique_id(entry.entry_id, "gateway_uptime"),
            config_entry=entry,
        )

        assert await async_migrate_entry(hass, entry) is True

        assert CONF_ROOMS not in entry.data
        assert (entry.version, entry.minor_version) == (2, 2)
        bathroom, kitchen = _units(entry)
        assert (bathroom.title, bathroom.unique_id) == ("Bathroom", "2")
        assert dict(bathroom.data) == {
            "key": "unit_1",
            "slave": 2,
            "profile": "ii_plain",
            "preview": "ID 123 | basic",
        }
        assert (kitchen.title, kitchen.unique_id, kitchen.data["key"]) == (
            "Kitchen",
            "3",
            "unit_1_2",
        )
        migrated = entities.async_get(fan.entity_id)
        assert migrated is not None
        assert migrated.unique_id == room_entity_unique_id(entry.entry_id, "unit_1", "supply_level")
        assert migrated.config_subentry_id == bathroom.subentry_id
        assert migrated.name == "Bathroom supply"
        migrated_kitchen = entities.async_get(kitchen_fan.entity_id)
        assert migrated_kitchen is not None
        assert migrated_kitchen.unique_id == room_entity_unique_id(
            entry.entry_id, "unit_1_2", "supply_level"
        )
        assert migrated_kitchen.config_subentry_id == kitchen.subentry_id
        migrated_gateway = entities.async_get(gateway.entity_id)
        assert migrated_gateway is not None
        assert migrated_gateway.unique_id == gateway.unique_id
        assert migrated_gateway.config_subentry_id is None
        moved = devices.async_get(device.id)
        assert moved is not None
        assert moved.identifiers == {(DOMAIN, "unit_1")}
        assert moved.config_entry_id == entry.entry_id
        assert moved.config_subentry_id == bathroom.subentry_id

    async def test_migration_keeps_units_that_share_an_address(self, hass: HomeAssistant) -> None:
        """A subentry unique ID must be unique, so a duplicate address keeps none."""
        rooms = [{**_ROOM, "key": "unit_1"}, {**_ROOM, "key": "unit_2", "name": "Unit 2"}]
        entry = _legacy_entry(hass, rooms=rooms)

        assert await async_migrate_entry(hass, entry) is True

        assert CONF_ROOMS not in entry.data
        assert (entry.version, entry.minor_version) == (2, 2)
        units = sorted(entry.subentries.values(), key=lambda unit: unit.data["key"])
        assert [unit.unique_id for unit in units] == ["2", None]

    async def test_migration_resumes_after_partial_subentry_migration(
        self, hass: HomeAssistant
    ) -> None:
        """Retrying a partially migrated v1 entry reuses existing subentries cleanly."""
        rooms = [
            {**_ROOM, "key": "unit_1", "name": "Unit 1", "slave": 2},
            {**_ROOM, "key": "unit_2", "name": "Unit 2", "slave": 2},
            {**_ROOM, "key": "unit_3", "name": "Unit 3", "slave": 3},
            {**_ROOM, "key": "unit_4", "name": "Unit 4", "slave": 2},
        ]
        entry = _legacy_entry(hass, rooms=rooms)
        existing_1 = unit_subentry(rooms[0])
        existing_2 = unit_subentry(rooms[1], clear_unique_id=True)
        hass.config_entries.async_add_subentry(entry, existing_1)
        hass.config_entries.async_add_subentry(entry, existing_2)

        devices = dr.async_get(hass)
        entities = er.async_get(hass)
        device_1 = devices.async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={(DOMAIN, "unit_1")}, name="Unit 1"
        )
        already_migrated = entities.async_get_or_create(
            "fan",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_1", "supply_level"),
            config_entry=entry,
            config_subentry_id=existing_1.subentry_id,
        )
        still_legacy = _register_legacy_entity(hass, entry, "fan", "extract_level")

        assert await async_migrate_entry(hass, entry) is True

        assert CONF_ROOMS not in entry.data
        assert (entry.version, entry.minor_version) == (2, 2)
        by_key = {unit.data["key"]: unit for unit in entry.subentries.values()}
        assert len(by_key) == 4
        assert by_key["unit_1"].subentry_id == existing_1.subentry_id
        assert by_key["unit_2"].subentry_id == existing_2.subentry_id
        assert (by_key["unit_3"].unique_id, by_key["unit_4"].unique_id) == ("3", None)
        assert entities.async_get(already_migrated.entity_id) == already_migrated
        migrated_legacy = entities.async_get(still_legacy.entity_id)
        assert migrated_legacy is not None
        assert migrated_legacy.unique_id == room_entity_unique_id(
            entry.entry_id, "unit_1", "extract_level"
        )
        assert migrated_legacy.config_subentry_id == existing_1.subentry_id
        moved_device = devices.async_get(device_1.id)
        assert moved_device is not None
        assert moved_device.config_subentry_id == existing_1.subentry_id

    async def test_migration_skips_legacy_entity_when_target_unique_id_already_exists(
        self, hass: HomeAssistant
    ) -> None:
        entry = _legacy_entry(hass)
        registry = er.async_get(hass)
        legacy = _register_legacy_entity(hass, entry, "fan", "supply_level")
        existing_target = registry.async_get_or_create(
            "fan",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_1", "supply_level"),
            config_entry=entry,
        )

        assert await async_migrate_entry(hass, entry) is True

        kept_legacy = registry.async_get(legacy.entity_id)
        kept_target = registry.async_get(existing_target.entity_id)
        assert kept_legacy is not None and kept_legacy.unique_id == legacy.unique_id
        assert kept_target is not None and kept_target.unique_id == existing_target.unique_id
        assert (entry.version, entry.minor_version) == (2, 2)

    async def test_migration_handles_missing_rooms_key_in_v1_entry(
        self, hass: HomeAssistant
    ) -> None:
        entry = MockConfigEntry(
            domain=DOMAIN,
            title="Meltem",
            data={CONF_PORT: _PORT},
            entry_id="empty-v1-entry",
            version=1,
            minor_version=1,
            source="user",
        )
        entry.add_to_hass(hass)

        assert await async_migrate_entry(hass, entry) is True
        assert (entry.version, entry.minor_version) == (2, 2)
        assert CONF_ROOMS not in entry.data
        assert not entry.subentries

    @pytest.mark.parametrize(
        ("version", "minor_version"),
        [(2, 3), (3, 1)],
        ids=("newer-minor", "newer-major"),
    )
    async def test_migration_rejects_downgrade_from_newer_version(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
        version: int,
        minor_version: int,
    ) -> None:
        entry = MockConfigEntry(
            domain=DOMAIN,
            data={CONF_PORT: _PORT},
            version=version,
            minor_version=minor_version,
        )
        entry.add_to_hass(hass)
        before = (dict(entry.data), dict(entry.options), set(entry.subentries))

        assert await async_migrate_entry(hass, entry) is False
        assert (entry.version, entry.minor_version) == (version, minor_version)
        assert (dict(entry.data), dict(entry.options), set(entry.subentries)) == before
        assert "Cannot downgrade Meltem config entry" in caplog.text


# ---------------------------------------------------------------------------
#  Device registry
# ---------------------------------------------------------------------------


@pytest.mark.usefixtures("setup_mocks")
class TestDeviceRegistrySync:
    async def test_setup_registers_the_gateway_device(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)
        registry = dr.async_get(hass)
        setup_mocks.client_cls.return_value.async_read_gateway_mac.return_value = TEST_GATEWAY_MAC

        with patch.object(
            registry, "async_get_or_create_from_info", wraps=registry.async_get_or_create_from_info
        ) as register:
            await async_setup_entry(hass, entry)
            await hass.async_block_till_done(wait_background_tasks=True)

        assert register.call_count == 2
        first_info = register.call_args_list[0].kwargs["device_info"]
        mac_info = register.call_args_list[1].kwargs["device_info"]
        assert isinstance(first_info, dr.DeviceInfo)
        assert first_info.connections is Undefined
        assert isinstance(mac_info, dr.DeviceInfo)
        assert mac_info.connections == {(dr.CONNECTION_NETWORK_MAC, TEST_GATEWAY_MAC)}
        gateway = registry.async_get_device_by_identifier(
            gateway_identifier(entry.entry_id), entry.entry_id
        )
        assert gateway is not None
        assert gateway.model == "M-WRG-GW"
        assert (dr.CONNECTION_NETWORK_MAC, TEST_GATEWAY_MAC) in gateway.connections

    async def test_failed_optional_mac_read_keeps_existing_connection(
        self, hass: HomeAssistant, setup_mocks: _SetupMocks
    ) -> None:
        entry = _entry(hass)
        registry = dr.async_get(hass)
        mac_connection = (dr.CONNECTION_NETWORK_MAC, TEST_GATEWAY_MAC)
        registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={gateway_identifier(entry.entry_id)},
            connections={mac_connection},
        )
        setup_mocks.client_cls.return_value.async_read_gateway_mac.side_effect = MeltemModbusError(
            "register unavailable"
        )

        assert await async_setup_entry(hass, entry) is True
        await hass.async_block_till_done(wait_background_tasks=True)

        gateway = registry.async_get_device_by_identifier(
            gateway_identifier(entry.entry_id), entry.entry_id
        )
        assert gateway is not None
        assert mac_connection in gateway.connections

    async def test_setup_removes_devices_of_unconfigured_units(self, hass: HomeAssistant) -> None:
        entry = _entry(hass)
        registry = dr.async_get(hass)
        configured = registry.async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={(DOMAIN, "unit_1")}
        )
        dropped = registry.async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={(DOMAIN, "unit_9")}
        )

        await async_setup_entry(hass, entry)

        assert registry.async_get(configured.id) is not None
        assert registry.async_get(dropped.id) is None

    async def test_units_that_swapped_addresses_keep_their_devices_and_entities(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            {**_ROOM, "key": "unit_1", "slave": 2, "app_setup_code": "R0000BB"},
            {**_ROOM, "key": "unit_2", "slave": 3, "app_setup_code": "R0000AA"},
        ]
        entry = _entry(hass, rooms=rooms)
        registry = dr.async_get(hass)
        first = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_1"), (DOMAIN, "app_setup_code:R0000AA")},
        )
        second = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_2"), (DOMAIN, "app_setup_code:R0000BB")},
        )

        await async_setup_entry(hass, entry)

        # The entity platform registers each unit's device from its device info;
        # a stale code on the other device used to abort every entity of both units.
        for subentry, device in zip(_units(entry), (first, second), strict=True):
            identifiers = room_identifiers(room_config(subentry))
            registered = registry.async_get_or_create(
                config_entry_id=entry.entry_id, identifiers=identifiers
            )
            assert registered.id == device.id
            assert registered.identifiers == identifiers

    async def test_a_code_stored_for_several_units_identifies_none_of_them(
        self,
        hass: HomeAssistant,
        setup_mocks: _SetupMocks,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        rooms = [
            {**_ROOM, "key": "unit_1", "slave": 2, "app_setup_code": "R0000AA"},
            {**_ROOM, "key": "unit_2", "slave": 3, "app_setup_code": "R0000AA"},
            {**_ROOM, "key": "unit_3", "slave": 4, "app_setup_code": "R0000CC"},
        ]
        entry = _entry(hass, rooms=rooms)

        await async_setup_entry(hass, entry)

        configured = setup_mocks.coordinator_cls.call_args.kwargs["rooms"]
        assert [room.app_setup_code for room in configured] == [None, None, "R0000CC"]
        assert "unit_1, unit_2 share one stored app setup code" in caplog.text
        assert "R0000AA" not in caplog.text
        # The stored configuration is left for the next rescan to correct.
        assert [unit.data["app_setup_code"] for unit in _units(entry)] == [
            "R0000AA",
            "R0000AA",
            "R0000CC",
        ]


# ---------------------------------------------------------------------------
#  Home Assistant's shared Modbus connection
# ---------------------------------------------------------------------------


class TestSharedModbusConnection:
    """Set up through the real modbus integration, on an in-memory link."""

    @staticmethod
    @contextmanager
    def _patch_link(
        *, gateway_silent: bool = False, two_rooms: bool = False
    ) -> Iterator[list[MockModbusConnection]]:
        links: list[MockModbusConnection] = []

        def _connection(_params: object, **_kwargs: object) -> MockModbusConnection:
            link = MockModbusConnection()
            gateway = link.for_unit(1)
            gateway.holding.update(
                {43901: 2 if two_rooms else 1, 43902: [2, 3] if two_rooms else [2]}
            )
            if gateway_silent:
                gateway.fail_requests(ModbusTimeoutError("silent"))
            link.for_unit(2).holding.update({41020: [30, 30], 41100: [3, 60, 0]})
            if two_rooms:
                link.for_unit(3).holding.update({41020: [45, 45], 41100: [3, 90, 0]})
            links.append(link)
            return link

        with patch("homeassistant.components.modbus.connection.ModbusConnection", _connection):
            yield links

    @staticmethod
    @asynccontextmanager
    async def _setup_entry(
        hass: HomeAssistant,
        entry: MockConfigEntry,
        *,
        wait_background_tasks: bool = True,
    ) -> AsyncIterator[MeltemDataUpdateCoordinator]:
        assert await hass.config_entries.async_setup(entry.entry_id)
        try:
            if wait_background_tasks:
                await hass.async_block_till_done(wait_background_tasks=True)
            yield entry.runtime_data.coordinator
        finally:
            if entry.state is ConfigEntryState.LOADED:
                assert await hass.config_entries.async_unload(entry.entry_id)

    @staticmethod
    def _schedule_job(
        coordinator: MeltemDataUpdateCoordinator,
        job_key: str,
        *,
        room_key: str | None = None,
    ) -> None:
        skip_startup(coordinator)
        for job in coordinator.poll_jobs:
            matches_room = room_key is None or job.room_key == room_key
            job.next_due = 0.0 if matches_room and job.key == job_key else float("inf")
        allow_next_read(coordinator)

    @classmethod
    async def _poll_job(
        cls,
        hass: HomeAssistant,
        coordinator: MeltemDataUpdateCoordinator,
        job_key: str,
        *,
        room_key: str | None = None,
    ) -> None:
        cls._schedule_job(coordinator, job_key, room_key=room_key)
        await coordinator.async_refresh()
        await hass.async_block_till_done()

    @staticmethod
    def _room_entity_id(
        hass: HomeAssistant,
        entry: MockConfigEntry,
        platform: Platform,
        key: str,
        *,
        room_key: str = "unit_1",
    ) -> str:
        entity_id = er.async_get(hass).async_get_entity_id(
            platform, DOMAIN, room_entity_unique_id(entry.entry_id, room_key, key)
        )
        assert entity_id is not None
        return entity_id

    @staticmethod
    def _write_status(
        coordinator: MeltemDataUpdateCoordinator,
        write_key: str,
        *,
        room_key: str = "unit_1",
    ) -> WriteStatus:
        return coordinator.write_confirmations.by_room[room_key][write_key].status

    @staticmethod
    def _record_mode_status_on_apply(unit: MockModbusUnit) -> list[WriteEvent]:
        writes: list[WriteEvent] = []

        def _apply_write(event: WriteEvent) -> None:
            writes.append(event)
            if event.address == REGISTER_APPLY:
                values = {write.address: int(write.values[0]) for write in writes}
                unit.holding[REGISTER_MODE_STATUS] = [
                    values[REGISTER_MODE],
                    values[REGISTER_CURRENT_LEVEL],
                    values[REGISTER_EXTRACT_AIR_TARGET_LEVEL],
                ]

        unit.on_write(_apply_write)
        return writes

    async def test_rooms_recover_independently_after_link_loss(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        clock = SimpleNamespace(now=time.monotonic())
        for module in ("coordinator", "gateway_reads", "modbus_client", "device.transport"):
            monkeypatch.setattr(
                f"custom_components.meltem_ventilation.{module}.time",
                SimpleNamespace(monotonic=lambda: clock.now),
            )

        async def advance(seconds: float) -> None:
            clock.now += seconds
            await asyncio.sleep(0)

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", advance
        )
        room_2 = {**_ROOM, "key": "unit_2", "name": "Unit 2", "slave": 3}
        entry = _entry(
            hass,
            rooms=[_ROOM, room_2],
            options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0},
        )

        with self._patch_link(two_rooms=True) as links:
            async with self._setup_entry(hass, entry) as coordinator:
                first, second = links[0].for_unit(2), links[0].for_unit(3)

                async def poll(room_key: str) -> None:
                    clock.now += 60
                    await self._poll_job(hass, coordinator, "flow", room_key=room_key)

                await poll("unit_1")
                await poll("unit_2")
                first_id = self._room_entity_id(
                    hass, entry, Platform.FAN, "supply_level", room_key="unit_1"
                )
                second_id = self._room_entity_id(
                    hass, entry, Platform.FAN, "supply_level", room_key="unit_2"
                )

                def state_for(entity_id: str) -> State:
                    state = hass.states.get(entity_id)
                    assert state is not None
                    return state

                assert state_for(first_id).attributes["percentage"] == 30
                assert state_for(second_id).attributes["percentage"] == 45

                link = links[0]
                connect = link._connect_client
                monkeypatch.setattr(
                    link,
                    "_connect_client",
                    AsyncMock(side_effect=ModbusConnectionError("link lost")),
                )
                link.simulate_connection_lost()
                assert not link.connected
                for _ in range(3):
                    await poll("unit_1")
                    await poll("unit_2")
                assert not coordinator.room_available("unit_1")
                assert not coordinator.room_available("unit_2")
                assert state_for(first_id).state == "unavailable"
                assert state_for(second_id).state == "unavailable"

                monkeypatch.setattr(link, "_connect_client", connect)
                reads = (len(first.read_events), len(second.read_events))
                first.holding[REGISTER_EXTRACT_AIR_FLOW] = [50, 50]
                first.holding[REGISTER_MODE_STATUS] = [MODE_MANUAL, 100, 0]
                await poll("unit_1")
                assert link.connected
                assert len(first.read_events) > reads[0]
                assert coordinator.room_available("unit_1")
                assert state_for(first_id).attributes["percentage"] == 50
                assert state_for(second_id).state == "unavailable"

                second.holding[REGISTER_EXTRACT_AIR_FLOW] = [55, 55]
                second.holding[REGISTER_MODE_STATUS] = [MODE_MANUAL, 110, 0]
                await poll("unit_2")
                assert len(second.read_events) > reads[1]
                assert coordinator.room_available("unit_2")
                assert state_for(second_id).attributes["percentage"] == 55

    @pytest.mark.parametrize("write_fails", [False, True], ids=("confirmed", "rejected"))
    async def test_fan_service_writes_and_reconciles_through_the_shared_link(
        self, hass: HomeAssistant, write_fails: bool
    ) -> None:
        entry = _entry(hass, options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0})

        with self._patch_link() as links:
            async with self._setup_entry(hass, entry) as coordinator:
                unit = links[0].for_unit(2)
                writes = self._record_mode_status_on_apply(unit)
                if write_fails:
                    unit.fail_write(REGISTER_CURRENT_LEVEL, IllegalDataValueError())

                supply_id = self._room_entity_id(hass, entry, Platform.FAN, "supply_level")
                extract_id = self._room_entity_id(hass, entry, Platform.FAN, "extract_level")
                initial = hass.states.get(supply_id)
                assert initial is not None
                assert initial.attributes["percentage"] == 30

                async def _set_supply() -> None:
                    await hass.services.async_call(
                        "fan",
                        "set_percentage",
                        {"entity_id": supply_id, "percentage": 60},
                        blocking=True,
                    )

                if write_fails:
                    with pytest.raises(HomeAssistantError):
                        await _set_supply()
                else:
                    await _set_supply()
                await hass.async_block_till_done()

                if write_fails:
                    assert [(event.address, event.values[0]) for event in writes] == [
                        *_STARTUP_INTENSIVE_CLEAR,
                        (REGISTER_MODE, MODE_UNBALANCED),
                    ]
                    assert self._write_status(coordinator, "airflow_levels") == "failed"
                    supply = hass.states.get(supply_id)
                    assert supply is not None
                    assert supply.attributes["percentage"] == 30
                else:
                    assert [(event.address, event.values[0]) for event in writes] == [
                        *_STARTUP_INTENSIVE_CLEAR,
                        (REGISTER_MODE, MODE_UNBALANCED),
                        (REGISTER_CURRENT_LEVEL, 120),
                        (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 60),
                        (REGISTER_APPLY, 0),
                    ]
                    assert all(event.function_code == 0x06 for event in writes)
                    assert self._write_status(coordinator, "airflow_levels") == "pending"
                    supply = hass.states.get(supply_id)
                    extract = hass.states.get(extract_id)
                    assert supply is not None and extract is not None
                    assert supply.attributes["percentage"] == 60
                    assert extract.attributes["percentage"] == 30
                    assert supply.attributes["level_source"] == "pending"

                    await self._poll_job(hass, coordinator, "flow")

                    assert self._write_status(coordinator, "airflow_levels") == "confirmed"
                    supply = hass.states.get(supply_id)
                    extract = hass.states.get(extract_id)
                    assert supply is not None and extract is not None
                    assert supply.attributes["percentage"] == 60
                    assert extract.attributes["percentage"] == 30
                    assert supply.attributes["level_source"] == "target"

    @pytest.mark.parametrize("lost_responses", [1, 2], ids=("retry-acknowledged", "both-lost"))
    async def test_applied_write_with_lost_response_is_reconciled(
        self, hass: HomeAssistant, lost_responses: int
    ) -> None:
        entry = _entry(hass, options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0})

        with self._patch_link() as links:
            async with self._setup_entry(hass, entry) as coordinator:
                unit = links[0].for_unit(2)
                writes = self._record_mode_status_on_apply(unit)
                write_register = unit.write_register
                apply_attempts = 0

                async def _lose_apply_response(address: int, value: int) -> None:
                    nonlocal apply_attempts
                    await write_register(address, value)
                    if address == REGISTER_APPLY:
                        apply_attempts += 1
                        if apply_attempts <= lost_responses:
                            raise ModbusTimeoutError("response lost after apply")

                supply_id = self._room_entity_id(hass, entry, Platform.FAN, "supply_level")

                async def _set_supply() -> None:
                    await hass.services.async_call(
                        "fan",
                        "set_percentage",
                        {"entity_id": supply_id, "percentage": 60},
                        blocking=True,
                    )

                with patch.object(unit, "write_register", new=_lose_apply_response):
                    if lost_responses == 2:
                        with pytest.raises(HomeAssistantError):
                            await _set_supply()
                    else:
                        await _set_supply()
                await hass.async_block_till_done()

                assert apply_attempts == 2
                assert [event.address for event in writes] == [
                    *(address for address, _ in _STARTUP_INTENSIVE_CLEAR),
                    REGISTER_MODE,
                    REGISTER_CURRENT_LEVEL,
                    REGISTER_EXTRACT_AIR_TARGET_LEVEL,
                    REGISTER_APPLY,
                    REGISTER_APPLY,
                ]
                assert unit.holding[REGISTER_MODE_STATUS] == [MODE_UNBALANCED, 120, 60]
                if lost_responses == 1:
                    await self._poll_job(hass, coordinator, "flow")
                    assert self._write_status(coordinator, "airflow_levels") == "confirmed"
                else:
                    assert self._write_status(coordinator, "airflow_levels") == "failed"
                supply = hass.states.get(supply_id)
                assert supply is not None
                assert supply.attributes["percentage"] == 60

    @pytest.mark.parametrize("previous_write", [False, True])
    @pytest.mark.parametrize("after_write", [False, True], ids=("before", "after"))
    @pytest.mark.parametrize(
        "cancel_address", [REGISTER_MODE, REGISTER_CURRENT_LEVEL, REGISTER_APPLY]
    )
    async def test_cancelled_write_at_each_register_is_uncertain(
        self,
        hass: HomeAssistant,
        previous_write: bool,
        after_write: bool,
        cancel_address: int,
    ) -> None:
        entry = _entry(hass, options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0})

        with self._patch_link() as links:
            async with self._setup_entry(hass, entry) as coordinator:
                unit = links[0].for_unit(2)
                if previous_write:
                    await coordinator.async_set_airflow("unit_1", 60, 60)
                write_register = unit.write_register
                written: list[int] = []

                async def cancel_at_register(address: int, value: int) -> None:
                    if address == cancel_address and not after_write:
                        raise asyncio.CancelledError()
                    await write_register(address, value)
                    written.append(address)
                    if address == cancel_address:
                        raise asyncio.CancelledError()

                with (
                    patch.object(unit, "write_register", new=cancel_at_register),
                    pytest.raises(asyncio.CancelledError),
                ):
                    await coordinator.async_set_airflow("unit_1", 80, 80)

                assert not coordinator._gateway_lock.locked()
                assert coordinator.effective_levels("unit_1") == (None, None)
                confirmation = coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"]
                assert confirmation.expected_value == (80, 80)
                assert confirmation.status == "unconfirmed"
                with pytest.raises(HomeAssistantError):
                    await coordinator.async_set_direction_level("unit_1", Direction.EXTRACT, 40)
                assert (REGISTER_APPLY in written) is (
                    cancel_address == REGISTER_APPLY and after_write
                )

    async def test_cancelled_applied_write_requires_a_fresh_readback(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass, options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0})

        with self._patch_link() as links:
            async with self._setup_entry(hass, entry) as coordinator:
                unit = links[0].for_unit(2)
                writes: list[WriteEvent] = []

                def apply_write(event: WriteEvent) -> None:
                    writes.append(event)
                    if event.address == REGISTER_APPLY:
                        current = next(
                            int(write.values[0])
                            for write in reversed(writes)
                            if write.address == REGISTER_CURRENT_LEVEL
                        )
                        unit.holding[REGISTER_MODE_STATUS] = [MODE_MANUAL, current, 0]
                        unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [current // 2, current // 2]

                unit.on_write(apply_write)
                await coordinator.async_set_airflow("unit_1", 60, 60)
                assert coordinator.effective_levels("unit_1") == (60, 60)
                write_register = unit.write_register

                async def cancel_after_apply(address: int, value: int) -> None:
                    await write_register(address, value)
                    if address == REGISTER_APPLY:
                        raise asyncio.CancelledError()

                with (
                    patch.object(unit, "write_register", new=cancel_after_apply),
                    pytest.raises(asyncio.CancelledError),
                ):
                    await coordinator.async_set_airflow("unit_1", 80, 80)

                assert not coordinator._gateway_lock.locked()
                confirmation = coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"]
                assert confirmation.expected_value == (80, 80)
                assert confirmation.status == "unconfirmed"
                assert coordinator.effective_levels("unit_1") == (None, None)
                assert coordinator.data_health_stale("unit_1") is True
                with pytest.raises(HomeAssistantError):
                    await coordinator.async_set_direction_level("unit_1", Direction.EXTRACT, 40)

                await self._poll_job(hass, coordinator, "flow")
                assert coordinator.effective_levels("unit_1") == (80, 80)
                assert self._write_status(coordinator, "airflow_levels") == "confirmed"

    @pytest.mark.usefixtures("skip_settle_delays")
    @pytest.mark.parametrize("kind", ["number", "select", "switch"])
    @pytest.mark.parametrize("write_fails", [False, True], ids=("confirmed", "rejected"))
    async def test_other_services_use_the_shared_link(
        self,
        hass: HomeAssistant,
        kind: str,
        write_fails: bool,
    ) -> None:
        room = {**_ROOM, "profile": "ii_f"}
        entry = _entry(hass, rooms=[room], options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0})

        with self._patch_link() as links:
            async with self._setup_entry(hass, entry) as initial_coordinator:
                active_coordinator = initial_coordinator
                if kind == "number":
                    ent_id = self._room_entity_id(
                        hass, entry, Platform.NUMBER, "humidity_starting_point"
                    )
                    er.async_get(hass).async_update_entity(ent_id, disabled_by=None)
                    assert await hass.config_entries.async_reload(entry.entry_id)
                    await hass.async_block_till_done(wait_background_tasks=True)
                    active_coordinator = entry.runtime_data.coordinator
                unit = links[-1].for_unit(2)
                unit.holding[REGISTER_HUMIDITY_STARTING_POINT] = [55, 20, 90]
                await self._poll_job(hass, active_coordinator, "control_settings")

                writes: list[WriteEvent] = []

                def _apply_write(event: WriteEvent) -> None:
                    writes.append(event)
                    if event.address == REGISTER_APPLY:
                        value = (
                            PRESET_MODE_CODE_HIGH
                            if kind == "select"
                            else PRESET_MODE_CODE_INTENSIVE
                        )
                        unit.holding[REGISTER_MODE_STATUS] = [MODE_MANUAL, value, 0]

                unit.on_write(_apply_write)
                failed_register = (
                    REGISTER_HUMIDITY_STARTING_POINT if kind == "number" else REGISTER_PRESET_MODE
                )
                if write_fails:
                    unit.fail_write(failed_register, IllegalDataValueError())

                platform_specs: dict[str, tuple[Platform, str, str, dict[str, object]]] = {
                    "number": (
                        Platform.NUMBER,
                        "humidity_starting_point",
                        "set_value",
                        {"value": 65},
                    ),
                    "select": (Platform.SELECT, "preset_mode", "select_option", {"option": "high"}),
                    "switch": (Platform.SWITCH, "intensive", "turn_on", {}),
                }
                platform, key, service, service_data = platform_specs[kind]
                entity_id = self._room_entity_id(hass, entry, platform, key)
                initial = hass.states.get(entity_id)
                assert initial is not None

                async def _call_service() -> None:
                    await hass.services.async_call(
                        platform.value,
                        service,
                        {"entity_id": entity_id, **service_data},
                        blocking=True,
                    )

                if write_fails:
                    with pytest.raises(HomeAssistantError):
                        await _call_service()
                else:
                    await _call_service()
                await hass.async_block_till_done()

                state = hass.states.get(entity_id)
                assert state is not None
                if write_fails:
                    assert writes == []
                    assert state.state == initial.state
                elif kind == "number":
                    assert [(event.address, event.values[0]) for event in writes] == [
                        (REGISTER_HUMIDITY_STARTING_POINT, 65)
                    ]
                    assert float(state.state) == 65.0
                    assert (
                        self._write_status(
                            active_coordinator, "control_setting:humidity_starting_point"
                        )
                        == "confirmed"
                    )
                else:
                    assert writes[-1].address == REGISTER_APPLY
                    assert state.state == ("high" if kind == "select" else "on")
                    key = "preset_mode" if kind == "select" else "intensive"
                    assert self._write_status(active_coordinator, key) == "confirmed"

    @pytest.mark.usefixtures("skip_settle_delays")
    async def test_invalid_control_range_is_rejected_before_writing(
        self, hass: HomeAssistant
    ) -> None:
        room = {**_ROOM, "profile": "ii_f"}
        entry = _entry(hass, rooms=[room], options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0})

        with self._patch_link() as links:
            async with self._setup_entry(hass, entry):
                entity_id = self._room_entity_id(hass, entry, Platform.NUMBER, "humidity_min_level")
                er.async_get(hass).async_update_entity(entity_id, disabled_by=None)
                assert await hass.config_entries.async_reload(entry.entry_id)
                await hass.async_block_till_done(wait_background_tasks=True)
                active_coordinator = entry.runtime_data.coordinator
                unit = links[-1].for_unit(2)
                unit.holding[REGISTER_HUMIDITY_STARTING_POINT] = [55, 20, 60]
                await self._poll_job(hass, active_coordinator, "control_settings")
                writes: list[WriteEvent] = []
                unit.on_write(writes.append)

                with pytest.raises(HomeAssistantError):
                    await hass.services.async_call(
                        "number", "set_value", {"entity_id": entity_id, "value": 80}, blocking=True
                    )

                assert writes == []
                assert unit.holding[REGISTER_HUMIDITY_STARTING_POINT] == [55, 20, 60]

    async def test_unload_releases_the_link(self, hass: HomeAssistant) -> None:
        entry = _entry(hass)

        with self._patch_link() as links:
            async with self._setup_entry(hass, entry):
                (link,) = links
                assert link.for_unit(2).read_events
                assert link.for_unit(2).required_timeout == FIXED_TIMEOUT

                assert await hass.config_entries.async_unload(entry.entry_id)
                await hass.async_block_till_done()

        with pytest.raises(ClientClosedError):
            await link.for_unit(1).read_holding_registers(43901, 1)

    async def test_unload_stops_a_startup_read_waiting_for_a_rate_slot(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        waiting = asyncio.Event()
        resume = asyncio.Event()

        async def _sleep(seconds: float) -> None:
            waiting.set()
            await resume.wait()

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _sleep
        )
        entry = _entry(hass, options={CONF_MAX_REQUESTS_PER_SECOND: 0.05})

        with self._patch_link() as links:
            try:
                async with self._setup_entry(hass, entry, wait_background_tasks=False):
                    await asyncio.wait_for(waiting.wait(), timeout=5)
                    (link,) = links
                    assert not link.for_unit(2).read_events

                    assert await hass.config_entries.async_unload(entry.entry_id)
                    resume.set()
                    await hass.async_block_till_done(wait_background_tasks=True)

                    assert not link.for_unit(2).read_events
                    with pytest.raises(ClientClosedError):
                        await link.for_unit(1).read_holding_registers(43901, 1)
            finally:
                resume.set()

    @pytest.mark.parametrize("shutdown_fails", [False, True])
    async def test_unload_during_blocked_read_does_not_send_a_queued_write(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, shutdown_fails: bool
    ) -> None:
        entry = _entry(hass, options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0})
        blocked = asyncio.Event()
        resume = asyncio.Event()
        service_started = asyncio.Event()

        with self._patch_link() as links:
            try:
                assert await hass.config_entries.async_setup(entry.entry_id)
                await hass.async_block_till_done(wait_background_tasks=True)
                coordinator = entry.runtime_data.coordinator
                unit = links[0].for_unit(2)
                original_read = unit.read_holding_registers
                writes: list[WriteEvent] = []
                unit.on_write(writes.append)

                async def _blocked_read(address: int, count: int) -> list[int]:
                    blocked.set()
                    await resume.wait()
                    return await original_read(address, count)

                monkeypatch.setattr(unit, "read_holding_registers", _blocked_read)
                self._schedule_job(coordinator, "flow")
                read_task = asyncio.create_task(coordinator.async_refresh())
                write_task: asyncio.Task[None] | None = None
                try:
                    try:
                        await asyncio.wait_for(blocked.wait(), timeout=5)
                        assert coordinator._gateway_lock.locked()
                        supply_id = self._room_entity_id(hass, entry, Platform.FAN, "supply_level")
                        set_direction = coordinator.async_set_direction_level

                        async def _queued_write(
                            room_key: str, direction: Direction, level: int
                        ) -> None:
                            service_started.set()
                            await set_direction(room_key, direction, level)

                        monkeypatch.setattr(coordinator, "async_set_direction_level", _queued_write)

                        async def _set_supply() -> None:
                            await hass.services.async_call(
                                "fan",
                                "set_percentage",
                                {"entity_id": supply_id, "percentage": 60},
                                blocking=True,
                            )

                        write_task = asyncio.create_task(_set_supply())
                        await asyncio.wait_for(service_started.wait(), timeout=5)
                        assert not write_task.done()
                        assert writes == []
                        if shutdown_fails:
                            cumulative = coordinator.cumulative_diagnostics
                            assert cumulative is not None
                            with (
                                patch.object(
                                    hass.config_entries,
                                    "async_unload_platforms",
                                    autospec=True,
                                    return_value=True,
                                ),
                                patch.object(
                                    cumulative,
                                    "async_flush",
                                    autospec=True,
                                    side_effect=RuntimeError("shutdown failed"),
                                ),
                                pytest.raises(RuntimeError, match="shutdown failed"),
                            ):
                                await asyncio.wait_for(async_unload_entry(hass, entry), timeout=5)
                        else:
                            assert await asyncio.wait_for(
                                hass.config_entries.async_unload(entry.entry_id), timeout=5
                            )
                    finally:
                        resume.set()
                    await read_task
                    with pytest.raises(HomeAssistantError):
                        await write_task
                finally:
                    for task in (read_task, write_task):
                        if task is not None and not task.done():
                            task.cancel()
                            with suppress(BaseException):
                                await task

                assert writes == []
                assert not coordinator._gateway_lock.locked()

                if shutdown_fails:
                    assert await hass.config_entries.async_unload(entry.entry_id)
                async with self._setup_entry(hass, entry):
                    assert len(links) == 2
                    assert links[1].for_unit(2).read_events
            finally:
                resume.set()
                if entry.state is ConfigEntryState.LOADED:
                    await hass.config_entries.async_unload(entry.entry_id)

    async def test_diagnostics_survive_unload_reload_and_are_removed_with_entry(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass, options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0})

        with self._patch_link() as links:
            try:
                async with self._setup_entry(hass, entry) as coordinator:
                    unit = links[0].for_unit(2)
                    unit.fail_read(41020, IllegalDataValueError())
                    await self._poll_job(hass, coordinator, "flow")
                    cumulative = coordinator.cumulative_diagnostics
                    assert cumulative is not None
                    attempts = cumulative.request_attempts
                    failures = cumulative.request_failures
                    failed_groups = cumulative.failed_read_groups
                    period = cumulative.period_started_at
                    assert attempts > 0 and failures > 0 and failed_groups > 0

                restored = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
                assert restored.request_attempts == attempts
                assert restored.request_failures == failures
                assert restored.failed_read_groups == failed_groups
                assert restored.period_started_at == period

                async with self._setup_entry(hass, entry) as reloaded_coordinator:
                    reloaded = reloaded_coordinator.cumulative_diagnostics
                    assert reloaded is not None
                    assert reloaded.request_attempts > attempts
                    assert reloaded.request_failures == failures
                    assert reloaded.failed_read_groups == failed_groups
                    assert reloaded.period_started_at == period
                    assert await hass.config_entries.async_remove(entry.entry_id)
            finally:
                if entry.state is ConfigEntryState.LOADED:
                    await hass.config_entries.async_unload(entry.entry_id)

        removed = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
        assert removed.request_attempts == 0
        assert removed.request_failures == 0
        assert removed.failed_read_groups == 0

    async def test_a_silent_gateway_retries_setup_and_releases_the_link(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass)

        with self._patch_link(gateway_silent=True) as links:
            await hass.config_entries.async_setup(entry.entry_id)
            await hass.async_block_till_done()

        assert entry.state is ConfigEntryState.SETUP_RETRY
        with pytest.raises(ClientClosedError):
            await links[0].for_unit(1).read_holding_registers(43901, 1)

    async def test_remove_entry_cleans_favorites_store_and_pending_name_resets(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass)
        store = await CrossVentFavoritesStore.async_create(hass, entry.entry_id)
        await store.async_save_favorite(
            name="Flush", supply_rooms=["r1"], extract_rooms=["r2"], flow=50
        )
        hass.data[PENDING_DEVICE_NAME_RESET_KEY] = {
            (entry.entry_id, "r1"),
            ("other-entry", "r1"),
        }

        await async_remove_entry(hass, entry)

        reloaded = await CrossVentFavoritesStore.async_create(hass, entry.entry_id)
        assert reloaded.favorites() == ()
        assert hass.data[PENDING_DEVICE_NAME_RESET_KEY] == {("other-entry", "r1")}
