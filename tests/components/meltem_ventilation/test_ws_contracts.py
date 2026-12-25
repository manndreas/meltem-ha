"""Runtime contract tests verifying live WS payload builders conform to ``schemas.py``."""

from __future__ import annotations

import inspect
import math
import re
import types
import typing
from collections.abc import Mapping
from dataclasses import replace
from typing import Any, Literal, NotRequired, ReadOnly, Required, TypedDict

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    LEVEL_SOURCE_MEASURED,
    LEVEL_SOURCE_PENDING,
    LEVEL_SOURCE_TARGET,
    LevelSource,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.environment import HeatRecoveryEfficiencyStatus
from custom_components.meltem_ventilation.frontend import (
    build_climate_history_meta_response,
    build_climate_matrix_response,
    build_cross_ventilation_response,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_room_overview_response,
    build_system_health_response,
    build_unit_settings_response,
)
from custom_components.meltem_ventilation.frontend import schemas as ws_schemas
from custom_components.meltem_ventilation.frontend import (
    widgets_maintenance as ws_widgets_maintenance,
)
from custom_components.meltem_ventilation.frontend.const import (
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_SYSTEM_HEALTH,
    WS_TYPE_UNIT_SETTINGS,
)
from custom_components.meltem_ventilation.frontend.schemas import (
    ClimateHistoryMetaPayload,
    ClimateMatrixPayload,
    CrossVentilationPayload,
    FilterMaintenancePayload,
    HouseOverviewPayload,
    RoomOverviewPayload,
    SystemHealthPayload,
    UnitSettingsPayload,
)
from custom_components.meltem_ventilation.gateway_connection import ConnectionType
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    GatewayRfStatistics,
    ReadHealth,
    RoomConfig,
    RoomReadError,
    RoomState,
    WriteStatus,
)
from tools import generate_ws_types

from ._frontend_helpers import (
    attach_loaded_entry,
    register_gateway_entities,
    register_unit_entities,
    ws_call,
)
from .common import clear_optimistic_levels, set_optimistic_levels, with_fresh_read_groups


def _unwrap_annotation(annotation: Any) -> Any:
    """Strip ``TypeAliasType``, ``NotRequired``, ``Required``, ``ReadOnly``, and ``Annotated``."""
    tp = annotation
    while True:
        if isinstance(tp, typing.TypeAliasType):
            tp = tp.__value__
            continue
        origin = typing.get_origin(tp)
        if origin in (NotRequired, Required, ReadOnly, typing.Annotated):
            tp = typing.get_args(tp)[0]
            continue
        return tp


def _key_required_override(annotation: Any) -> bool | None:
    """Return explicit True/False if wrapped in ``Required``/``NotRequired``, else None."""
    tp = annotation
    override: bool | None = None
    while True:
        if isinstance(tp, typing.TypeAliasType):
            tp = tp.__value__
            continue
        origin = typing.get_origin(tp)
        if origin is NotRequired:
            override = False
            tp = typing.get_args(tp)[0]
            continue
        if origin is Required:
            override = True
            tp = typing.get_args(tp)[0]
            continue
        if origin in (ReadOnly, typing.Annotated):
            tp = typing.get_args(tp)[0]
            continue
        return override


def _validate_union(
    value: Any,
    args: tuple[Any, ...],
    tp: Any,
    *,
    path: str,
    visited: set[type[Any]],
) -> None:
    """Validate ``value`` against any branch of a Union, recording only matched TypedDicts."""
    errors: list[str] = []
    ordered = sorted(args, key=lambda a: (a is types.NoneType) if value is not None else False)
    for branch in ordered:
        branch_visited: set[type[Any]] = set()
        try:
            _validate_value(value, branch, path=path, visited=branch_visited)
        except AssertionError as err:
            errors.append(str(err))
        else:
            visited.update(branch_visited)
            return
    raise AssertionError(f"{path}: value {value!r} matched no branch of {tp!r}: {errors}")


def _validate_tuple(
    value: Any,
    args: tuple[Any, ...],
    *,
    path: str,
    visited: set[type[Any]],
) -> None:
    """Validate fixed-length or variadic tuple annotations (accepting JSON list serialization)."""
    assert isinstance(value, (tuple, list)), (
        f"{path}: expected tuple/list, got {type(value).__name__}"
    )
    if len(args) == 2 and args[1] is Ellipsis:
        for idx, item in enumerate(value):
            _validate_value(item, args[0], path=f"{path}[{idx}]", visited=visited)
        return
    assert len(value) == len(args), (
        f"{path}: expected tuple of length {len(args)}, got {len(value)}"
    )
    for idx, (item, item_tp) in enumerate(zip(value, args, strict=True)):
        _validate_value(item, item_tp, path=f"{path}[{idx}]", visited=visited)


