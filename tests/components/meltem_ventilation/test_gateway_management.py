"""Tests for empty gateway support, offline pairing, soft-reboot, time sync, and diagnostics."""

from __future__ import annotations

import asyncio
import time
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant import config_entries
from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import Context, HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError, Unauthorized
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import issue_registry as ir
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from modbus_connection import (
    AcknowledgeError,
    IllegalDataAddressError,
    IllegalDataValueError,
    ModbusProtocolError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import (
    _async_initial_refresh_and_gateway_mac,
    _async_register_gateway_device,
    _async_sync_devices,
)
from custom_components.meltem_ventilation import coordinator as coord_module
from custom_components.meltem_ventilation.const import (
    CONF_PORT,
    CONF_ROOM_ORDER,
    DOMAIN,
    EMPTY_GATEWAY_LIVENESS_SECONDS,
    GATEWAY_CLOCK_REFRESH_SECONDS,
    GATEWAY_CLOCK_RETRY_SECONDS,
    PRODUCT_ID_GATEWAY_BRDG,
    PRODUCT_ID_M_WRG_II,
    PRODUCT_ID_M_WRG_S,
    REGISTER_GATEWAY_DST_TYPE,
    REGISTER_GATEWAY_LOCAL_CLOCK,
    REGISTER_GATEWAY_TZ_OFFSET,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    SUBENTRY_TYPE_UNIT,
    TAG_ID_AVAILABLE_SENSORS,
)
from custom_components.meltem_ventilation.coordinator import (
    PENDING_DEVICE_NAME_RESET_KEY,
    GatewayMaintenanceState,
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.coordinator.device_config import (
    DEVICE_CONFIG_TRICKLE_GAP_SECONDS,
)
from custom_components.meltem_ventilation.device_config_store import DeviceConfigStore
from custom_components.meltem_ventilation.device_settings import device_settings_for_profile
from custom_components.meltem_ventilation.diagnostics import async_get_config_entry_diagnostics
from custom_components.meltem_ventilation.filter_maintenance import FilterMaintenanceStore
from custom_components.meltem_ventilation.flow_helpers import profile_selector_for_series
from custom_components.meltem_ventilation.gateway_pairing import (
    PairingCompletionInfo,
    PairingSnapshot,
    PairingStateError,
)
from custom_components.meltem_ventilation.identifiers import gateway_identifier, room_identifier
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemSettingBusyError,
    MeltemUnsupportedSettingError,
)
from custom_components.meltem_ventilation.models import (
    GatewayClockStatus,
    GatewayIdentityInfo,
    MeltemRuntimeData,
    RoomConfig,
    RoomState,
    UnitProbeResult,
)
from custom_components.meltem_ventilation.new_units import new_units_issue_id
from custom_components.meltem_ventilation.polling import PollScheduler
from custom_components.meltem_ventilation.sensor import (
    GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
    MeltemGatewayAggregateSensor,
)
from custom_components.meltem_ventilation.services import (
    ATTR_ENTRY_ID,
    SERVICE_REBOOT_GATEWAY,
    SERVICE_SYNC_GATEWAY_TIME_SETTINGS,
)
from custom_components.meltem_ventilation.subentry_flow import MeltemUnitSubentryFlow
from custom_components.meltem_ventilation.units import unit_subentries
from custom_components.meltem_ventilation.ventilation_concept import (
    CONF_ROOM_VOLUMES,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
)

from ._coordinator_test_helpers import build_coordinator, set_jobs_due
from .common import (
    TEST_PORT,
    FakeCoordinatorClient,
    allow_next_read,
    patch_meltem_client,
    run_tick,
    setup_meltem_entry,
    skip_startup,
    with_fresh_read_groups,
)

_FLOW_PATCHES = "custom_components.meltem_ventilation.config_flow"


def _make_loaded_entry(
    hass: HomeAssistant,
    rooms: list[RoomConfig],
    *,
    allow_optional_reads: bool = True,
    options: dict[str, object] | None = None,
    with_stores: bool = False,
) -> tuple[MockConfigEntry, MeltemDataUpdateCoordinator, FakeCoordinatorClient]:
    subentries = [
        {
            "data": {
                "key": room.key,
                "slave": room.slave,
                "profile": room.profile,
                "name_is_device_name": True,
            },
            "subentry_type": SUBENTRY_TYPE_UNIT,
            "title": room.name,
            "unique_id": str(room.slave),
        }
        for room in rooms
    ]
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem Gateway M-WRG-GW",
        data={CONF_PORT: TEST_PORT},
        options=options or {},
        subentries_data=subentries,
        version=2,
        source="user",
    )
    entry.add_to_hass(hass)
    entry.mock_state(hass, ConfigEntryState.LOADED)
    client = FakeCoordinatorClient(allow_writes=True, allow_optional_reads=allow_optional_reads)
    store = DeviceConfigStore.in_memory() if with_stores else None
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=rooms,
        max_requests_per_second=4.0,
        device_config_store=store,
    )
    entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)
    return entry, coordinator, client


