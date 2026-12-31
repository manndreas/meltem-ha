"""Tests for MeltemModbusClient read health, airflow targets, mode backoff, and decoding."""

from __future__ import annotations

from dataclasses import replace
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.util import dt as dt_util
from modbus_connection import (
    AcknowledgeError,
    GatewayTargetError,
    IllegalDataAddressError,
    ModbusError,
    ModbusProtocolError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection, MockModbusUnit

from custom_components.meltem_ventilation import read_health
from custom_components.meltem_ventilation.const import (
    MODE_AUTOMATIC_VALUE,
    MODE_CO2_CONTROL_VALUE,
    MODE_HUMIDITY_CONTROL_VALUE,
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_TEMPERATURE_PROGRAM_VALUE,
    MODE_UNBALANCED,
    PRESET_MODE_CODE_HIGH,
    PRESET_MODE_CODE_INTERVAL,
    PRESET_MODE_CODE_LOW,
    PRESET_MODE_CODE_MEDIUM,
    PRESET_MODE_CODE_NIGHT,
    PROFILE_METADATA,
    REGISTER_CURRENT_LEVEL,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_MODE_STATUS,
    REGISTER_RF_COMM_STATUS,
    REGISTER_RF_LAST_SEEN_AGE,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.device import MeltemGateway
from custom_components.meltem_ventilation.device.components import (
    ModeStatus,
)
from custom_components.meltem_ventilation.device.transport import ReadQuarantinedError
from custom_components.meltem_ventilation.modbus_client import (
    MeltemModbusClient,
    _ReadBackoff,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.mode_codec import (
    CLEAR_INTENSIVE,
    ModeRead,
    apply_mode_read,
    clear_intensive_writes,
    scale_airflow_to_raw,
    scale_raw_level_to_airflow,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomState,
)

from ._modbus_client_helpers import (
    _CONTROL_SETTINGS,
    _F,
    _FC,
    _FLOW,
    _PLAIN,
    _REJECTED,
    _S_FC,
    _S_PLAIN,
    _TEMPERATURES,
    _float_words,
    _read_flow,
    _reads,
    _reject_mode_status_read,
    _seed,
    _values,
)
from .common import install_monotonic_clock

pytestmark = pytest.mark.usefixtures("sleeps")


# ---------------------------------------------------------------------------
#  Read health
# ---------------------------------------------------------------------------


class TestReadHealth:
    async def test_acknowledged_airflow_reads_back_off_without_touching_health(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())

        first = await _read_flow(client)
        first_flow_health = first.read_health_for("flow")
        first_airflow_reads = _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2))
        assert first_airflow_reads == 1

        second = await _read_flow(client, first)

        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == first_airflow_reads
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 2
        second_flow_health = second.read_health_for("flow")
        assert second_flow_health == first_flow_health
        assert second_flow_health.consecutive_failures == 1

    async def test_acknowledged_airflow_backoff_grows_and_clears_after_success(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = install_monotonic_clock(monkeypatch)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())

        first = await _read_flow(client)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 1

        clock.advance(9.9)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 1

        clock.advance(0.1)
        second = await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 2
        assert second.read_health_for("flow").consecutive_failures == 2

        # Second refusal doubles the pause to 20 s.
        clock.advance(19.9)
        await _read_flow(client, second)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 2

        clock.advance(0.1)
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
        recovered = await _read_flow(client, second)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 3
        assert recovered.read_health_for("flow").consecutive_failures == 0
        assert recovered.read_health_for("flow").last_error is None

        # A later refusal starts back at the 10 s initial pause rather than 40 s.
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())
        relapsed = await _read_flow(client, recovered)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 4
        clock.advance(10.0)
        await _read_flow(client, relapsed)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 5

    async def test_component_backoff_starts_when_poll_completes(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = install_monotonic_clock(monkeypatch)
        original_read = unit.read_holding_registers
        attempts = 0

        async def slow_read(address: int, count: int) -> list[int]:
            nonlocal attempts
            if address == REGISTER_EXTRACT_AIR_FLOW:
                attempts += 1
                if attempts == 1:
                    clock.advance(15.0)
                raise AcknowledgeError()
            return await original_read(address, count)

        monkeypatch.setattr(unit, "read_holding_registers", slow_read)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])

        first = await _read_flow(client)
        assert attempts == 1

        # Poll finished at t=115.0, so the 10 s pause lasts until t=125.0.
        clock.now = 124.9
        await _read_flow(client, first)
        assert attempts == 1

        clock.now = 125.0
        await _read_flow(client, first)
        assert attempts == 2

    async def test_unread_groups_are_not_recorded_as_fresh(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(20.0) + _float_words(5.0) + _float_words(21.0)
        )

        state, outcome = await client.read_room(_PLAIN, RoomState(), _TEMPERATURES)

        assert state.read_health_for("temperature").last_successful_read is not None
        assert state.read_health_for("air_quality").last_attempt is None
        assert state.read_health_for("air_quality").last_successful_read is None
        assert "air_quality" not in outcome.recorded_groups

    async def test_fan_level_entity_keys_still_read_mode_status(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        room = replace(_PLAIN, supported_entity_keys=frozenset({"supply_level", "extract_level"}))
        _seed(unit, mode=[MODE_MANUAL, 120, 0, 0, 0])

        state, outcome = await client.read_room(room, RoomState(), _FLOW)

        assert state.target_level == 60
        assert (REGISTER_MODE_STATUS, 7) in _reads(unit)
        assert "flow_control" in outcome.recorded_groups
        assert state.read_health_for("flow_control").last_successful_read is not None

    async def test_room_without_mode_entities_skips_mode_status_read(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        room = replace(
            _PLAIN, supported_entity_keys=frozenset({"extract_air_flow", "supply_air_flow"})
        )
        _seed(unit, flow=(45, 45), mode=[MODE_MANUAL, 120, 0, 0, 0])

        state, outcome = await client.read_room(room, RoomState(), _FLOW)

        assert _reads(unit) == [(REGISTER_EXTRACT_AIR_FLOW, 2)]
        assert state.supply_air_flow == 45
        assert state.target_level == 45
        assert outcome.attempted_groups == {"flow"}
        assert outcome.recorded_groups == {"flow"}
        assert state.read_health_for("flow_control").last_attempt is None
        assert state.read_health_for("intensive").last_attempt is None

    async def test_unanswered_flow_poll_preserves_target_and_readback(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
        previous = RoomState(
            extract_air_flow=30,
            supply_air_flow=30,
            operation_mode="manual",
            target_level=60,
            balanced_target_readback=60,
        )

        state = await _read_flow(client, previous)

        assert state.operation_mode == "manual"
        assert state.target_level == 60
        assert state.balanced_target_readback == 60

    async def test_mode_status_with_missing_fields_records_error(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(30, 30))
        with patch.object(ModeStatus, "async_update", AsyncMock(return_value=None)):
            state, outcome = await client.read_room(_PLAIN, RoomState(), _FLOW)

        for group in ("flow_control", "intensive"):
            health = state.read_health_for(group)
            assert health.last_error == "Invalid mode status readback"
            assert health.last_successful_read is None
            assert group not in outcome.unit_success_groups

    async def test_mode_status_generic_modbus_error_records_error_without_backoff_or_silence(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(30, 30))
        with patch.object(
            ModeStatus,
            "async_update",
            AsyncMock(side_effect=ModbusError("unexpected modbus error")),
        ):
            state, outcome = await client.read_room(_PLAIN, RoomState(), _FLOW)

        assert state.supply_air_flow == 30
        assert not client._mode_backoff.is_active((2, "mode_status"))
        for group in ("flow_control", "intensive"):
            health = state.read_health_for(group)
            assert health.last_error == "unexpected modbus error"
            assert group in outcome.errors

    async def test_other_modbus_exceptions_do_not_back_off_airflow_reads(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, _REJECTED)

        first = await _read_flow(client)
        second = await _read_flow(client, first)

        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 2
        assert second.read_health_for("flow").consecutive_failures == 2

    async def test_airflow_health_tracks_failure_and_recovery(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])

        first = await _read_flow(client)
        assert first.supply_air_flow == 30
        first_health = first.read_health_for("flow")
        assert first_health.last_successful_read is not None
        assert first_health.consecutive_failures == 0
        assert first_health.last_error is None

        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, _REJECTED)
        failed = await _read_flow(client, first)
        assert failed.supply_air_flow == 30
        failed_health = failed.read_health_for("flow")
        assert failed_health.last_successful_read == first_health.last_successful_read
        assert failed_health.consecutive_failures == 1
        assert failed_health.last_error is not None

        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
        recovered_health = (await _read_flow(client, failed)).read_health_for("flow")
        assert recovered_health.consecutive_failures == 0
        assert recovered_health.last_error is None

    async def test_control_settings_round_trip_and_recover(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_HUMIDITY_STARTING_POINT] = [55, 10, 90, 800, 10, 90]
        unit.fail_read(REGISTER_HUMIDITY_STARTING_POINT, _REJECTED)

        failed = await client.read_room_state(
            _F, RoomState(humidity_starting_point=50), _CONTROL_SETTINGS
        )
        health = failed.read_health_for("control_settings")
        assert failed.humidity_starting_point == 50
        assert health.consecutive_failures == 1
        assert health.last_successful_read is None
        assert health.last_error is not None

        unit.fail_read(REGISTER_HUMIDITY_STARTING_POINT, None)
        recovered = await client.read_room_state(_F, failed, _CONTROL_SETTINGS)
        health = recovered.read_health_for("control_settings")
        assert recovered.humidity_starting_point == 55
        assert health.consecutive_failures == 0
        assert health.last_error is None

        unit.fail_read(REGISTER_HUMIDITY_STARTING_POINT, AcknowledgeError())
        refused = await client.read_room_state(_F, recovered, _CONTROL_SETTINGS)
        reads_after_refusal = len(_reads(unit))
        skipped = await client.read_room_state(_F, refused, _CONTROL_SETTINGS)
        assert len(_reads(unit)) == reads_after_refusal
        assert skipped.read_health_for("control_settings") == refused.read_health_for(
            "control_settings"
        )

        unit.fail_read(REGISTER_HUMIDITY_STARTING_POINT, None)
        assert await client.write_control_setting(_F, "humidity_starting_point", 70) == 70
        confirmed = await client.read_room_state(_F, refused, _CONTROL_SETTINGS)
        assert len(_reads(unit)) == reads_after_refusal + 1
        assert confirmed.humidity_starting_point == 70
        assert confirmed.read_health_for("control_settings").consecutive_failures == 0

    @pytest.mark.parametrize("error_type", [ModbusTimeoutError, ModbusProtocolError])
    async def test_no_answer_is_told_apart_from_an_exception_response(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        error_type: type[ModbusTimeoutError | ModbusProtocolError],
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        first = await _read_flow(client)

        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, _REJECTED)
        refused = (await _read_flow(client, first)).read_health_for("flow")
        assert refused.last_error is not None
        assert refused.last_error_timed_out is False

        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, error_type("no valid response"))
        silent = (await _read_flow(client, first)).read_health_for("flow")
        assert silent.last_error is not None
        assert silent.last_error_timed_out is True

    @pytest.mark.parametrize("error_type", [ModbusTimeoutError, ModbusProtocolError])
    async def test_unanswered_airflow_skips_mode_reads(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        error_type: type[ModbusTimeoutError | ModbusProtocolError],
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, error_type("no valid response"))

        state = await _read_flow(client)

        assert _reads(unit) == [(REGISTER_EXTRACT_AIR_FLOW, 2)]
        assert not [event for event in unit.read_events if event.register_type == "input"]
        for group in ("flow", "flow_control", "intensive"):
            health = state.read_health_for(group)
            assert health.last_error is not None
            assert health.last_error_timed_out is True

    async def test_airflow_timeout_does_not_recount_backed_off_mode(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = install_monotonic_clock(monkeypatch)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        first = await _read_flow(client)
        unit.fail_read(REGISTER_MODE_STATUS, IllegalDataAddressError())
        refused = await _read_flow(client, first)
        mode_health = refused.read_health_for("flow_control")
        intensive_health = refused.read_health_for("intensive")
        mode_reads = _reads(unit).count((REGISTER_MODE_STATUS, 7))

        # Wait until just before the 30 s mode backoff ends, then trigger a 5 s read quarantine.
        clock.advance(28.0)
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
        failed = await _read_flow(client, refused)
        failed = await _read_flow(client, failed)

        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == mode_reads
        assert failed.read_health_for("flow_control") == mode_health
        assert failed.read_health_for("intensive") == intensive_health
        assert failed.read_health_for("flow").consecutive_failures == 1

        # Past the mode backoff, the active read quarantine still suppresses polling.
        clock.advance(3.0)
        unit.fail_read(REGISTER_MODE_STATUS, None)
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
        still_quarantined = await _read_flow(client, failed)
        assert still_quarantined.group_read_health == failed.group_read_health
        assert client.read_quarantined(_PLAIN.slave)

        # Once the quarantine ends, both airflow and mode recover.
        clock.advance(TRANSPORT_READ_RECOVERY_SECONDS - 3.0)
        recovered = await _read_flow(client, still_quarantined)
        assert not client.read_quarantined(_PLAIN.slave)
        for group in ("flow", "flow_control", "intensive"):
            assert recovered.read_health_for(group).consecutive_failures == 0

    async def test_mode_status_acknowledge_error_uses_short_10s_backoff(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = install_monotonic_clock(monkeypatch)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        first = await _read_flow(client)
        unit.fail_read(REGISTER_MODE_STATUS, AcknowledgeError())
        await _read_flow(client, first)
        mode_reads = _reads(unit).count((REGISTER_MODE_STATUS, 7))

        # Still backed off at 9 s (short 10 s backoff, not 30 s).
        clock.advance(9.0)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == mode_reads

        # Recovers as soon as the 10 s short backoff expires.
        clock.advance(1.5)
        unit.fail_read(REGISTER_MODE_STATUS, None)
        recovered = await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == mode_reads + 1
        assert recovered.read_health_for("flow_control").consecutive_failures == 0

    async def test_rf_last_seen_age_0xffff_maps_to_none(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
    ) -> None:
        _seed(unit)
        unit.holding[REGISTER_RF_LAST_SEEN_AGE] = 0xFFFF
        unit.holding[REGISTER_RF_COMM_STATUS] = 0

        state = await client.read_room_state(
            _PLAIN, refresh_plan=RefreshPlan.only(refresh_status=True)
        )

        assert state.rf_last_seen_age_seconds is None
        assert state.rf_comm_status is False

    async def test_exception_and_timeout_in_one_group_still_prove_a_response(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        room = replace(
            _F, supported_entity_keys=frozenset({"exhaust_temperature", "supply_air_temperature"})
        )
        unit.fail_read(REGISTER_EXTRACT_AIR_TEMPERATURE, IllegalDataAddressError())
        unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, ModbusTimeoutError("silent"))

        state, outcome = await client.read_room(room, RoomState(), _TEMPERATURES)

        health = state.read_health_for("temperature")
        assert health.last_error_timed_out
        assert outcome.answered
        assert not outcome.value_groups
        assert outcome.recorded_groups == {"temperature"}
        assert outcome.errors.keys() == {"temperature"}
        assert not read_health.job_read_unanswered(room, outcome, _TEMPERATURES)
        failure = read_health.job_read_failure(room, outcome, _TEMPERATURES)
        assert failure is not None
        assert not failure.link_failure

    async def test_exception_response_before_timed_out_retry_is_not_lost(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        room = replace(_F, supported_entity_keys=frozenset({"exhaust_temperature"}))
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(side_effect=[GatewayTargetError(), ModbusTimeoutError("silent")]),
        )

        state, outcome = await client.read_room(room, RoomState(), _TEMPERATURES)

        health = state.read_health_for("temperature")
        assert health.last_error_timed_out
        assert outcome.answered
        assert not outcome.value_groups
        assert not read_health.job_read_unanswered(room, outcome, _TEMPERATURES)

    async def test_quarantined_component_poll_is_skipped_without_attempt_or_error(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ReadQuarantinedError("paused"))
        unit.fail_read(REGISTER_MODE_STATUS, ReadQuarantinedError("paused"))
        previous = RoomState(supply_air_flow=30, operation_mode="manual")

        state, outcome = await client.read_room(_PLAIN, previous, _FLOW)

        assert state == previous
        assert not outcome.attempted_groups
        assert not outcome.recorded_groups
        assert not outcome.errors
        assert not read_health.job_read_attempted(_PLAIN, outcome, _FLOW)
        assert not read_health.job_read_unanswered(_PLAIN, outcome, _FLOW)

    async def test_quarantined_mode_read_is_skipped_without_failing_mode_groups(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(40, 40))
        unit.fail_read(REGISTER_MODE_STATUS, ReadQuarantinedError("paused"))

        state, outcome = await client.read_room(_PLAIN, RoomState(), _FLOW)

        assert state.supply_air_flow == 40
        assert outcome.attempted_groups == {"flow"}
        assert outcome.recorded_groups == {"flow"}
        assert not outcome.errors
        assert state.read_health_for("flow_control").last_attempt is None
        assert state.read_health_for("intensive").last_attempt is None


# ---------------------------------------------------------------------------
#  Airflow targets
# ---------------------------------------------------------------------------


class TestAirflowTargets:
    async def test_balanced_target_uses_the_scaled_readback(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(65, 65), mode=[MODE_MANUAL, 120, 0, 0, 0])

        state = await _read_flow(client, RoomState(target_level=30))

        assert state.target_level == 60
        assert state.balanced_target_readback is None
        assert state.extract_target_level is None

    @pytest.mark.parametrize(
        ("status_level", "expected_target"),
        [(203, 30), (204, 40), (206, 60), (210, 100)],
    )
    async def test_balanced_app_encoded_status_is_not_an_exact_target_readback(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        status_level: int,
        expected_target: int,
    ) -> None:
        _seed(unit, flow=(60, 60), mode=[MODE_MANUAL, status_level, 0, 0, 0])

        state = await _read_flow(client)

        assert state.target_level == expected_target
        assert state.balanced_target_readback is None
        assert state.preset_mode is None

    async def test_balanced_target_confirmation_reads_only_set_register_41121(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_CURRENT_LEVEL] = [130]

        target = await client.read_balanced_target_readback(_PLAIN)

        assert target == 65
        assert _reads(unit) == [(REGISTER_CURRENT_LEVEL, 1)]

    @pytest.mark.parametrize("raw_level", [PRESET_MODE_CODE_HIGH, 204])
    async def test_balanced_target_confirmation_ignores_non_airflow_codes(
        self, client: MeltemModbusClient, unit: MockModbusUnit, raw_level: int
    ) -> None:
        unit.holding[REGISTER_CURRENT_LEVEL] = [raw_level]

        assert await client.read_balanced_target_readback(_PLAIN) is None

    async def test_balanced_target_confirmation_reports_a_refused_register(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.fail_read(REGISTER_CURRENT_LEVEL, _REJECTED)

        with pytest.raises(MeltemModbusError, match="balanced airflow target register 41121"):
            await client.read_balanced_target_readback(_PLAIN)

    @pytest.mark.parametrize(
        ("profile", "status_level", "flow", "expected_target"),
        [
            ("ii_plain", 211, (60, 60), 60),
            ("s_plain", 210, (97, 97), 97),
        ],
    )
    async def test_balanced_app_encoded_status_respects_profile_limit(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        profile: str,
        status_level: int,
        flow: tuple[int, int],
        expected_target: int,
    ) -> None:
        _seed(unit, flow=flow, mode=[MODE_MANUAL, status_level, 0, 0, 0])

        state = await _read_flow(client, room=replace(_PLAIN, profile=profile))

        assert state.target_level == expected_target
        assert state.balanced_target_readback is None

    async def test_target_falls_back_to_balanced_airflow(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(65, 65))
        _reject_mode_status_read(unit)

        state = await _read_flow(client, RoomState(target_level=30))

        assert state.target_level == 65
        assert state.balanced_target_readback is None
        assert state.extract_target_level is None

    @pytest.mark.parametrize("previous_target", [None, 55])
    async def test_target_is_cleared_when_airflows_diverge(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        previous_target: int | None,
    ) -> None:
        _seed(unit, flow=(30, 40))
        _reject_mode_status_read(unit)

        state = await _read_flow(client, RoomState(target_level=previous_target))

        assert state.target_level is None

    async def test_mode_status_supplies_the_targets_without_extra_reads(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 120, 0, 0, 0])
        manual = await _read_flow(
            client, RoomState(operation_mode="manual", extract_target_level=60)
        )

        _seed(unit, mode=[MODE_UNBALANCED, 120, 120, 0, 0])
        unbalanced = await _read_flow(client, RoomState(operation_mode="unbalanced"))

        assert manual.target_level == 60
        assert manual.extract_target_level is None
        assert unbalanced.extract_target_level == 60
        for state in (manual, unbalanced):
            for group in ("flow_control", "intensive"):
                health = state.read_health_for(group)
                assert health.consecutive_failures == 0
                assert health.last_successful_read == health.last_attempt
                assert health.last_error is None
        assert (
            _reads(unit)
            == [
                (REGISTER_EXTRACT_AIR_FLOW, 2),
                (REGISTER_MODE_STATUS, 7),
            ]
            * 2
        )

    @pytest.mark.parametrize("profile", sorted(PROFILE_METADATA))
    async def test_every_supported_profile_uses_the_status_map(
        self, client: MeltemModbusClient, unit: MockModbusUnit, profile: str
    ) -> None:
        unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 30]
        unit.holding[REGISTER_MODE_STATUS] = [MODE_MANUAL, 229, 0, 0, 0, 0, 0]

        state = await _read_flow(client, room=replace(_PLAIN, profile=profile))

        assert state.operation_mode == "manual"
        assert state.preset_mode == "medium"
        assert _reads(unit) == [
            (REGISTER_EXTRACT_AIR_FLOW, 2),
            (REGISTER_MODE_STATUS, 7),
        ]

    async def test_current_mode_status_clears_old_set_register_read_failures(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 229, 0, 0, 0])
        previous = RoomState()
        for group in ("flow_control", "intensive"):
            previous = previous.with_read_health(
                group,
                ReadHealth(
                    last_attempt=dt_util.utcnow(),
                    consecutive_failures=3,
                    last_error="holding block read at address 41120 returned 0x05",
                ),
            )

        state = await _read_flow(client, previous)

        assert state.operation_mode == "manual"
        assert state.preset_mode == "medium"
        assert state.intensive_active is False
        for group in ("flow_control", "intensive"):
            health = state.read_health_for(group)
            assert health.consecutive_failures == 0
            assert health.last_successful_read == health.last_attempt
            assert health.last_error is None

    async def test_unbalanced_app_preset_targets_decode_to_airflow(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(30, 0), mode=[MODE_UNBALANCED, 0, 203, 0, 0])

        state = await _read_flow(client, RoomState(operation_mode="unbalanced"))

        assert state.target_level == 0
        assert state.extract_target_level == 30

    @pytest.mark.parametrize(
        ("room", "supply_target"),
        [
            pytest.param(_PLAIN, 34, id="m-wrg-ii"),
            pytest.param(_S_PLAIN, 33, id="m-wrg-s"),
        ],
    )
    async def test_unbalanced_mode_status_decodes_supply_and_extract(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        room: RoomConfig,
        supply_target: int,
    ) -> None:
        unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 34]
        unit.holding[REGISTER_MODE_STATUS] = [MODE_UNBALANCED, 68, 203, 0, 0, 0, 0]

        state = await _read_flow(client, RoomState(), room)

        assert state.operation_mode == "unbalanced"
        assert state.target_level == supply_target
        assert state.extract_target_level == 30
        assert state.preset_mode is None
        assert state.intensive_active is False

    async def test_quick_mode_code_is_not_decoded_as_an_unbalanced_target(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        """227..230 share the >200 range but decode far above the rated airflow."""
        _seed(unit, flow=(30, 0), mode=[MODE_UNBALANCED, 229, 229, 0, 0])

        state = await _read_flow(client, RoomState(operation_mode="unbalanced"))

        assert state.target_level is None
        assert state.extract_target_level is None

    @pytest.mark.parametrize(
        ("mode_value", "expected_mode"),
        [
            (MODE_HUMIDITY_CONTROL_VALUE, "humidity_control"),
            (MODE_CO2_CONTROL_VALUE, "co2_control"),
            (MODE_AUTOMATIC_VALUE, "automatic"),
        ],
    )
    @pytest.mark.parametrize("room", [_FC, _S_FC], ids=["m-wrg-ii", "m-wrg-s"])
    async def test_sensor_mode_selector_is_not_decoded_as_a_target(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        mode_value: int,
        expected_mode: str,
        room: RoomConfig,
    ) -> None:
        """41121 carries 112/144/16 there, which would scale to 56/72/8 m3/h."""
        _seed(unit, flow=(24, 24), mode=[MODE_SENSOR_CONTROL, mode_value, 0, 0, 0])

        state = await _read_flow(client, room=room)

        assert state.operation_mode == expected_mode
        # Derived from the measured airflow, not from the mode selector.
        assert state.target_level == 24

    async def test_unbalanced_unit_without_mode_reads_keeps_both_targets(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(40, 60))
        _reject_mode_status_read(unit)

        state = await _read_flow(
            client,
            RoomState(operation_mode="unbalanced", target_level=60, extract_target_level=40),
        )

        assert state.operation_mode == "unbalanced"
        assert state.target_level == 60
        assert state.extract_target_level == 40
        assert state.read_health_for("flow_control").last_error is not None


# ---------------------------------------------------------------------------
#  Optional mode reads and their backoff
# ---------------------------------------------------------------------------


class TestModeReadBackoff:
    async def test_failed_status_block_is_backed_off(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit)
        _reject_mode_status_read(unit)

        first = await _read_flow(client)
        first_health = first.read_health_for("flow_control")
        second = await _read_flow(client, first)

        assert first.target_level == 30
        assert second.target_level == 30
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 1
        assert second.read_health_for("flow_control") == first_health

    async def test_backed_off_status_is_retried_after_the_pause(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = install_monotonic_clock(monkeypatch)
        _seed(unit)
        _reject_mode_status_read(unit)
        first = await _read_flow(client)

        clock.advance(29.9)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 1

        clock.advance(0.1)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 2

    @pytest.mark.parametrize("error_type", [ModbusTimeoutError, ModbusProtocolError])
    async def test_unanswered_mode_reads_do_not_start_backoff(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
        error_type: type[ModbusTimeoutError | ModbusProtocolError],
    ) -> None:
        """Only refused registers (HW-4) start the optional mode backoff."""
        clock = install_monotonic_clock(monkeypatch)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_MODE_STATUS, error_type("no valid response"))

        state = await _read_flow(client, RoomState(operation_mode="manual"))

        assert _reads(unit) == [
            (REGISTER_EXTRACT_AIR_FLOW, 2),
            (REGISTER_MODE_STATUS, 7),
        ]
        assert state.operation_mode == "manual"
        assert state.read_health_for("flow").consecutive_failures == 0
        assert state.read_health_for("flow_control").consecutive_failures == 1
        assert state.read_health_for("flow_control").last_error_timed_out is True

        # Once the 5 s read quarantine ends, mode_status is retried immediately (no 30 s backoff).
        clock.advance(TRANSPORT_READ_RECOVERY_SECONDS)
        retried = await _read_flow(client, state)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 2
        assert retried.read_health_for("flow_control").consecutive_failures == 2

    async def test_mode_backoff_doubles_and_caps_at_five_minutes(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = install_monotonic_clock(monkeypatch)
        _seed(unit)
        _reject_mode_status_read(unit)

        state = RoomState()
        for expected_reads, pause_seconds in enumerate(
            (30.0, 60.0, 120.0, 240.0, 300.0, 300.0), start=1
        ):
            state = await _read_flow(client, state)
            assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == expected_reads
            clock.advance(pause_seconds - 0.1)
            state = await _read_flow(client, state)
            assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == expected_reads
            clock.advance(0.1)

    def test_backoff_caps_the_failure_counter(self, monkeypatch: pytest.MonkeyPatch) -> None:
        clock = install_monotonic_clock(monkeypatch)
        backoff = _ReadBackoff()
        key = (2, "mode_status")

        for _ in range(1100):
            backoff.mark_failure(key)

        clock.advance(299.9)
        assert backoff.is_active(key)
        clock.advance(0.1)
        assert not backoff.is_active(key)

    async def test_successful_write_clears_the_backoff(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit)
        _reject_mode_status_read(unit)
        first = await _read_flow(client)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 1

        unit.fail_read(REGISTER_MODE_STATUS, None)
        await client.write_level(_PLAIN, 40)
        recovered = await _read_flow(client, first)

        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 2
        assert recovered.read_health_for("flow_control").consecutive_failures == 0
        assert recovered.read_health_for("flow_control").last_error is None


# ---------------------------------------------------------------------------
#  Operating mode, presets, and intensive
# ---------------------------------------------------------------------------


class TestModeDecoding:
    @pytest.mark.parametrize(
        ("raw_submode", "expected_mode"),
        [(48, "automatic"), (176, "co2_control"), (80, "automatic"), (208, "co2_control")],
    )
    async def test_raw_mode_status_is_preserved_before_normalization(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        raw_submode: int,
        expected_mode: str | None,
    ) -> None:
        _seed(unit, flow=(30, 30))
        unit.holding[REGISTER_MODE_STATUS] = [MODE_SENSOR_CONTROL, raw_submode, 0, 0, 0, 0, 0]

        state = await _read_flow(client, room=_FC)
        assert state.operation_mode == expected_mode
        assert state.mode_status_raw == (MODE_SENSOR_CONTROL, raw_submode, 0, 0, 0, 0, 0)
        assert _reads(unit) == [(41020, 2), (41100, 7)]

        unit.fail_read(REGISTER_MODE_STATUS, _REJECTED)
        failed = await _read_flow(client, state, _FC)
        assert failed.mode_status_raw == state.mode_status_raw
        assert failed.read_health_for("flow_control").last_error is not None

    @pytest.mark.parametrize(
        ("flow", "block", "previous", "expected_preset"),
        [
            pytest.param(
                (30, 30),
                [MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0, 0, 0],
                RoomState(operation_mode="manual"),
                "medium",
                id="app-code",
            ),
            pytest.param(
                (60, 60),
                [MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0, 0, 0],
                RoomState(operation_mode="manual"),
                "high",
                id="high-preset",
            ),
            pytest.param(
                (50, 0),
                [MODE_UNBALANCED, 0, 205, 0, 0],
                RoomState(operation_mode="unbalanced"),
                "extract_only",
                id="extract-only-from-the-unbalanced-code",
            ),
            pytest.param(
                (0, 50),
                [MODE_UNBALANCED, 205, 0, 0, 0],
                RoomState(operation_mode="unbalanced"),
                "supply_only",
                id="supply-only-from-the-unbalanced-code",
            ),
            pytest.param(
                (30, 30),
                [MODE_MANUAL, 227, 0, 0, 0],
                RoomState(preset_mode="medium"),
                "medium",
                id="intensive-code-in-a-full-read-keeps-the-base-preset",
            ),
            pytest.param(
                (30, 30),
                [MODE_MANUAL, PRESET_MODE_CODE_LOW, 0, 0, 0],
                RoomState(preset_mode="intensive"),
                "low",
                id="cleared-shadow-registers-give-the-base-preset",
            ),
        ],
    )
    async def test_preset_is_decoded_from_the_mode_block(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        flow: tuple[int, int],
        block: list[int],
        previous: RoomState,
        expected_preset: str,
    ) -> None:
        _seed(unit, flow=flow, mode=block)

        state = await _read_flow(client, previous)

        assert state.preset_mode == expected_preset
        assert state.balanced_target_readback is None

    async def test_raw_200_is_not_misdecoded_as_extract_only(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(100, 0), mode=[MODE_UNBALANCED, 0, 200, 0, 0])

        state = await _read_flow(
            client, RoomState(operation_mode="unbalanced", preset_mode="extract_only")
        )

        assert state.extract_target_level == 100
        assert state.preset_mode is None

    async def test_preset_clears_in_automatic_mode(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_SENSOR_CONTROL, MODE_AUTOMATIC_VALUE, 0, 0, 0])

        state = await _read_flow(client, RoomState(operation_mode="manual", preset_mode="low"), _FC)

        assert state.operation_mode == "automatic"
        assert state.preset_mode is None

    @pytest.mark.parametrize(
        ("raw_level", "flow"),
        [
            pytest.param(0, (0, 0), id="stopped-zero"),
            pytest.param(120, (60, 60), id="nonzero-raw-level-while-spinning-down"),
            pytest.param(230, (60, 60), id="preset-code-while-spinning-down"),
        ],
    )
    async def test_off_mode_is_decoded(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        raw_level: int,
        flow: tuple[int, int],
    ) -> None:
        _seed(unit, flow=flow, mode=[MODE_OFF, raw_level, 0, 0, 0])

        state = await _read_flow(client, RoomState(operation_mode="manual", target_level=60))

        assert state.operation_mode == "off"
        assert state.target_level == 0
        assert state.extract_target_level is None
        assert state.preset_mode is None

    async def test_missing_mode_read_during_intensive_preserves_base_state(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        previous = RoomState(
            operation_mode="manual",
            target_level=40,
            balanced_target_readback=45,
            preset_mode=None,
            intensive_active=True,
            mode_status_raw=(0, 0, 0),
        )
        _seed(unit, flow=(80, 80))
        _reject_mode_status_read(unit)

        state = await _read_flow(client, previous)

        assert state.extract_air_flow == 80
        assert state.supply_air_flow == 80
        assert state.operation_mode == "manual"
        assert state.target_level == 40
        assert state.balanced_target_readback == 45
        assert state.preset_mode is None
        assert state.intensive_active is True
        assert state.mode_status_raw == (0, 0, 0)

    @pytest.mark.parametrize(
        "block",
        [
            pytest.param([MODE_MANUAL, 229, 0, MODE_MANUAL, 227], id="observed-0-0-0"),
            pytest.param([MODE_MANUAL, 227, 0, 0, 0], id="community-3-227"),
        ],
    )
    @pytest.mark.parametrize(
        "previous",
        [
            pytest.param(
                RoomState(
                    operation_mode="manual",
                    target_level=30,
                    balanced_target_readback=30,
                    preset_mode="medium",
                ),
                id="known-base",
            ),
            pytest.param(RoomState(), id="unknown-base"),
        ],
    )
    async def test_intensive_status_keeps_the_last_known_base(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        block: list[int],
        previous: RoomState,
    ) -> None:
        _seed(unit, flow=(100, 100), mode=block)

        state = await _read_flow(client, previous)

        base = {
            name: getattr(previous, name)
            for name in (
                "operation_mode",
                "target_level",
                "balanced_target_readback",
                "extract_target_level",
                "preset_mode",
            )
        }
        assert _values(state, base) == base
        assert state.intensive_active is True

    async def test_inactive_intensive_is_reported_as_false(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 229, 0, 0, 0])

        state = await _read_flow(client, RoomState(intensive_active=True))

        assert state.intensive_active is False

    async def test_medium_intensive_medium_does_not_flip_to_high(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        state = RoomState()
        for block in (
            [MODE_MANUAL, 229, 0, 0, 0],
            [MODE_MANUAL, 229, 0, MODE_MANUAL, 227],
            [MODE_MANUAL, 229, 0, 0, 0],
        ):
            _seed(unit, mode=block)
            state = await _read_flow(client, state)

        assert state.preset_mode == "medium"

    @pytest.mark.parametrize(("room", "max_airflow"), [(_PLAIN, 100), (_S_PLAIN, 97)])
    def test_airflow_scaling_roundtrips_every_level(
        self, room: RoomConfig, max_airflow: int
    ) -> None:
        for level in range(max_airflow + 1):
            raw = scale_airflow_to_raw(room, level)
            assert 0 <= raw <= 200
            assert scale_raw_level_to_airflow(room, raw) == level

    def test_negative_raw_target_levels_are_rejected(self) -> None:
        state = apply_mode_read(_PLAIN, RoomState(), ModeRead(MODE_UNBALANCED, -5, -1))
        assert state.target_level is None
        assert state.extract_target_level is None

    @pytest.mark.parametrize(
        ("block", "expected_mode", "expected_scheduler"),
        [
            pytest.param(
                ModeRead(MODE_MANUAL, PRESET_MODE_CODE_INTERVAL, 0, 0, 0, 0, 1),
                "interval",
                True,
                id="interval-scheduler-active",
            ),
            pytest.param(
                ModeRead(MODE_SENSOR_CONTROL, MODE_TEMPERATURE_PROGRAM_VALUE, 0, 0, 0, 0, 3),
                "temperature_program",
                False,
                id="temperature-program-scheduler-inactive",
            ),
            pytest.param(
                ModeRead(MODE_MANUAL, PRESET_MODE_CODE_NIGHT, 0, 0, 0, 0, 2),
                "night_ventilation",
                True,
                id="night-ventilation-scheduler-2",
            ),
            pytest.param(
                ModeRead(MODE_MANUAL, PRESET_MODE_CODE_LOW, 0, 0, 0, 0, 4),
                "manual",
                True,
                id="low-scheduler-4",
            ),
            pytest.param(
                ModeRead(MODE_OFF, 0, 0, 0, 0, 0, 0),
                "off",
                False,
                id="off-scheduler-none",
            ),
        ],
    )
    def test_app_programs_and_scheduler_state_decode(
        self,
        block: ModeRead,
        expected_mode: str,
        expected_scheduler: bool,
    ) -> None:
        state = apply_mode_read(_PLAIN, RoomState(extract_air_flow=30, supply_air_flow=30), block)
        assert state.operation_mode == expected_mode
        assert state.time_program_active is expected_scheduler
        assert state.intensive_active is False
        assert state.external_override_active is False

    def test_external_override_preserves_base_state_and_handles_missing_read(self) -> None:
        base = RoomState(
            operation_mode="manual",
            target_level=30,
            balanced_target_readback=30,
            preset_mode="medium",
        )
        overridden = apply_mode_read(_PLAIN, base, ModeRead(0, 0, 0, 12, 60, 0, 1))
        assert overridden.intensive_active is False
        assert overridden.external_override_active is True
        assert overridden.time_program_active is True
        assert overridden.operation_mode == "manual"
        assert overridden.target_level == 30
        assert overridden.preset_mode == "medium"

        # A missing mode read during external override leaves the preserved base untouched.
        assert apply_mode_read(_PLAIN, overridden, None) == overridden

    @pytest.mark.parametrize(
        ("room", "base_state", "expected"),
        [
            pytest.param(_PLAIN, None, CLEAR_INTENSIVE, id="no-base-state"),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", preset_mode="low"),
                (*CLEAR_INTENSIVE, ("mode", MODE_MANUAL), ("current_level", PRESET_MODE_CODE_LOW)),
                id="preset-low",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", preset_mode="intensive", target_level=40),
                (*CLEAR_INTENSIVE, ("mode", MODE_MANUAL), ("current_level", 80)),
                id="ignores-intensive-preset-uses-manual-target",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", preset_mode="extract_only", target_level=0),
                (*CLEAR_INTENSIVE, ("mode", MODE_OFF), ("current_level", 0)),
                id="unknown-preset-code-manual-zero-maps-off",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="off"),
                (*CLEAR_INTENSIVE, ("mode", MODE_OFF), ("current_level", 0)),
                id="off",
            ),
            pytest.param(
                _FC,
                RoomState(operation_mode="humidity_control"),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_SENSOR_CONTROL),
                    ("current_level", MODE_HUMIDITY_CONTROL_VALUE),
                ),
                id="sensor-control-supported",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="humidity_control"),
                CLEAR_INTENSIVE,
                id="sensor-control-unsupported-on-plain",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="interval"),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_MANUAL),
                    ("current_level", PRESET_MODE_CODE_INTERVAL),
                ),
                id="interval-program",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="temperature_program"),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_SENSOR_CONTROL),
                    ("current_level", MODE_TEMPERATURE_PROGRAM_VALUE),
                ),
                id="temperature-program",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="night_ventilation"),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_MANUAL),
                    ("current_level", PRESET_MODE_CODE_NIGHT),
                ),
                id="night-ventilation-program",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="unbalanced", target_level=30, extract_target_level=60),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_UNBALANCED),
                    ("current_level", 60),
                    ("extract_target_level", 120),
                ),
                id="unbalanced-known-targets",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="unbalanced", target_level=30, extract_target_level=None),
                CLEAR_INTENSIVE,
                id="unbalanced-missing-extract",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", target_level=30, balanced_target_readback=35),
                (*CLEAR_INTENSIVE, ("mode", MODE_MANUAL), ("current_level", 70)),
                id="manual-prefers-exact-readback",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", target_level=None),
                CLEAR_INTENSIVE,
                id="manual-unknown-target",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode=None),
                CLEAR_INTENSIVE,
                id="unknown-mode",
            ),
        ],
    )
    def test_clear_intensive_writes_covers_every_base_mode(
        self,
        room: RoomConfig,
        base_state: RoomState | None,
        expected: tuple[tuple[str, int], ...],
    ) -> None:
        assert clear_intensive_writes(room, base_state) == expected


class TestMeltemGatewayMissingRegisterErrors:
    async def test_none_component_values_raise_protocol_error(
        self, link: MockModbusConnection
    ) -> None:
        gateway = MeltemGateway(link.for_unit(1))

        with (
            patch.object(gateway.rf_statistics, "async_update", AsyncMock()),
            pytest.raises(ModbusProtocolError, match="RF counters"),
        ):
            await gateway.async_read_rf_statistics()

        with (
            patch.object(gateway.mac, "async_update", AsyncMock()),
            pytest.raises(ModbusProtocolError, match="MAC registers"),
        ):
            await gateway.async_read_mac()

        with (
            patch.object(gateway.uptime, "async_update", AsyncMock()),
            pytest.raises(ModbusProtocolError, match="uptime register"),
        ):
            await gateway.async_read_uptime()

        with (
            patch.object(gateway.utc_clock, "async_update", AsyncMock()),
            pytest.raises(ModbusProtocolError, match="no valid time"),
        ):
            await gateway.async_read_utc_clock()