def _validate_primitive(value: Any, tp: Any, *, path: str) -> None:
    """Validate scalar primitive types with strict bool vs int/float separation."""
    if tp is bool:
        assert isinstance(value, bool), (
            f"{path}: expected bool, got {value!r} ({type(value).__name__})"
        )
        return
    if tp is int:
        assert isinstance(value, int) and not isinstance(value, bool), (
            f"{path}: expected int (not bool), got {value!r} ({type(value).__name__})"
        )
        return
    if tp is float:
        assert isinstance(value, (int, float)) and not isinstance(value, bool), (
            f"{path}: expected float|int (not bool), got {value!r} ({type(value).__name__})"
        )
        assert math.isfinite(value), f"{path}: expected finite float, got {value!r}"
        return
    if tp is str:
        assert isinstance(value, str), (
            f"{path}: expected str, got {value!r} ({type(value).__name__})"
        )
        return
    assert isinstance(value, tp), f"{path}: expected {tp!r}, got {value!r} ({type(value).__name__})"


def _validate_value(
    value: Any,
    annotation: Any,
    *,
    path: str,
    visited: set[type[Any]],
) -> None:
    """Recursively validate ``value`` against a runtime Python type annotation."""
    tp = _unwrap_annotation(annotation)

    if tp is Any or tp is object:
        return
    if tp is None or tp is types.NoneType:
        assert value is None, f"{path}: expected None, got {value!r} ({type(value).__name__})"
        return
    if typing.is_typeddict(tp):
        assert_matches_typeddict(value, tp, path=path, visited=visited)
        return

    origin = typing.get_origin(tp)
    args = typing.get_args(tp)

    if origin is Literal:
        assert any(type(value) is type(lit) and value == lit for lit in args), (
            f"{path}: value {value!r} not in Literal{args!r}"
        )
        return
    if origin in (typing.Union, types.UnionType):
        _validate_union(value, args, tp, path=path, visited=visited)
        return
    if origin is list:
        assert isinstance(value, list), f"{path}: expected list, got {type(value).__name__}"
        item_tp = args[0] if args else Any
        for idx, item in enumerate(value):
            _validate_value(item, item_tp, path=f"{path}[{idx}]", visited=visited)
        return
    if origin is tuple:
        _validate_tuple(value, args, path=path, visited=visited)
        return
    if origin in (dict, Mapping):
        assert isinstance(value, Mapping), f"{path}: expected dict, got {type(value).__name__}"
        key_tp = args[0] if len(args) >= 1 else Any
        val_tp = args[1] if len(args) >= 2 else Any
        for k, v in value.items():
            _validate_value(k, key_tp, path=f"{path}.key({k!r})", visited=visited)
            _validate_value(v, val_tp, path=f"{path}[{k!r}]", visited=visited)
        return
    _validate_primitive(value, tp, path=path)


def assert_matches_typeddict(
    payload: object,
    schema_cls: type[Any],
    *,
    path: str,
    visited: set[type[Any]] | None = None,
) -> None:
    """Recursively assert that ``payload`` conforms to ``schema_cls`` and all nested types."""
    assert isinstance(payload, Mapping), (
        f"{path}: expected Mapping for {schema_cls.__name__}, got {type(payload).__name__}"
    )
    hints = typing.get_type_hints(schema_cls, include_extras=True)
    base_optional = set(getattr(schema_cls, "__optional_keys__", ()))
    required: set[str] = set()
    optional: set[str] = set()
    for key, hint in hints.items():
        override = _key_required_override(hint)
        if override is False or (override is None and key in base_optional):
            optional.add(key)
        else:
            required.add(key)

    allowed = required | optional
    keys = set(payload.keys())
    missing = required - keys
    extra = keys - allowed
    assert not missing, f"{path}: missing required keys {sorted(missing)}"
    assert not extra, f"{path}: unexpected extra keys {sorted(extra)}"

    local_visited = visited if visited is not None else set()
    local_visited.add(schema_cls)
    for key, val in payload.items():
        _validate_value(val, hints[key], path=f"{path}.{key}", visited=local_visited)


def _all_schema_typeddicts() -> set[type[Any]]:
    """Return every ``TypedDict`` class exported by ``frontend.schemas``."""
    return {obj for _, obj in inspect.getmembers(ws_schemas) if typing.is_typeddict(obj)}


type _SampleTag = Literal["alpha", "beta"]


class _SampleNested(TypedDict):
    flag: bool
    count: int
    ratio: float
    tag: _SampleTag
    opt: NotRequired[str | None]


class _SampleOuter(TypedDict):
    items: list[_SampleNested]
    pair: tuple[float, float]
    extra: ReadOnly[dict[str, int]]