class TestEmptyGatewaySupport:
    async def test_config_flow_ghost_nodes_filtered_to_empty_gateway_and_duplicate_aborts(
        self, hass: HomeAssistant
    ) -> None:
        ghost_only = ([2], {2: UnitProbeResult("plain", "ID 2", is_ghost_node=True)})
        with (
            patch(f"{_FLOW_PATCHES}.async_discover_units", AsyncMock(return_value=ghost_only)),
            patch(f"{_FLOW_PATCHES}.async_resolve_port", AsyncMock(return_value=TEST_PORT)),
            patch(
                f"{_FLOW_PATCHES}.async_serial_port_options", AsyncMock(return_value=[TEST_PORT])
            ),
        ):
            result = await hass.config_entries.flow.async_init(
                DOMAIN, context={"source": config_entries.SOURCE_USER}
            )
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"], {"connection_type": "serial", CONF_PORT: TEST_PORT}
            )
            assert result.get("type") == FlowResultType.FORM
            assert result.get("step_id") == "empty_gateway"

            # Add conflicting entry before confirming empty_gateway to verify duplicate guard.
            existing = MockConfigEntry(
                domain=DOMAIN, data={CONF_PORT: TEST_PORT}, unique_id=TEST_PORT, version=2
            )
            existing.add_to_hass(hass)
            aborted = await hass.config_entries.flow.async_configure(result["flow_id"], {})
            assert aborted.get("type") == FlowResultType.ABORT
            assert aborted.get("reason") == "already_configured"

    async def test_options_flow_empty_gateway_rescan_and_room_physics_aborts(
        self, hass: HomeAssistant
    ) -> None:
        entry, coordinator, client = _make_loaded_entry(hass, [])
        try:
            with patch.object(client, "discover_gateway_units", AsyncMock(return_value=[])):
                flow = await hass.config_entries.options.async_init(entry.entry_id)
                assert flow.get("type") == FlowResultType.MENU

                # Rescan with 0 live units and 0 configured rooms aborts with no_units_on_gateway.
                rescan = await hass.config_entries.options.async_configure(
                    flow["flow_id"], {"next_step_id": "rescan_units"}
                )
                rescan = await hass.config_entries.options.async_configure(rescan["flow_id"], {})
                assert rescan.get("type") == FlowResultType.ABORT
                assert rescan.get("reason") == "no_units_on_gateway"

                # room_physics with 0 configured units aborts with no_units_configured.
                flow2 = await hass.config_entries.options.async_init(entry.entry_id)
                bp = await hass.config_entries.options.async_configure(
                    flow2["flow_id"], {"next_step_id": "building_physics"}
                )
                rp = await hass.config_entries.options.async_configure(
                    bp["flow_id"], {"next_step_id": "room_physics"}
                )
                assert rp.get("type") == FlowResultType.ABORT
                assert rp.get("reason") == "no_units_configured"
        finally:
            await coordinator.async_shutdown()

    async def test_options_flow_rescan_ghost_only_transitions_to_confirm_remove(
        self, hass: HomeAssistant
    ) -> None:
        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        entry, coordinator, client = _make_loaded_entry(hass, [room])
        try:
            with (
                patch.object(client, "discover_gateway_units", AsyncMock(return_value=[2])),
                patch.object(
                    client,
                    "probe_slave_details",
                    AsyncMock(return_value=UnitProbeResult("plain", "ghost", is_ghost_node=True)),
                ),
            ):
                flow = await hass.config_entries.options.async_init(entry.entry_id)
                rescan = await hass.config_entries.options.async_configure(
                    flow["flow_id"], {"next_step_id": "rescan_units"}
                )
                confirm = await hass.config_entries.options.async_configure(rescan["flow_id"], {})
                assert confirm.get("type") == FlowResultType.FORM
                assert confirm.get("step_id") == "confirm_remove"
                done = await hass.config_entries.options.async_configure(
                    confirm["flow_id"], {"action": "remove"}
                )
                assert done.get("type") == FlowResultType.CREATE_ENTRY
                assert unit_subentries(entry) == []
        finally:
            await coordinator.async_shutdown()

    async def test_empty_gateway_liveness_heartbeat_and_recovery(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        clock = SimpleNamespace(now=100.0)
        monkeypatch.setattr(coord_module.time, "monotonic", lambda: clock.now)
        coordinator, client = build_coordinator(hass, rooms_list=[], allow_optional_reads=True)
        try:
            coordinator.set_optional_gateway_read_enabled("connected_devices", "test", True)
            client.node_count = 0

            # First tick runs 43901 liveness read and schedules next wake in 20.0 s.
            await run_tick(coordinator)
            assert client.node_count_calls == 1
            assert coordinator.optional_gateway_value("connected_devices") == 0
            assert coordinator.next_poll_delay == pytest.approx(EMPTY_GATEWAY_LIVENESS_SECONDS)

            # Tick 10 s later does not re-read yet; schedules remaining 10.0 s.
            clock.now += 10.0
            await run_tick(coordinator)
            assert client.node_count_calls == 1
            assert coordinator.next_poll_delay == pytest.approx(10.0)

            # Failure records transport failure and advances backoff after 3 errors.
            client.node_count_error = MeltemConnectionError("lost")
            for _ in range(3):
                clock.now += EMPTY_GATEWAY_LIVENESS_SECONDS
                await run_tick(coordinator)
            assert coordinator.backoff_seconds is not None
            assert isinstance(coordinator.last_job_error, MeltemConnectionError)

            # Recovery clears backoff on the next liveness tick.
            client.node_count_error = None
            clock.now += 5.0
            await run_tick(coordinator)
            assert coordinator.backoff_seconds is None
            assert coordinator.last_job_error is None
        finally:
            await coordinator.async_shutdown()

    def test_gateway_aggregate_sensor_recovers_with_zero_rooms(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_coordinator(hass, rooms_list=[], allow_optional_reads=True)
        desc = GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS[0]
        sensor = MeltemGatewayAggregateSensor(coordinator, coordinator.entry_id, desc)
        assert isinstance(sensor, SensorEntity)
        coordinator.last_update_success = False
        assert sensor._has_relevant_room_update() is True
        coordinator.last_update_success = True
        assert sensor._has_relevant_room_update() is True


class TestSubentryPairingFlow:
    async def test_menu_stays_accessible_with_15_units_and_filters_ghosts(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key=f"slave_{s}", name=f"Unit {s}", profile="ii_plain", slave=s)
            for s in range(2, 16)
        ]
        entry, coordinator, client = _make_loaded_entry(hass, rooms)
        try:
            # 15 units on gateway (slaves 2..16), slave 16 unadopted -> menu MUST NOT abort!
            with (
                patch.object(
                    client, "discover_gateway_units", AsyncMock(return_value=list(range(2, 17)))
                ),
                patch.object(
                    client,
                    "probe_slave_details",
                    AsyncMock(return_value=UnitProbeResult("plain", "ghost", is_ghost_node=True)),
                ),
            ):
                menu = await hass.config_entries.subentries.async_init(
                    (entry.entry_id, SUBENTRY_TYPE_UNIT),
                    context={"source": config_entries.SOURCE_USER},
                )
                assert menu.get("type") == FlowResultType.MENU
                assert menu.get("step_id") == "user"
                assert menu.get("menu_options") == ["pair_new_unit", "add_existing_unit"]

                # Selecting pair_new_unit aborts no_free_slots when all 15 slots occupied.
                pair = await hass.config_entries.subentries.async_configure(
                    menu["flow_id"], {"next_step_id": "pair_new_unit"}
                )
                assert pair.get("type") == FlowResultType.ABORT
                assert pair.get("reason") == "no_free_slots"

                # Selecting add_existing_unit filters out ghost slave 16 -> no_new_units.
                menu2 = await hass.config_entries.subentries.async_init(
                    (entry.entry_id, SUBENTRY_TYPE_UNIT),
                    context={"source": config_entries.SOURCE_USER},
                )
                existing = await hass.config_entries.subentries.async_configure(
                    menu2["flow_id"], {"next_step_id": "add_existing_unit"}
                )
                assert existing.get("type") == FlowResultType.ABORT
                assert existing.get("reason") == "no_new_units"
        finally:
            await coordinator.async_shutdown()

    async def test_pair_new_unit_happy_path_show_progress_and_finish(
        self, hass: HomeAssistant
    ) -> None:
        entry, coordinator, client = _make_loaded_entry(hass, [])
        gate = asyncio.Event()
        try:
            orig_read_status = client.async_read_gateway_binding_status

            async def _slow_status() -> int:
                await gate.wait()
                return await orig_read_status()

            client.unit_received_product_ids[2] = PRODUCT_ID_M_WRG_II
            client.unit_software_versions[2] = 2584
            client.unit_app_setup_codes[2] = "R123456"

            with (
                patch.object(client, "discover_gateway_units", AsyncMock(return_value=[])),
                patch.object(client, "async_read_gateway_binding_status", side_effect=_slow_status),
            ):
                menu = await hass.config_entries.subentries.async_init(
                    (entry.entry_id, SUBENTRY_TYPE_UNIT),
                    context={"source": config_entries.SOURCE_USER},
                )
                step = await hass.config_entries.subentries.async_configure(
                    menu["flow_id"], {"next_step_id": "pair_new_unit"}
                )
                assert step.get("type") == FlowResultType.FORM
                assert step.get("step_id") == "pair_new_unit"

                # Invalid code validation never echoes raw input.
                bad = await hass.config_entries.subentries.async_configure(
                    step["flow_id"],
                    {
                        "pairing_code": "BRDG-02EM23?P123456",
                        "series": "auto",
                        "target_slave": "auto",
                    },
                )
                assert bad.get("type") == FlowResultType.FORM
                assert bad.get("errors") == {"pairing_code": "gateway_code_scanned"}

                # Valid P2P code launches SHOW_PROGRESS.
                progress = await hass.config_entries.subentries.async_configure(
                    step["flow_id"],
                    {"pairing_code": "R123456", "series": "m_wrg_ii", "target_slave": "2"},
                )
                assert progress.get("type") == FlowResultType.SHOW_PROGRESS
                assert progress.get("step_id") == "pair_progress"
                assert progress.get("progress_action") == "binding_unit"

                # Let pairing complete; HA re-enters pair_progress -> SHOW_PROGRESS_DONE -> pair_finish.
                gate.set()
                await coordinator.pairing.async_wait_finished()
                await hass.async_block_till_done()

                finish = await hass.config_entries.subentries.async_configure(progress["flow_id"])
                assert finish.get("type") == FlowResultType.FORM
                assert finish.get("step_id") == "pair_finish"

                created = await hass.config_entries.subentries.async_configure(
                    finish["flow_id"], {"name": "Living Room", "profile": "ii_fc"}
                )
                assert created.get("type") == FlowResultType.CREATE_ENTRY
                subs = unit_subentries(entry)
                assert len(subs) == 1
                assert subs[0].title == "Living Room"
                assert subs[0].data["profile"] == "ii_fc"
                assert subs[0].data["app_setup_code"] == "R123456"
                assert coordinator.pairing.snapshot.status == "idle"
        finally:
            gate.set()
            await coordinator.async_shutdown()

    async def test_pair_new_unit_modal_close_cancels_owned_session(
        self, hass: HomeAssistant
    ) -> None:
        entry, coordinator, client = _make_loaded_entry(hass, [])
        gate = asyncio.Event()
        try:

            async def _blocked_status() -> int:
                await gate.wait()
                return 1

            with (
                patch.object(client, "discover_gateway_units", AsyncMock(return_value=[])),
                patch.object(
                    client, "async_read_gateway_binding_status", side_effect=_blocked_status
                ),
            ):
                menu = await hass.config_entries.subentries.async_init(
                    (entry.entry_id, SUBENTRY_TYPE_UNIT),
                    context={"source": config_entries.SOURCE_USER},
                )
                step = await hass.config_entries.subentries.async_configure(
                    menu["flow_id"], {"next_step_id": "pair_new_unit"}
                )
                progress = await hass.config_entries.subentries.async_configure(
                    step["flow_id"], {"series": "auto", "target_slave": "auto"}
                )
                assert progress.get("type") == FlowResultType.SHOW_PROGRESS
                assert coordinator.pairing.is_running is True
                assert coordinator.pairing.owner_flow_id == progress["flow_id"]

                # Closing the HA modal aborts the flow and triggers async_remove().
                hass.config_entries.subentries.async_abort(progress["flow_id"])
                await coordinator.pairing.async_wait_finished()
                await hass.async_block_till_done()

                assert coordinator.pairing.snapshot.status == "cancelled"
                assert client.abort_binding_calls >= 1
        finally:
            gate.set()
            await coordinator.async_shutdown()

    @pytest.mark.parametrize(
        ("error_code", "expected_type", "expected_key"),
        [
            ("power_cycle_retry_s", FlowResultType.FORM, "power_cycle_retry_s"),
            ("no_answer", FlowResultType.FORM, "no_answer"),
            ("invalid_serial", FlowResultType.FORM, "invalid_serial"),
            ("connection_lost", FlowResultType.FORM, "cannot_connect"),
            ("verification_timeout", FlowResultType.FORM, "pairing_failed"),
            ("node_list_full", FlowResultType.ABORT, "no_free_slots"),
            ("cancelled", FlowResultType.ABORT, "pairing_cancelled"),
        ],
    )
    async def test_pair_failed_maps_error_codes_and_retries_m_wrg_s(
        self,
        hass: HomeAssistant,
        error_code: str,
        expected_type: FlowResultType,
        expected_key: str,
    ) -> None:
        entry, coordinator, client = _make_loaded_entry(hass, [])
        try:
            with patch.object(client, "discover_gateway_units", AsyncMock(return_value=[])):
                menu = await hass.config_entries.subentries.async_init(
                    (entry.entry_id, SUBENTRY_TYPE_UNIT),
                    context={"source": config_entries.SOURCE_USER},
                )
                step = await hass.config_entries.subentries.async_configure(
                    menu["flow_id"], {"next_step_id": "pair_new_unit"}
                )
                coordinator.pairing._snapshot = (
                    PairingSnapshot(status="cancelled")
                    if error_code == "cancelled"
                    else PairingSnapshot(status="failed", error_code=error_code)
                )

                async def _noop_start(**_kwargs: object) -> PairingSnapshot:
                    return coordinator.pairing.snapshot

                with patch.object(coordinator, "async_start_unit_pairing", side_effect=_noop_start):
                    # When async_wait_finished resolves immediately, HA advances SHOW_PROGRESS_DONE -> pair_failed.
                    result = await hass.config_entries.subentries.async_configure(
                        step["flow_id"], {"series": "auto", "target_slave": "auto"}
                    )
                    assert result.get("type") == expected_type
                    if expected_type is FlowResultType.ABORT:
                        assert result.get("reason") == expected_key
                    else:
                        assert result.get("step_id") == "pair_failed"
                        assert result.get("errors") == {"base": expected_key}
                        if error_code == "power_cycle_retry_s":
                            retry = await hass.config_entries.subentries.async_configure(
                                result["flow_id"], {}
                            )
                            assert retry.get("step_id") == "pair_new_unit"
                            schema = retry.get("data_schema")
                            assert schema is not None
                            assert schema({})["series"] == "m_wrg_s"
        finally:
            await coordinator.async_shutdown()

    async def test_pair_new_unit_aborts_during_running_self_test_or_pairing(
        self, hass: HomeAssistant
    ) -> None:
        entry, coordinator, _ = _make_loaded_entry(hass, [])
        try:
            coordinator.self_test._running = True
            menu = await hass.config_entries.subentries.async_init(
                (entry.entry_id, SUBENTRY_TYPE_UNIT),
                context={"source": config_entries.SOURCE_USER},
            )
            res = await hass.config_entries.subentries.async_configure(
                menu["flow_id"], {"next_step_id": "pair_new_unit"}
            )
            assert res.get("type") == FlowResultType.ABORT
            assert res.get("reason") == "self_test_already_running"

            coordinator.self_test._running = False
            coordinator.pairing._snapshot = PairingSnapshot(status="running", slave=2)
            menu2 = await hass.config_entries.subentries.async_init(
                (entry.entry_id, SUBENTRY_TYPE_UNIT),
                context={"source": config_entries.SOURCE_USER},
            )
            res2 = await hass.config_entries.subentries.async_configure(
                menu2["flow_id"], {"next_step_id": "pair_new_unit"}
            )
            assert res2.get("type") == FlowResultType.ABORT
            assert res2.get("reason") == "pairing_already_running"
        finally:
            coordinator.pairing._snapshot = PairingSnapshot()
            await coordinator.async_shutdown()


class TestCoordinatorGatewayManagement:
    async def test_mutual_exclusion_and_pauses_during_active_pairing(
        self, hass: HomeAssistant
    ) -> None:
        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        entry, coordinator, client = _make_loaded_entry(hass, [room], with_stores=True)
        try:
            coordinator.data = {
                room.key: with_fresh_read_groups(
                    RoomState(supply_air_flow=30, extract_air_flow=30), "flow", "status"
                )
            }
            skip_startup(coordinator)
            coordinator.pairing._snapshot = PairingSnapshot(status="running", slave=3)

            # Self-test refuses to start while pairing is running.
            with pytest.raises(HomeAssistantError):
                await coordinator.self_test.async_run([room.key])

            # DeviceConfigManager pauses while pairing is running.
            assert coordinator._device_config._base_gates_open(100.0) is False
            assert coordinator._device_config.next_due_seconds(50.0, tick_seconds=0.25) == 50.0

            # OnDemandReads skips unit_list and external inputs while pairing is binding.
            coordinator.set_external_input_enabled(room.key, "external_input_level", True)
            coordinator.optional_gateway_reads["unit_list"].schedule_retry(0.0)
            coordinator.optional_room_reads[(room.key, "external_input_level")].schedule_retry(0.0)
            await coordinator._async_read_optional_gateway_values_due()
            assert client.discover_calls == []
            assert client.external_input_calls == []

            # Non-flow room polls are paused while pairing is binding; flow polls still run.
            far_future = time.monotonic() + 99_999.0
            for job in coordinator.poll_jobs:
                job.next_due = 0.0 if job.key == "status" else far_future
            allow_next_read(coordinator)
            await run_tick(coordinator)
            assert client.read_calls == []

            # NewUnitIssue excludes active_or_pending_slave (slave 3).
            coordinator.update_new_unit_issue([2, 3], [2])
            assert (
                ir.async_get(hass).async_get_issue(DOMAIN, new_units_issue_id(entry.entry_id))
                is None
            )

            # Self-test running blocks async_start_unit_pairing.
            coordinator.pairing._snapshot = PairingSnapshot()
            coordinator.self_test._running = True
            with pytest.raises(HomeAssistantError):
                await coordinator.async_start_unit_pairing(mode="broadcast")
        finally:
            coordinator.self_test._running = False
            coordinator.pairing._snapshot = PairingSnapshot()
            await coordinator.async_shutdown()

    async def test_complete_pairing_clears_stale_deleted_name_by_user_and_unbind_prunes(
        self, hass: HomeAssistant
    ) -> None:
        room = RoomConfig(key="slave_2", name="Old Bath", profile="ii_plain", slave=2)
        entry, coordinator, client = _make_loaded_entry(
            hass,
            [room],
            options={
                CONF_ROOM_VOLUMES: {"slave_2": 32.0, "slave_3": 40.0},
                CONF_SURFACE_TEMPERATURE_ENTITIES: {"slave_2": "sensor.bath_wall"},
            },
        )
        filter_store = await FilterMaintenanceStore.async_create(hass, entry.entry_id)
        filter_store.observe_days("slave_2", 100)
        coordinator.filter_maintenance = filter_store
        try:
            dev_reg = dr.async_get(hass)
            (sub,) = unit_subentries(entry)
            old_dev = dev_reg.async_get_or_create(
                config_entry_id=entry.entry_id,
                config_subentry_id=sub.subentry_id,
                identifiers={room_identifier("slave_2")},
                name="Old Bath",
            )
            dev_reg.async_update_device(old_dev.id, name_by_user="Custom Old Bath")

            # Atomic unbind with remove_from_ha=True removes gateway node, prunes options/store, removes subentry.
            with patch.object(hass.config_entries, "async_schedule_reload") as mock_unbind_reload:
                await coordinator.async_unbind_unit(2, remove_from_ha=True)
            mock_unbind_reload.assert_called_once_with(entry.entry_id)
            assert client.remove_node_calls == [2]
            assert client.cleared_slaves == [2]
            assert unit_subentries(entry) == []
            assert entry.options.get(CONF_ROOM_VOLUMES) == {"slave_3": 40.0}
            assert CONF_SURFACE_TEMPERATURE_ENTITIES not in entry.options
            assert filter_store.unit_lifecycle("slave_2").last_observed_days is None

            # Simulate a stale deleted device with name_by_user in slot 2 before re-pairing.
            stale_dev = dev_reg.async_get_or_create(
                config_entry_id=entry.entry_id,
                identifiers={room_identifier("slave_2")},
                name="Stale Slot 2",
            )
            dev_reg.async_update_device(stale_dev.id, name_by_user="Stale Custom Name")
            dev_reg.async_remove_device(stale_dev.id)
            coordinator.pairing._snapshot = PairingSnapshot(
                status="awaiting_completion", slave=2, detected_series="m_wrg_s"
            )
            coordinator.pairing._pending_completion = PairingCompletionInfo(
                slave=2,
                detected_series="m_wrg_s",
                product_id=PRODUCT_ID_M_WRG_S,
                sw_version=2584,
                sw_build_date="2022-12-07",
                app_setup_code="R654321",
            )
            listener = AsyncMock()
            entry.add_update_listener(listener)
            with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
                new_sub = await coordinator.async_complete_unit_pairing(
                    name="New Office", profile="s_f"
                )
                await hass.async_block_till_done()

            assert new_sub.title == "New Office"
            assert new_sub.data["profile"] == "s_f"
            assert new_sub.data["app_setup_code"] == "R654321"
            restored = dev_reg.async_get_device_by_identifier(
                room_identifier("slave_2"), entry.entry_id
            )
            assert restored is not None
            assert restored.name_by_user is None
            # Update listener handles reload; no duplicate schedule_reload!
            mock_reload.assert_not_called()
            listener.assert_awaited()
        finally:
            await coordinator.async_shutdown()

    async def test_unbind_keep_in_ha_suppresses_polling_and_undoes_pending_pairing(
        self, hass: HomeAssistant
    ) -> None:
        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        entry, coordinator, client = _make_loaded_entry(hass, [room])
        try:
            # Undoing an awaiting_completion pairing at slave 3 calls pairing.cancel().
            coordinator.pairing._snapshot = PairingSnapshot(status="awaiting_completion", slave=3)
            coordinator.pairing._pending_completion = PairingCompletionInfo(
                slave=3,
                detected_series="m_wrg_ii",
                product_id=PRODUCT_ID_M_WRG_II,
                sw_version=2584,
                sw_build_date=None,
                app_setup_code="R000003",
            )
            await coordinator.async_unbind_unit(3)
            assert coordinator.pairing.snapshot.status == "cancelled"
            assert 3 in client.remove_node_calls

            # Unbinding configured slave 2 with remove_from_ha=False stops polling slave 2.
            assert any(job.room_key == "slave_2" for job in coordinator.poll_jobs)
            await coordinator.async_unbind_unit(2, remove_from_ha=False)
            assert coordinator.is_slave_unbound(2) is True
            assert len(unit_subentries(entry)) == 1
            assert not any(job.room_key == "slave_2" for job in coordinator.poll_jobs)

            # Invalid slave rejected.
            with pytest.raises(ServiceValidationError):
                await coordinator.async_unbind_unit(1)
        finally:
            await coordinator.async_shutdown()

    async def test_sync_gateway_time_settings_and_locked_soft_reboot(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        freezer: FrozenDateTimeFactory,
    ) -> None:
        freezer.move_to("2026-07-15T12:00:00+00:00")
        hass.config.time_zone = "Europe/Berlin"
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_WAIT_SECONDS", 0.0)
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_PROBE_INTERVAL_SECONDS", 0.0)
        monkeypatch.setattr(coord_module, "async_sleep", AsyncMock())

        entry, coordinator, client = _make_loaded_entry(hass, [])
        try:
            coordinator.set_optional_gateway_read_enabled("uptime", "test", True)
            coordinator.set_optional_gateway_read_enabled("utc_clock", "test", True)

            # Summer Europe/Berlin writes dst_type=4 and winter standard offset +60 (no double-offset!).
            status = await coordinator.async_sync_gateway_time_settings()
            assert client.gateway_time_settings_writes == [(4, 60)]
            assert status.dst_type == 4
            assert status.tz_offset_minutes == 60
            assert coordinator.gateway_clock_status == status

            # Soft-reboot tolerates USB reset disconnect error, disconnects immediately, retries readiness, clears backoffs.
            client.soft_reboot_error = MeltemConnectionError("usb cdc reset")
            uptime_attempts = 0

            async def _flaky_uptime() -> int:
                nonlocal uptime_attempts
                uptime_attempts += 1
                if uptime_attempts < 3:
                    raise MeltemConnectionError("re-enumerating")
                return 2

            with patch.object(client, "async_read_gateway_uptime", side_effect=_flaky_uptime):
                await coordinator.async_soft_reboot_gateway()

            assert client.soft_reboot_calls == 1
            assert client.disconnect_calls == 3  # 1 immediate + 2 between failed readiness attempts
            assert client.clear_after_reboot_calls == 1
            assert coordinator.optional_gateway_value("uptime") == 2

            # Exhausting all readiness probes raises gateway_reboot_timeout.
            client.soft_reboot_error = None
            with (
                patch.object(
                    client,
                    "async_read_gateway_uptime",
                    AsyncMock(side_effect=MeltemConnectionError("dead")),
                ),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_soft_reboot_gateway()
        finally:
            await coordinator.async_shutdown()

    async def test_tier2_cached_tag33_and_build_date_and_zero_ms_diagnostics(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        clock = SimpleNamespace(now=1000.0)
        monkeypatch.setattr(coord_module.time, "monotonic", lambda: clock.now)

        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        now_iso = dt_util.utcnow().isoformat()
        preseeded = {
            "rooms": {
                "slave_2": {
                    "tags": {
                        spec.key: spec.default for spec in device_settings_for_profile("ii_plain")
                    },
                    "tags_synced_at": {
                        spec.key: now_iso for spec in device_settings_for_profile("ii_plain")
                    },
                    "schedule": [],
                    "schedule_synced_at": now_iso,
                }
            }
        }
        entry, coordinator, client = _make_loaded_entry(hass, [room], with_stores=True)
        coordinator._device_config._store = DeviceConfigStore(None, preseeded)
        coordinator._device_config._init_due_times()
        try:
            coordinator.data = {
                "slave_2": with_fresh_read_groups(
                    RoomState(supply_air_flow=30, extract_air_flow=30, software_version=2584),
                    "flow",
                    "hours",
                )
            }
            coordinator._gateway_identity = GatewayIdentityInfo(
                product_id=PRODUCT_ID_GATEWAY_BRDG,
                software_version=65332,
                oem_number=107,
                software_build_date="2023-10-18",
                product_name="BRDG-02EM23",
            )
            coordinator._gateway_clock_status = GatewayClockStatus(
                utc_timestamp=int(datetime(2026, 11, 2, 12, 0, tzinfo=UTC).timestamp()),
                local_timestamp=int(datetime(2026, 11, 2, 13, 0, tzinfo=UTC).timestamp()),
                uptime_seconds=600,
                dst_type=4,
                tz_offset_minutes=60,
            )
            skip_startup(coordinator)
            set_jobs_due(coordinator, clock.now + 99_999.0)
            coordinator._device_config._startup_finished_at = clock.now

            # First Tier-2 diagnostic trickle reads software_build_date (40009..40010).
            clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
            allow_next_read(coordinator)
            await run_tick(coordinator)
            assert client.unit_build_date_reads == [2]
            assert coordinator.unit_software_build_date("slave_2") == "2022-12-07"

            # Second Tier-2 diagnostic trickle reads Tag 33 (available_internal_sensors).
            clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
            allow_next_read(coordinator)
            await run_tick(coordinator)
            assert client.diagnostic_tag_reads == [("slave_2", TAG_ID_AVAILABLE_SENSORS)]
            assert coordinator.diagnostic_available_sensors("slave_2") == 8

            # Diagnostics download reads both in 0 ms without issuing live Tag 33 or build-date reads!
            diag = await async_get_config_entry_diagnostics(hass, entry)
            assert client.unit_build_date_reads == [2]
            assert client.diagnostic_tag_reads == [("slave_2", TAG_ID_AVAILABLE_SENSORS)]
            unit_diag = diag["coordinator"]["unit_diagnostics"]["slave_2"]
            assert unit_diag["software_build_date"] == "2022-12-07"
            assert unit_diag["available_internal_sensors"] == {
                "raw": 8,
                "bitmask": "0x8",
                "set_bits": [3],
            }
            assert diag["coordinator"]["gateway_identity"]["model_id"] == "BRDG-02EM23"
            assert "mac" not in str(diag["coordinator"]["gateway_identity"]).lower()

            # Invalid HA timezone degrades clock evaluation cleanly to None.
            hass.config.time_zone = "Invalid/Nowhere"
            diag_invalid_tz = await async_get_config_entry_diagnostics(hass, entry)
            assert diag_invalid_tz["coordinator"]["gateway_clock"]["evaluation"] is None
            hass.config.time_zone = "UTC"

            # Error handling branches for build-date trickle (busy / transient / unsupported).
            coordinator._device_config._unit_software_build_dates.clear()
            with patch.object(
                client,
                "async_read_unit_software_build_date",
                AsyncMock(side_effect=MeltemSettingBusyError("busy")),
            ):
                clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
                await coordinator._device_config.async_run_background_step(clock.now)
            assert (2, 2584) not in coordinator._device_config._unit_software_build_dates

            coordinator._device_config._busy_until.clear()
            with patch.object(
                client,
                "async_read_unit_software_build_date",
                AsyncMock(side_effect=MeltemConnectionError("transient")),
            ):
                clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
                await coordinator._device_config.async_run_background_step(clock.now)
            assert (2, 2584) in coordinator._device_config._unit_software_build_date_due

            coordinator._device_config._unit_software_build_date_due.clear()
            with patch.object(
                client,
                "async_read_unit_software_build_date",
                AsyncMock(side_effect=MeltemUnsupportedSettingError("unsupported")),
            ):
                clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
                await coordinator._device_config.async_run_background_step(clock.now)
            assert coordinator._device_config._unit_software_build_dates[(2, 2584)] is None

            # Error handling branches for diagnostic Tag 33 trickle (busy / transient / unsupported).
            coordinator._device_config._diagnostic_available_sensors_done.clear()
            with patch.object(
                client,
                "async_read_diagnostic_tag",
                AsyncMock(side_effect=MeltemSettingBusyError("busy")),
            ):
                clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
                await coordinator._device_config.async_run_background_step(clock.now)
            assert "slave_2" not in coordinator._device_config._diagnostic_available_sensors_done

            coordinator._device_config._busy_until.clear()
            with patch.object(
                client,
                "async_read_diagnostic_tag",
                AsyncMock(side_effect=MeltemConnectionError("transient")),
            ):
                clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
                await coordinator._device_config.async_run_background_step(clock.now)
            assert "slave_2" in coordinator._device_config._diagnostic_available_sensors_due

            coordinator._device_config._diagnostic_available_sensors_due.clear()
            with patch.object(
                client,
                "async_read_diagnostic_tag",
                AsyncMock(side_effect=MeltemUnsupportedSettingError("unsupported")),
            ):
                clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
                await coordinator._device_config.async_run_background_step(clock.now)
            assert "slave_2" in coordinator._device_config._diagnostic_available_sensors_done
        finally:
            await coordinator.async_shutdown()

    async def test_services_reboot_and_sync_time_work_on_zero_unit_gateway_and_enforce_admin(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_WAIT_SECONDS", 0.0)
        monkeypatch.setattr(coord_module, "async_sleep", AsyncMock())
        assert await async_setup_component(hass, DOMAIN, {})

        admin = await hass.auth.async_create_user("Admin", group_ids=[GROUP_ID_ADMIN])
        regular = await hass.auth.async_create_user("Viewer", group_ids=[GROUP_ID_USER])
        admin_ctx = Context(user_id=admin.id)
        regular_ctx = Context(user_id=regular.id)

        # No loaded gateway -> gateway_not_loaded.
        with pytest.raises(ServiceValidationError):
            await hass.services.async_call(
                DOMAIN, SERVICE_REBOOT_GATEWAY, {}, blocking=True, context=admin_ctx
            )

        entry, coordinator, client = _make_loaded_entry(hass, [])
        try:
            # Non-admin rejected on both gateway services.
            for svc in (SERVICE_REBOOT_GATEWAY, SERVICE_SYNC_GATEWAY_TIME_SETTINGS):
                with pytest.raises(Unauthorized):
                    await hass.services.async_call(
                        DOMAIN, svc, {}, blocking=True, context=regular_ctx
                    )

            # Admin succeeds on 0-unit gateway.
            await hass.services.async_call(
                DOMAIN,
                SERVICE_REBOOT_GATEWAY,
                {ATTR_ENTRY_ID: entry.entry_id},
                blocking=True,
                context=admin_ctx,
            )
            assert client.soft_reboot_calls == 1

            hass.config.time_zone = "UTC"
            response = await hass.services.async_call(
                DOMAIN,
                SERVICE_SYNC_GATEWAY_TIME_SETTINGS,
                {ATTR_ENTRY_ID: entry.entry_id},
                blocking=True,
                return_response=True,
                context=admin_ctx,
            )
            assert response is not None
            assert response["entry_id"] == entry.entry_id
            assert response["dst_type"] == 0
            assert response["tz_offset_minutes"] == 0
        finally:
            await coordinator.async_shutdown()

    async def test_reload_broadcast_guard_and_gateway_device_identity_in_init(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        patch_meltem_client(monkeypatch, resolve_port=True)
        entry = await setup_meltem_entry(hass, [])
        try:
            dev_reg = dr.async_get(hass)
            gateway = dev_reg.async_get_device_by_identifier(
                gateway_identifier(entry.entry_id), entry.entry_id
            )
            assert gateway is not None
            assert gateway.model_id == "BRDG-02EM23"
            assert gateway.sw_version == "65332"
            assert gateway.hw_version == str(PRODUCT_ID_GATEWAY_BRDG)

            # Reload unload suppresses topic="config" broadcast!
            entry.runtime_data.reload_scheduled = True
            with patch(
                "custom_components.meltem_ventilation.async_notify_frontend_update"
            ) as mock_notify:
                assert await hass.config_entries.async_unload(entry.entry_id)
                mock_notify.assert_not_called()
        finally:
            if entry.state is ConfigEntryState.LOADED:
                await hass.config_entries.async_unload(entry.entry_id)

    def test_modbus_client_clear_slave_and_clear_after_reboot(self) -> None:
        link = MockModbusConnection()
        client = MeltemModbusClient(link.for_unit, port=TEST_PORT)
        client._staged_mode_registers[2] = frozenset({"mode"})
        client._staged_mode_registers[3] = frozenset({"mode"})
        client._staged_tag_ids[2] = 11
        client._staged_tag_ids[3] = 12
        client._component_backoff.mark_failure((2, "status"))
        client._component_backoff.mark_failure((3, "status"))
        client._mode_backoff.mark_failure((2, "mode_status"))
        client._mode_backoff.mark_failure((3, "mode_status"))

        client.clear_slave_state(2)
        assert 2 not in client._staged_mode_registers
        assert 3 in client._staged_mode_registers
        assert client.staged_tag_id(2) is None
        assert client.staged_tag_id(3) == 12
        assert (2, "status") not in client._component_backoff.failures
        assert (3, "status") in client._component_backoff.failures

        client.clear_after_gateway_reboot()
        assert client._staged_mode_registers == {}
        assert client._staged_tag_ids == {}
        assert client._component_backoff.failures == {}
        assert client._mode_backoff.failures == {}

    async def test_coordinator_pairing_and_reboot_edge_branches(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_WAIT_SECONDS", 0.0)
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_PROBE_INTERVAL_SECONDS", 0.0)
        monkeypatch.setattr(coord_module, "async_sleep", AsyncMock())

        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        entry, coordinator, client = _make_loaded_entry(hass, [room])
        try:
            assert coordinator.pairing.snapshot.status == "idle"
            assert coordinator.unit_software_build_date("unknown_room") is None
            assert coordinator.diagnostic_available_sensors("unknown_room") is None

            # Invalid HA timezone raises ServiceValidationError.
            hass.config.time_zone = "Invalid/Nowhere"
            with pytest.raises(ServiceValidationError):
                await coordinator.async_sync_gateway_time_settings()
            hass.config.time_zone = "UTC"

            # Mutual exclusion on _ensure_no_exclusive_operation (self_test and pairing).
            coordinator.self_test._running = True
            with pytest.raises(HomeAssistantError):
                await coordinator.async_sync_gateway_time_settings()
            coordinator.self_test._running = False
            coordinator.pairing._snapshot = PairingSnapshot(status="running", slave=3)
            with pytest.raises(HomeAssistantError):
                await coordinator.async_soft_reboot_gateway()
            with pytest.raises(HomeAssistantError):
                await coordinator.async_start_unit_pairing(mode="broadcast")
            coordinator.pairing._snapshot = PairingSnapshot()

            # P2P pairing code validation error branches.
            for bad_code in ("", "BRDG-02EM23?P123456", "R000000", "NOT_A_CODE"):
                with pytest.raises(ServiceValidationError):
                    await coordinator.async_start_unit_pairing(mode="p2p", pairing_code=bad_code)

            # PairingStateError and ValueError translation from pairing.start().
            with (
                patch.object(
                    coordinator.pairing, "start", AsyncMock(side_effect=PairingStateError("busy"))
                ),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_start_unit_pairing(mode="broadcast")
            with (
                patch.object(
                    coordinator.pairing, "start", AsyncMock(side_effect=ValueError("bad"))
                ),
                pytest.raises(ServiceValidationError),
            ):
                await coordinator.async_start_unit_pairing(mode="broadcast", target_slave=3)

            # Completion validation errors.
            with pytest.raises(HomeAssistantError):
                await coordinator.async_complete_unit_pairing(profile="ii_plain")

            coordinator.pairing._snapshot = PairingSnapshot(status="awaiting_completion", slave=2)
            coordinator.pairing._pending_completion = PairingCompletionInfo(
                slave=2,
                detected_series="m_wrg_ii",
                product_id=PRODUCT_ID_M_WRG_II,
                sw_version=2584,
                sw_build_date=None,
                app_setup_code="R000002",
            )
            with pytest.raises(ServiceValidationError):
                await coordinator.async_complete_unit_pairing(profile="not_a_profile")
            with pytest.raises(HomeAssistantError):
                await coordinator.async_complete_unit_pairing(profile="ii_plain")

            # Unbinding a DIFFERENT slave while awaiting completion raises pairing_already_running.
            with pytest.raises(HomeAssistantError):
                await coordinator.async_unbind_unit(3)

            # Cancel delegates cleanly.
            cancelled = await coordinator.async_cancel_unit_pairing()
            assert cancelled.status == "cancelled"

            # Soft-reboot returns early when unloading during initial wait or during probe loop.
            async def _mark_unloading(_delay: float) -> None:
                coordinator._unloading = True

            with patch.object(coordinator, "_async_sleep", side_effect=_mark_unloading):
                await coordinator.async_soft_reboot_gateway()
            coordinator._unloading = False

            sleep_calls = 0

            async def _mark_unloading_on_probe_sleep(_delay: float) -> None:
                nonlocal sleep_calls
                sleep_calls += 1
                if sleep_calls >= 2:
                    coordinator._unloading = True

            with (
                patch.object(
                    coordinator, "_async_sleep", side_effect=_mark_unloading_on_probe_sleep
                ),
                patch.object(
                    client,
                    "async_read_gateway_uptime",
                    AsyncMock(side_effect=MeltemModbusError("still booting")),
                ),
            ):
                await coordinator.async_soft_reboot_gateway()
            coordinator._unloading = False

            # Post-reboot clock read error schedules a clock retry without failing reboot.
            with patch.object(
                client,
                "async_read_gateway_clock_status",
                AsyncMock(side_effect=MeltemModbusError("clock busy")),
            ):
                await coordinator.async_soft_reboot_gateway()

            # async_shutdown cancels active pairing session.
            coordinator.pairing._snapshot = PairingSnapshot(status="running", slave=3)
            with patch.object(
                coordinator.pairing,
                "cancel",
                AsyncMock(return_value=PairingSnapshot(status="cancelled")),
            ) as mock_cancel:
                await coordinator.async_shutdown()
            mock_cancel.assert_awaited_once()
        finally:
            if not coordinator.polling_stopped:
                await coordinator.async_shutdown()

    async def test_subentry_flow_edge_branches_and_init_helpers(self, hass: HomeAssistant) -> None:
        # profile_selector_for_series returns family-filtered or full options.
        ii_sel = profile_selector_for_series("m_wrg_ii")
        s_sel = profile_selector_for_series("m_wrg_s")
        all_sel = profile_selector_for_series(None)
        assert len(ii_sel.config["options"]) > 0
        assert len(s_sel.config["options"]) > 0
        assert len(all_sel.config["options"]) > len(s_sel.config["options"])

        # PollScheduler with allowed_keys during startup_jobs & next_tick_delay.
        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        scheduler = PollScheduler([room], max_requests_per_second=4.0)
        job, is_startup = scheduler.select_job(
            100.0, has_data=False, allowed_keys=frozenset({"flow"})
        )
        assert job is not None
        assert job.key == "flow"
        assert is_startup is True
        delay = scheduler.next_tick_delay(allowed_keys=frozenset({"flow"}))
        assert delay is not None
        assert delay >= 0.0

        entry, coordinator, client = _make_loaded_entry(hass, [room])
        try:
            # _async_register_gateway_device handles empty GatewayIdentityInfo without error.
            _async_register_gateway_device(
                hass,
                entry,
                identity=GatewayIdentityInfo(None, None, None, None, None),
            )
            # _async_sync_devices clears name_by_user for pending reset tokens.
            dev_reg = dr.async_get(hass)
            (sub,) = unit_subentries(entry)
            room_with_sub = RoomConfig(
                key="slave_2",
                name="Living",
                profile="ii_plain",
                slave=2,
                subentry_id=sub.subentry_id,
            )
            dev = dev_reg.async_get_or_create(
                config_entry_id=entry.entry_id,
                config_subentry_id=sub.subentry_id,
                identifiers={room_identifier("slave_2")},
                name="Living",
            )
            dev_reg.async_update_device(dev.id, name_by_user="Old Custom")
            hass.data[PENDING_DEVICE_NAME_RESET_KEY] = {(entry.entry_id, "slave_2")}
            _async_sync_devices(hass, entry, [room_with_sub])
            refreshed_dev = dev_reg.async_get(dev.id)
            assert refreshed_dev is not None
            assert refreshed_dev.name_by_user is None

            # _async_initial_refresh_and_gateway_mac swallows MeltemModbusError on identity & clock.
            with (
                patch.object(coordinator, "async_poll", AsyncMock()),
                patch.object(
                    coordinator,
                    "async_read_gateway_identity",
                    AsyncMock(side_effect=MeltemConnectionError("no id")),
                ),
                patch.object(
                    coordinator,
                    "async_read_gateway_clock_status",
                    AsyncMock(side_effect=MeltemConnectionError("no clock")),
                ),
            ):
                await _async_initial_refresh_and_gateway_mac(hass, entry, coordinator)

            # Subentry flow: cannot_connect on discover, invalid target_slave, ServiceValidationError/HomeAssistantError.
            with patch.object(
                client,
                "discover_gateway_units",
                AsyncMock(side_effect=MeltemConnectionError("offline")),
            ):
                menu = await hass.config_entries.subentries.async_init(
                    (entry.entry_id, SUBENTRY_TYPE_UNIT),
                    context={"source": config_entries.SOURCE_USER},
                )
                aborted = await hass.config_entries.subentries.async_configure(
                    menu["flow_id"], {"next_step_id": "pair_new_unit"}
                )
                assert aborted.get("type") == FlowResultType.ABORT
                assert aborted.get("reason") == "cannot_connect"

            with patch.object(client, "discover_gateway_units", AsyncMock(return_value=[2])):
                menu2 = await hass.config_entries.subentries.async_init(
                    (entry.entry_id, SUBENTRY_TYPE_UNIT),
                    context={"source": config_entries.SOURCE_USER},
                )
                step2 = await hass.config_entries.subentries.async_configure(
                    menu2["flow_id"], {"next_step_id": "pair_new_unit"}
                )
                with patch.object(
                    coordinator,
                    "async_start_unit_pairing",
                    AsyncMock(side_effect=ServiceValidationError("bad")),
                ):
                    err_form = await hass.config_entries.subentries.async_configure(
                        step2["flow_id"], {"series": "m_wrg_s", "target_slave": "3"}
                    )
                    assert err_form.get("errors") == {"pairing_code": "invalid_format"}

                with patch.object(
                    coordinator,
                    "async_start_unit_pairing",
                    AsyncMock(side_effect=HomeAssistantError("busy")),
                ):
                    busy_abort = await hass.config_entries.subentries.async_configure(
                        step2["flow_id"], {"series": "m_wrg_s", "target_slave": "3"}
                    )
                    assert busy_abort.get("type") == FlowResultType.ABORT
                    assert busy_abort.get("reason") == "pairing_already_running"

            # add_existing_unit filters out ghost nodes and aborts when only ghost nodes exist.
            with (
                patch.object(client, "discover_gateway_units", AsyncMock(return_value=[2, 4])),
                patch.object(
                    coordinator,
                    "async_probe_slave_details",
                    AsyncMock(return_value=UnitProbeResult("plain", "ID 4", is_ghost_node=True)),
                ),
            ):
                menu3 = await hass.config_entries.subentries.async_init(
                    (entry.entry_id, SUBENTRY_TYPE_UNIT),
                    context={"source": config_entries.SOURCE_USER},
                )
                no_new = await hass.config_entries.subentries.async_configure(
                    menu3["flow_id"], {"next_step_id": "add_existing_unit"}
                )
                assert no_new.get("type") == FlowResultType.ABORT
                assert no_new.get("reason") == "no_new_units"

            # Direct subentry flow edge branches: invalid target_slave, self_test race, eager finish, unloaded guards.
            flow = MeltemUnitSubentryFlow()
            flow.hass = hass
            flow.handler = (entry.entry_id, SUBENTRY_TYPE_UNIT)
            flow._free_slaves = [3, 4]
            assert flow._parse_pair_input({"series": "auto", "target_slave": "abc"})[5] == {
                "target_slave": "invalid_target_slave"
            }
            assert flow._parse_pair_input({"series": "auto", "target_slave": "99"})[5] == {
                "target_slave": "invalid_target_slave"
            }

            async def _race_self_test(**_kwargs: object) -> PairingSnapshot:
                coordinator.self_test._running = True
                raise HomeAssistantError("self test")

            with patch.object(coordinator, "async_start_unit_pairing", side_effect=_race_self_test):
                raced = await flow.async_step_pair_new_unit(
                    {"series": "auto", "target_slave": "auto"}
                )
                assert raced.get("type") == FlowResultType.ABORT
                assert raced.get("reason") == "self_test_already_running"
            coordinator.self_test._running = False

            # Eager completion in pair_progress jumps to pair_finish; already_configured aborts.
            coordinator.pairing._snapshot = PairingSnapshot(status="awaiting_completion", slave=2)
            coordinator.pairing._pending_completion = PairingCompletionInfo(
                slave=2,
                detected_series="m_wrg_ii",
                product_id=PRODUCT_ID_M_WRG_II,
                sw_version=2584,
                sw_build_date=None,
                app_setup_code="R000002",
            )
            eager_finish = await flow.async_step_pair_progress()
            assert eager_finish.get("step_id") == "pair_finish"
            dup_abort = await flow.async_step_pair_finish({"name": "Dup", "profile": "ii_plain"})
            assert dup_abort.get("type") == FlowResultType.ABORT
            assert dup_abort.get("reason") == "already_configured"

            # OnDemandReads unit_list excludes awaiting_completion slave from new_unit_issue.
            coordinator.optional_gateway_reads["unit_list"].schedule_retry(0.0)
            with patch.object(client, "discover_gateway_units", AsyncMock(return_value=[2, 3])):
                coordinator.pairing._snapshot = PairingSnapshot(
                    status="awaiting_completion", slave=3
                )
                await coordinator._async_read_optional_gateway_values_due()
                assert (
                    ir.async_get(hass).async_get_issue(DOMAIN, new_units_issue_id(entry.entry_id))
                    is None
                )

            # pair_finish redirects to pair_failed when not awaiting_completion.
            coordinator.pairing._snapshot = PairingSnapshot(status="failed", error_code="no_answer")
            coordinator.pairing._pending_completion = None
            failed_form = await flow.async_step_pair_finish()
            assert failed_form.get("step_id") == "pair_failed"

            # Unloaded entry guards across pairing steps.
            entry.mock_state(hass, ConfigEntryState.NOT_LOADED)
            assert (await flow.async_step_pair_new_unit()).get("reason") == "entry_not_loaded"
            assert (await flow.async_step_pair_finish()).get("reason") == "entry_not_loaded"
            assert (await flow.async_step_pair_failed()).get("reason") == "entry_not_loaded"
            assert (await flow.async_step_pair_progress()).get("reason") == "entry_not_loaded"
            dummy_task = asyncio.create_task(asyncio.sleep(0))
            flow.cur_step = flow.async_show_progress(
                step_id="pair_progress",
                progress_action="binding_unit",
                progress_task=dummy_task,
            )
            done_res = await flow.async_step_pair_progress()
            await dummy_task
            assert done_res.get("type") == FlowResultType.SHOW_PROGRESS_DONE
            assert done_res.get("step_id") == "pair_failed"
            entry.mock_state(hass, ConfigEntryState.LOADED)

            # DeviceConfigManager skips future-due diagnostic targets.
            coordinator._device_config._unit_software_build_date_due[(2, None)] = 9_999_999.0
            coordinator._device_config._diagnostic_available_sensors_due["slave_2"] = 9_999_999.0
            assert coordinator._device_config._select_due_diagnostic_target(100.0) is None
        finally:
            await coordinator.async_shutdown()

    async def test_soft_reboot_readiness_probe_clears_slave_1_quarantine_with_real_policy(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Attempt 0 failing on real MeltemModbusClient+TransportPolicy must not quarantine attempts 1..4."""
        clock = SimpleNamespace(now=1000.0)
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.time",
            SimpleNamespace(monotonic=lambda: clock.now),
        )
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_WAIT_SECONDS", 3.5)
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_PROBE_INTERVAL_SECONDS", 1.0)

        async def _advance_sleep(seconds: float) -> None:
            clock.now += seconds

        monkeypatch.setattr(coord_module, "async_sleep", _advance_sleep)

        link = MockModbusConnection()
        gw_unit = link.for_unit(1)
        gw_unit.holding[REGISTER_GATEWAY_UPTIME] = [5, 0]
        gw_unit.holding[REGISTER_GATEWAY_UTC_CLOCK] = [1_760_000_000 & 0xFFFF, 1_760_000_000 >> 16]
        gw_unit.holding[REGISTER_GATEWAY_LOCAL_CLOCK] = [
            (1_760_000_000 + 3600) & 0xFFFF,
            (1_760_000_000 + 3600) >> 16,
        ]
        gw_unit.holding[REGISTER_GATEWAY_DST_TYPE] = 4
        gw_unit.holding[REGISTER_GATEWAY_TZ_OFFSET] = 60

        uptime_attempts = 0
        orig_read = gw_unit.read_holding_registers

        async def _flaky_read(address: int, count: int) -> list[int]:
            nonlocal uptime_attempts
            if address == REGISTER_GATEWAY_UPTIME and count == 2:
                uptime_attempts += 1
                if uptime_attempts <= 2:
                    raise ModbusTimeoutError("gateway still booting")
            return await orig_read(address, count)

        gw_unit.read_holding_registers = _flaky_read  # type: ignore[method-assign]

        real_client = MeltemModbusClient(link.for_unit, port=TEST_PORT)
        entry = MockConfigEntry(
            domain=DOMAIN,
            title="Meltem",
            data={CONF_PORT: TEST_PORT},
            version=2,
            minor_version=2,
            subentries_data=[],
        )
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=real_client,
            rooms=[],
            max_requests_per_second=4.0,
        )
        try:
            await coordinator.async_soft_reboot_gateway()
            # All 3 wire attempts ran even though only 1.0 s elapsed between them (< 5.0 s quarantine).
            assert uptime_attempts == 3
            assert not real_client.read_quarantined(1)
            assert coordinator.gateway_clock_status is not None
        finally:
            await coordinator.async_shutdown()
            real_client.shutdown()

    async def test_subentry_async_remove_cancels_awaiting_completion_and_maps_error_codes(
        self, hass: HomeAssistant
    ) -> None:
        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        entry, coordinator, client = _make_loaded_entry(hass, [room])
        try:
            # 1) Dismissing subentry dialog while awaiting_completion schedules cancellation & cleanup.
            flow = MeltemUnitSubentryFlow()
            flow.hass = hass
            flow.flow_id = "subentry-flow-42"
            flow.handler = (entry.entry_id, SUBENTRY_TYPE_UNIT)

            coordinator.pairing._owner_flow_id = "subentry-flow-42"
            coordinator.pairing._snapshot = PairingSnapshot(
                status="awaiting_completion",
                mode="broadcast",
                series_choice="m_wrg_ii",
                slave=4,
            )
            coordinator.pairing._pending_completion = PairingCompletionInfo(
                slave=4,
                detected_series="m_wrg_ii",
                product_id=PRODUCT_ID_M_WRG_II,
                sw_version=2584,
                sw_build_date=None,
                app_setup_code="R000004",
            )
            with patch.object(client, "clear_slave_state", wraps=client.clear_slave_state) as clr:
                flow.async_remove()
                await hass.async_block_till_done()
            assert coordinator.pairing.snapshot.status == "cancelled"
            assert coordinator.pairing.pending_completion is None
            assert 4 in client.remove_node_calls
            clr.assert_called_once_with(4)

            # Non-owned flow does not cancel someone else's session.
            coordinator.pairing._owner_flow_id = "other-flow"
            coordinator.pairing._snapshot = PairingSnapshot(status="awaiting_completion", slave=5)
            flow.async_remove()
            await hass.async_block_till_done()
            assert coordinator.pairing.snapshot == PairingSnapshot(
                status="awaiting_completion", slave=5
            )

            # 2) Swapped error code mappings in async_step_pair_failed.
            coordinator.pairing._snapshot = PairingSnapshot(
                status="failed", error_code="binding_error_102"
            )
            res_102 = await flow.async_step_pair_failed()
            assert res_102.get("type") == FlowResultType.ABORT
            assert res_102.get("reason") == "no_free_slots"

            for serial_code in ("invalid_serial", "binding_error_105", "binding_error_201"):
                coordinator.pairing._snapshot = PairingSnapshot(
                    status="failed", error_code=serial_code
                )
                res_serial = await flow.async_step_pair_failed()
                assert res_serial.get("type") == FlowResultType.FORM
                assert res_serial.get("errors") == {"base": "invalid_serial"}

            coordinator.pairing._snapshot = PairingSnapshot(
                status="failed", error_code="binding_error_103"
            )
            res_103 = await flow.async_step_pair_failed()
            assert res_103.get("type") == FlowResultType.FORM
            assert res_103.get("errors") == {"base": "pairing_failed"}
        finally:
            await coordinator.async_shutdown()

    async def test_unbind_remove_from_ha_false_availability_trickle_reads_and_heartbeat(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        clock = SimpleNamespace(now=500.0)
        monkeypatch.setattr(coord_module, "time", SimpleNamespace(monotonic=lambda: clock.now))
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.gateway_reads.time",
            SimpleNamespace(monotonic=lambda: clock.now),
        )
        room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, coordinator, client = _make_loaded_entry(hass, [room], with_stores=True)
        try:
            skip_startup(coordinator)
            coordinator.async_set_updated_data(
                {"slave_2": with_fresh_read_groups(RoomState(supply_air_flow=30), "flow")}
            )
            assert coordinator.room_available("slave_2") is True
            assert coordinator._device_config._room_eligible_for_trickle("slave_2") is True

            # Enable an external input on-demand read for slave_2.
            coordinator.set_external_input_enabled("slave_2", "external_input_level", True)
            ext_read = coordinator.optional_room_reads[("slave_2", "external_input_level")]
            ext_read.schedule_retry(0.0)

            # Create a new_unit_issue mentioning slave 5 (unconfigured) and unbind slave 5 first.
            coordinator.new_unit_issue.update([2, 5], configured=[2])
            assert list(coordinator.new_unit_issue.new_units) == [5]
            with patch.object(coordinator, "_notify_frontend_diagnostics") as mock_diag:
                await coordinator.async_unbind_unit(5, remove_from_ha=False)
            assert not coordinator.is_slave_unbound(5)
            assert list(coordinator.new_unit_issue.new_units) == []
            mock_diag.assert_called()

            # Unbinding unconfigured slave with remove_from_ha=True also pushes diagnostics.
            with patch.object(coordinator, "_notify_frontend_diagnostics") as mock_diag2:
                await coordinator.async_unbind_unit(6, remove_from_ha=True)
            mock_diag2.assert_called_once()

            # Now unbind configured slave_2 with remove_from_ha=False.
            listener_calls = 0

            def _on_update() -> None:
                nonlocal listener_calls
                listener_calls += 1

            unsub = coordinator.async_add_listener(_on_update)
            try:
                await coordinator.async_unbind_unit(2, remove_from_ha=False)
            finally:
                unsub()

            assert coordinator.is_slave_unbound(2)
            assert coordinator._room_unavailable_reason("slave_2") == "unit unbound from gateway"
            assert coordinator.room_available("slave_2") is False
            assert coordinator._device_config._room_eligible_for_trickle("slave_2") is False
            assert listener_calls >= 1
            assert coordinator.poll_jobs == []

            # Failed pairing attempt targeting slave 2 must NOT prematurely clear _unbound_slaves.
            with patch.object(
                coordinator.pairing,
                "start",
                AsyncMock(side_effect=PairingStateError("already_active")),
            ):
                with pytest.raises(HomeAssistantError):
                    await coordinator.async_start_unit_pairing(mode="broadcast", target_slave=2)
            assert coordinator.is_slave_unbound(2)

            # OnDemandReads skips unbound room reads in both next_due_seconds and async_read_due.
            with patch.object(client, "async_read_external_input_setting", AsyncMock()) as mock_ext:
                assert (
                    coordinator._optional_reads.next_due_seconds(999.0, tick_seconds=0.25) > 100.0
                )
                await coordinator._async_read_optional_gateway_values_due()
                mock_ext.assert_not_awaited()

            # Optional room entity enable/disable callbacks do not re-add poll jobs for unbound rooms.
            coordinator.set_optional_room_entity_enabled("slave_2", "rf_signal_strength", True)
            assert coordinator.poll_jobs == []
            coordinator.set_optional_room_entity_enabled("slave_2", "rf_signal_strength", False)
            assert coordinator.poll_jobs == []

            # With all rooms unbound (no poll jobs left), 20 s liveness heartbeat keeps gateway alive.
            node_count_before = client.node_count_calls
            await run_tick(coordinator)
            assert client.node_count_calls == node_count_before + 1
            assert coordinator.next_poll_delay == pytest.approx(EMPTY_GATEWAY_LIVENESS_SECONDS)
            clock.now += EMPTY_GATEWAY_LIVENESS_SECONDS
            await run_tick(coordinator)
            assert client.node_count_calls == node_count_before + 2
        finally:
            await coordinator.async_shutdown()

    async def test_gateway_clock_periodic_refresh_no_ntp_retry_pairing_pause_and_push(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        clock = SimpleNamespace(now=1000.0)
        monkeypatch.setattr(coord_module, "time", SimpleNamespace(monotonic=lambda: clock.now))
        entry, coordinator, client = _make_loaded_entry(hass, [])
        try:
            # Verify optional_gateway_reads["utc_clock"] remains disabled by default.
            assert not coordinator.optional_gateway_reads["utc_clock"].enabled

            # Startup identity & clock reads push frontend diagnostics updates.
            with patch.object(coordinator, "_notify_frontend_diagnostics") as mock_diag:
                await coordinator.async_read_gateway_identity()
                assert mock_diag.call_count == 1
                # Initial boot-order "no_ntp" (utc_timestamp=None) schedules 60 s retry.
                client.gateway_clock_status = GatewayClockStatus(
                    utc_timestamp=None,
                    local_timestamp=None,
                    uptime_seconds=15,
                    dst_type=4,
                    tz_offset_minutes=60,
                )
                await coordinator.async_read_gateway_clock_status()
                assert mock_diag.call_count == 2

            assert coordinator._next_gateway_clock_refresh_at == pytest.approx(
                1000.0 + GATEWAY_CLOCK_RETRY_SECONDS
            )

            # Advance 60 s -> retries clock read and succeeds with valid NTP timestamp -> hourly cadence.
            synced_status = GatewayClockStatus(
                utc_timestamp=1_760_000_000,
                local_timestamp=1_760_003_600,
                uptime_seconds=75,
                dst_type=4,
                tz_offset_minutes=60,
            )
            client.gateway_clock_status = synced_status
            clock.now += GATEWAY_CLOCK_RETRY_SECONDS
            with patch.object(coordinator, "_notify_frontend_diagnostics") as mock_diag2:
                await coordinator.async_refresh()
                mock_diag2.assert_called()
            assert coordinator.gateway_clock_status == synced_status
            assert coordinator._next_gateway_clock_refresh_at == pytest.approx(
                clock.now + GATEWAY_CLOCK_REFRESH_SECONDS
            )

            # Steady state does not re-read before 3600 s.
            clock.now += 1800.0
            with patch.object(
                client,
                "async_read_gateway_clock_status",
                AsyncMock(return_value=synced_status),
            ) as mock_clock_read:
                await run_tick(coordinator)
                mock_clock_read.assert_not_awaited()

                # Paused while pairing.is_binding is True, even when >= 3600 s elapsed.
                clock.now += 1800.0
                coordinator.pairing._snapshot = PairingSnapshot(status="running", slave=3)
                await run_tick(coordinator)
                mock_clock_read.assert_not_awaited()

                # Resumes once pairing stops and refreshes cleanly, pushing diagnostics.
                coordinator.pairing._snapshot = PairingSnapshot()
                await run_tick(coordinator)
                mock_clock_read.assert_awaited_once()

            # Failed background clock refresh schedules a 60 s retry instead of crashing.
            clock.now += GATEWAY_CLOCK_REFRESH_SECONDS
            with patch.object(
                client,
                "async_read_gateway_clock_status",
                AsyncMock(side_effect=MeltemConnectionError("transient")),
            ):
                await run_tick(coordinator)
            assert coordinator._next_gateway_clock_refresh_at == pytest.approx(
                clock.now + GATEWAY_CLOCK_RETRY_SECONDS
            )

            # Failed direct async_read_gateway_clock_status also schedules a 60 s retry.
            clock.now += 10.0
            with (
                patch.object(
                    client,
                    "async_read_gateway_clock_status",
                    AsyncMock(side_effect=MeltemConnectionError("boot")),
                ),
                pytest.raises(MeltemConnectionError),
            ):
                await coordinator.async_read_gateway_clock_status()
            assert coordinator._next_gateway_clock_refresh_at == pytest.approx(
                clock.now + GATEWAY_CLOCK_RETRY_SECONDS
            )
        finally:
            await coordinator.async_shutdown()

    async def test_strict_gateway_services_free_slaves_and_series_profile_invariant(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.frontend.widgets_maintenance import (
            build_system_health_response,
        )

        assert await async_setup_component(hass, DOMAIN, {})
        admin = await hass.auth.async_create_user("Admin2", group_ids=[GROUP_ID_ADMIN])
        admin_ctx = Context(user_id=admin.id)

        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        entry1, coord1, _client1 = _make_loaded_entry(hass, [room])
        entry2, coord2, _client2 = _make_loaded_entry(hass, [])
        try:
            # 1) Blank/whitespace entry_id rejected on gateway mutation services.
            with pytest.raises(ServiceValidationError):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_REBOOT_GATEWAY,
                    {ATTR_ENTRY_ID: "   "},
                    blocking=True,
                    context=admin_ctx,
                )

            # 2) Omitting entry_id when multiple gateways are loaded raises gateway_entry_id_required.
            with pytest.raises(ServiceValidationError) as exc_info:
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_SYNC_GATEWAY_TIME_SETTINGS,
                    {},
                    blocking=True,
                    context=admin_ctx,
                )
            assert exc_info.value.translation_key == "gateway_entry_id_required"

            # Unloading the second gateway lets omitting entry_id target the unique remaining gateway.
            entry2.mock_state(hass, ConfigEntryState.NOT_LOADED)
            hass.config.time_zone = "UTC"
            single_resp = await hass.services.async_call(
                DOMAIN,
                SERVICE_SYNC_GATEWAY_TIME_SETTINGS,
                {},
                blocking=True,
                return_response=True,
                context=admin_ctx,
            )
            assert single_resp is not None
            assert single_resp["entry_id"] == entry1.entry_id
            entry2.mock_state(hass, ConfigEntryState.LOADED)

            # 3) free_slaves excludes configured rooms, new_unit_issue.new_units, and active pairing slave.
            coord1.new_unit_issue.update([2, 4, 5], configured=[2])
            coord1.pairing._snapshot = PairingSnapshot(status="running", slave=6)
            payload = build_system_health_response(hass, entry_id=entry1.entry_id, is_admin=True)
            assert payload["gateway"] is not None
            free_slaves = payload["gateway"]["free_slaves"]
            assert 2 not in free_slaves
            assert 4 not in free_slaves
            assert 5 not in free_slaves
            assert 6 not in free_slaves
            assert 3 in free_slaves
            assert payload["gateway"]["free_slot_count"] == len(free_slaves)

            # 4) Series-vs-profile check enforced in coordinator._build_paired_unit_room (both subentry & WS).
            coord1.pairing._snapshot = PairingSnapshot(
                status="awaiting_completion", slave=7, detected_series="m_wrg_s"
            )
            coord1.pairing._pending_completion = PairingCompletionInfo(
                slave=7,
                detected_series="m_wrg_s",
                product_id=PRODUCT_ID_M_WRG_S,
                sw_version=1400,
                sw_build_date=None,
                app_setup_code="R000007",
            )
            with pytest.raises(ServiceValidationError) as prof_err:
                coord1.prepare_unit_pairing_completion(name="Bath", profile="ii_plain")
            assert prof_err.value.translation_key == "invalid_unit_profile"
            assert entry2.entry_id != entry1.entry_id
        finally:
            await coord1.async_shutdown()
            await coord2.async_shutdown()

    async def test_gateway_management_and_clock_refresh_branch_coverage(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        from custom_components.meltem_ventilation.coordinator.gateway_management import (
            build_paired_unit_room,
            prune_room_options,
            remove_unbound_subentry,
        )

        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        entry, coordinator, client = _make_loaded_entry(hass, [room])
        try:
            # 1) async_sync_gateway_time_settings handles None uptime/utc_timestamp cleanly.
            hass.config.time_zone = "UTC"
            coordinator.set_optional_gateway_read_enabled("uptime", "sensor.uptime", True)
            coordinator.set_optional_gateway_read_enabled("utc_clock", "sensor.utc_clock", True)
            empty_clock = GatewayClockStatus(None, None, None, 0, 0)
            with patch.object(
                client, "async_read_gateway_clock_status", AsyncMock(return_value=empty_clock)
            ):
                status = await coordinator.async_sync_gateway_time_settings()
            assert status is empty_clock

            # 2) Background clock refresh updates enabled optional uptime and utc_clock reads,
            #    and tolerates missing uptime_seconds.
            skip_startup(coordinator)
            set_jobs_due(coordinator, clock.now + 99_999.0)
            populated_clock = GatewayClockStatus(
                utc_timestamp=1_792_580_112,
                local_timestamp=1_792_580_112,
                uptime_seconds=4321,
                dst_type=0,
                tz_offset_minutes=0,
            )
            clock.now += GATEWAY_CLOCK_REFRESH_SECONDS + 10.0
            with patch.object(
                client, "async_read_gateway_clock_status", AsyncMock(return_value=populated_clock)
            ):
                await run_tick(coordinator)
            assert coordinator.optional_gateway_reads["uptime"].value == 4321
            assert coordinator.optional_gateway_reads["utc_clock"].value is not None

            clock.now += GATEWAY_CLOCK_REFRESH_SECONDS + 10.0
            with patch.object(
                client, "async_read_gateway_clock_status", AsyncMock(return_value=empty_clock)
            ):
                await run_tick(coordinator)

            # 3) P2P pairing with series="auto" adopts parsed.detected_series.
            with patch.object(
                coordinator.pairing,
                "start",
                AsyncMock(return_value=PairingSnapshot(status="running", mode="p2p", slave=3)),
            ) as mock_start:
                await coordinator.async_start_unit_pairing(
                    mode="p2p",
                    series="auto",
                    pairing_code="VMD-22RPS44?R0A1B2C?S12345",
                )
            assert mock_start.await_args is not None
            assert mock_start.await_args.kwargs["series"] == "m_wrg_ii"

            # 4) Cancel when idle (not active/pending) and when active with slave=None.
            idle_snap = await coordinator.async_cancel_unit_pairing()
            assert idle_snap.status == "idle"

            coordinator.pairing._snapshot = PairingSnapshot(status="running", slave=None)
            with patch.object(
                coordinator.pairing,
                "cancel",
                AsyncMock(return_value=PairingSnapshot(status="cancelled", slave=None)),
            ):
                no_slave_snap = await coordinator.async_cancel_unit_pairing()
            assert no_slave_snap.status == "cancelled"

            # 5) build_paired_unit_room with detected_series=None and blank name, plus
            #    async_complete_unit_pairing on a fresh device (name_by_user is None).
            coordinator.pairing._snapshot = PairingSnapshot(status="awaiting_completion", slave=4)
            coordinator.pairing._pending_completion = PairingCompletionInfo(
                slave=4,
                detected_series=None,
                product_id=PRODUCT_ID_M_WRG_II,
                sw_version=2584,
                sw_build_date=None,
                app_setup_code="R000004",
            )
            built_room, built_slave = build_paired_unit_room(
                coordinator, name="   ", profile="ii_plain"
            )
            assert built_slave == 4
            assert built_room["name"]
            with patch.object(hass.config_entries, "async_schedule_reload"):
                subentry = await coordinator.async_complete_unit_pairing(
                    name="   ", profile="ii_plain"
                )
            assert subentry.data["slave"] == 4

            # 6) prune_room_options no-op when key absent, and remove_unbound_subentry with
            #    no custom device name and filter_maintenance=None.
            hass.config_entries.async_update_entry(
                entry, options={"room_volumes": {"other_room": 25.0}}
            )
            prune_room_options(coordinator, "slave_2")
            assert entry.options["room_volumes"] == {"other_room": 25.0}

            coordinator.filter_maintenance = None
            assert remove_unbound_subentry(coordinator, 2) is True
        finally:
            await coordinator.async_shutdown()

    @pytest.mark.parametrize(
        "write_error",
        [
            MeltemModbusError("illegal address"),
            MeltemUnsupportedSettingError("0x02"),
            MeltemSettingBusyError("0x05"),
            IllegalDataAddressError(),
            IllegalDataValueError(),
            AcknowledgeError(),
        ],
        ids=["bare-modbus", "unsupported", "busy", "exc-0x02", "exc-0x03", "exc-0x05"],
    )
    async def test_soft_reboot_does_not_swallow_modbus_exceptions_as_success(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        write_error: Exception,
    ) -> None:
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_WAIT_SECONDS", 0.0)
        monkeypatch.setattr(coord_module, "async_sleep", AsyncMock())
        entry, coordinator, client = _make_loaded_entry(hass, [])
        try:
            if isinstance(write_error, MeltemModbusError):
                raised_error = write_error
            else:
                raised_error = MeltemModbusError("gateway rejected 41107")
                raised_error.__cause__ = write_error
            client.soft_reboot_error = raised_error

            with (
                patch.object(
                    client, "async_read_gateway_uptime", AsyncMock(return_value=99999)
                ) as mock_uptime,
                pytest.raises(HomeAssistantError) as exc_info,
            ):
                await coordinator.async_soft_reboot_gateway()

            assert exc_info.value.translation_key == "gateway_communication_failed"
            assert client.disconnect_calls == 0
            mock_uptime.assert_not_awaited()
        finally:
            await coordinator.async_shutdown()

    @pytest.mark.parametrize(
        "cause",
        [ModbusTimeoutError("reset before ack"), ModbusProtocolError("truncated frame")],
        ids=["timeout-cause", "protocol-cause"],
    )
    async def test_soft_reboot_tolerates_disconnect_and_logs_unchanged_uptime_warning(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
        cause: Exception,
    ) -> None:
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_WAIT_SECONDS", 0.0)
        monkeypatch.setattr(coord_module, "async_sleep", AsyncMock())
        entry, coordinator, client = _make_loaded_entry(hass, [])
        try:
            coordinator._gateway_clock_status = GatewayClockStatus(
                utc_timestamp=1_760_000_000,
                local_timestamp=1_760_003_600,
                uptime_seconds=500,
                dst_type=4,
                tz_offset_minutes=60,
            )
            err = MeltemModbusError("lost during reset")
            err.__cause__ = cause
            client.soft_reboot_error = err

            with (
                patch.object(client, "async_read_gateway_uptime", AsyncMock(return_value=600)),
                caplog.at_level("WARNING"),
            ):
                await coordinator.async_soft_reboot_gateway()

            assert client.disconnect_calls == 1
            assert client.clear_after_reboot_calls == 1
            assert "uptime did not reset after soft-reboot" in caplog.text
        finally:
            await coordinator.async_shutdown()

    async def test_soft_reboot_shields_disconnect_and_clear_on_cancellation(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_WAIT_SECONDS", 0.0)
        monkeypatch.setattr(coord_module, "async_sleep", AsyncMock())
        entry, coordinator, client = _make_loaded_entry(hass, [])
        try:
            # 1) Cancellation during soft-reboot write still runs shielded disconnect + clear.
            write_started = asyncio.Event()
            disconnect_started = asyncio.Event()
            release_disconnect = asyncio.Event()
            disconnect_finished = False

            async def _cancel_write() -> None:
                write_started.set()
                await asyncio.sleep(10)

            async def _slow_disconnect() -> None:
                nonlocal disconnect_finished
                client.disconnect_calls += 1
                disconnect_started.set()
                await release_disconnect.wait()
                disconnect_finished = True

            with (
                patch.object(client, "async_soft_reboot_gateway", side_effect=_cancel_write),
                patch.object(client, "async_disconnect_gateway", side_effect=_slow_disconnect),
            ):
                reboot_task = asyncio.create_task(coordinator.async_soft_reboot_gateway())
                await asyncio.wait_for(write_started.wait(), 5)
                reboot_task.cancel()
                await asyncio.wait_for(disconnect_started.wait(), 5)
                # Second cancellation while disconnect is in flight is still shielded.
                reboot_task.cancel()
                await asyncio.sleep(0)
                assert disconnect_finished is False
                release_disconnect.set()
                with pytest.raises(asyncio.CancelledError):
                    await asyncio.wait_for(reboot_task, 5)

            assert disconnect_finished is True
            assert client.disconnect_calls == 1
            assert client.clear_after_reboot_calls == 1

            # 2) Cancellation during post-reboot wait still clears reboot state without re-disconnecting.
            sleep_started = asyncio.Event()

            async def _hang_sleep(_seconds: float) -> None:
                sleep_started.set()
                await asyncio.sleep(10)

            with patch.object(coordinator, "_async_sleep", side_effect=_hang_sleep):
                reboot_task2 = asyncio.create_task(coordinator.async_soft_reboot_gateway())
                await asyncio.wait_for(sleep_started.wait(), 5)
                reboot_task2.cancel()
                with pytest.raises(asyncio.CancelledError):
                    await asyncio.wait_for(reboot_task2, 5)

            assert client.disconnect_calls == 2
            assert client.clear_after_reboot_calls == 2
        finally:
            await coordinator.async_shutdown()

    async def test_soft_reboot_exclusive_lockout_prevents_double_reboot_and_conflicts(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(coord_module, "GATEWAY_REBOOT_WAIT_SECONDS", 0.0)
        monkeypatch.setattr(coord_module, "async_sleep", AsyncMock())
        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        entry, coordinator, _client = _make_loaded_entry(hass, [room])
        try:
            # Hold _gateway_lock so reboot 1 is queued before acquiring the lock.
            async with coordinator._gateway_lock:
                reboot_task = asyncio.create_task(coordinator.async_soft_reboot_gateway())
                await asyncio.sleep(0)

                # Double reboot, pairing start, time sync, unbind, and self-test are all blocked.
                with pytest.raises(HomeAssistantError) as dbl_err:
                    await coordinator.async_soft_reboot_gateway()
                assert dbl_err.value.translation_key == "gateway_communication_failed"

                with pytest.raises(HomeAssistantError) as pair_err:
                    await coordinator.async_start_unit_pairing(mode="broadcast")
                assert pair_err.value.translation_key == "gateway_communication_failed"

                with pytest.raises(HomeAssistantError) as time_err:
                    await coordinator.async_sync_gateway_time_settings()
                assert time_err.value.translation_key == "gateway_communication_failed"

                with pytest.raises(HomeAssistantError) as unbind_err:
                    await coordinator.async_unbind_unit(2)
                assert unbind_err.value.translation_key == "gateway_communication_failed"

                with pytest.raises(HomeAssistantError) as test_err:
                    await coordinator.self_test.async_run([room.key])
                assert test_err.value.translation_key == "gateway_communication_failed"

            await asyncio.wait_for(reboot_task, 5)

            # awaiting_completion pairing also blocks soft-reboot and time sync.
            coordinator.pairing._snapshot = PairingSnapshot(status="awaiting_completion", slave=3)
            with pytest.raises(HomeAssistantError) as wait_reboot_err:
                await coordinator.async_soft_reboot_gateway()
            assert wait_reboot_err.value.translation_key == "pairing_already_running"

            with pytest.raises(HomeAssistantError) as wait_time_err:
                await coordinator.async_sync_gateway_time_settings()
            assert wait_time_err.value.translation_key == "pairing_already_running"
            coordinator.pairing._snapshot = PairingSnapshot()
        finally:
            await coordinator.async_shutdown()

    async def test_maintenance_state_transitions_and_unbind_store_pruning(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2),
            RoomConfig(key="slave_3", name="Bath", profile="ii_plain", slave=3),
            RoomConfig(key="slave_4", name="Office", profile="ii_plain", slave=4),
        ]
        entry, coordinator, _client = _make_loaded_entry(hass, rooms, with_stores=True)
        hass.config_entries.async_update_entry(
            entry, options={**entry.options, CONF_ROOM_ORDER: ["slave_2", "slave_3", "slave_4"]}
        )
        try:
            # Maintenance state claim/release enforces exclusivity cleanly.
            def _state() -> GatewayMaintenanceState:
                return coordinator.maintenance_state

            assert _state() is GatewayMaintenanceState.IDLE
            coordinator.claim_maintenance_state(GatewayMaintenanceState.SELF_TEST)
            assert _state() is GatewayMaintenanceState.SELF_TEST
            with pytest.raises(HomeAssistantError):
                coordinator.claim_maintenance_state(GatewayMaintenanceState.SOFT_REBOOT)
            coordinator.release_maintenance_state(GatewayMaintenanceState.SOFT_REBOOT)
            assert _state() is GatewayMaintenanceState.SELF_TEST
            coordinator.release_maintenance_state(GatewayMaintenanceState.SELF_TEST)
            assert _state() is GatewayMaintenanceState.IDLE

            # Save two favorites: one becomes invalid when slave_3 is unbound, one trims cleanly.
            fav_keep = await coordinator.async_save_cross_vent_favorite(
                name="Multi Supply",
                supply_rooms=["slave_2", "slave_3"],
                extract_rooms=["slave_4"],
                flow=55,
            )
            await coordinator.async_save_cross_vent_favorite(
                name="Drop Me",
                supply_rooms=["slave_3"],
                extract_rooms=["slave_4"],
                flow=60,
            )
            assert len(coordinator.cross_vent_favorites()) == 2

            # Unbinding slave_3 with remove_from_ha=True prunes CONF_ROOM_ORDER and favorites store.
            await coordinator.async_unbind_unit(3, remove_from_ha=True)
            assert entry.options[CONF_ROOM_ORDER] == ["slave_2", "slave_4"]
            remaining_favs = coordinator.cross_vent_favorites()
            assert len(remaining_favs) == 1
            assert remaining_favs[0].id == fav_keep.id
            assert remaining_favs[0].supply_rooms == ("slave_2",)
            assert remaining_favs[0].extract_rooms == ("slave_4",)
        finally:
            await coordinator.async_shutdown()

    async def test_shutdown_flushes_all_registered_stores_even_when_one_fails(
        self, hass: HomeAssistant
    ) -> None:
        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        _entry, coordinator, _client = _make_loaded_entry(hass, [room], with_stores=True)
        flush_calls: list[str] = []

        async def _fail_first() -> None:
            flush_calls.append("device_config")
            raise OSError("disk full")

        async def _ok_second() -> None:
            flush_calls.append("favorites")

        with (
            patch.object(coordinator._device_config.store, "async_flush", side_effect=_fail_first),
            patch.object(
                coordinator.cross_vent_favorites_store, "async_flush", side_effect=_ok_second
            ),
            pytest.raises(OSError, match="disk full"),
        ):
            await coordinator.async_shutdown()

        assert "device_config" in flush_calls
        assert "favorites" in flush_calls
