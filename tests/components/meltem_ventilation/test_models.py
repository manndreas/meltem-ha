"""Tests for shared runtime models, read-health helpers, and refresh plans."""

from __future__ import annotations

from dataclasses import fields, replace
from datetime import UTC, datetime, timedelta
from types import MappingProxyType
from typing import Any, cast

import pytest

from custom_components.meltem_ventilation.const import (
    READ_FAILURE_THRESHOLD,
    READ_GROUP_ENTITY_KEYS,
)
from custom_components.meltem_ventilation.modbus_helpers import (
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    _NON_UNIT_DATA_FIELDS,
    _ROOM_VALUE_FIELDS,
    EMPTY_READ_HEALTH,
    EMPTY_ROOM_STATE,
    MeltemRuntimeData,
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomConfig,
    RoomState,
)

from .common import mock_coordinator

_NOW = datetime(2026, 11, 2, 12, 0, tzinfo=UTC)


class TestRoomConfigSupport:
    def test_unrestricted_room_supports_any_non_empty_iterable(self) -> None:
        room = RoomConfig(key="u1", name="Unit 1", profile="ii_plain", slave=2)

        empty: tuple[str, ...] = ()
        assert room.supports("supply_air_flow") is True
        assert room.supports_any(empty) is False
        assert room.supports_any(key for key in empty) is False
        assert room.supports_any(("supply_air_flow",)) is True
        assert room.supports_any(key for key in ("supply_air_flow", "extract_air_flow")) is True
        assert room.supports_any(("",)) is True

    def test_restricted_room_filters_by_supported_keys(self) -> None:
        room = RoomConfig(
            key="u1",
            name="Unit 1",
            profile="ii_plain",
            slave=2,
            supported_entity_keys=frozenset({"supply_air_flow", "exhaust_temperature"}),
        )

        assert room.supports("supply_air_flow") is True
        assert room.supports("co2_extract_air") is False
        assert room.supports_any(()) is False
        assert room.supports_any(("co2_extract_air", "voc_supply_air")) is False
        assert room.supports_any(key for key in ("co2_extract_air", "supply_air_flow")) is True


class TestReadHealth:
    def test_failed_clamps_consecutive_failures_and_preserves_last_success(self) -> None:
        initial = ReadHealth(
            last_attempt=_NOW,
            last_successful_read=_NOW,
            last_success_monotonic=42.5,
        )

        health = initial
        for step in range(1, READ_FAILURE_THRESHOLD + 2):
            attempt_at = _NOW + timedelta(seconds=step)
            health = health.failed(attempt_at, f"err-{step}", timed_out=step % 2 == 1)
            assert health.last_attempt == attempt_at
            assert health.last_successful_read == _NOW
            assert health.last_success_monotonic == 42.5
            assert health.last_error == f"err-{step}"
            assert health.last_error_timed_out is (step % 2 == 1)
            assert health.consecutive_failures == min(step, READ_FAILURE_THRESHOLD)


class TestReadJobOutcome:
    def test_default_and_empty_errors_share_read_only_mapping(self) -> None:
        default_outcome = ReadJobOutcome()
        empty_outcome = ReadJobOutcome(errors={})

        assert default_outcome.errors == {}
        assert empty_outcome.errors == {}
        assert isinstance(default_outcome.errors, MappingProxyType)
        assert default_outcome.errors is empty_outcome.errors
        with pytest.raises(TypeError):
            cast(dict[str, str], default_outcome.errors)["flow"] = "timeout"

    def test_errors_mapping_is_defensively_copied_and_immutable(self) -> None:
        source = {"flow": "timeout"}
        outcome = ReadJobOutcome(
            recorded_groups=frozenset({"flow", "status"}),
            errors=source,
        )
        source["flow"] = "mutated"
        source["status"] = "injected"

        assert outcome.errors == {"flow": "timeout"}
        assert isinstance(outcome.errors, MappingProxyType)
        assert outcome.recorded_groups & outcome.errors.keys() == frozenset({"flow"})
        with pytest.raises(TypeError):
            cast(dict[str, str], outcome.errors)["flow"] = "changed"

        updated = replace(outcome, answered=True)
        assert updated.answered is True
        assert updated.errors is outcome.errors