def _build_rich_rooms_and_states() -> tuple[list[RoomConfig], dict[str, RoomState]]:
    """Construct four realistic Meltem rooms covering all profiles, alerts, and telemetry."""
    ts = dt_util.utcnow()
    stale_hours = ReadHealth(
        last_attempt=ts,
        last_successful_read=None,
        consecutive_failures=3,
        last_error="Timeout on /dev/serial/by-id/usb-meltem R00A002",
        last_error_timed_out=True,
    )
    offline_flow = ReadHealth(
        last_attempt=ts,
        last_successful_read=None,
        consecutive_failures=4,
        last_error="No response on slave 5",
        last_error_timed_out=True,
    )

    rooms = [
        RoomConfig(key="slave_2", name="Living Room", profile="ii_fc_voc", slave=2),
        RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3),
        RoomConfig(key="slave_4", name="Bedroom", profile="ii_f", slave=4),
        RoomConfig(key="slave_5", name="Guest", profile="ii_plain", slave=5),
    ]
    living_state = with_fresh_read_groups(
        RoomState(
            supply_air_flow=50,
            extract_air_flow=0,
            target_level=50,
            operation_mode="unbalanced",
            preset_mode="high",
            intensive_active=False,
            frost_protection_active=True,
            error_status=True,
            device_fault=True,
            value_error_status=True,
            extract_air_temperature=22.4,
            supply_air_temperature=19.8,
            outdoor_air_temperature=5.2,
            exhaust_temperature=6.9,
            humidity_extract_air=54,
            humidity_supply_air=39,
            absolute_humidity_extract_air=10.7,
            absolute_humidity_supply_air=6.7,
            co2_extract_air=910,
            voc_supply_air=310,
            voc_extract_air=425,
            humidity_starting_point=55,
            humidity_min_level=20,
            humidity_max_level=75,
            co2_starting_point=800,
            co2_min_level=25,
            co2_max_level=85,
            days_until_filter_change=14,
            filter_change_due=False,
            operating_hours=4320,
            fan_motor_hours=4180,
            rf_signal_strength=-46,
            rf_last_seen_age_seconds=18,
            rf_comm_status=False,
        ),
        "flow",
        "flow_control",
        "intensive",
        "status",
        "temperature",
        "air_quality",
        "control_settings",
        "filter",
        "hours",
        "fan_hours",
        "rf_last_seen",
        "rf_signal",
        "device_fault",
        "value_error",
    ).with_read_health("hours", stale_hours)

    bath_state = with_fresh_read_groups(
        RoomState(
            supply_air_flow=0,
            extract_air_flow=50,
            operation_mode="unbalanced",
            days_until_filter_change=0,
            filter_change_due=True,
            operating_hours=1850,
            fan_motor_hours=1800,
        ),
        "flow",
        "flow_control",
        "filter",
        "hours",
        "fan_hours",
    )

    bedroom_state = with_fresh_read_groups(
        RoomState(
            supply_air_flow=35,
            extract_air_flow=35,
            target_level=35,
            operation_mode="humidity_control",
            preset_mode="medium",
            intensive_active=True,
            frost_protection_active=False,
            extract_air_temperature=20.1,
            supply_air_temperature=18.2,
            outdoor_air_temperature=5.0,
            exhaust_temperature=6.4,
            humidity_extract_air=51,
            humidity_supply_air=38,
            absolute_humidity_extract_air=8.8,
            absolute_humidity_supply_air=5.9,
            humidity_starting_point=60,
            humidity_min_level=15,
            humidity_max_level=65,
            days_until_filter_change=48,
            filter_change_due=False,
        ),
        "flow",
        "flow_control",
        "intensive",
        "status",
        "temperature",
        "air_quality",
        "control_settings",
        "filter",
    )

    guest_state = RoomState().with_read_health("flow", offline_flow)
    states = {
        "slave_2": living_state,
        "slave_3": bath_state,
        "slave_4": bedroom_state,
        "slave_5": guest_state,
    }
    return rooms, states


