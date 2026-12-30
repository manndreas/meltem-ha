"""Regression guards for Home Assistant recorder and database footprint."""

from __future__ import annotations

import json
import math
from collections import Counter
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock

import pytest
from homeassistant.components.recorder.db_schema import StateAttributes
from homeassistant.components.sensor import (
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import Event, HomeAssistant, State, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity import EntityDescription

from custom_components.meltem_ventilation import const
from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    DATA_HEALTH_DESCRIPTION,
    FILTER_CHECK_RECOMMENDED_DESCRIPTION,
    GATEWAY_CONNECTIVITY_DESCRIPTION,
    ROOM_CONNECTIVITY_DESCRIPTION,
    MeltemDataHealthBinarySensor,
    MeltemFilterCheckRecommendedBinarySensor,
)
from custom_components.meltem_ventilation.button import (
    GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION,
    GATEWAY_SOFT_REBOOT_DESCRIPTION,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.device_settings import DEVICE_SETTING_SPECS
from custom_components.meltem_ventilation.entity import gateway_has_entity, room_has_entity
from custom_components.meltem_ventilation.environment import (
    absolute_humidity,
    dehumidification_possible,
    room_heat_recovery_efficiency,
    room_heat_recovery_efficiency_status,
)
from custom_components.meltem_ventilation.fan import MeltemDirectionalFanEntity
from custom_components.meltem_ventilation.filter_maintenance import (
    FilterChangeRecord,
    FilterCheckConfig,
    FilterMaintenanceStore,
)
from custom_components.meltem_ventilation.models import ReadHealth, RoomConfig, RoomState
from custom_components.meltem_ventilation.number import (
    CONTROL_SETTING_DESCRIPTIONS,
    DEVICE_SETTING_NUMBER_DESCRIPTIONS,
    EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
)
from custom_components.meltem_ventilation.read_health import data_health_attributes
from custom_components.meltem_ventilation.sensor import (
    AIR_CHANGE_RATE_DESCRIPTION,
    APP_SETUP_CODE_DESCRIPTION,
    CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
    GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
    GATEWAY_DIN_COVERAGE_DESCRIPTION,
    GATEWAY_SENSOR_DESCRIPTIONS,
    LAST_FILTER_CHANGE_DESCRIPTION,
    MODBUS_DEVICE_PATH_DESCRIPTION,
    MODBUS_SLAVE_ID_DESCRIPTION,
    MOLD_RISK_DESCRIPTION,
    ROOM_DIAGNOSTIC_DESCRIPTIONS,
    SENSOR_DESCRIPTIONS,
    MeltemCumulativeGatewayDiagnosticSensor,
    MeltemGatewayAggregateSensor,
    MeltemGatewayDiagnosticSensor,
    MeltemGatewayDinCoverageSensor,
    MeltemLastFilterChangeSensor,
    MeltemMoldRiskSensor,
    MeltemSensorEntity,
)
from custom_components.meltem_ventilation.switch import MeltemDeviceSettingSwitch
from custom_components.meltem_ventilation.thermal_energy import (
    GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
    THERMAL_ENERGY_DESCRIPTIONS,
)
from custom_components.meltem_ventilation.ventilation_concept import (
    DinVentilationTargets,
    VentilationConceptEvaluation,
)

from .common import TEST_ENTRY_ID, mock_coordinator, patch_meltem_client, setup_meltem_entry

# ---------------------------------------------------------------------------
#  Entity description tables and expected footprint budgets
# ---------------------------------------------------------------------------

_ROOM_DESCRIPTIONS: dict[str, EntityDescription] = {
    desc.key: desc
    for desc in (
        *SENSOR_DESCRIPTIONS,
        MOLD_RISK_DESCRIPTION,
        AIR_CHANGE_RATE_DESCRIPTION,
        *THERMAL_ENERGY_DESCRIPTIONS,
        *ROOM_DIAGNOSTIC_DESCRIPTIONS,
        LAST_FILTER_CHANGE_DESCRIPTION,
        MODBUS_SLAVE_ID_DESCRIPTION,
        APP_SETUP_CODE_DESCRIPTION,
        *BINARY_SENSOR_DESCRIPTIONS,
        FILTER_CHECK_RECOMMENDED_DESCRIPTION,
        ROOM_CONNECTIVITY_DESCRIPTION,
        DATA_HEALTH_DESCRIPTION,
        *CONTROL_SETTING_DESCRIPTIONS,
        *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
        *DEVICE_SETTING_NUMBER_DESCRIPTIONS,
    )
}
_GATEWAY_DESCRIPTIONS: dict[str, EntityDescription] = {
    desc.key: desc
    for desc in (
        MODBUS_DEVICE_PATH_DESCRIPTION,
        *GATEWAY_SENSOR_DESCRIPTIONS,
        *GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
        GATEWAY_DIN_COVERAGE_DESCRIPTION,
        *GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
        *CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
        GATEWAY_CONNECTIVITY_DESCRIPTION,
        GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION,
        GATEWAY_SOFT_REBOOT_DESCRIPTION,
    )
}
_ALL_SENSOR_DESCRIPTIONS: dict[str, SensorEntityDescription] = {
    desc.key: desc
    for desc in (
        *SENSOR_DESCRIPTIONS,
        MOLD_RISK_DESCRIPTION,
        AIR_CHANGE_RATE_DESCRIPTION,
        *THERMAL_ENERGY_DESCRIPTIONS,
        *ROOM_DIAGNOSTIC_DESCRIPTIONS,
        LAST_FILTER_CHANGE_DESCRIPTION,
        MODBUS_SLAVE_ID_DESCRIPTION,
        APP_SETUP_CODE_DESCRIPTION,
        MODBUS_DEVICE_PATH_DESCRIPTION,
        *GATEWAY_SENSOR_DESCRIPTIONS,
        *GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
        GATEWAY_DIN_COVERAGE_DESCRIPTION,
        *GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
        *CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
    )
}

_DEVICE_SETTING_SWITCH_SPECS = {
    spec.key: spec for spec in DEVICE_SETTING_SPECS if spec.domain == "switch"
}
_DEVICE_SETTING_SWITCH_KEYS: frozenset[str] = frozenset(_DEVICE_SETTING_SWITCH_SPECS)
_DEVICE_SWITCH_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc_voc", slave=2)

# Exact default-enabled and default-disabled entity counts per profile.
# Updating these budgets requires an intentional review of recorder impact.
_EXPECTED_PROFILE_COUNTS: dict[str, tuple[int, int]] = {
    "s_plain": (15, 39),
    "s_f": (21, 54),
    "s_fc": (22, 57),
    "ii_plain": (15, 44),
    "ii_f": (21, 59),
    "ii_fc": (22, 62),
    "ii_fc_voc": (23, 68),
}
_EXPECTED_GATEWAY_COUNTS_PLAIN: tuple[int, int] = (4, 19)
_EXPECTED_GATEWAY_COUNTS_WITH_HUMIDITY: tuple[int, int] = (4, 23)

# 6-unit reference installation: 2x ii_plain, 2x ii_f, 2x ii_fc + gateway.
_REFERENCE_SIX_UNIT_PROFILES: tuple[tuple[str, str, str, int], ...] = (
    ("unit_1", "Hallway", "ii_plain", 2),
    ("unit_2", "Utility", "ii_plain", 3),
    ("unit_3", "Bathroom", "ii_f", 4),
    ("unit_4", "Kitchen", "ii_f", 5),
    ("unit_5", "Living Room", "ii_fc", 6),
    ("unit_6", "Bedroom", "ii_fc", 7),
)
_REFERENCE_SIX_UNIT_ENABLED_TOTAL = 120
_REFERENCE_SIX_UNIT_DISABLED_TOTAL = 353
_ACTIVE_24H_STATE_WRITE_BUDGET = 6_500

# High-churn, secondary config, derived, or optional entities that stay disabled by default.
_MUST_BE_DISABLED_BY_DEFAULT: frozenset[str] = frozenset(
    {
        "airflow_balance",
        "dehumidification_possible",
        "data_health",
        "absolute_humidity_extract_air",
        "absolute_humidity_supply_air",
        "dew_point_extract_air",
        "mold_risk",
        "air_change_rate",
        "heat_recovery_power",
        "heat_loss_power",
        "heat_recovery_energy",
        "heat_loss_energy",
        "co2_supply_air",
        "voc_extract_air",
        "operating_hours",
        "fan_motor_hours",
        "rf_last_seen_age_seconds",
        "rf_signal_strength",
        "last_successful_update",
        "last_filter_change",
        "filter_check_recommended",
        "modbus_slave_id",
        "app_setup_code",
        "rf_comm_status",
        "device_fault",
        "value_error_status",
        *(desc.key for desc in CONTROL_SETTING_DESCRIPTIONS),
        *(desc.key for desc in DEVICE_SETTING_NUMBER_DESCRIPTIONS),
        *_DEVICE_SETTING_SWITCH_KEYS,
        "external_input_level",
        "external_input_on_delay",
        "external_input_run_on",
        "modbus_device_path",
        "gateway_connected_devices",
        "gateway_uptime",
        "gateway_utc_clock",
        "gateway_rf_messages_current_hour",
        "gateway_rf_messages_previous_hour",
        "gateway_rf_load_current_hour",
        "gateway_rf_load_previous_hour",
        "gateway_response_time",
        "gateway_success_rate",
        "gateway_last_answer",
        "gateway_din_ventilation_coverage",
        "gateway_heat_recovery_power",
        "gateway_heat_loss_power",
        "gateway_heat_recovery_energy",
        "gateway_heat_loss_energy",
        "gateway_modbus_attempts_total",
        "gateway_modbus_failures_total",
        "gateway_link_recycles_total",
        "gateway_failed_read_groups_total",
        "gateway_write_issues_total",
        "gateway_reset_diagnostics",
        "gateway_soft_reboot",
    }
)


def _enabled_default(key: str, *, gateway: bool = False) -> bool:
    if not gateway and (spec := _DEVICE_SETTING_SWITCH_SPECS.get(key)) is not None:
        return MeltemDeviceSettingSwitch(
            mock_coordinator(), _DEVICE_SWITCH_ROOM, spec
        ).entity_registry_enabled_default
    desc = (_GATEWAY_DESCRIPTIONS if gateway else _ROOM_DESCRIPTIONS).get(key)
    return True if desc is None else desc.entity_registry_enabled_default


def _reference_rooms() -> list[RoomConfig]:
    return [
        RoomConfig(key=key, name=name, profile=profile, slave=slave)
        for key, name, profile, slave in _REFERENCE_SIX_UNIT_PROFILES
    ]


def _recorded_attrs_for(
    entity_id: str,
    state_value: str,
    attributes: dict[str, Any],
    unrecorded: frozenset[str],
) -> dict[str, Any]:
    """Serialize recorded attributes using Home Assistant's exact recorder logic."""
    state = State(
        entity_id,
        state_value,
        attributes,
        state_info={"unrecorded_attributes": unrecorded},
    )
    event: Event[Any] = Event(
        EVENT_STATE_CHANGED,
        {"entity_id": entity_id, "old_state": None, "new_state": state},
    )
    raw = StateAttributes.shared_attrs_bytes_from_event(event, None)
    parsed = json.loads(raw.decode("utf-8"))
    assert isinstance(parsed, dict)
    return parsed


# ---------------------------------------------------------------------------
#  1. Default-enabled entity count budgets
# ---------------------------------------------------------------------------


class TestDefaultEnabledEntityBudgets:
    @pytest.mark.parametrize("profile", const.MODEL_PROFILES)
    def test_profile_enabled_and_disabled_entity_counts_match_budget(self, profile: str) -> None:
        room = RoomConfig(key="unit_1", name="Unit 1", profile=profile, slave=2)
        enabled = [
            key
            for key in const.ENTITY_DOMAIN_BY_KEY
            if room_has_entity(room, key) and _enabled_default(key)
        ]
        disabled = [
            key
            for key in const.ENTITY_DOMAIN_BY_KEY
            if room_has_entity(room, key) and not _enabled_default(key)
        ]
        assert (len(enabled), len(disabled)) == _EXPECTED_PROFILE_COUNTS[profile]

    def test_gateway_enabled_and_disabled_entity_counts_match_budget(self) -> None:
        plain_rooms = [RoomConfig(key="u1", name="U1", profile="ii_plain", slave=2)]
        humidity_rooms = [RoomConfig(key="u1", name="U1", profile="ii_f", slave=2)]

        for rooms, expected in (
            (plain_rooms, _EXPECTED_GATEWAY_COUNTS_PLAIN),
            (humidity_rooms, _EXPECTED_GATEWAY_COUNTS_WITH_HUMIDITY),
        ):
            enabled = [
                key
                for key in const.GATEWAY_ENTITY_DOMAIN_BY_KEY
                if gateway_has_entity(rooms, key) and _enabled_default(key, gateway=True)
            ]
            disabled = [
                key
                for key in const.GATEWAY_ENTITY_DOMAIN_BY_KEY
                if gateway_has_entity(rooms, key) and not _enabled_default(key, gateway=True)
            ]
            assert (len(enabled), len(disabled)) == expected

    def test_six_unit_reference_installation_entity_budget(self) -> None:
        rooms = _reference_rooms()
        enabled_total = sum(
            1
            for key in const.GATEWAY_ENTITY_DOMAIN_BY_KEY
            if gateway_has_entity(rooms, key) and _enabled_default(key, gateway=True)
        )
        disabled_total = sum(
            1
            for key in const.GATEWAY_ENTITY_DOMAIN_BY_KEY
            if gateway_has_entity(rooms, key) and not _enabled_default(key, gateway=True)
        )
        for room in rooms:
            for key in const.ENTITY_DOMAIN_BY_KEY:
                if not room_has_entity(room, key):
                    continue
                if _enabled_default(key):
                    enabled_total += 1
                else:
                    disabled_total += 1

        assert enabled_total == _REFERENCE_SIX_UNIT_ENABLED_TOTAL
        assert disabled_total == _REFERENCE_SIX_UNIT_DISABLED_TOTAL

    def test_high_churn_diagnostics_and_derived_power_energy_stay_disabled_by_default(self) -> None:
        all_descriptions = {**_ROOM_DESCRIPTIONS, **_GATEWAY_DESCRIPTIONS}
        assert _MUST_BE_DISABLED_BY_DEFAULT <= set(all_descriptions) | _DEVICE_SETTING_SWITCH_KEYS
        for key in sorted(_MUST_BE_DISABLED_BY_DEFAULT):
            if (spec := _DEVICE_SETTING_SWITCH_SPECS.get(key)) is not None:
                enabled = MeltemDeviceSettingSwitch(
                    mock_coordinator(), _DEVICE_SWITCH_ROOM, spec
                ).entity_registry_enabled_default
            else:
                enabled = all_descriptions[key].entity_registry_enabled_default
            assert enabled is False, (
                f"{key} must remain disabled by default to protect the recorder database"
            )


# ---------------------------------------------------------------------------
#  2. _unrecorded_attributes and recorded attribute budgets
# ---------------------------------------------------------------------------


class TestUnrecordedAttributesGuards:
    def test_data_health_excludes_all_extra_attributes_from_recorder(self) -> None:
        room = RoomConfig(key="unit_1", name="Living Room", profile="ii_fc_voc", slave=2)
        now = datetime(2026, 11, 2, 12, 0, tzinfo=UTC)
        state = RoomState(
            group_read_health=tuple(
                (group, ReadHealth(last_attempt=now, last_successful_read=now))
                for group in const.READ_GROUP_ENTITY_KEYS
            )
        )
        attrs = data_health_attributes(
            room,
            state,
            {"airflow_levels": {"status": "confirmed", "updated_at": now.isoformat()}},
        )
        entity = MeltemDataHealthBinarySensor(mock_coordinator(), room)

        assert set(attrs) <= entity._unrecorded_attributes
        recorded = _recorded_attrs_for(
            "binary_sensor.meltem_unit_1_data_health",
            "off",
            dict(attrs),
            entity._unrecorded_attributes,
        )
        assert recorded == {}

    def test_directional_fan_excludes_all_diagnostic_and_ui_attributes_from_recorder(self) -> None:
        room = RoomConfig(key="unit_1", name="Living Room", profile="ii_fc", slave=2)
        coordinator = mock_coordinator(data={"unit_1": RoomState(operation_mode=None)})
        coordinator.effective_levels.return_value = (40, None)
        coordinator.level_source.return_value = const.LEVEL_SOURCE_PENDING
        coordinator.read_group_fresh.return_value = False

        # Check both next_write_fallback and last_write_fallback branches.
        fan = MeltemDirectionalFanEntity(coordinator, room, const.DIRECTION_SUPPLY)
        attrs_next = dict(fan.extra_state_attributes)
        coordinator.level_write_fallback.return_value = const.LEVEL_WRITE_FALLBACK_UNKNOWN_MODE
        attrs_last = dict(fan.extra_state_attributes)

        all_fan_extra_keys = set(attrs_next) | set(attrs_last)
        assert all_fan_extra_keys == {
            "opposite_airflow",
            "opposite_airflow_known",
            "level_source",
            "last_write_fallback",
            "next_write_fallback",
            "operating_mode_known",
            "fan_write_may_override_mode",
        }
        assert all_fan_extra_keys <= fan._unrecorded_attributes
        recorded = _recorded_attrs_for(
            "fan.meltem_unit_1_supply",
            "on",
            {"percentage": 40, **attrs_next, **attrs_last},
            fan._unrecorded_attributes,
        )
        assert recorded == {"percentage": 40}

    @pytest.mark.parametrize("key", ["gateway_response_time", "gateway_success_rate"])
    def test_gateway_transport_diagnostics_exclude_rolling_window_attributes(
        self, key: str
    ) -> None:
        coordinator = mock_coordinator()
        coordinator.client = MagicMock()
        coordinator.client.transport_diagnostics.return_value = {
            "mean_response_time_ms": 42.5,
            "request_success_rate": 100.0,
            "request_sample_count": 321,
            "request_window_seconds": 300.0,
        }
        desc = next(item for item in GATEWAY_SENSOR_DESCRIPTIONS if item.key == key)
        entity = MeltemGatewayDiagnosticSensor(coordinator, TEST_ENTRY_ID, desc)
        attrs = dict(entity.extra_state_attributes or {})

        assert set(attrs) == {"sample_count", "window_seconds"}
        assert set(attrs) <= entity._unrecorded_attributes
        recorded = _recorded_attrs_for(
            f"sensor.meltem_gateway_{key}",
            "100.0",
            attrs,
            entity._unrecorded_attributes,
        )
        assert recorded == {}

    def test_gateway_aggregates_record_only_complete_flag(self) -> None:
        room = RoomConfig(key="unit_1", name="Living Room", profile="ii_f", slave=2)
        coordinator = mock_coordinator(data={"unit_1": RoomState()})
        coordinator.rooms = [room]
        desc = next(
            item
            for item in GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS
            if item.key == "gateway_supply_air_flow"
        )
        entity = MeltemGatewayAggregateSensor(coordinator, TEST_ENTRY_ID, desc)
        attrs = dict(entity.extra_state_attributes)

        assert "unknown_units" in entity._unrecorded_attributes
        recorded = _recorded_attrs_for(
            "sensor.meltem_gateway_supply_air_flow",
            "unknown",
            attrs,
            entity._unrecorded_attributes,
        )
        assert recorded == {"complete": False}

    def test_cumulative_gateway_counters_record_only_period_started_at(self) -> None:
        diagnostics = CumulativeDiagnostics(MagicMock(), None)
        diagnostics.record_request("no_answer")
        diagnostics.record_read_failure("unit_1", "flow")
        diagnostics.record_write_issue("unit_1", "airflow_levels", "failed")
        coordinator = mock_coordinator()
        coordinator.cumulative_diagnostics = diagnostics

        for desc in CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS:
            entity = MeltemCumulativeGatewayDiagnosticSensor(coordinator, TEST_ENTRY_ID, desc)
            attrs = dict(entity.extra_state_attributes or {})
            recorded = _recorded_attrs_for(
                f"sensor.meltem_gateway_{desc.key}",
                str(entity.native_value),
                attrs,
                entity._unrecorded_attributes,
            )
            assert set(recorded) == {"period_started_at"}

    def test_heat_recovery_efficiency_records_only_low_cardinality_status(self) -> None:
        room = RoomConfig(key="unit_1", name="Living Room", profile="ii_f", slave=2)
        desc = next(item for item in SENSOR_DESCRIPTIONS if item.key == "heat_recovery_efficiency")
        state = RoomState(
            outdoor_air_temperature=4.0,
            extract_air_temperature=21.5,
            supply_air_temperature=19.0,
            supply_air_flow=40,
            extract_air_flow=40,
        )
        entity = MeltemSensorEntity(mock_coordinator(data={"unit_1": state}), room, desc)
        assert set(entity.extra_state_attributes or {}) == {"calculation_status"}

    def test_mold_risk_excludes_high_churn_psychrometric_attributes(self) -> None:
        room = RoomConfig(key="unit_1", name="Living Room", profile="ii_f", slave=2)
        state = RoomState(
            extract_air_temperature=21.0,
            humidity_extract_air=60,
            extract_air_flow=30,
        )
        coordinator = mock_coordinator(data={"unit_1": state})
        coordinator.room_surface_temperature.return_value = 15.0
        entity = MeltemMoldRiskSensor(coordinator, room)
        attrs = dict(entity.extra_state_attributes or {})

        assert set(attrs) == {
            "basis",
            "dew_point_c",
            "surface_relative_humidity",
            "dew_point_margin_k",
            "extract_air_moving",
        }
        recorded = _recorded_attrs_for(
            "sensor.meltem_unit_1_mold_risk",
            str(entity.native_value),
            attrs,
            entity._unrecorded_attributes,
        )
        assert recorded == {"basis": "surface_temperature"}

    def test_gateway_din_coverage_excludes_numeric_detail_attributes(self) -> None:
        coordinator = mock_coordinator()
        coordinator.ventilation_concept_evaluation.return_value = VentilationConceptEvaluation(
            targets=DinVentilationTargets(
                moisture_protection_m3h=31.8,
                reduced_m3h=74.2,
                nominal_m3h=106.0,
                intensive_m3h=137.8,
                source="din_formula",
                area_outside_standard_range=False,
            ),
            current_airflow_m3h=80,
            moisture_protection_coverage_pct=251.6,
            nominal_coverage_pct=75.5,
            level_reached="reduced",
            covers_moisture_protection=True,
            covers_nominal=False,
            below_moisture_protection_hours=None,
            under_ventilation_hint=False,
        )
        entity = MeltemGatewayDinCoverageSensor(coordinator, TEST_ENTRY_ID)
        attrs = dict(entity.extra_state_attributes or {})

        expected_unrecorded = {
            "moisture_protection_m3h",
            "reduced_m3h",
            "nominal_m3h",
            "intensive_m3h",
            "moisture_protection_coverage_pct",
            "current_airflow_m3h",
            "below_moisture_protection_hours",
            "total_room_volume_m3",
            "house_air_change_rate",
        }
        assert expected_unrecorded <= entity._unrecorded_attributes
        recorded = _recorded_attrs_for(
            "sensor.meltem_gateway_din_ventilation_coverage",
            str(entity.native_value),
            attrs,
            entity._unrecorded_attributes,
        )
        assert set(recorded) == {
            "source",
            "level_reached",
            "covers_moisture_protection",
            "covers_nominal",
            "under_ventilation_hint",
            "area_outside_standard_range",
        }

    def test_filter_lifecycle_entities_exclude_all_extra_attributes_from_recorder(self) -> None:
        room = RoomConfig(key="unit_1", name="Living Room", profile="ii_plain", slave=2)
        store = MagicMock(spec=FilterMaintenanceStore)
        store.is_check_acknowledged.return_value = False
        store.last_change.return_value = FilterChangeRecord(
            changed_at="2026-10-15T08:00:00+00:00",
            previous_remaining_days=12,
            new_remaining_days=365,
        )
        store.history.return_value = (store.last_change.return_value,)

        coordinator = mock_coordinator()
        coordinator.filter_maintenance = store
        coordinator.filter_check_recommended.return_value = True
        coordinator.filter_check_config.return_value = FilterCheckConfig()
        coordinator.filter_heating_season_hint.return_value = True

        check_entity = MeltemFilterCheckRecommendedBinarySensor(coordinator, room)
        check_attrs = dict(check_entity.extra_state_attributes)
        assert set(check_attrs) == {"acknowledged", "threshold_days", "heating_season_hint"}
        assert set(check_attrs) <= check_entity._unrecorded_attributes
        assert (
            _recorded_attrs_for(
                "binary_sensor.meltem_unit_1_filter_check_recommended",
                "on",
                check_attrs,
                check_entity._unrecorded_attributes,
            )
            == {}
        )

        last_change_entity = MeltemLastFilterChangeSensor(coordinator, room)
        last_change_attrs = dict(last_change_entity.extra_state_attributes or {})
        assert set(last_change_attrs) == {
            "previous_remaining_days",
            "new_remaining_days",
            "history_count",
        }
        assert set(last_change_attrs) <= last_change_entity._unrecorded_attributes
        assert (
            _recorded_attrs_for(
                "sensor.meltem_unit_1_last_filter_change",
                "2026-10-15T08:00:00+00:00",
                last_change_attrs,
                last_change_entity._unrecorded_attributes,
            )
            == {}
        )


# ---------------------------------------------------------------------------
#  3. state_class invariants across all sensors
# ---------------------------------------------------------------------------


class TestSensorStateClassInvariants:
    def test_every_sensor_has_the_expected_state_class_category(self) -> None:
        total_increasing_keys = {
            "operating_hours",
            "fan_motor_hours",
            "heat_recovery_energy",
            "heat_loss_energy",
            "gateway_heat_recovery_energy",
            "gateway_heat_loss_energy",
            "gateway_modbus_attempts_total",
            "gateway_modbus_failures_total",
            "gateway_link_recycles_total",
            "gateway_failed_read_groups_total",
            "gateway_write_issues_total",
        }
        non_statistical_keys = {
            "last_successful_update",
            "last_filter_change",
            "gateway_utc_clock",
            "gateway_last_answer",
            "modbus_slave_id",
            "app_setup_code",
            "modbus_device_path",
            "mold_risk",
        }
        measurement_keys = (
            set(_ALL_SENSOR_DESCRIPTIONS) - total_increasing_keys - non_statistical_keys
        )

        assert total_increasing_keys <= set(_ALL_SENSOR_DESCRIPTIONS)
        assert non_statistical_keys <= set(_ALL_SENSOR_DESCRIPTIONS)
        assert total_increasing_keys.isdisjoint(non_statistical_keys)

        for key in sorted(measurement_keys):
            assert _ALL_SENSOR_DESCRIPTIONS[key].state_class is SensorStateClass.MEASUREMENT, key
        for key in sorted(total_increasing_keys):
            assert _ALL_SENSOR_DESCRIPTIONS[key].state_class is SensorStateClass.TOTAL_INCREASING, (
                key
            )
        for key in sorted(non_statistical_keys):
            assert _ALL_SENSOR_DESCRIPTIONS[key].state_class is None, key


# ---------------------------------------------------------------------------
#  4. Deterministic 6-unit 24-hour footprint simulations
# ---------------------------------------------------------------------------


def _diurnal_room_state(unit_index: int, profile: str, second: int) -> tuple[RoomState, str]:
    """Generate deterministic, realistic diurnal sensor & airflow values for one room."""
    hour = second / 3600.0
    outdoor = round(6.5 - 4.5 * math.cos(2 * math.pi * (hour - 5.0) / 24.0), 1)
    extract_t = round(
        21.2 - 0.7 * math.cos(2 * math.pi * (hour - 6.0 - unit_index * 0.3) / 24.0), 1
    )
    efficiency = 0.85 + 0.01 * math.sin(2 * math.pi * hour / 12.0)
    supply_t = round(outdoor + efficiency * (extract_t - outdoor), 1)
    exhaust_t = round(extract_t - efficiency * (extract_t - outdoor) + 0.5, 1)

    base_rh_ext = 48.0 + 4.0 * math.sin(2 * math.pi * (hour - 8.0) / 24.0)
    if unit_index == 2 and (7.0 <= hour <= 8.0 or 20.0 <= hour <= 21.0):
        window_start = 7.0 if hour < 12.0 else 20.0
        base_rh_ext += 24.0 * math.sin(math.pi * (hour - window_start))
    elif unit_index == 3 and 18.0 <= hour <= 19.5:
        base_rh_ext += 14.0 * math.sin(math.pi * (hour - 18.0) / 1.5)
    rh_ext = int(round(base_rh_ext))
    rh_sup = int(round(40.0 + 5.0 * math.sin(2 * math.pi * (hour - 14.0) / 24.0)))

    if unit_index == 4:
        if 16.0 <= hour <= 24.0:
            co2_raw = 460.0 + 480.0 * max(0.0, math.sin(math.pi * (hour - 16.0) / 8.0))
        elif 7.0 <= hour <= 12.0:
            co2_raw = 460.0 + 80.0 * max(0.0, math.sin(math.pi * (hour - 7.0) / 5.0))
        else:
            co2_raw = 460.0
    elif unit_index == 5:
        night_hour = (hour + 2.0) % 24.0
        co2_raw = (
            450.0 + 500.0 * math.sin(math.pi * night_hour / 9.0) if night_hour <= 9.0 else 450.0
        )
    else:
        co2_raw = 500.0
    co2 = int(round(co2_raw / 5.0) * 5)

    if profile == "ii_plain":
        if 7.5 <= hour < 7.75:
            flow = 80
            intensive = True
        elif 9.0 <= hour < 19.0:
            flow = 40
            intensive = False
        elif 7.0 <= hour < 22.0:
            flow = 30
            intensive = False
        else:
            flow = 20
            intensive = False
        supply_flow = extract_flow = flow
        op_mode = "manual"
        level_source = const.LEVEL_SOURCE_TARGET
    elif profile == "ii_f":
        if rh_ext > 55:
            flow = min(90, 30 + (rh_ext - 55) * 3)
        else:
            flow = 30 if 7.0 <= hour < 22.0 else 20
        supply_flow = flow
        extract_flow = flow + (2 if rh_ext > 60 else 0)
        intensive = False
        op_mode = "humidity_control"
        level_source = const.LEVEL_SOURCE_MEASURED
    else:
        if co2 > 650:
            flow = min(90, 25 + int((co2 - 650) / 10) * 2)
        else:
            flow = 25 if 7.0 <= hour < 22.0 else 20
        supply_flow = extract_flow = flow
        intensive = False
        op_mode = "co2_control"
        level_source = const.LEVEL_SOURCE_MEASURED

    has_humidity = profile != "ii_plain"
    abs_ext = absolute_humidity(extract_t, rh_ext) if has_humidity else None
    abs_sup = absolute_humidity(supply_t, rh_sup) if has_humidity else None
    days_filter = 120 if second < 86_400 - const.FILTER_REFRESH_SECONDS else 119

    return (
        RoomState(
            exhaust_temperature=exhaust_t,
            outdoor_air_temperature=outdoor if has_humidity else None,
            extract_air_temperature=extract_t if has_humidity else None,
            supply_air_temperature=supply_t if has_humidity else None,
            humidity_extract_air=rh_ext if has_humidity else None,
            humidity_supply_air=rh_sup if has_humidity else None,
            absolute_humidity_extract_air=abs_ext,
            absolute_humidity_supply_air=abs_sup,
            co2_extract_air=co2 if profile == "ii_fc" else None,
            extract_air_flow=extract_flow,
            supply_air_flow=supply_flow,
            error_status=False,
            frost_protection_active=False,
            filter_change_due=False,
            operation_mode=op_mode,
            preset_mode="inactive",
            intensive_active=intensive,
            days_until_filter_change=days_filter,
            humidity_starting_point=55 if has_humidity else None,
            humidity_min_level=20 if has_humidity else None,
            humidity_max_level=60 if has_humidity else None,
            co2_starting_point=800 if profile == "ii_fc" else None,
            co2_min_level=20 if profile == "ii_fc" else None,
            co2_max_level=60 if profile == "ii_fc" else None,
        ),
        level_source,
    )


class TestSixUnit24HourFootprint:
    async def test_steady_state_produces_zero_spurious_state_changes(
        self,
        hass: HomeAssistant,
        entity_registry: er.EntityRegistry,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Steady physical inputs across all 120 default-enabled entities emit zero state changes."""
        patch_meltem_client(
            monkeypatch,
            resolve_port=True,
            async_read_gateway_node_count=len(_REFERENCE_SIX_UNIT_PROFILES),
            discover_gateway_units=[slave for _, _, _, slave in _REFERENCE_SIX_UNIT_PROFILES],
        )
        entry = await setup_meltem_entry(
            hass,
            [
                {"key": key, "name": name, "slave": slave, "profile": profile}
                for key, name, profile, slave in _REFERENCE_SIX_UNIT_PROFILES
            ],
            port="/dev/serial/by-id/usb-meltem-footprint",
        )
        try:
            coordinator: MeltemDataUpdateCoordinator = entry.runtime_data.coordinator
            coordinator._polling_stopped = True
            coordinator._async_cancel_poll_timer()

            registered = er.async_entries_for_config_entry(entity_registry, entry.entry_id)
            enabled_entries = [item for item in registered if item.disabled_by is None]
            disabled_entries = [item for item in registered if item.disabled_by is not None]
            assert len(enabled_entries) == _REFERENCE_SIX_UNIT_ENABLED_TOTAL
            assert len(disabled_entries) == _REFERENCE_SIX_UNIT_DISABLED_TOTAL

            base_time = datetime(2026, 11, 2, 0, 0, tzinfo=UTC)
            room_states: dict[str, RoomState] = {}
            for index, room in enumerate(coordinator.rooms):
                state, _ = _diurnal_room_state(index, room.profile, 0)
                room_states[room.key] = replace(
                    state,
                    group_read_health=tuple(
                        (
                            group,
                            ReadHealth(
                                last_attempt=base_time,
                                last_successful_read=base_time,
                                last_success_monotonic=0.0,
                            ),
                        )
                        for group in const.READ_GROUP_ENTITY_KEYS
                    ),
                )
            # Keep monotonic staleness checks anchored cleanly during the steady loop.
            monkeypatch.setattr(
                "custom_components.meltem_ventilation.read_health.time",
                SimpleNamespace(monotonic=lambda: 1.0),
            )
            coordinator.async_set_updated_data(dict(room_states))
            await hass.async_block_till_done()

            state_changed_events: list[str] = []

            @callback
            def _on_state_changed(event: Event[Any]) -> None:
                state_changed_events.append(event.data["entity_id"])

            unsub = hass.bus.async_listen(EVENT_STATE_CHANGED, _on_state_changed)
            try:
                # Simulate 2 hours of 10-second flow polls + 60-second temp/status polls
                # advancing data_health timestamps on every poll while measurements stay flat.
                for step in range(1, 721):
                    now = base_time + timedelta(seconds=step * const.FLOW_REFRESH_SECONDS)
                    for room in coordinator.rooms:
                        health_map = dict(room_states[room.key].group_read_health)
                        health_map["flow"] = ReadHealth(
                            last_attempt=now,
                            last_successful_read=now,
                            last_success_monotonic=1.0,
                        )
                        if (
                            step * const.FLOW_REFRESH_SECONDS
                        ) % const.TEMPERATURE_REFRESH_SECONDS == 0:
                            for group in ("status", "temperature", "air_quality"):
                                health_map[group] = ReadHealth(
                                    last_attempt=now,
                                    last_successful_read=now,
                                    last_success_monotonic=1.0,
                                )
                        room_states[room.key] = replace(
                            room_states[room.key],
                            group_read_health=tuple(health_map.items()),
                        )
                    coordinator.async_set_updated_data(dict(room_states))
                await hass.async_block_till_done()
            finally:
                unsub()

            assert state_changed_events == [], (
                f"Unexpected steady-state EVENT_STATE_CHANGED writes: "
                f"{Counter(state_changed_events)}"
            )
        finally:
            await hass.config_entries.async_unload(entry.entry_id)

    def test_active_24h_diurnal_simulation_stays_within_recorder_budget(self) -> None:
        """Realistic 6-unit active day must stay well under the daily state-write budget."""
        rooms = _reference_rooms()
        previous_state: dict[str, tuple[object, object]] = {}
        writes_by_group: Counter[str] = Counter()
        recorded_fan_attr_blobs: set[str] = set()

        def _record(group: str, entity_key: str, state: object, attrs: object = None) -> None:
            current = (state, attrs)
            if entity_key in previous_state and previous_state[entity_key] != current:
                writes_by_group[group] += 1
            previous_state[entity_key] = current

        for second in range(0, 86_400, const.FLOW_REFRESH_SECONDS):
            step_states = [
                _diurnal_room_state(idx, room.profile, second) for idx, room in enumerate(rooms)
            ]
            total_supply = 0
            total_extract = 0

            for room, (room_state, level_source) in zip(rooms, step_states, strict=True):
                assert room_state.supply_air_flow is not None
                assert room_state.extract_air_flow is not None
                total_supply += room_state.supply_air_flow
                total_extract += room_state.extract_air_flow

                _record("airflow", f"{room.key}.supply_air_flow", room_state.supply_air_flow)
                _record("airflow", f"{room.key}.extract_air_flow", room_state.extract_air_flow)
                _record(
                    "airflow",
                    f"{room.key}.airflow_balance",
                    room_state.supply_air_flow - room_state.extract_air_flow,
                )

                # Directional fans expose live diagnostic attrs, all excluded via
                # _unrecorded_attributes; verify both total state writes and recorded
                # attribute cardinality.
                for direction, own, other in (
                    ("supply", room_state.supply_air_flow, room_state.extract_air_flow),
                    ("extract", room_state.extract_air_flow, room_state.supply_air_flow),
                ):
                    live_attrs = {
                        "percentage": own,
                        "opposite_airflow": other,
                        "opposite_airflow_known": True,
                        "level_source": level_source,
                    }
                    _record(
                        "fans", f"{room.key}.{direction}_level", own > 0, tuple(live_attrs.items())
                    )
                    recorded_blob = json.dumps(
                        _recorded_attrs_for(
                            f"fan.meltem_{room.key}_{direction}",
                            "on" if own > 0 else "off",
                            live_attrs,
                            MeltemDirectionalFanEntity._unrecorded_attributes,
                        ),
                        sort_keys=True,
                    )
                    recorded_fan_attr_blobs.add(recorded_blob)

                _record("controls", f"{room.key}.intensive", room_state.intensive_active)
                _record("controls", f"{room.key}.preset_mode", room_state.preset_mode)
                if room.profile != "ii_plain":
                    _record("controls", f"{room.key}.operation_mode", room_state.operation_mode)
                # Healthy data_health stays gated and emits zero state changes.
                _record("data_health", f"{room.key}.data_health", False)

            _record("gateway_aggregates", "gw.supply", total_supply)
            _record("gateway_aggregates", "gw.extract", total_extract)
            _record("gateway_aggregates", "gw.delta", total_supply - total_extract)

            if second % const.TEMPERATURE_REFRESH_SECONDS == 0:
                for room, (room_state, _src) in zip(rooms, step_states, strict=True):
                    _record(
                        "temperatures",
                        f"{room.key}.exhaust_temperature",
                        room_state.exhaust_temperature,
                    )
                    if room.profile != "ii_plain":
                        _record(
                            "temperatures",
                            f"{room.key}.outdoor_air_temperature",
                            room_state.outdoor_air_temperature,
                        )
                        _record(
                            "temperatures",
                            f"{room.key}.extract_air_temperature",
                            room_state.extract_air_temperature,
                        )
                        _record(
                            "temperatures",
                            f"{room.key}.supply_air_temperature",
                            room_state.supply_air_temperature,
                        )
                        _record(
                            "air_quality",
                            f"{room.key}.humidity_extract_air",
                            room_state.humidity_extract_air,
                        )
                        _record(
                            "air_quality",
                            f"{room.key}.humidity_supply_air",
                            room_state.humidity_supply_air,
                        )
                        _record(
                            "air_quality",
                            f"{room.key}.dehumidification_possible",
                            dehumidification_possible(
                                room_state.absolute_humidity_extract_air,
                                room_state.absolute_humidity_supply_air,
                            ),
                        )
                        _record(
                            "heat_recovery_efficiency",
                            f"{room.key}.heat_recovery_efficiency",
                            room_heat_recovery_efficiency(room_state),
                            room_heat_recovery_efficiency_status(room_state),
                        )
                    if room.profile == "ii_fc":
                        _record(
                            "air_quality",
                            f"{room.key}.co2_extract_air",
                            room_state.co2_extract_air,
                        )

            if second % const.FILTER_REFRESH_SECONDS == 0:
                for room, (room_state, _src) in zip(rooms, step_states, strict=True):
                    _record(
                        "filter_status",
                        f"{room.key}.days_until_filter_change",
                        room_state.days_until_filter_change,
                    )

        total_writes = sum(writes_by_group.values())
        assert writes_by_group["data_health"] == 0
        assert total_writes <= _ACTIVE_24H_STATE_WRITE_BUDGET, (
            f"6-unit 24h state writes ({total_writes}) exceeded budget "
            f"({_ACTIVE_24H_STATE_WRITE_BUDGET}): {dict(writes_by_group)}"
        )
        # Excluding opposite_airflow and level_source keeps recorded fan attribute
        # rows bounded strictly by distinct speed percentages (no Cartesian blow-up).
        assert len(recorded_fan_attr_blobs) <= 50