class TestRoomState:
    def test_non_unit_fields_are_valid_and_do_not_count_as_has_data(self) -> None:
        state_field_names = {item.name for item in fields(RoomState)}
        assert _NON_UNIT_DATA_FIELDS <= state_field_names
        assert set(_ROOM_VALUE_FIELDS) == state_field_names - _NON_UNIT_DATA_FIELDS

        health = ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)
        bridge_only = RoomState(
            group_read_health=(("rf_signal", health),),
            mode_status_raw=(3, 80, 0),
            rf_comm_status=False,
            device_fault=False,
            value_error_status=False,
            rf_last_seen_age_seconds=5,
            rf_signal_strength=-45,
        )
        assert EMPTY_ROOM_STATE.has_data is False
        assert bridge_only.has_data is False

    @pytest.mark.parametrize("field_name", _ROOM_VALUE_FIELDS)
    def test_every_unit_value_field_sets_has_data(self, field_name: str) -> None:
        sample: Any = (
            "manual"
            if field_name in {"operation_mode", "preset_mode"}
            else False
            if field_name
            in {
                "error_status",
                "filter_change_due",
                "frost_protection_active",
                "intensive_active",
            }
            else 0
        )
        assert RoomState(**{field_name: sample}).has_data is True

    def test_read_health_updates_merge_sort_and_noop_when_empty(self) -> None:
        h1 = ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)
        h2 = ReadHealth(last_attempt=_NOW + timedelta(seconds=1), last_error="timeout")
        h3 = ReadHealth(last_attempt=_NOW + timedelta(seconds=2), last_successful_read=_NOW)

        assert EMPTY_ROOM_STATE.read_health_for("flow") is EMPTY_READ_HEALTH
        assert EMPTY_ROOM_STATE.with_read_health_updates({}) is EMPTY_ROOM_STATE

        state = EMPTY_ROOM_STATE.with_read_health("status", h1).with_read_health_updates(
            {"temperature": h2, "flow": h3, "status": h2}
        )
        assert [key for key, _ in state.group_read_health] == ["flow", "status", "temperature"]
        assert state.read_health_for("flow") == h3
        assert state.read_health_for("status") == h2
        assert state.read_health_for("temperature") == h2
        assert state.read_health_for("hours") is EMPTY_READ_HEALTH

        # without_read_health no-ops on empty input, empty state, and unknown group keys.
        assert EMPTY_ROOM_STATE.without_read_health("flow") is EMPTY_ROOM_STATE
        assert state.without_read_health() is state
        assert state.without_read_health("hours") is state
        trimmed = state.without_read_health("flow")
        assert trimmed.read_health_for("flow") is EMPTY_READ_HEALTH
        assert trimmed.read_health_for("status") == h2


class TestRefreshPlan:
    def test_full_plan_covers_all_read_groups_without_duplicates(self) -> None:
        groups = RefreshPlan().read_groups()

        assert len(groups) == len(set(groups))
        assert set(groups) == set(READ_GROUP_ENTITY_KEYS)

    def test_only_defaults_to_empty_and_selects_requested_groups(self) -> None:
        assert RefreshPlan.only().read_groups() == ()
        assert RefreshPlan.only(refresh_airflow=True).read_groups() == (
            "flow",
            "flow_control",
            "intensive",
        )
        assert RefreshPlan.only(refresh_temperatures=True, refresh_environment=True) == RefreshPlan(
            refresh_airflow=False,
            refresh_temperatures=True,
            refresh_environment=True,
            refresh_status=False,
            refresh_filter=False,
            refresh_operating_hours=False,
            refresh_rf_diagnostics=False,
            refresh_control_settings=False,
        )

    def test_read_groups_for_filters_by_room_supported_entities(self) -> None:
        plain = RoomConfig(
            key="plain",
            name="Plain",
            profile="ii_plain",
            slave=2,
            supported_entity_keys=frozenset(supported_entity_keys_for_profile("ii_plain")),
        )
        fc = RoomConfig(
            key="fc",
            name="FC",
            profile="ii_fc",
            slave=3,
            supported_entity_keys=frozenset(supported_entity_keys_for_profile("ii_fc")),
        )
        empty = RoomConfig(
            key="empty",
            name="Empty",
            profile="ii_plain",
            slave=4,
            supported_entity_keys=frozenset(),
        )

        full = RefreshPlan()
        assert "air_quality" not in full.read_groups_for(plain)
        assert "control_settings" not in full.read_groups_for(plain)
        assert set(full.read_groups_for(fc)) == set(READ_GROUP_ENTITY_KEYS)
        assert full.read_groups_for(empty) == ()


class TestMeltemRuntimeData:
    def test_default_setup_snapshot_is_read_only(self) -> None:
        runtime = MeltemRuntimeData(coordinator=mock_coordinator())

        assert runtime.setup_snapshot == {}
        assert isinstance(runtime.setup_snapshot, MappingProxyType)
        with pytest.raises(TypeError):
            cast(dict[str, object], runtime.setup_snapshot)["port"] = "/dev/ttyACM0"