def _register_rich_entities(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    """Enable baseline and opt-in gateway/unit entities needed for rich payload coverage."""
    gw_ents = register_gateway_entities(
        hass,
        entry,
        [
            ("sensor", "gateway_heat_recovery_power"),
            ("sensor", "gateway_heat_recovery_energy"),
            ("sensor", "gateway_heat_loss_power"),
            ("sensor", "gateway_heat_loss_energy"),
            ("sensor", "gateway_connected_devices"),
            ("sensor", "gateway_uptime"),
            ("sensor", "gateway_rf_load_current_hour"),
            ("sensor", "gateway_rf_messages_current_hour"),
            ("sensor", "gateway_modbus_attempts_total"),
            ("sensor", "gateway_modbus_failures_total"),
            ("sensor", "gateway_link_recycles_total"),
            ("sensor", "gateway_failed_read_groups_total"),
            ("sensor", "gateway_write_issues_total"),
            ("button", "gateway_reset_diagnostics"),
        ],
    )
    hass.states.async_set(gw_ents["gateway_heat_recovery_power"].entity_id, "315.4")
    hass.states.async_set(gw_ents["gateway_heat_recovery_energy"].entity_id, "24.8")
    hass.states.async_set(gw_ents["gateway_heat_loss_power"].entity_id, "48.2")
    hass.states.async_set(gw_ents["gateway_heat_loss_energy"].entity_id, "4.1")

    living_ents = register_unit_entities(
        hass,
        entry,
        "slave_2",
        [
            ("sensor", "supply_air_flow"),
            ("sensor", "extract_air_flow"),
            ("sensor", "outdoor_air_temperature"),
            ("sensor", "supply_air_temperature"),
            ("sensor", "exhaust_temperature"),
            ("sensor", "humidity_extract_air"),
            ("sensor", "humidity_supply_air"),
            ("sensor", "absolute_humidity_extract_air"),
            ("sensor", "absolute_humidity_supply_air"),
            ("binary_sensor", "dehumidification_possible"),
            ("sensor", "co2_extract_air"),
            ("sensor", "voc_supply_air"),
            ("sensor", "voc_extract_air"),
            ("sensor", "heat_recovery_efficiency"),
            ("sensor", "heat_recovery_power"),
            ("sensor", "heat_recovery_energy"),
            ("sensor", "heat_loss_power"),
            ("sensor", "heat_loss_energy"),
            ("sensor", "operating_hours"),
            ("sensor", "fan_motor_hours"),
            ("sensor", "rf_signal_strength"),
            ("sensor", "rf_last_seen_age_seconds"),
            ("binary_sensor", "rf_comm_status"),
            ("binary_sensor", "device_fault"),
            ("binary_sensor", "value_error_status"),
            ("number", "humidity_starting_point"),
            ("number", "humidity_min_level"),
            ("number", "humidity_max_level"),
            ("number", "co2_starting_point"),
            ("number", "co2_min_level"),
            ("number", "co2_max_level"),
        ],
    )
    hass.states.async_set(living_ents["heat_recovery_energy"].entity_id, "14.6")
    hass.states.async_set(living_ents["heat_loss_power"].entity_id, "22.5")
    hass.states.async_set(living_ents["heat_loss_energy"].entity_id, "2.3")

    register_unit_entities(
        hass,
        entry,
        "slave_3",
        [
            ("sensor", "operating_hours"),
            ("sensor", "fan_motor_hours"),
            ("number", "external_input_level"),
        ],
    )
    register_unit_entities(
        hass,
        entry,
        "slave_4",
        [
            ("sensor", "humidity_extract_air"),
            ("sensor", "heat_recovery_efficiency"),
            ("sensor", "heat_recovery_power"),
        ],
    )


async def _setup_rich_meltem_entry(
    hass: HomeAssistant,
) -> tuple[MockConfigEntry, MeltemDataUpdateCoordinator, dict[str, float | int | None]]:
    """Attach a richly populated Meltem entry with faults, write outcomes, and diagnostics."""
    ts = dt_util.utcnow()
    fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
    rooms, states = _build_rich_rooms_and_states()
    transport_diag: dict[str, float | int | None] = {
        "seconds_since_any_answer": 3.0,
        "last_answer_timestamp": ts.timestamp(),
        "mean_response_time_ms": 42.3,
        "request_success_rate": 98.4,
        "request_sample_count": 64,
        "consecutive_timeouts": 1,
        "link_recycles": 2,
    }
    entry, coord = attach_loaded_entry(
        hass,
        rooms=rooms,
        states=states,
        transport_diag=transport_diag,
    )
    _register_rich_entities(hass, entry)

    coord.room_runtime("slave_5").read_failures = 4
    coord.room_runtime("slave_5").last_read_error = RoomReadError(
        "Timeout on /dev/serial/by-id/usb-meltem R00A005", ts
    )
    coord._last_job_error = MeltemModbusError("Lost /dev/serial/by-id/usb-meltem R00A001")
    coord._scheduler.backoff_seconds = 10.0

    # Seed diverse write confirmation states across room controls and settings.
    coord.write_confirmations.record_pending("slave_2", "airflow_levels", (50, 0), baseline=fresh)
    coord.write_confirmations.set_status(
        "slave_2", "airflow_levels", "mismatch", actual_value=(40, 40)
    )
    coord.write_confirmations.record_pending(
        "slave_2", "control_setting:humidity_starting_point", 55, baseline=fresh
    )
    coord.write_confirmations.set_status(
        "slave_2", "control_setting:humidity_starting_point", "confirmed", actual_value=55
    )
    coord.write_confirmations.record_pending(
        "slave_2", "control_setting:co2_starting_point", 800, baseline=fresh
    )
    coord.write_confirmations.set_status(
        "slave_2",
        "control_setting:co2_starting_point",
        "failed",
        error="Bus busy on /dev/serial/by-id/usb-meltem",
    )
    coord.set_external_input_enabled("slave_3", "external_input_level", True)
    coord._optional_reads.store_external_input_value("slave_3", "external_input_level", 65)
    coord.write_confirmations.record_pending(
        "slave_3", "external_input:external_input_level", 65, baseline=fresh
    )
    coord.write_confirmations.set_status(
        "slave_3", "external_input:external_input_level", "pending"
    )
    coord.write_confirmations.record_pending("slave_4", "preset_mode", "medium", baseline=fresh)
    coord.write_confirmations.set_status(
        "slave_4", "preset_mode", "confirmed", actual_value="medium"
    )

    # Seed optional gateway telemetry and cumulative counters.
    coord.optional_gateway_reads["connected_devices"].store_value(4)
    coord.optional_gateway_reads["uptime"].store_value(86_400 * 14)
    coord.optional_gateway_reads["rf_statistics"].store_value(
        GatewayRfStatistics(28, 21, 0.34, 0.27)
    )
    cumulative = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
    cumulative.record_request("success")
    cumulative.record_request("no_answer")
    coord.cumulative_diagnostics = cumulative
    return entry, coord, transport_diag


def test_recursive_typeddict_validator_enforces_strict_contracts() -> None:
    """Verify the recursive validator enforces key exactness, strict bool/int/float, and Literals."""
    visited: set[type[Any]] = set()
    assert_matches_typeddict(
        {
            "items": [{"flag": True, "count": 2, "ratio": 1, "tag": "alpha", "opt": None}],
            "pair": [1.0, 2.5],
            "extra": {"k": 3},
        },
        _SampleOuter,
        path="valid",
        visited=visited,
    )
    assert visited == {_SampleOuter, _SampleNested}

    # NotRequired key may be omitted cleanly.
    assert_matches_typeddict(
        {
            "items": [{"flag": False, "count": 0, "ratio": 0.5, "tag": "beta"}],
            "pair": (1, 2),
            "extra": {},
        },
        _SampleOuter,
        path="omitted_not_required",
    )

    with pytest.raises(AssertionError, match="missing required keys"):
        assert_matches_typeddict({"items": [], "pair": [1, 2]}, _SampleOuter, path="missing")

    with pytest.raises(AssertionError, match="unexpected extra keys"):
        assert_matches_typeddict(
            {"items": [], "pair": [1, 2], "extra": {}, "rogue": 1},
            _SampleOuter,
            path="extra",
        )

    with pytest.raises(AssertionError, match="expected bool"):
        assert_matches_typeddict(
            {
                "items": [{"flag": 1, "count": 2, "ratio": 1.0, "tag": "alpha"}],
                "pair": [1, 2],
                "extra": {},
            },
            _SampleOuter,
            path="int_as_bool",
        )

    with pytest.raises(AssertionError, match="expected int"):
        assert_matches_typeddict(
            {
                "items": [{"flag": True, "count": True, "ratio": 1.0, "tag": "alpha"}],
                "pair": [1, 2],
                "extra": {},
            },
            _SampleOuter,
            path="bool_as_int",
        )

    with pytest.raises(AssertionError, match="expected float"):
        assert_matches_typeddict(
            {
                "items": [{"flag": True, "count": 1, "ratio": False, "tag": "alpha"}],
                "pair": [1, 2],
                "extra": {},
            },
            _SampleOuter,
            path="bool_as_float",
        )

    for bad_float in (math.nan, math.inf, -math.inf):
        with pytest.raises(AssertionError, match="expected finite float"):
            assert_matches_typeddict(
                {
                    "items": [{"flag": True, "count": 1, "ratio": bad_float, "tag": "alpha"}],
                    "pair": [1, 2],
                    "extra": {},
                },
                _SampleOuter,
                path="non_finite_float",
            )

    with pytest.raises(AssertionError, match="Literal"):
        assert_matches_typeddict(
            {
                "items": [{"flag": True, "count": 1, "ratio": 1.5, "tag": "gamma"}],
                "pair": [1, 2],
                "extra": {},
            },
            _SampleOuter,
            path="bad_literal",
        )


def _literal_values(alias: typing.TypeAliasType) -> frozenset[Any]:
    """Extract the literal member values from a PEP 695 ``type X = Literal[...]`` alias."""
    return frozenset(typing.get_args(alias.__value__))


def test_schema_literal_aliases_match_canonical_backend_types() -> None:
    """Ensure local AST-only Literal aliases in ``schemas.py`` never drift from backend types."""
    assert _literal_values(ws_schemas.ConnectionKind) == _literal_values(ConnectionType)
    assert _literal_values(ws_schemas.ConnectionKind) == frozenset(
        {CONNECTION_SERIAL, CONNECTION_RTU_OVER_TCP, CONNECTION_MODBUS_TCP}
    )
    assert _literal_values(ws_schemas.HeatRecoveryStatusKind) == _literal_values(
        HeatRecoveryEfficiencyStatus
    )
    assert _literal_values(ws_schemas.LevelSourceKind) == _literal_values(LevelSource)
    assert _literal_values(ws_schemas.LevelSourceKind) == frozenset(
        {LEVEL_SOURCE_PENDING, LEVEL_SOURCE_TARGET, LEVEL_SOURCE_MEASURED}
    )
    assert _literal_values(ws_schemas.WriteStatusKind) == _literal_values(WriteStatus)
    assert _literal_values(ws_schemas.SettingUnitKind) == frozenset(
        ws_widgets_maintenance._SETTING_UNIT_BY_KEY.values()
    )
    assert _literal_values(ws_schemas.ClimateChartScope) == frozenset({"room", "house"})
    assert _literal_values(ws_schemas.AlertSeverity) == frozenset({"error", "warning", "info"})


def test_schema_exports_match_all_and_generated_ts() -> None:
    """``schemas.__all__`` must match every local schema symbol and every TS export."""
    declared_symbols = {
        name
        for name, obj in inspect.getmembers(ws_schemas)
        if not name.startswith("_")
        and (isinstance(obj, typing.TypeAliasType) or typing.is_typeddict(obj))
    }
    assert ws_schemas.__all__ == sorted(set(ws_schemas.__all__))
    assert set(ws_schemas.__all__) == declared_symbols

    ts_source = generate_ws_types.generate_ts_source()
    exported_ts = set(re.findall(r"^export (?:type|interface) (\w+)\b", ts_source, re.MULTILINE))
    assert exported_ts == declared_symbols


async def test_overview_and_cross_vent_ws_contracts(hass: HomeAssistant) -> None:
    """Validate house overview, room overview, and cross-ventilation payloads against schemas."""
    _entry, coord, transport_diag = await _setup_rich_meltem_entry(hass)

    house_admin = build_house_overview_response(hass, language="en", is_admin=True)
    assert house_admin["found"] is True
    assert house_admin["active_cross_ventilation"]["active"] is True
    assert house_admin["alerts"]
    assert_matches_typeddict(house_admin, HouseOverviewPayload, path="house_overview.admin")

    house_user = build_house_overview_response(hass, language="de", is_admin=False)
    assert_matches_typeddict(house_user, HouseOverviewPayload, path="house_overview.non_admin")

    # Gateway offline alert branch.
    transport_diag["seconds_since_any_answer"] = 120.0
    house_offline = build_house_overview_response(hass, language="en")
    assert any(alert["code"] == "gateway_offline" for alert in house_offline["alerts"])
    assert_matches_typeddict(house_offline, HouseOverviewPayload, path="house_overview.gw_offline")
    transport_diag["seconds_since_any_answer"] = 3.0

    # Room overview across rich VOC/fault unit, balanced HRV/intensive unit, offline unit, and missing.
    hrv_statuses: dict[str, str | None] = {}
    for unit_key, is_admin in (
        ("slave_2", True),
        ("slave_2", False),
        ("slave_4", True),
        ("slave_5", True),
        ("missing_unit", True),
    ):
        room_payload = build_room_overview_response(
            hass, unit=unit_key, language="en", is_admin=is_admin
        )
        if is_admin:
            hrv_statuses[unit_key] = room_payload["heat_recovery_status"]
        assert_matches_typeddict(
            room_payload,
            RoomOverviewPayload,
            path=f"room_overview.{unit_key}.admin_{is_admin}",
        )
    assert hrv_statuses["slave_2"] == "fans_stopped"
    assert hrv_statuses["slave_4"] == "ok"
    assert hrv_statuses["slave_5"] is None

    # Exercise remaining HeatRecoveryStatusKind branches (small ΔT and missing readings).
    original_bedroom = coord.data["slave_4"]
    coord.data["slave_4"] = replace(original_bedroom, outdoor_air_temperature=19.5)
    small_dt_room = build_room_overview_response(hass, unit="slave_4", language="en")
    assert small_dt_room["heat_recovery_status"] == "temperature_spread_too_small"
    assert_matches_typeddict(small_dt_room, RoomOverviewPayload, path="room_overview.small_dt")

    coord.data["slave_4"] = replace(original_bedroom, outdoor_air_temperature=None)
    missing_hrv_room = build_room_overview_response(hass, unit="slave_4", language="en")
    assert missing_hrv_room["heat_recovery_status"] == "missing_readings"
    assert_matches_typeddict(
        missing_hrv_room, RoomOverviewPayload, path="room_overview.missing_hrv"
    )
    coord.data["slave_4"] = original_bedroom

    # Optimistic pending airflow levels exercise level_source="pending" in both room and cross-vent.
    set_optimistic_levels(coord, "slave_2", (55, 0))
    pending_room = build_room_overview_response(hass, unit="slave_2", language="de")
    assert pending_room["level_source"] == "pending"
    assert_matches_typeddict(pending_room, RoomOverviewPayload, path="room_overview.pending")

    cv_admin = build_cross_ventilation_response(hass, language="en", is_admin=True)
    assert cv_admin["active_cross_ventilation"]["active"] is True
    assert_matches_typeddict(cv_admin, CrossVentilationPayload, path="cross_ventilation.admin")

    cv_user = build_cross_ventilation_response(hass, language="de", is_admin=False)
    assert_matches_typeddict(cv_user, CrossVentilationPayload, path="cross_ventilation.non_admin")
    clear_optimistic_levels(coord, "slave_2")


async def test_climate_and_settings_ws_contracts(hass: HomeAssistant) -> None:
    """Validate climate history meta, climate matrix, and unit settings payloads against schemas."""
    _entry, coord, _diag = await _setup_rich_meltem_entry(hass)

    house_meta = build_climate_history_meta_response(hass, scope="house", language="en")
    assert house_meta["found"] is True
    assert house_meta["available_units"]
    assert house_meta["compare_units"]
    assert_matches_typeddict(house_meta, ClimateHistoryMetaPayload, path="climate_meta.house")

    room_meta = build_climate_history_meta_response(
        hass, scope="room", unit="slave_2", language="de"
    )
    assert room_meta["humidity_starting_point"] == 55
    assert room_meta["co2_starting_point"] == 800
    assert_matches_typeddict(room_meta, ClimateHistoryMetaPayload, path="climate_meta.room")

    missing_meta = build_climate_history_meta_response(
        hass, scope="room", unit="missing_unit", language="en"
    )
    assert missing_meta["found"] is False
    assert_matches_typeddict(missing_meta, ClimateHistoryMetaPayload, path="climate_meta.missing")

    set_optimistic_levels(coord, "slave_2", (60, 0))
    matrix = build_climate_matrix_response(hass, language="en")
    assert matrix["found"] is True
    assert len(matrix["units"]) == 4
    assert_matches_typeddict(matrix, ClimateMatrixPayload, path="climate_matrix")
    clear_optimistic_levels(coord, "slave_2")

    for unit_key, is_admin in (
        ("slave_2", True),
        ("slave_2", False),
        ("slave_3", True),
        ("missing_unit", True),
    ):
        settings = build_unit_settings_response(
            hass, unit=unit_key, language="en", is_admin=is_admin
        )
        assert_matches_typeddict(
            settings,
            UnitSettingsPayload,
            path=f"unit_settings.{unit_key}.admin_{is_admin}",
        )


async def test_filter_maintenance_and_system_health_ws_contracts(hass: HomeAssistant) -> None:
    """Validate filter maintenance and system health payloads across admin and transport modes."""
    entry, _coord, _diag = await _setup_rich_meltem_entry(hass)

    filters = build_filter_maintenance_response(hass, language="en")
    assert filters["found"] is True
    assert len(filters["filters"]) == 4
    assert filters["filters"][0]["filter_change_due"] is True
    assert_matches_typeddict(filters, FilterMaintenancePayload, path="filter_maintenance")

    health_admin = build_system_health_response(hass, language="en", is_admin=True)
    assert health_admin["found"] is True
    assert health_admin["gateway"] is not None
    assert health_admin["cumulative"]["any_enabled"] is True
    assert any(u["read_groups"] and u["recent_writes"] for u in health_admin["units"])
    assert_matches_typeddict(health_admin, SystemHealthPayload, path="system_health.serial_admin")

    health_user = build_system_health_response(hass, language="de", is_admin=False)
    assert_matches_typeddict(health_user, SystemHealthPayload, path="system_health.non_admin")

    for conn_type, port, label in (
        (CONNECTION_RTU_OVER_TCP, 5020, "rtu_over_tcp"),
        (CONNECTION_MODBUS_TCP, 502, "modbus_tcp"),
    ):
        hass.config_entries.async_update_entry(
            entry,
            data={
                CONF_CONNECTION_TYPE: conn_type,
                CONF_HOST: "192.0.2.10",
                CONF_NETWORK_PORT: port,
            },
        )
        payload = build_system_health_response(hass, language="en")
        assert payload["gateway"] is not None
        assert payload["gateway"]["connection_type"] == label
        assert_matches_typeddict(payload, SystemHealthPayload, path=f"system_health.{label}")

    hass.config_entries.async_update_entry(entry, data={CONF_PORT: "/dev/serial/by-id/usb-meltem"})


async def test_unloaded_and_full_schema_typeddict_coverage(hass: HomeAssistant) -> None:
    """All 8 builders (unloaded + live WS dispatch) must cover 100% of ``schemas.py`` TypedDicts."""
    visited: set[type[Any]] = set()

    # 1. Unloaded integration returns valid calm empty payloads for all 8 builders.
    unloaded_checks: tuple[tuple[object, type[Any], str], ...] = (
        (
            build_house_overview_response(hass, language="en"),
            HouseOverviewPayload,
            "unloaded.house",
        ),
        (
            build_room_overview_response(hass, unit="slave_2", language="en"),
            RoomOverviewPayload,
            "unloaded.room",
        ),
        (
            build_cross_ventilation_response(hass, language="en"),
            CrossVentilationPayload,
            "unloaded.cross_vent",
        ),
        (
            build_climate_history_meta_response(hass, scope="house", language="en"),
            ClimateHistoryMetaPayload,
            "unloaded.climate_meta",
        ),
        (
            build_climate_matrix_response(hass, language="en"),
            ClimateMatrixPayload,
            "unloaded.climate_matrix",
        ),
        (
            build_unit_settings_response(hass, unit="slave_2", language="en"),
            UnitSettingsPayload,
            "unloaded.unit_settings",
        ),
        (
            build_filter_maintenance_response(hass, language="en"),
            FilterMaintenancePayload,
            "unloaded.filter_maintenance",
        ),
        (
            build_system_health_response(hass, language="en"),
            SystemHealthPayload,
            "unloaded.system_health",
        ),
    )
    for payload, schema_cls, path in unloaded_checks:
        assert_matches_typeddict(payload, schema_cls, path=path, visited=visited)

    # 2. Live rich state dispatched through all 8 registered WS handlers.
    await _setup_rich_meltem_entry(hass)
    live_ws_checks: tuple[tuple[str, dict[str, Any], type[Any], str], ...] = (
        (WS_TYPE_HOUSE_OVERVIEW, {"language": "en"}, HouseOverviewPayload, "ws.house_overview"),
        (
            WS_TYPE_ROOM_OVERVIEW,
            {"unit": "slave_2", "language": "en"},
            RoomOverviewPayload,
            "ws.room_overview",
        ),
        (
            WS_TYPE_CROSS_VENTILATION,
            {"language": "en"},
            CrossVentilationPayload,
            "ws.cross_ventilation",
        ),
        (
            WS_TYPE_CLIMATE_HISTORY_META,
            {"scope": "house", "language": "en"},
            ClimateHistoryMetaPayload,
            "ws.climate_history_meta.house",
        ),
        (
            WS_TYPE_CLIMATE_HISTORY_META,
            {"scope": "room", "unit": "slave_2", "language": "en"},
            ClimateHistoryMetaPayload,
            "ws.climate_history_meta.room",
        ),
        (WS_TYPE_CLIMATE_MATRIX, {"language": "en"}, ClimateMatrixPayload, "ws.climate_matrix"),
        (
            WS_TYPE_UNIT_SETTINGS,
            {"unit": "slave_2", "language": "en"},
            UnitSettingsPayload,
            "ws.unit_settings",
        ),
        (
            WS_TYPE_FILTER_MAINTENANCE,
            {"language": "en"},
            FilterMaintenancePayload,
            "ws.filter_maintenance",
        ),
        (WS_TYPE_SYSTEM_HEALTH, {"language": "en"}, SystemHealthPayload, "ws.system_health"),
    )
    for cmd_type, params, schema_cls, path in live_ws_checks:
        ws_payload = ws_call(hass, cmd_type, **params)
        assert_matches_typeddict(ws_payload, schema_cls, path=path, visited=visited)

    # 3. Meta-assertion: 100% of TypedDicts exported by frontend.schemas must be validated!
    all_schemas = _all_schema_typeddicts()
    assert all_schemas, "Expected TypedDict schemas in frontend.schemas"
    unvisited = sorted(td.__name__ for td in (all_schemas - visited))
    assert not unvisited, (
        f"{len(unvisited)}/{len(all_schemas)} schema TypedDicts were not validated: {unvisited}"
    )
