"""Runtime contract tests verifying live WS payload builders conform to ``schemas.py``."""

from __future__ import annotations

import asyncio
import inspect
import json
import math
import re
import types
import typing
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field, replace
from enum import StrEnum
from types import MappingProxyType
from typing import Any, Final, Literal, NotRequired, ReadOnly, Required, TypedDict

import pytest
from homeassistant.components.diagnostics import REDACTED
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import floor_registry as fr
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
    DIRECTION_EXTRACT,
    DIRECTION_SUPPLY,
    DOMAIN,
    LEVEL_SOURCE_MEASURED,
    LEVEL_SOURCE_PENDING,
    LEVEL_SOURCE_TARGET,
    LEVEL_WRITE_FALLBACK_BALANCED,
    LEVEL_WRITE_FALLBACK_UNKNOWN_MODE,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    OPERATION_MODE_INACTIVE,
    OPERATION_MODE_INTERVAL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_NIGHT_VENTILATION,
    OPERATION_MODE_OFF,
    OPERATION_MODE_TEMPERATURE_PROGRAM,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_EXTRACT_ONLY,
    PRESET_MODE_INACTIVE,
    PRESET_MODE_INTENSIVE,
    PRESET_MODE_SUPPLY_ONLY,
    Direction,
    LevelSource,
    LevelWriteFallback,
    OperationMode,
    PresetMode,
    RoomSortMode,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.device_settings import DEVICE_SETTING_SPECS
from custom_components.meltem_ventilation.environment import (
    HeatRecoveryEfficiencyStatus,
    MoldRiskBasis,
    MoldRiskLevel,
)
from custom_components.meltem_ventilation.filter_maintenance import (
    FilterCheckMode,
    FilterMaintenanceStore,
)
from custom_components.meltem_ventilation.frontend import (
    _widget_common as ws_widget_common,
)
from custom_components.meltem_ventilation.frontend import (
    async_notify_frontend_update,
    build_climate_history_meta_response,
    build_climate_matrix_response,
    build_cross_ventilation_response,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_room_overview_response,
    build_system_health_response,
    build_unit_schedule_response,
    build_unit_settings_response,
)
from custom_components.meltem_ventilation.frontend import schemas as ws_schemas
from custom_components.meltem_ventilation.frontend import subscriptions as ws_subscriptions
from custom_components.meltem_ventilation.frontend import (
    widgets_maintenance as ws_widgets_maintenance,
)
from custom_components.meltem_ventilation.frontend import (
    widgets_overview as ws_widgets_overview,
)
from custom_components.meltem_ventilation.frontend import ws_api as ws_api_mod
from custom_components.meltem_ventilation.frontend.const import (
    WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
    WS_TYPE_CANCEL_SELF_TEST,
    WS_TYPE_CANCEL_UNIT_PAIRING,
    WS_TYPE_CLEAR_SCHEDULE,
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_COMPLETE_UNIT_PAIRING,
    WS_TYPE_COPY_DEVICE_SETTINGS,
    WS_TYPE_COPY_SCHEDULE,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
    WS_TYPE_DELETE_SCHEDULE_POINT,
    WS_TYPE_DEVICE_CONFIG_HUB,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_INTEGRATION_SETTINGS,
    WS_TYPE_REBOOT_GATEWAY,
    WS_TYPE_REFRESH_SCHEDULE,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
    WS_TYPE_SAVE_SCHEDULE_POINT,
    WS_TYPE_SET_INTEGRATION_SETTINGS,
    WS_TYPE_SET_UNIT_SETTINGS,
    WS_TYPE_START_SELF_TEST,
    WS_TYPE_START_UNIT_PAIRING,
    WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
    WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB,
    WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS,
    WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
    WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE,
    WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
    WS_TYPE_SYNC_DEVICE_SETTINGS,
    WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
    WS_TYPE_SYSTEM_HEALTH,
    WS_TYPE_UNBIND_UNIT,
    WS_TYPE_UNIT_SCHEDULE,
    WS_TYPE_UNIT_SETTINGS,
)
from custom_components.meltem_ventilation.frontend.schemas import (
    AcknowledgeFilterCheckResponsePayload,
    CancelSelfTestResponsePayload,
    ClimateHistoryMetaPayload,
    ClimateMatrixPayload,
    CompleteUnitPairingResponsePayload,
    CopyDeviceSettingsResponsePayload,
    CopyScheduleResponsePayload,
    CrossVentilationPayload,
    DeleteCrossVentFavoriteResponsePayload,
    DeviceConfigHubPayload,
    FilterMaintenancePayload,
    HouseOverviewPayload,
    IntegrationSettingsPayload,
    RebootGatewayResponsePayload,
    RoomOverviewPayload,
    SaveCrossVentFavoriteResponsePayload,
    SetIntegrationSettingsResponsePayload,
    SetUnitSettingsResponsePayload,
    StartSelfTestResponsePayload,
    SyncDeviceSettingsResponsePayload,
    SyncGatewayTimeSettingsResponsePayload,
    SystemHealthPayload,
    UnbindUnitResponsePayload,
    UnitScheduleMutationResponsePayload,
    UnitSchedulePayload,
    UnitSettingsPayload,
)
from custom_components.meltem_ventilation.frontend.widgets import resolve_entry_entity_index
from custom_components.meltem_ventilation.frontend.ws_api import WIDGET_COMMAND_SPECS
from custom_components.meltem_ventilation.gateway_connection import ConnectionType
from custom_components.meltem_ventilation.gateway_pairing import (
    GatewayClockState,
    PairingMode,
    PairingSeriesChoice,
    PairingStatus,
)
from custom_components.meltem_ventilation.identifiers import room_identifier
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    TransportErrorKind,
)
from custom_components.meltem_ventilation.models import (
    GatewayRfStatistics,
    ReadHealth,
    RoomConfig,
    RoomReadError,
    RoomState,
    ScheduleSwitchPoint,
    WriteStatus,
    WriteValue,
)
from custom_components.meltem_ventilation.reference_facts import (
    FilterEndDiscColor,
    FilterNoteKey,
    FilterPosition,
    UnitSeries,
)
from custom_components.meltem_ventilation.schedule import SCHEDULE_MODE_PROFILES
from custom_components.meltem_ventilation.self_test import (
    SelfTestRunner,
    SelfTestRunStatus,
    SelfTestSnapshot,
    SelfTestStepKey,
    SelfTestStepResult,
    SelfTestStepVerdict,
    SelfTestUnitReport,
    SelfTestUnitVerdict,
)
from custom_components.meltem_ventilation.ventilation_concept import (
    DinInsulationLevel,
    VentilationConceptConfig,
    VentilationConceptSource,
    VentilationLevelReached,
    evaluate_ventilation_concept,
)
from tools import generate_ws_types

from ._frontend_helpers import (
    FakeWsConnection,
    attach_loaded_entry,
    register_gateway_entities,
    register_unit_entities,
    ws_call,
    ws_subscribe,
)
from .common import (
    FakeCoordinatorClient,
    clear_optimistic_levels,
    set_optimistic_levels,
    with_fresh_read_groups,
)

_SERIAL_PORT: Final = "/dev/serial/by-id/usb-meltem"
_SETUP_CODES: Final[tuple[str, ...]] = ("R00A001", "R00A002", "R00A005")
_SERIAL_SECRETS: Final[tuple[str, ...]] = (_SERIAL_PORT, *_SETUP_CODES)
_RESERVED_LITERAL_VALUES: Final[Mapping[typing.TypeAliasType, frozenset[str]]] = MappingProxyType(
    {
        ws_schemas.AlertSeverity: frozenset({"info"}),
    }
)


@dataclass(slots=True)
class _ContractCoverage:
    """Tracks validated TypedDicts, non-None fields, and matched Literal alias values."""

    typeddicts: set[type[Any]] = field(default_factory=set)
    non_none_fields: dict[type[Any], set[str]] = field(default_factory=dict)
    literal_values: dict[typing.TypeAliasType, set[object]] = field(default_factory=dict)

    def merge(self, other: _ContractCoverage) -> None:
        self.typeddicts.update(other.typeddicts)
        for schema_cls, fields in other.non_none_fields.items():
            self.non_none_fields.setdefault(schema_cls, set()).update(fields)
        for alias, values in other.literal_values.items():
            self.literal_values.setdefault(alias, set()).update(values)


def _inspect_annotation(
    annotation: Any,
) -> tuple[Any, tuple[typing.TypeAliasType, ...], bool | None]:
    """Unwrap wrappers/aliases, returning ``(inner_type, aliases, required_override)``."""
    tp = annotation
    aliases: list[typing.TypeAliasType] = []
    override: bool | None = None
    while True:
        if isinstance(tp, typing.TypeAliasType):
            aliases.append(tp)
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
        return tp, tuple(aliases), override


def _assert_json_wire_safe(payload: object, *, path: str) -> str:
    """Verify ``payload`` serializes cleanly as strict RFC-8259 JSON without NaN/Infinity."""
    try:
        return json.dumps(payload, allow_nan=False)
    except (TypeError, ValueError) as err:
        raise AssertionError(f"{path}: payload is not strict JSON wire-safe: {err}") from err


def _without_volatile_clock(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Return ``payload`` without wall-clock fields for deterministic one-shot/push comparison."""
    return {k: v for k, v in payload.items() if k not in ws_subscriptions._VOLATILE_CLOCK_KEYS}


def _validate_union(
    value: object,
    args: tuple[Any, ...],
    tp: Any,
    *,
    path: str,
    coverage: _ContractCoverage,
) -> None:
    """Validate ``value`` against any branch of a Union, merging coverage only on match."""
    errors: list[str] = []
    ordered = sorted(args, key=lambda a: (a is types.NoneType) if value is not None else False)
    for branch in ordered:
        branch_coverage = _ContractCoverage()
        try:
            _validate_value(value, branch, path=path, coverage=branch_coverage)
        except AssertionError as err:
            errors.append(str(err))
        else:
            coverage.merge(branch_coverage)
            return
    raise AssertionError(f"{path}: value {value!r} matched no branch of {tp!r}: {errors}")


def _validate_tuple(
    value: object,
    args: tuple[Any, ...],
    *,
    path: str,
    coverage: _ContractCoverage,
) -> None:
    """Validate fixed-length or variadic tuple annotations (accepting JSON list serialization)."""
    assert isinstance(value, (tuple, list)), (
        f"{path}: expected tuple/list, got {type(value).__name__}"
    )
    if len(args) == 2 and args[1] is Ellipsis:
        for idx, item in enumerate(value):
            _validate_value(item, args[0], path=f"{path}[{idx}]", coverage=coverage)
        return
    assert len(value) == len(args), (
        f"{path}: expected tuple of length {len(args)}, got {len(value)}"
    )
    for idx, (item, item_tp) in enumerate(zip(value, args, strict=True)):
        _validate_value(item, item_tp, path=f"{path}[{idx}]", coverage=coverage)


def _validate_primitive(value: object, tp: Any, *, path: str) -> None:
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


def _validate_mapping(
    value: object,
    origin: Any,
    args: tuple[Any, ...],
    *,
    path: str,
    coverage: _ContractCoverage,
) -> None:
    """Validate ``dict`` (strict concrete dict for JSON wire safety) or ``Mapping`` annotations."""
    if origin is dict:
        assert isinstance(value, dict), f"{path}: expected dict, got {type(value).__name__}"
    else:
        assert isinstance(value, Mapping), f"{path}: expected Mapping, got {type(value).__name__}"
    key_tp = args[0] if len(args) >= 1 else Any
    val_tp = args[1] if len(args) >= 2 else Any
    for k, v in value.items():
        _validate_value(k, key_tp, path=f"{path}.key({k!r})", coverage=coverage)
        _validate_value(v, val_tp, path=f"{path}[{k!r}]", coverage=coverage)


def _validate_value(
    value: object,
    annotation: Any,
    *,
    path: str,
    coverage: _ContractCoverage,
) -> None:
    """Recursively validate ``value`` against a runtime Python type annotation."""
    tp, aliases, _ = _inspect_annotation(annotation)

    if tp is Any or tp is object:
        return
    if tp is None or tp is types.NoneType:
        assert value is None, f"{path}: expected None, got {value!r} ({type(value).__name__})"
        return
    if typing.is_typeddict(tp):
        _validate_typeddict(value, tp, path=path, coverage=coverage)
        return

    origin = typing.get_origin(tp)
    args = typing.get_args(tp)

    if origin is Literal:
        assert any(type(value) is type(lit) and value == lit for lit in args), (
            f"{path}: value {value!r} not in Literal{args!r}"
        )
        for alias in aliases:
            coverage.literal_values.setdefault(alias, set()).add(value)
        return
    if origin in (typing.Union, types.UnionType):
        _validate_union(value, args, tp, path=path, coverage=coverage)
        return
    if origin is list:
        assert isinstance(value, list), f"{path}: expected list, got {type(value).__name__}"
        item_tp = args[0] if args else Any
        for idx, item in enumerate(value):
            _validate_value(item, item_tp, path=f"{path}[{idx}]", coverage=coverage)
        return
    if origin is tuple:
        _validate_tuple(value, args, path=path, coverage=coverage)
        return
    if origin in (dict, Mapping):
        _validate_mapping(value, origin, args, path=path, coverage=coverage)
        return
    _validate_primitive(value, tp, path=path)


def _validate_typeddict(
    payload: object,
    schema_cls: type[Any],
    *,
    path: str,
    coverage: _ContractCoverage,
) -> None:
    """Recursively validate ``payload`` against ``schema_cls`` and update ``coverage``."""
    assert isinstance(payload, dict), (
        f"{path}: expected dict for {schema_cls.__name__}, got {type(payload).__name__}"
    )
    hints = typing.get_type_hints(schema_cls, include_extras=True)
    base_optional = set(getattr(schema_cls, "__optional_keys__", ()))
    required: set[str] = set()
    optional: set[str] = set()
    for key, hint in hints.items():
        _, _, override = _inspect_annotation(hint)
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

    coverage.typeddicts.add(schema_cls)
    non_none = coverage.non_none_fields.setdefault(schema_cls, set())
    for key, val in payload.items():
        _validate_value(val, hints[key], path=f"{path}.{key}", coverage=coverage)
        if val is not None:
            non_none.add(key)


def assert_matches_typeddict(
    payload: object,
    schema_cls: type[Any],
    *,
    path: str,
    coverage: _ContractCoverage | None = None,
    forbid_secrets: Iterable[str] = (),
) -> str:
    """Assert ``payload`` conforms to ``schema_cls``, strict JSON wire-safety, and redaction."""
    local_coverage = coverage if coverage is not None else _ContractCoverage()
    _validate_typeddict(payload, schema_cls, path=path, coverage=local_coverage)
    wire_json = _assert_json_wire_safe(payload, path=path)
    for secret in forbid_secrets:
        assert secret not in wire_json, f"{path}: leaked secret {secret!r} in WS payload"
    return wire_json


def _all_schema_typeddicts() -> set[type[Any]]:
    """Return every ``TypedDict`` class declared by ``frontend.schemas``."""
    return {
        obj
        for name, obj in inspect.getmembers(ws_schemas)
        if not name.startswith("_")
        and typing.is_typeddict(obj)
        and getattr(obj, "__module__", None) == ws_schemas.__name__
    }


def _all_schema_literal_aliases() -> set[typing.TypeAliasType]:
    """Return every ``Literal`` type alias declared by ``frontend.schemas``."""
    return {
        obj
        for name, obj in inspect.getmembers(ws_schemas)
        if not name.startswith("_")
        and isinstance(obj, typing.TypeAliasType)
        and typing.get_origin(obj.__value__) is Literal
    }


def _literal_values(alias: typing.TypeAliasType) -> frozenset[Any]:
    """Extract the literal member values from a PEP 695 ``type X = Literal[...]`` alias."""
    return frozenset(typing.get_args(alias.__value__))


def _enum_values(enum_cls: type[StrEnum]) -> frozenset[str]:
    """Extract the wire string values from a ``StrEnum`` class."""
    return frozenset(member.value for member in enum_cls)


type _SampleTag = Literal["alpha", "beta"]
type _SampleNumOrBool = Literal[1, True]


class _SampleNested(TypedDict):
    flag: bool
    count: int
    ratio: float
    tag: _SampleTag
    opt: NotRequired[str | None]


class _SamplePartial(TypedDict, total=False):
    must: Required[str]
    maybe: int


class _SampleUnionA(TypedDict):
    kind: Literal["a"]
    score: int


class _SampleUnionB(TypedDict):
    kind: Literal["b"]
    label: str


class _SampleAnyBox(TypedDict):
    raw: dict[str, Any]


class _SampleOuter(TypedDict):
    items: list[_SampleNested]
    pair: tuple[float, float]
    extra: ReadOnly[dict[str, int]]


class _DashboardSectionContract(TypedDict):
    type: Literal["grid"]
    cards: list[dict[str, Any]]
    column_span: NotRequired[int]


class _DashboardViewContract(TypedDict):
    title: str
    path: str
    icon: str
    type: Literal["sections"]
    max_columns: int
    sections: list[_DashboardSectionContract]
    subview: NotRequired[bool]
    back_path: NotRequired[str]
    show_icon_and_title: NotRequired[bool]


class _DashboardConfigContract(TypedDict):
    title: str
    views: list[_DashboardViewContract]


def _build_rich_self_test_units(
    ts_iso: str,
    *,
    error_secret: str = _SERIAL_PORT,
) -> tuple[SelfTestUnitReport, ...]:
    """Build unit reports exercising every step key, verdict, and nullable self-test field."""
    return (
        SelfTestUnitReport(
            room_key="slave_2",
            slave=2,
            profile="ii_fc_voc",
            verdict="pass",
            started_at=ts_iso,
            finished_at=ts_iso,
            steps=(
                SelfTestStepResult(
                    step="low",
                    target_airflow=20,
                    supply_measured=20,
                    extract_measured=21,
                    supply_deviation=0,
                    extract_deviation=1,
                    settle_seconds=5.2,
                    verdict="pass",
                    detail=None,
                ),
                SelfTestStepResult(
                    step="medium",
                    target_airflow=50,
                    supply_measured=51,
                    extract_measured=49,
                    supply_deviation=1,
                    extract_deviation=-1,
                    settle_seconds=6.0,
                    verdict="pass",
                    detail=None,
                ),
                SelfTestStepResult(
                    step="high",
                    target_airflow=80,
                    supply_measured=79,
                    extract_measured=81,
                    supply_deviation=-1,
                    extract_deviation=1,
                    settle_seconds=7.5,
                    verdict="pass",
                    detail=None,
                ),
            ),
            restored=True,
        ),
        SelfTestUnitReport(
            room_key="slave_3",
            slave=3,
            profile="s_plain",
            verdict="warn",
            started_at=ts_iso,
            finished_at=ts_iso,
            steps=(
                SelfTestStepResult(
                    step="medium",
                    target_airflow=50,
                    supply_measured=58,
                    extract_measured=50,
                    supply_deviation=8,
                    extract_deviation=0,
                    settle_seconds=12.4,
                    verdict="warn",
                    detail="tolerance_warning",
                ),
            ),
            restored=True,
        ),
        SelfTestUnitReport(
            room_key="slave_4",
            slave=4,
            profile="ii_f",
            verdict="fail",
            started_at=ts_iso,
            finished_at=ts_iso,
            steps=(
                SelfTestStepResult(
                    step="high",
                    target_airflow=80,
                    supply_measured=40,
                    extract_measured=40,
                    supply_deviation=-40,
                    extract_deviation=-40,
                    settle_seconds=30.0,
                    verdict="fail",
                    detail="tolerance_exceeded",
                ),
            ),
            restored=False,
            restore_error=f"Restore timeout on {error_secret} R00A002",
        ),
        SelfTestUnitReport(
            room_key="slave_5",
            slave=5,
            profile="ii_plain",
            verdict="skipped",
            started_at=ts_iso,
            finished_at=ts_iso,
            steps=(),
            restored=True,
            skip_reason="frost_protection_active",
        ),
        SelfTestUnitReport(
            room_key="slave_2",
            slave=2,
            profile="ii_fc_voc",
            verdict="aborted",
            started_at=ts_iso,
            finished_at=ts_iso,
            steps=(
                SelfTestStepResult(
                    step="low",
                    target_airflow=20,
                    supply_measured=None,
                    extract_measured=None,
                    supply_deviation=None,
                    extract_deviation=None,
                    settle_seconds=2.5,
                    verdict="aborted",
                    detail="cancelled",
                ),
            ),
            restored=True,
            abort_reason="cancelled",
        ),
    )


def _attach_rich_self_test_runner(
    coord: MeltemDataUpdateCoordinator,
    *,
    ts_iso: str,
    status: SelfTestRunStatus = "completed",
    error_secret: str = _SERIAL_PORT,
) -> SelfTestRunner:
    """Attach a ``SelfTestRunner`` populated with rich unit/step reports onto ``coord``."""
    runner = SelfTestRunner(coord)
    runner._snapshot = SelfTestSnapshot(
        status=status,
        started_at=ts_iso,
        finished_at=None if status == "running" else ts_iso,
        target_room_keys=("slave_2", "slave_3", "slave_4", "slave_5"),
        current_room_key="slave_2" if status == "running" else None,
        current_step="medium" if status == "running" else None,
        completed_units=4,
        total_units=4,
        units=_build_rich_self_test_units(ts_iso, error_secret=error_secret),
    )
    runner._running = status == "running"
    setattr(coord, "self_test", runner)
    return runner


class _WidgetWsParams(TypedDict, total=False):
    language: str
    unit: str
    scope: str
    entry_id: str


class _DashboardWsParams(TypedDict, total=False):
    language: str
    view: str
    section: str
    unit: str
    entry_id: str


@dataclass(frozen=True, slots=True)
class _WidgetContractCase:
    """Declarative WS contract test case pairing one-shot, subscribe, and schema."""

    ws_type: str
    subscribe_type: str
    schema: type[Any]
    params: _WidgetWsParams
    label: str


_WIDGET_CONTRACT_CASES: Final[tuple[_WidgetContractCase, ...]] = (
    _WidgetContractCase(
        WS_TYPE_HOUSE_OVERVIEW,
        WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
        HouseOverviewPayload,
        {"language": "en"},
        "house_overview",
    ),
    _WidgetContractCase(
        WS_TYPE_ROOM_OVERVIEW,
        WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
        RoomOverviewPayload,
        {"unit": "slave_2", "language": "en"},
        "room_overview.slave_2",
    ),
    _WidgetContractCase(
        WS_TYPE_ROOM_OVERVIEW,
        WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
        RoomOverviewPayload,
        {"unit": "slave_4", "language": "en"},
        "room_overview.slave_4",
    ),
    _WidgetContractCase(
        WS_TYPE_CROSS_VENTILATION,
        WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
        CrossVentilationPayload,
        {"language": "en"},
        "cross_ventilation",
    ),
    _WidgetContractCase(
        WS_TYPE_CLIMATE_HISTORY_META,
        WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
        ClimateHistoryMetaPayload,
        {"scope": "house", "language": "en"},
        "climate_history_meta.house",
    ),
    _WidgetContractCase(
        WS_TYPE_CLIMATE_HISTORY_META,
        WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
        ClimateHistoryMetaPayload,
        {"scope": "room", "unit": "slave_2", "language": "en"},
        "climate_history_meta.room",
    ),
    _WidgetContractCase(
        WS_TYPE_CLIMATE_MATRIX,
        WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
        ClimateMatrixPayload,
        {"language": "en"},
        "climate_matrix",
    ),
    _WidgetContractCase(
        WS_TYPE_UNIT_SETTINGS,
        WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
        UnitSettingsPayload,
        {"unit": "slave_2", "language": "en"},
        "unit_settings.slave_2",
    ),
    _WidgetContractCase(
        WS_TYPE_UNIT_SETTINGS,
        WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
        UnitSettingsPayload,
        {"unit": "slave_3", "language": "en"},
        "unit_settings.slave_3",
    ),
    _WidgetContractCase(
        WS_TYPE_UNIT_SCHEDULE,
        WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE,
        UnitSchedulePayload,
        {"unit": "slave_2", "language": "en"},
        "unit_schedule.slave_2",
    ),
    _WidgetContractCase(
        WS_TYPE_DEVICE_CONFIG_HUB,
        WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB,
        DeviceConfigHubPayload,
        {"language": "en"},
        "device_config_hub",
    ),
    _WidgetContractCase(
        WS_TYPE_INTEGRATION_SETTINGS,
        WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS,
        IntegrationSettingsPayload,
        {"language": "en"},
        "integration_settings",
    ),
    _WidgetContractCase(
        WS_TYPE_FILTER_MAINTENANCE,
        WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
        FilterMaintenancePayload,
        {"language": "en"},
        "filter_maintenance",
    ),
    _WidgetContractCase(
        WS_TYPE_SYSTEM_HEALTH,
        WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
        SystemHealthPayload,
        {"language": "en"},
        "system_health",
    ),
)


def _build_rich_rooms_and_states() -> tuple[list[RoomConfig], dict[str, RoomState]]:
    """Construct four realistic Meltem rooms covering all profiles, alerts, and telemetry."""
    ts = dt_util.utcnow()
    stale_hours = ReadHealth(
        last_attempt=ts,
        last_successful_read=None,
        consecutive_failures=3,
        last_error=f"Timeout on {_SERIAL_PORT} R00A002",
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
            extract_target_level=0,
            operation_mode="unbalanced",
            preset_mode="high",
            intensive_active=False,
            external_override_active=False,
            time_program_active=True,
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
            external_override_active=False,
            time_program_active=False,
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
            ("sensor", "gateway_din_ventilation_coverage"),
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
            ("sensor", "dew_point_extract_air"),
            ("sensor", "mold_risk"),
            ("sensor", "air_change_rate"),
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
            ("sensor", "air_change_rate"),
            ("binary_sensor", "filter_check_recommended"),
            ("sensor", "last_filter_change"),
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
            ("switch", "time_program"),
            ("switch", "standby_close_flaps"),
            ("switch", "filter_buzzer_enabled"),
            ("switch", "two_sensor_voc_enabled"),
            ("number", "keypad_low_airflow"),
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
    """Attach a richly populated Meltem entry with faults, all write outcomes, and diagnostics."""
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
        f"Timeout on {_SERIAL_PORT} R00A005", ts
    )
    coord._last_job_error = MeltemModbusError(f"Lost {_SERIAL_PORT} R00A001")
    coord._scheduler.backoff_seconds = 10.0

    # Seed every WriteStatusKind across room controls and settings.
    coord.set_external_input_enabled("slave_3", "external_input_level", True)
    coord._optional_reads.store_external_input_value("slave_3", "external_input_level", 65)
    write_seeds: tuple[
        tuple[str, str, WriteValue, WriteStatus, WriteValue | None, str | None], ...
    ] = (
        ("slave_2", "airflow_levels", (50, 0), WriteStatus.MISMATCH, (40, 40), None),
        (
            "slave_2",
            "control_setting:humidity_starting_point",
            55,
            WriteStatus.CONFIRMED,
            55,
            None,
        ),
        (
            "slave_2",
            "control_setting:humidity_min_level",
            20,
            WriteStatus.UNCONFIRMED,
            None,
            None,
        ),
        (
            "slave_2",
            "control_setting:co2_starting_point",
            800,
            WriteStatus.FAILED,
            None,
            f"Bus busy on {_SERIAL_PORT}",
        ),
        ("slave_3", "external_input:external_input_level", 65, WriteStatus.PENDING, None, None),
        ("slave_4", "preset_mode", "medium", WriteStatus.CONFIRMED, "medium", None),
        (
            "slave_4",
            "operation_mode",
            "humidity_control",
            WriteStatus.UNVERIFIABLE,
            None,
            None,
        ),
        ("slave_4", "airflow_levels", (35, 35), WriteStatus.SUPERSEDED, None, None),
        (
            "slave_5",
            "operation_mode",
            "manual",
            WriteStatus.FAILED,
            None,
            f"Bus error on {_SERIAL_PORT} R00A005",
        ),
        ("slave_2", "time_program", True, WriteStatus.CONFIRMED, True, None),
        (
            "slave_2",
            "device_setting:standby_close_flaps",
            True,
            WriteStatus.FAILED,
            None,
            f"Bus error on {_SERIAL_PORT}",
        ),
    )
    for room_key, write_key, expected, status, actual, error in write_seeds:
        coord.write_confirmations.record_pending(room_key, write_key, expected, baseline=fresh)
        coord.write_confirmations.set_status(
            room_key, write_key, status, actual_value=actual, error=error
        )

    # Seed persistent device config cache (settings across units + full schedule coverage).
    device_config = coord.device_config.store
    for room_key, low, med, high, intensive, dur, pause, flaps, buzzer in (
        ("slave_2", 15, 35, 65, 95, 25, 30, True, True),
        ("slave_3", 20, 40, 60, 80, 15, 60, False, False),
        ("slave_4", 15, 35, 65, 95, 25, 30, True, True),
    ):
        device_config.set_tag(room_key, "keypad_low_airflow", low, synced_at=ts, debounce=False)
        device_config.set_tag(room_key, "keypad_medium_airflow", med, synced_at=ts, debounce=False)
        device_config.set_tag(room_key, "keypad_high_airflow", high, synced_at=ts, debounce=False)
        device_config.set_tag(
            room_key, "intensive_airflow", intensive, synced_at=ts, debounce=False
        )
        device_config.set_tag(room_key, "intensive_duration", dur, synced_at=ts, debounce=False)
        device_config.set_tag(room_key, "standby_pause_time", pause, synced_at=ts, debounce=False)
        device_config.set_tag(room_key, "standby_close_flaps", flaps, synced_at=ts, debounce=False)
        device_config.set_tag(
            room_key, "filter_buzzer_enabled", buzzer, synced_at=ts, debounce=False
        )
    device_config.set_tag(
        "slave_2", "temperature_program_min_temp", 21.5, synced_at=ts, debounce=False
    )
    device_config.set_tag("slave_2", "two_sensor_voc_enabled", True, synced_at=ts, debounce=False)
    schedule_points = [
        ScheduleSwitchPoint(slot=0, day_of_week=0, hour=6, minute=0, mode="off"),
        ScheduleSwitchPoint(slot=1, day_of_week=0, hour=8, minute=0, mode="low"),
        ScheduleSwitchPoint(slot=2, day_of_week=0, hour=10, minute=0, mode="medium"),
        ScheduleSwitchPoint(slot=3, day_of_week=1, hour=7, minute=30, mode="high"),
        ScheduleSwitchPoint(
            slot=4,
            day_of_week=1,
            hour=12,
            minute=0,
            mode="manual",
            supply_airflow=45,
            extract_airflow=45,
        ),
        ScheduleSwitchPoint(
            slot=5,
            day_of_week=2,
            hour=18,
            minute=0,
            mode="unbalanced",
            supply_airflow=50,
            extract_airflow=30,
        ),
        ScheduleSwitchPoint(slot=6, day_of_week=3, hour=20, minute=0, mode="humidity_control"),
        ScheduleSwitchPoint(slot=7, day_of_week=4, hour=21, minute=0, mode="co2_control"),
        ScheduleSwitchPoint(slot=8, day_of_week=5, hour=22, minute=0, mode="automatic"),
    ]
    device_config.set_schedule("slave_2", schedule_points, synced_at=ts, debounce=False)
    device_config.set_schedule("slave_3", [schedule_points[0]], synced_at=ts, debounce=False)
    device_config.set_schedule("slave_4", schedule_points[:2], synced_at=ts, debounce=False)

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
    filter_store = await FilterMaintenanceStore.async_create(hass, entry.entry_id)
    filter_store.observe_days("slave_2", 10, now=ts)
    filter_store.observe_days("slave_2", 365, now=ts)
    filter_store.observe_days("slave_2", 365, now=ts)
    await filter_store.async_acknowledge_check("slave_2", current_days=14, now=ts)
    filter_store.observe_days("slave_3", 5, now=ts)
    filter_store.observe_days("slave_3", 360, now=ts)
    filter_store.observe_days("slave_3", 360, now=ts)
    coord.filter_maintenance = filter_store
    _attach_rich_self_test_runner(coord, ts_iso=ts.isoformat())
    return entry, coord, transport_diag


def _bring_guest_online(coord: MeltemDataUpdateCoordinator) -> None:
    """Bring ``slave_5`` online with fresh airflow and filter readings so house totals complete."""
    coord.room_runtime("slave_5").read_failures = 0
    coord.room_runtime("slave_5").last_read_error = None
    coord.data["slave_5"] = with_fresh_read_groups(
        RoomState(
            supply_air_flow=25,
            extract_air_flow=25,
            operation_mode="manual",
            days_until_filter_change=90,
            filter_change_due=False,
        ),
        "flow",
        "flow_control",
        "filter",
    )


def _validate_dashboard_ws_contracts(
    hass: HomeAssistant,
    *,
    prefix: str,
    loaded: bool,
) -> None:
    """Validate ``WS_TYPE_DASHBOARD_CONFIG`` across full dashboard, view, and section modes."""
    full_payload = ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, language="en")
    assert_matches_typeddict(full_payload, _DashboardConfigContract, path=f"{prefix}.full")
    assert full_payload["views"]

    views = (
        ("overview", "climate", "maintenance", "cross-ventilation", "room")
        if loaded
        else ("overview",)
    )
    for view in views:
        view_params: _DashboardWsParams = {"view": view, "language": "en"}
        if view == "room":
            view_params["unit"] = "slave_2"
        view_payload = ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, **view_params)
        assert_matches_typeddict(view_payload, _DashboardViewContract, path=f"{prefix}.view.{view}")

    sections = ("house", "room", "system_health") if loaded else ("house",)
    for section in sections:
        section_params: _DashboardWsParams = {"section": section, "language": "en"}
        if section == "room":
            section_params["unit"] = "slave_2"
        section_payload = ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, **section_params)
        assert_matches_typeddict(
            section_payload, _DashboardSectionContract, path=f"{prefix}.section.{section}"
        )

    if loaded:
        unknown_payload = ws_call(
            hass, WS_TYPE_DASHBOARD_CONFIG, entry_id="unknown-entry", language="en"
        )
        assert_matches_typeddict(
            unknown_payload, _DashboardConfigContract, path=f"{prefix}.unknown_entry"
        )


def _assert_full_schema_coverage(coverage: _ContractCoverage) -> None:
    """Assert 100% of schema TypedDicts, non-None fields, and reachable Literal values ran."""
    all_schemas = _all_schema_typeddicts()
    assert all_schemas, "Expected TypedDict schemas in frontend.schemas"
    unvisited = sorted(td.__name__ for td in (all_schemas - coverage.typeddicts))
    assert not unvisited, (
        f"{len(unvisited)}/{len(all_schemas)} schema TypedDicts were not validated: {unvisited}"
    )

    missing_non_none: dict[str, list[str]] = {}
    for schema_cls in sorted(all_schemas, key=lambda cls: cls.__name__):
        hints = typing.get_type_hints(schema_cls, include_extras=True)
        seen = coverage.non_none_fields.get(schema_cls, set())
        missing = sorted(set(hints) - seen)
        if missing:
            missing_non_none[schema_cls.__name__] = missing
    assert not missing_non_none, (
        f"Schema TypedDict fields were never validated with a non-None value: {missing_non_none}"
    )

    missing_literals: dict[str, list[Any]] = {}
    for alias in sorted(_all_schema_literal_aliases(), key=lambda a: a.__name__):
        expected = _literal_values(alias) - _RESERVED_LITERAL_VALUES.get(alias, frozenset())
        seen_vals = coverage.literal_values.get(alias, set())
        missing = sorted(expected - seen_vals, key=repr)
        if missing:
            missing_literals[alias.__name__] = missing
    assert not missing_literals, (
        f"Reachable schema Literal values were never emitted and validated: {missing_literals}"
    )


def test_recursive_typeddict_validator_enforces_strict_contracts() -> None:
    """Verify the recursive validator enforces exact keys, strict types, wire safety, and coverage."""

    def _outer(**item_overrides: object) -> dict[str, Any]:
        item: dict[str, object] = {"flag": True, "count": 2, "ratio": 1.0, "tag": "alpha"}
        item.update(item_overrides)
        return {"items": [item], "pair": [1.0, 2.5], "extra": {"k": 3}}

    coverage = _ContractCoverage()
    wire = assert_matches_typeddict(
        _outer(ratio=1, opt=None),
        _SampleOuter,
        path="valid",
        coverage=coverage,
    )
    assert '"alpha"' in wire
    assert coverage.typeddicts == {_SampleOuter, _SampleNested}
    assert coverage.non_none_fields[_SampleNested] == {"flag", "count", "ratio", "tag"}
    assert coverage.literal_values[_SampleTag] == {"alpha"}

    # NotRequired keys may be omitted cleanly; total=False enforces Required overrides.
    assert_matches_typeddict(
        {
            "items": [{"flag": False, "count": 0, "ratio": 0.5, "tag": "beta"}],
            "pair": (1, 2),
            "extra": {},
        },
        _SampleOuter,
        path="omitted_not_required",
    )
    assert_matches_typeddict({"must": "ok"}, _SamplePartial, path="partial_required_only")
    with pytest.raises(AssertionError, match="missing required keys"):
        assert_matches_typeddict({"maybe": 1}, _SamplePartial, path="partial_missing_required")
    with pytest.raises(AssertionError, match="missing required keys"):
        assert_matches_typeddict({"items": [], "pair": [1, 2]}, _SampleOuter, path="missing")
    with pytest.raises(AssertionError, match="unexpected extra keys"):
        assert_matches_typeddict(
            {"items": [], "pair": [1, 2], "extra": {}, "rogue": 1},
            _SampleOuter,
            path="extra",
        )

    # MappingProxyType must be rejected for both TypedDict payloads and concrete dict fields.
    with pytest.raises(AssertionError, match="expected dict"):
        assert_matches_typeddict(
            MappingProxyType({"items": [], "pair": [1, 2], "extra": {}}),
            _SampleOuter,
            path="mapping_proxy_root",
        )
    with pytest.raises(AssertionError, match="expected dict"):
        assert_matches_typeddict(
            {"items": [], "pair": [1, 2], "extra": MappingProxyType({"k": 1})},
            _SampleOuter,
            path="mapping_proxy_field",
        )

    # Strict bool vs int/float separation, finite floats, and Literal validation.
    for overrides, pattern in (
        ({"flag": 1}, "expected bool"),
        ({"count": True}, "expected int"),
        ({"ratio": False}, "expected float"),
        ({"ratio": math.nan}, "expected finite float"),
        ({"ratio": math.inf}, "expected finite float"),
        ({"ratio": -math.inf}, "expected finite float"),
        ({"tag": "gamma"}, "Literal"),
    ):
        with pytest.raises(AssertionError, match=pattern):
            assert_matches_typeddict(_outer(**overrides), _SampleOuter, path=f"bad_{pattern}")

    # Strict JSON wire-safety catches NaN/unserializable values even inside dict[str, Any].
    for bad_raw in ({"x": math.nan}, {"x": object()}):
        with pytest.raises(AssertionError, match="strict JSON wire-safe"):
            assert_matches_typeddict({"raw": bad_raw}, _SampleAnyBox, path="bad_json_any")

    # Literal matching checks exact Python type (False != 0, 1 != True).
    lit_cov = _ContractCoverage()
    _validate_value(1, _SampleNumOrBool, path="lit_int", coverage=lit_cov)
    with pytest.raises(AssertionError, match="Literal"):
        _validate_value(False, Literal[0], path="lit_bool_as_int", coverage=lit_cov)

    # Failed union branches must never pollute coverage.
    union_cov = _ContractCoverage()
    _validate_value(
        {"kind": "b", "label": "ok"},
        _SampleUnionA | _SampleUnionB,
        path="union_backtrack",
        coverage=union_cov,
    )
    assert union_cov.typeddicts == {_SampleUnionB}
    assert _SampleUnionA not in union_cov.non_none_fields

    # Variadic tuples and fixed tuple length checks.
    _validate_value([1, 2, 3], tuple[int, ...], path="variadic_tuple", coverage=union_cov)
    with pytest.raises(AssertionError, match="expected tuple of length 2"):
        _validate_value([1.0], tuple[float, float], path="short_tuple", coverage=union_cov)


def test_schema_literal_aliases_match_canonical_backend_types() -> None:
    """Ensure every local AST-only Literal alias in ``schemas.py`` matches canonical backend sets."""
    canonical_sets: dict[typing.TypeAliasType, tuple[frozenset[Any], ...]] = {
        ws_schemas.AlertSeverity: (
            frozenset({"error", "warning", "info"}),
            frozenset(ws_widgets_overview._ALERT_SEVERITY_RANK),
        ),
        ws_schemas.ClimateChartScope: (
            frozenset({"room", "house"}),
            frozenset(ws_api_mod._CLIMATE_CHART_SCOPES),
        ),
        ws_schemas.ConnectionKind: (
            _enum_values(ConnectionType),
            frozenset({CONNECTION_SERIAL, CONNECTION_RTU_OVER_TCP, CONNECTION_MODBUS_TCP}),
        ),
        ws_schemas.DinInsulationLevelKind: (_literal_values(DinInsulationLevel),),
        ws_schemas.FilterCheckModeKind: (_literal_values(FilterCheckMode),),
        ws_schemas.FilterEndDiscColorKind: (_literal_values(FilterEndDiscColor),),
        ws_schemas.FilterNoteKeyKind: (_literal_values(FilterNoteKey),),
        ws_schemas.FilterPositionKind: (_literal_values(FilterPosition),),
        ws_schemas.GatewayClockStateKind: (
            _literal_values(GatewayClockState) | frozenset({"unknown"}),
        ),
        ws_schemas.HeatRecoveryStatusKind: (_literal_values(HeatRecoveryEfficiencyStatus),),
        ws_schemas.LevelSourceKind: (
            _enum_values(LevelSource),
            frozenset({LEVEL_SOURCE_PENDING, LEVEL_SOURCE_TARGET, LEVEL_SOURCE_MEASURED}),
            frozenset(ws_widget_common._LEVEL_SOURCE_WIRE),
        ),
        ws_schemas.MoldRiskBasis: (_literal_values(MoldRiskBasis),),
        ws_schemas.MoldRiskLevel: (_literal_values(MoldRiskLevel),),
        ws_schemas.PairingModeKind: (
            _literal_values(PairingMode),
            frozenset(ws_api_mod._PAIRING_MODES),
        ),
        ws_schemas.PairingSeriesKind: (
            _literal_values(PairingSeriesChoice),
            frozenset(ws_api_mod._PAIRING_SERIES_CHOICES),
        ),
        ws_schemas.PairingStatusKind: (_literal_values(PairingStatus),),
        ws_schemas.RoomSortModeKind: (_literal_values(RoomSortMode),),
        ws_schemas.ScheduleModeKind: (frozenset(SCHEDULE_MODE_PROFILES),),
        ws_schemas.SelfTestStepKey: (_literal_values(SelfTestStepKey),),
        ws_schemas.SelfTestStepVerdict: (_literal_values(SelfTestStepVerdict),),
        ws_schemas.SelfTestUnitVerdict: (_literal_values(SelfTestUnitVerdict),),
        ws_schemas.SelfTestRunStatus: (_literal_values(SelfTestRunStatus),),
        ws_schemas.SettingUnitKind: (
            frozenset(ws_widgets_maintenance._SETTING_UNIT_BY_KEY.values())
            | frozenset(spec.unit for spec in DEVICE_SETTING_SPECS if spec.unit),
        ),
        ws_schemas.TransportErrorKind: (_literal_values(TransportErrorKind),),
        ws_schemas.UnitSeriesKind: (_literal_values(UnitSeries),),
        ws_schemas.VentilationConceptSource: (_literal_values(VentilationConceptSource),),
        ws_schemas.VentilationLevelReached: (_literal_values(VentilationLevelReached),),
        ws_schemas.WriteStatusKind: (
            _enum_values(WriteStatus),
            frozenset(ws_widget_common._WRITE_STATUS_WIRE),
            frozenset(ws_widget_common._WRITE_STATUS_PRIORITY),
            frozenset(ws_widgets_maintenance._WRITE_SEVERITY_ORDER),
        ),
    }
    assert set(canonical_sets) == _all_schema_literal_aliases()
    for alias, expected_groups in canonical_sets.items():
        actual = _literal_values(alias)
        for expected in expected_groups:
            assert actual == expected, f"Drift in {alias.__name__}: {actual!r} != {expected!r}"


def test_domain_strenums_stay_in_lockstep_with_constants_and_wire_literals() -> None:
    """Verify domain StrEnum members match module constants and produce plain str wire values."""
    enum_constant_bindings: dict[type[StrEnum], tuple[StrEnum, ...]] = {
        ConnectionType: (CONNECTION_SERIAL, CONNECTION_RTU_OVER_TCP, CONNECTION_MODBUS_TCP),
        OperationMode: (
            OPERATION_MODE_INACTIVE,
            OPERATION_MODE_OFF,
            OPERATION_MODE_MANUAL,
            OPERATION_MODE_UNBALANCED,
            OPERATION_MODE_HUMIDITY_CONTROL,
            OPERATION_MODE_CO2_CONTROL,
            OPERATION_MODE_AUTOMATIC,
            OPERATION_MODE_INTERVAL,
            OPERATION_MODE_TEMPERATURE_PROGRAM,
            OPERATION_MODE_NIGHT_VENTILATION,
        ),
        PresetMode: (
            PRESET_MODE_INACTIVE,
            PresetMode.LOW,
            PresetMode.MEDIUM,
            PresetMode.HIGH,
            PRESET_MODE_INTENSIVE,
            PRESET_MODE_EXTRACT_ONLY,
            PRESET_MODE_SUPPLY_ONLY,
        ),
        Direction: (DIRECTION_SUPPLY, DIRECTION_EXTRACT),
        LevelSource: (LEVEL_SOURCE_PENDING, LEVEL_SOURCE_TARGET, LEVEL_SOURCE_MEASURED),
        LevelWriteFallback: (LEVEL_WRITE_FALLBACK_BALANCED, LEVEL_WRITE_FALLBACK_UNKNOWN_MODE),
        WriteStatus: tuple(WriteStatus),
    }
    for enum_cls, bound_constants in enum_constant_bindings.items():
        assert issubclass(enum_cls, StrEnum)
        assert tuple(enum_cls) == bound_constants
        for member in enum_cls:
            assert isinstance(member, enum_cls)
            assert str(member) == member.value

    assert ws_widget_common.level_source_wire(None) is None
    for source in LevelSource:
        wire_source = ws_widget_common.level_source_wire(source)
        assert type(wire_source) is str
        assert wire_source == source.value
        assert wire_source in typing.get_args(ws_schemas.LevelSourceKind.__value__)

    for status in WriteStatus:
        wire_status = ws_widget_common.write_status_wire(status)
        assert type(wire_status) is str
        assert wire_status == status.value
        assert wire_status in typing.get_args(ws_schemas.WriteStatusKind.__value__)

    assert _enum_values(ConnectionType) == frozenset(
        typing.get_args(ws_schemas.ConnectionKind.__value__)
    )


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
    assert house_admin["totals_complete"] is False
    guest_admin = next(u for u in house_admin["units"] if u["key"] == "slave_5")
    assert guest_admin["write_status"] == "failed"
    assert guest_admin["write_status_detail"] is not None
    assert REDACTED in guest_admin["write_status_detail"]
    assert_matches_typeddict(
        house_admin,
        HouseOverviewPayload,
        path="house_overview.admin",
        forbid_secrets=_SERIAL_SECRETS,
    )

    house_user = build_house_overview_response(hass, language="de", is_admin=False)
    guest_user = next(u for u in house_user["units"] if u["key"] == "slave_5")
    assert guest_user["write_status"] == "failed"
    assert guest_user["write_status_detail"] is None
    assert_matches_typeddict(
        house_user,
        HouseOverviewPayload,
        path="house_overview.non_admin",
        forbid_secrets=_SERIAL_SECRETS,
    )

    # Gateway offline alert branch.
    transport_diag["seconds_since_any_answer"] = 120.0
    house_offline = build_house_overview_response(hass, language="en")
    assert any(alert["code"] == "gateway_offline" for alert in house_offline["alerts"])
    assert_matches_typeddict(house_offline, HouseOverviewPayload, path="house_overview.gw_offline")
    transport_diag["seconds_since_any_answer"] = 3.0

    # Room overview across rich VOC/fault unit, balanced HRV/intensive unit, offline unit, and missing.
    hrv_statuses: dict[str, str | None] = {}
    level_sources: dict[str, str | None] = {}
    for unit_key, is_admin in (
        ("slave_2", True),
        ("slave_2", False),
        ("slave_3", True),
        ("slave_4", True),
        ("slave_5", True),
        ("slave_5", False),
        ("missing_unit", True),
    ):
        room_payload = build_room_overview_response(
            hass, unit=unit_key, language="en", is_admin=is_admin
        )
        if is_admin:
            hrv_statuses[unit_key] = room_payload["heat_recovery_status"]
            level_sources[unit_key] = room_payload["level_source"]
        assert_matches_typeddict(
            room_payload,
            RoomOverviewPayload,
            path=f"room_overview.{unit_key}.admin_{is_admin}",
            forbid_secrets=_SERIAL_SECRETS,
        )
        if unit_key == "slave_5" and not is_admin:
            assert room_payload["write_status_detail"] is None
    assert hrv_statuses["slave_2"] == "fans_stopped"
    assert hrv_statuses["slave_4"] == "ok"
    assert hrv_statuses["slave_5"] is None
    assert level_sources["slave_2"] == "target"
    assert level_sources["slave_3"] == "measured"
    assert level_sources["slave_4"] == "target"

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
    assert_matches_typeddict(
        cv_admin,
        CrossVentilationPayload,
        path="cross_ventilation.admin",
        forbid_secrets=_SERIAL_SECRETS,
    )

    cv_user = build_cross_ventilation_response(hass, language="de", is_admin=False)
    cv_guest = next(u for u in cv_user["units"] if u["key"] == "slave_5")
    assert cv_guest["write_status_detail"] is None
    assert_matches_typeddict(
        cv_user,
        CrossVentilationPayload,
        path="cross_ventilation.non_admin",
        forbid_secrets=_SERIAL_SECRETS,
    )
    clear_optimistic_levels(coord, "slave_2")

    # All units online exercises totals_complete=True and non-None aggregate airflow ints.
    _bring_guest_online(coord)
    house_complete = build_house_overview_response(hass, language="en")
    assert house_complete["totals_complete"] is True
    assert house_complete["total_supply_air_flow"] == 110
    assert house_complete["total_extract_air_flow"] == 110
    assert house_complete["total_airflow_balance"] == 0
    assert_matches_typeddict(
        house_complete, HouseOverviewPayload, path="house_overview.totals_complete"
    )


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
            forbid_secrets=_SERIAL_SECRETS,
        )
        if unit_key == "slave_2":
            co2_start = next(
                f for f in settings["co2_settings"] if f["key"] == "co2_starting_point"
            )
            hum_min = next(
                f for f in settings["humidity_settings"] if f["key"] == "humidity_min_level"
            )
            assert hum_min["write_status"] == "unconfirmed"
            assert hum_min["write_status_detail"] is not None
            assert co2_start["write_status"] == "failed"
            if is_admin:
                assert settings["device_url"] is not None
                assert co2_start["write_status_detail"] is not None
                assert REDACTED in co2_start["write_status_detail"]
            else:
                assert settings["device_url"] is None
                assert co2_start["write_status_detail"] is None

    for unit_key, expected_found in (("slave_2", True), ("missing_unit", False)):
        sched = build_unit_schedule_response(hass, unit=unit_key, language="en", is_admin=True)
        assert sched["found"] is expected_found
        assert 0 <= sched["today_minute_of_day"] < 1440
        assert_matches_typeddict(
            sched,
            UnitSchedulePayload,
            path=f"unit_schedule.{unit_key}",
            forbid_secrets=_SERIAL_SECRETS,
        )

    # Complete house totals populate non-None float flow values in house climate history meta.
    _bring_guest_online(coord)
    complete_meta = build_climate_history_meta_response(hass, scope="house", language="en")
    assert complete_meta["live"]["supply_air_flow"] == 110.0
    assert complete_meta["live"]["extract_air_flow"] == 110.0
    assert complete_meta["live"]["airflow_balance"] == 0.0
    assert_matches_typeddict(
        complete_meta, ClimateHistoryMetaPayload, path="climate_meta.house_complete"
    )


async def test_filter_maintenance_and_system_health_ws_contracts(hass: HomeAssistant) -> None:
    """Validate filter maintenance and system health payloads across admin and transport modes."""
    entry, coord, _diag = await _setup_rich_meltem_entry(hass)

    filters = build_filter_maintenance_response(hass, language="en", is_admin=True)
    assert filters["found"] is True
    assert filters["can_manage"] is True
    assert filters["check_threshold_days"] == 182
    assert len(filters["filters"]) == 4
    assert filters["filters"][0]["filter_change_due"] is True
    assert [g["series"] for g in filters["reference_guides"]] == ["m_wrg_ii", "m_wrg_s"]
    assert_matches_typeddict(filters, FilterMaintenancePayload, path="filter_maintenance.admin")

    filters_user = build_filter_maintenance_response(hass, language="de", is_admin=False)
    assert filters_user["can_manage"] is False
    assert_matches_typeddict(
        filters_user, FilterMaintenancePayload, path="filter_maintenance.non_admin"
    )

    health_admin = build_system_health_response(hass, language="en", is_admin=True)
    assert health_admin["found"] is True
    assert health_admin["gateway"] is not None
    assert health_admin["gateway"]["connection_type"] == "serial"
    assert health_admin["gateway"]["last_job_error"] is not None
    assert REDACTED in health_admin["gateway"]["last_job_error"]
    assert health_admin["cumulative"]["any_enabled"] is True
    assert any(u["read_groups"] and u["recent_writes"] for u in health_admin["units"])
    assert health_admin["issue_report_url"] is not None
    assert health_admin["issue_report_url"].startswith("https://github.com/")
    assert health_admin["self_test"] is not None
    assert health_admin["self_test"]["status"] == "completed"
    failed_st_unit = next(u for u in health_admin["self_test"]["units"] if u["verdict"] == "fail")
    assert failed_st_unit["restore_error"] is not None
    assert REDACTED in failed_st_unit["restore_error"]
    assert_matches_typeddict(
        health_admin,
        SystemHealthPayload,
        path="system_health.serial_admin",
        forbid_secrets=_SERIAL_SECRETS,
    )

    health_user = build_system_health_response(hass, language="de", is_admin=False)
    assert health_user["integration_url"] is None
    assert health_user["repairs_url"] is None
    assert health_user["issue_report_url"] is None
    assert health_user["self_test"] is None
    assert health_user["gateway"] is not None
    assert health_user["gateway"]["device_url"] is None
    assert health_user["gateway"]["last_job_error"] is None
    assert all(
        u["device_url"] is None and u["last_room_error"] is None for u in health_user["units"]
    )
    assert all(rg["last_error"] is None for u in health_user["units"] for rg in u["read_groups"])
    assert health_user["cumulative"]["reset_button_entity_id"] is None
    assert_matches_typeddict(
        health_user,
        SystemHealthPayload,
        path="system_health.non_admin",
        forbid_secrets=_SERIAL_SECRETS,
    )

    tcp_host = "192.0.2.10"
    coord._last_job_error = MeltemModbusError(f"Connection refused to {tcp_host} R00A001")
    _attach_rich_self_test_runner(coord, ts_iso=dt_util.utcnow().isoformat(), error_secret=tcp_host)
    for conn_type, port, label in (
        (CONNECTION_RTU_OVER_TCP, 5020, "rtu_over_tcp"),
        (CONNECTION_MODBUS_TCP, 502, "modbus_tcp"),
    ):
        hass.config_entries.async_update_entry(
            entry,
            data={
                CONF_CONNECTION_TYPE: conn_type,
                CONF_HOST: tcp_host,
                CONF_NETWORK_PORT: port,
            },
        )
        payload = build_system_health_response(hass, language="en", is_admin=True)
        assert payload["gateway"] is not None
        assert payload["gateway"]["connection_type"] == label
        assert payload["gateway"]["last_job_error"] is not None
        assert REDACTED in payload["gateway"]["last_job_error"]
        assert payload["issue_report_url"] is not None
        assert_matches_typeddict(
            payload,
            SystemHealthPayload,
            path=f"system_health.{label}",
            forbid_secrets=(tcp_host, *_SETUP_CODES),
        )


async def test_ws_payloads_sanitize_non_finite_numbers(hass: HomeAssistant) -> None:
    """Every WS widget builder must sanitize NaN/Infinity inputs into strict finite JSON."""
    entry, coord, transport_diag = await _setup_rich_meltem_entry(hass)
    entity_index = resolve_entry_entity_index(hass, entry.entry_id, ("slave_2", "slave_4"))

    # Poison room telemetry, HA thermal sensor states, transport stats, backoff, and RF stats.
    coord.data["slave_2"] = replace(
        coord.data["slave_2"],
        extract_air_temperature=math.nan,
        supply_air_temperature=math.inf,
        outdoor_air_temperature=-math.inf,
        exhaust_temperature=math.nan,
        absolute_humidity_extract_air=math.inf,
        absolute_humidity_supply_air=-math.inf,
    )
    coord.data["slave_4"] = replace(coord.data["slave_4"], outdoor_air_temperature=math.nan)

    for gw_key, bad_state in (
        ("gateway_heat_recovery_power", "nan"),
        ("gateway_heat_recovery_energy", "inf"),
        ("gateway_heat_loss_power", "-inf"),
        ("gateway_heat_loss_energy", "NaN"),
    ):
        hass.states.async_set(entity_index.gateway[gw_key], bad_state)
    for unit_key, bad_state in (
        ("heat_recovery_power", "nan"),
        ("heat_recovery_energy", "inf"),
        ("heat_loss_power", "-inf"),
        ("heat_loss_energy", "NaN"),
    ):
        hass.states.async_set(entity_index.units["slave_2"][unit_key], bad_state)

    transport_diag["mean_response_time_ms"] = math.nan
    transport_diag["request_success_rate"] = math.inf
    transport_diag["last_answer_timestamp"] = -math.inf
    transport_diag["seconds_since_any_answer"] = math.nan
    coord._scheduler.backoff_seconds = math.inf
    coord.optional_gateway_reads["rf_statistics"].store_value(
        GatewayRfStatistics(28, 21, math.nan, math.inf)
    )
    runner = getattr(coord, "self_test", None)
    assert isinstance(runner, SelfTestRunner)
    ts_iso = dt_util.utcnow().isoformat()
    runner._snapshot = SelfTestSnapshot(
        status="completed",
        started_at=ts_iso,
        finished_at=ts_iso,
        target_room_keys=("slave_2",),
        completed_units=1,
        total_units=1,
        units=(
            SelfTestUnitReport(
                room_key="slave_2",
                slave=2,
                profile="ii_fc_voc",
                verdict="pass",
                started_at=ts_iso,
                finished_at=ts_iso,
                steps=(
                    SelfTestStepResult(
                        step="low",
                        target_airflow=20,
                        supply_measured=20,
                        extract_measured=20,
                        supply_deviation=0,
                        extract_deviation=0,
                        settle_seconds=math.nan,
                        verdict="pass",
                        detail=None,
                    ),
                ),
                restored=True,
            ),
        ),
    )

    payloads: dict[str, dict[str, Any]] = {}
    for case in _WIDGET_CONTRACT_CASES:
        payload = ws_call(hass, case.ws_type, **case.params)
        assert_matches_typeddict(payload, case.schema, path=f"non_finite.{case.label}")
        payloads[case.label] = payload

    house = payloads["house_overview"]
    assert house["outdoor_air_temperature"] is None
    assert house["heat_recovery_energy_kwh"] is None
    assert house["heat_loss_energy_kwh"] is None
    assert house["gateway_connected"] is None

    living = payloads["room_overview.slave_2"]
    assert living["extract_air_temperature"] is None
    assert living["supply_air_temperature"] is None
    assert living["outdoor_air_temperature"] is None
    assert living["exhaust_temperature"] is None
    assert living["dehumidification_possible"] is None
    assert living["heat_recovery_efficiency"] is None

    gw = payloads["system_health"]["gateway"]
    assert gw is not None
    assert gw["connected"] is None
    assert gw["mean_response_time_ms"] is None
    assert gw["request_success_rate"] is None
    assert gw["last_answer_iso"] is None
    assert gw["backoff_seconds"] is None
    assert gw["rf_load_current_hour"] is None


def _validate_transport_error_kinds(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    coord: MeltemDataUpdateCoordinator,
    coverage: _ContractCoverage,
) -> None:
    """Exercise all 6 ``TransportErrorKind`` Literal arms across serial and TCP link modes."""
    err_variants: tuple[tuple[str, dict[str, object], MeltemModbusError], ...] = (
        (
            "serial_open",
            {CONF_PORT: _SERIAL_PORT},
            MeltemConnectionError("Could not open serial port"),
        ),
        (
            "tcp_connect",
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "192.0.2.10",
                CONF_NETWORK_PORT: 5020,
            },
            MeltemConnectionError("Connection refused"),
        ),
        ("gateway_timeout", {CONF_PORT: _SERIAL_PORT}, MeltemConnectionError("Gateway timed out")),
        ("unit_timeout", {CONF_PORT: _SERIAL_PORT}, MeltemModbusError("No answer from unit")),
        (
            "read_quarantined",
            {CONF_PORT: _SERIAL_PORT},
            MeltemReadQuarantinedError("Reads are paused"),
        ),
        ("modbus_error", {CONF_PORT: _SERIAL_PORT}, MeltemModbusError("Unexpected CRC error")),
    )
    for err_label, entry_data, job_err in err_variants:
        hass.config_entries.async_update_entry(entry, data=entry_data)
        coord._last_job_error = job_err
        sh_payload = build_system_health_response(hass, language="en", is_admin=True)
        assert sh_payload["gateway"] is not None
        assert sh_payload["gateway"]["last_job_error_kind"] == err_label
        forbid = ("192.0.2.10", *_SETUP_CODES) if err_label == "tcp_connect" else _SERIAL_SECRETS
        assert_matches_typeddict(
            sh_payload,
            SystemHealthPayload,
            path=f"live.system_health.err_{err_label}",
            coverage=coverage,
            forbid_secrets=forbid,
        )
    hass.config_entries.async_update_entry(entry, data={CONF_PORT: _SERIAL_PORT})


async def _exercise_set_integration_settings(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    coverage: _ContractCoverage,
) -> None:
    """Exercise all integration-settings WS mutations and floor_name str/None variants."""
    floor = fr.async_get(hass).async_create("Ground Floor", level=0)
    area = ar.async_get(hass).async_create("Living Area", floor_id=floor.floor_id)
    dev_reg = dr.async_get(hass)
    slave2_device = dev_reg.async_get_device_by_identifier(
        room_identifier("slave_2"), entry.entry_id
    )
    assert slave2_device is not None
    dev_reg.async_update_device(slave2_device.id, area_id=area.id)

    set_int_handler, set_int_schema = hass.data["websocket_api"][WS_TYPE_SET_INTEGRATION_SETTINGS]
    for patch_idx, settings_patch in enumerate(
        (
            {
                "room_sort_mode": "floor_and_name",
                "living_area_m2": 120.0,
                "din_insulation_level": "high",
                "planner_moisture_protection_m3h": 35.0,
                "planner_reduced_m3h": 75.0,
                "planner_nominal_m3h": 115.0,
                "planner_intensive_m3h": 150.0,
                "outdoor_temperature_entity": "sensor.outdoor_ext",
                "room_volumes_m3": {"slave_2": 60.0},
                "surface_temperature_entities": {"slave_2": "sensor.wall_living"},
                "filter_check_mode": "off",
                "filter_check_days": 150,
                "filter_heating_season_hint": False,
                "max_requests_per_second": 3.0,
            },
            {
                "room_sort_mode": "name",
                "din_insulation_level": "low",
                "filter_check_mode": "half_year",
            },
            {
                "room_sort_mode": "slave",
                "filter_check_mode": "custom",
            },
            {
                "room_sort_mode": "custom",
                "room_order": ["slave_4", "slave_2"],
            },
        ),
        start=300,
    ):
        conn = FakeWsConnection(is_admin=True)
        set_int_handler(
            hass,
            conn,
            set_int_schema(
                {
                    "id": patch_idx,
                    "type": WS_TYPE_SET_INTEGRATION_SETTINGS,
                    "settings": settings_patch,
                }
            ),
        )
        await hass.async_block_till_done()
        assert conn.errors == []
        assert_matches_typeddict(
            conn.results[0][1],
            SetIntegrationSettingsResponsePayload,
            path=f"live.ws.set_integration_settings.{patch_idx}",
            coverage=coverage,
            forbid_secrets=_SERIAL_SECRETS,
        )


async def _exercise_typed_mutation_contracts(
    hass: HomeAssistant,
    coord: MeltemDataUpdateCoordinator,
    coverage: _ContractCoverage,
    monkeypatch: pytest.MonkeyPatch,
    *,
    now_iso: str,
    now_ts: int,
) -> None:
    """Exercise cross-vent favorites and all typed WS mutation response contracts."""
    from custom_components.meltem_ventilation.coordinator.device_config import (
        CopyDeviceSettingsUnitResult,
        CopyScheduleUnitResult,
    )
    from custom_components.meltem_ventilation.models import GatewayClockStatus

    ws_handlers = hass.data["websocket_api"]
    mut_conn = FakeWsConnection(is_admin=True)

    async def _dispatch_mut(msg_id: int, cmd_type: str, **fields: object) -> Any:
        handler, schema = ws_handlers[cmd_type]
        handler(hass, mut_conn, schema({"id": msg_id, "type": cmd_type, **fields}))
        await hass.async_block_till_done()
        assert mut_conn.errors == [], f"{cmd_type} failed: {mut_conn.errors}"
        return mut_conn.results[-1][1]

    saved_fav_res = await _dispatch_mut(
        401,
        WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
        name="Summer Flush",
        supply_rooms=["slave_2"],
        extract_rooms=["slave_3"],
        flow=65,
    )
    assert_matches_typeddict(
        saved_fav_res,
        SaveCrossVentFavoriteResponsePayload,
        path="live.ws.save_cross_vent_favorite",
        coverage=coverage,
    )
    assert_matches_typeddict(
        ws_call(hass, WS_TYPE_HOUSE_OVERVIEW, language="en"),
        HouseOverviewPayload,
        path="live.ws.house_overview.with_favorites",
        coverage=coverage,
    )
    assert_matches_typeddict(
        ws_call(hass, WS_TYPE_CROSS_VENTILATION, language="en"),
        CrossVentilationPayload,
        path="live.ws.cross_ventilation.with_favorites",
        coverage=coverage,
    )
    del_fav_res = await _dispatch_mut(
        402,
        WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
        favorite_id=saved_fav_res["favorite"]["id"],
    )
    assert_matches_typeddict(
        del_fav_res,
        DeleteCrossVentFavoriteResponsePayload,
        path="live.ws.delete_cross_vent_favorite",
        coverage=coverage,
    )

    async def _mock_set_unit_settings(
        _room_key: str, settings: Mapping[str, Any]
    ) -> dict[str, Any]:
        return dict(settings)

    async def _mock_sync_settings(**_kwargs: object) -> dict[str, object]:
        return {
            "synced_rooms": ["slave_2"],
            "synced_tags": 3,
            "synced_schedules": 1,
            "errors": {"slave_5": "timeout"},
        }

    async def _mock_copy_settings(
        _src: str, _targets: list[str], **_kwargs: object
    ) -> list[CopyDeviceSettingsUnitResult]:
        return [
            CopyDeviceSettingsUnitResult(
                room_key="slave_3",
                copied=("keypad_low_airflow",),
                skipped=("standby_close_flaps",),
                clamped=("intensive_airflow",),
                unsupported=("night_ventilation",),
                aborted=False,
            )
        ]

    sample_point = ScheduleSwitchPoint(slot=0, day_of_week=0, hour=7, minute=0, mode="low")

    async def _mock_schedule_points(*_args: object, **_kwargs: object) -> list[ScheduleSwitchPoint]:
        return [sample_point]

    async def _mock_copy_schedule(_src: str, _targets: list[str]) -> list[CopyScheduleUnitResult]:
        return [
            CopyScheduleUnitResult(
                room_key="slave_3",
                copied_count=1,
                skipped=False,
                warnings=("mode_clamped",),
                rearmed=True,
                aborted=False,
            )
        ]

    fake_subentry = types.SimpleNamespace(
        data={"key": "slave_6", "slave": 6},
        title="Office",
    )

    async def _mock_complete_pairing(**_kwargs: object) -> Any:
        return fake_subentry

    async def _mock_unbind(*_args: object, **_kwargs: object) -> None:
        return None

    async def _mock_sync_clock() -> GatewayClockStatus:
        return GatewayClockStatus(
            utc_timestamp=now_ts,
            local_timestamp=now_ts,
            uptime_seconds=100,
            dst_type=0,
            tz_offset_minutes=0,
        )

    async def _mock_reboot() -> None:
        return None

    monkeypatch.setattr(coord, "async_set_unit_settings", _mock_set_unit_settings)
    monkeypatch.setattr(coord, "async_sync_device_settings", _mock_sync_settings)
    monkeypatch.setattr(coord, "async_copy_device_settings", _mock_copy_settings)
    monkeypatch.setattr(coord, "async_refresh_schedule", _mock_schedule_points)
    monkeypatch.setattr(coord, "room_schedule_synced_at", lambda _k: now_iso)
    monkeypatch.setattr(coord, "async_copy_schedule", _mock_copy_schedule)
    monkeypatch.setattr(coord, "async_complete_unit_pairing", _mock_complete_pairing)
    monkeypatch.setattr(coord, "async_unbind_unit", _mock_unbind)
    monkeypatch.setattr(coord, "async_sync_gateway_time_settings", _mock_sync_clock)
    monkeypatch.setattr(coord, "async_soft_reboot_gateway", _mock_reboot)

    assert_matches_typeddict(
        await _dispatch_mut(
            403,
            WS_TYPE_SET_UNIT_SETTINGS,
            unit="slave_2",
            settings={"keypad_low_airflow": 20, "standby_close_flaps": True},
        ),
        SetUnitSettingsResponsePayload,
        path="live.ws.set_unit_settings",
        coverage=coverage,
    )
    assert_matches_typeddict(
        await _dispatch_mut(404, WS_TYPE_SYNC_DEVICE_SETTINGS, include_schedule=True),
        SyncDeviceSettingsResponsePayload,
        path="live.ws.sync_device_settings",
        coverage=coverage,
    )
    assert_matches_typeddict(
        await _dispatch_mut(
            405,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            source_unit="slave_2",
            target_units=["slave_3"],
        ),
        CopyDeviceSettingsResponsePayload,
        path="live.ws.copy_device_settings",
        coverage=coverage,
    )
    assert_matches_typeddict(
        await _dispatch_mut(406, WS_TYPE_REFRESH_SCHEDULE, unit="slave_2"),
        UnitScheduleMutationResponsePayload,
        path="live.ws.refresh_schedule",
        coverage=coverage,
    )
    assert_matches_typeddict(
        await _dispatch_mut(
            407, WS_TYPE_COPY_SCHEDULE, source_unit="slave_2", target_units=["slave_3"]
        ),
        CopyScheduleResponsePayload,
        path="live.ws.copy_schedule",
        coverage=coverage,
    )
    assert_matches_typeddict(
        await _dispatch_mut(408, WS_TYPE_COMPLETE_UNIT_PAIRING, name="Office", profile="ii_plain"),
        CompleteUnitPairingResponsePayload,
        path="live.ws.complete_unit_pairing",
        coverage=coverage,
    )
    assert_matches_typeddict(
        await _dispatch_mut(409, WS_TYPE_UNBIND_UNIT, slave=2, remove_from_ha=True),
        UnbindUnitResponsePayload,
        path="live.ws.unbind_unit",
        coverage=coverage,
    )
    assert_matches_typeddict(
        await _dispatch_mut(410, WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS),
        SyncGatewayTimeSettingsResponsePayload,
        path="live.ws.sync_gateway_time_settings",
        coverage=coverage,
    )
    assert_matches_typeddict(
        await _dispatch_mut(411, WS_TYPE_REBOOT_GATEWAY),
        RebootGatewayResponsePayload,
        path="live.ws.reboot_gateway",
        coverage=coverage,
    )


async def test_all_ws_commands_unloaded_fallback_and_full_schema_coverage(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """All 20 WS commands (unloaded, live, push, fallback) must cover 100% of ``schemas.py``."""
    monkeypatch.setattr(ws_subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)
    coverage = _ContractCoverage()
    covered_commands: set[str] = set()

    # 1. Unloaded integration: every WS command returns calm, schema-valid empty payloads.
    _validate_dashboard_ws_contracts(hass, prefix="unloaded.dashboard", loaded=False)
    covered_commands.add(WS_TYPE_DASHBOARD_CONFIG)

    for idx, case in enumerate(_WIDGET_CONTRACT_CASES, start=1):
        unloaded_oneshot = ws_call(hass, case.ws_type, **case.params)
        assert unloaded_oneshot["found"] is False
        assert_matches_typeddict(
            unloaded_oneshot, case.schema, path=f"unloaded.ws.{case.label}", coverage=coverage
        )
        covered_commands.add(case.ws_type)

        sub_conn, unsub = ws_subscribe(hass, case.subscribe_type, msg_id=idx, **case.params)
        initial = sub_conn.events[-1][1]
        assert_matches_typeddict(
            initial, case.schema, path=f"unloaded.sub.{case.label}", coverage=coverage
        )
        assert _without_volatile_clock(initial) == _without_volatile_clock(unloaded_oneshot)
        unsub()
        covered_commands.add(case.subscribe_type)

    unloaded_health_user = ws_call(hass, WS_TYPE_SYSTEM_HEALTH, is_admin=False, language="en")
    assert unloaded_health_user["found"] is False
    assert unloaded_health_user["integration_url"] is None
    assert unloaded_health_user["repairs_url"] is None
    assert unloaded_health_user["issue_report_url"] is None
    assert unloaded_health_user["self_test"] is None
    assert_matches_typeddict(
        unloaded_health_user,
        SystemHealthPayload,
        path="unloaded.ws.system_health.non_admin",
        coverage=coverage,
    )

    unloaded_start_conn = FakeWsConnection(is_admin=True)
    ws_api_mod.register_ws_commands(hass)
    start_handler, start_schema = hass.data["websocket_api"][WS_TYPE_START_SELF_TEST]
    start_handler(
        hass,
        unloaded_start_conn,
        start_schema({"id": 90, "type": WS_TYPE_START_SELF_TEST}),
    )
    assert unloaded_start_conn.errors == [(90, "not_loaded", "Meltem integration is not loaded")]
    covered_commands.add(WS_TYPE_START_SELF_TEST)

    unloaded_cancel = ws_call(hass, WS_TYPE_CANCEL_SELF_TEST)
    assert_matches_typeddict(
        unloaded_cancel, CancelSelfTestResponsePayload, path="unloaded.ws.cancel_self_test"
    )
    assert unloaded_cancel == {"cancelled": False}
    covered_commands.add(WS_TYPE_CANCEL_SELF_TEST)

    ack_handler, ack_schema = hass.data["websocket_api"][WS_TYPE_ACKNOWLEDGE_FILTER_CHECK]
    unloaded_filter_conn = FakeWsConnection(is_admin=True)
    ack_handler(
        hass,
        unloaded_filter_conn,
        ack_schema({"id": 91, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "slave_2"}),
    )
    await hass.async_block_till_done()
    assert unloaded_filter_conn.errors == [
        (91, "not_loaded", "Meltem integration is not loaded"),
    ]
    covered_commands.add(WS_TYPE_ACKNOWLEDGE_FILTER_CHECK)

    unloaded_mutations: tuple[tuple[str, dict[str, object]], ...] = (
        (
            WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
            {
                "name": "Flush",
                "supply_rooms": ["slave_2"],
                "extract_rooms": ["slave_3"],
                "flow": 50,
            },
        ),
        (
            WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
            {"favorite_id": "fav_1"},
        ),
        (
            WS_TYPE_SET_INTEGRATION_SETTINGS,
            {"settings": {"room_sort_mode": "name"}},
        ),
        (
            WS_TYPE_SET_UNIT_SETTINGS,
            {"unit": "slave_2", "settings": {"keypad_low_airflow": 20}},
        ),
        (WS_TYPE_SYNC_DEVICE_SETTINGS, {"include_schedule": False}),
        (
            WS_TYPE_COPY_DEVICE_SETTINGS,
            {"source_unit": "slave_2", "target_units": ["slave_3"]},
        ),
        (WS_TYPE_REFRESH_SCHEDULE, {"unit": "slave_2"}),
        (
            WS_TYPE_SAVE_SCHEDULE_POINT,
            {"unit": "slave_2", "days": [0], "hour": 7, "minute": 0, "mode": "low"},
        ),
        (WS_TYPE_DELETE_SCHEDULE_POINT, {"unit": "slave_2", "slot": 0}),
        (WS_TYPE_CLEAR_SCHEDULE, {"unit": "slave_2"}),
        (WS_TYPE_COPY_SCHEDULE, {"source_unit": "slave_2", "target_units": ["slave_3"]}),
        (WS_TYPE_START_UNIT_PAIRING, {"mode": "broadcast"}),
        (WS_TYPE_CANCEL_UNIT_PAIRING, {}),
        (WS_TYPE_COMPLETE_UNIT_PAIRING, {"name": "Office", "profile": "ii_plain"}),
        (WS_TYPE_UNBIND_UNIT, {"slave": 2, "remove_from_ha": False}),
        (WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS, {}),
        (WS_TYPE_REBOOT_GATEWAY, {}),
    )
    for mutation_idx, (cmd_type, payload_fields) in enumerate(unloaded_mutations, start=92):
        handler, schema = hass.data["websocket_api"][cmd_type]
        unloaded_mut_conn = FakeWsConnection(is_admin=True)
        handler(
            hass,
            unloaded_mut_conn,
            schema({"id": mutation_idx, "type": cmd_type, **payload_fields}),
        )
        await hass.async_block_till_done()
        assert unloaded_mut_conn.errors == [
            (mutation_idx, "not_loaded", "Meltem integration is not loaded")
        ]
        covered_commands.add(cmd_type)

    # 2. Live rich state: dispatch all 20 WS commands (one-shot, subscribe initial, fallback).
    entry, coord, _diag = await _setup_rich_meltem_entry(hass)
    _validate_dashboard_ws_contracts(hass, prefix="live.dashboard", loaded=True)

    active_subs: list[tuple[_WidgetContractCase, FakeWsConnection, Callable[[], None]]] = []
    for idx, case in enumerate(_WIDGET_CONTRACT_CASES, start=100):
        oneshot = ws_call(hass, case.ws_type, **case.params)
        assert_matches_typeddict(
            oneshot,
            case.schema,
            path=f"live.ws.{case.label}",
            coverage=coverage,
            forbid_secrets=_SERIAL_SECRETS,
        )

        sub_conn, unsub = ws_subscribe(hass, case.subscribe_type, msg_id=idx, **case.params)
        initial = sub_conn.events[-1][1]
        assert_matches_typeddict(
            initial,
            case.schema,
            path=f"live.sub_initial.{case.label}",
            coverage=coverage,
            forbid_secrets=_SERIAL_SECRETS,
        )
        assert _without_volatile_clock(initial) == _without_volatile_clock(oneshot)
        active_subs.append((case, sub_conn, unsub))

        unknown_entry = ws_call(hass, case.ws_type, entry_id="unknown-entry", **case.params)
        assert unknown_entry["found"] is False
        assert_matches_typeddict(
            unknown_entry, case.schema, path=f"live.unknown_entry.{case.label}", coverage=coverage
        )

    # 3. Live coalesced push: mutate coordinator state and validate every pushed WS event.
    _bring_guest_online(coord)
    coord.data["slave_2"] = replace(
        coord.data["slave_2"],
        supply_air_flow=55,
        target_level=55,
        humidity_starting_point=58,
        time_program_active=False,
    )
    coord.data["slave_4"] = replace(coord.data["slave_4"], extract_air_temperature=21.2)
    coord._optional_reads.store_external_input_value("slave_3", "external_input_level", 70)
    coord.device_config.store.set_tag("slave_2", "keypad_low_airflow", 18, debounce=False)
    hass.config_entries.async_update_entry(
        entry,
        options={**entry.options, "room_sort_mode": "name"},
    )
    async_notify_frontend_update(hass, entry_id=entry.entry_id)
    await asyncio.sleep(0)
    await asyncio.sleep(0)

    try:
        for case, sub_conn, _unsub in active_subs:
            assert len(sub_conn.events) == 2, (
                f"Expected live push update for {case.subscribe_type} ({case.label})"
            )
            assert_matches_typeddict(
                sub_conn.events[-1][1],
                case.schema,
                path=f"live.sub_push.{case.label}",
                coverage=coverage,
                forbid_secrets=_SERIAL_SECRETS,
            )
    finally:
        for _case, _sub_conn, unsub in active_subs:
            unsub()

    # 4. Exercise remaining Literal branches (pending level_source, HRV edge statuses, TCP links,
    # DIN 1946-6 ventilation concept levels/sources, mold risk levels/bases, room volume & ACH).
    set_optimistic_levels(coord, "slave_2", (60, 0))
    assert_matches_typeddict(
        ws_call(hass, WS_TYPE_ROOM_OVERVIEW, unit="slave_2", language="en"),
        RoomOverviewPayload,
        path="live.ws.room_overview.pending",
        coverage=coverage,
    )
    clear_optimistic_levels(coord, "slave_2")

    original_bedroom = coord.data["slave_4"]
    for outdoor_temp, suffix in ((20.0, "small_dt"), (None, "missing_readings")):
        coord.data["slave_4"] = replace(original_bedroom, outdoor_air_temperature=outdoor_temp)
        assert_matches_typeddict(
            ws_call(hass, WS_TYPE_ROOM_OVERVIEW, unit="slave_4", language="en"),
            RoomOverviewPayload,
            path=f"live.ws.room_overview.{suffix}",
            coverage=coverage,
        )
    coord.data["slave_4"] = original_bedroom

    # Exercise MoldRiskLevel (low/elevated/high), MoldRiskBasis (extract_air/surface_temperature),
    # room_volume_m3, air_change_rate, and AlertSeverity="warning" via unit_mold_risk.
    room_volumes = {"slave_2": 48.0, "slave_4": 35.0}
    surface_temps: dict[str, float] = {}
    monkeypatch.setattr(coord, "room_volume_m3", room_volumes.get, raising=False)
    monkeypatch.setattr(coord, "room_surface_temperature", surface_temps.get, raising=False)

    # Extract-air elevated (RH 68%) and high (RH 78%, moving extract air -> warning alert).
    for humidity, suffix in ((68, "mold_elevated"), (78, "mold_high_extract")):
        coord.data["slave_4"] = replace(original_bedroom, humidity_extract_air=humidity)
        room_mold = ws_call(hass, WS_TYPE_ROOM_OVERVIEW, unit="slave_4", language="en")
        assert_matches_typeddict(
            room_mold,
            RoomOverviewPayload,
            path=f"live.ws.room_overview.{suffix}",
            coverage=coverage,
        )
        if suffix == "mold_high_extract":
            assert any(
                a["code"] == "unit_mold_risk" and a["severity"] == "warning"
                for a in room_mold["alerts"]
            )

    # Surface-temperature basis populates mold_risk_surface_rh & mold_risk_dew_point_margin_k.
    surface_temps["slave_4"] = 12.0
    coord.data["slave_4"] = replace(original_bedroom, humidity_extract_air=58)
    assert_matches_typeddict(
        ws_call(hass, WS_TYPE_ROOM_OVERVIEW, unit="slave_4", language="en"),
        RoomOverviewPayload,
        path="live.ws.room_overview.mold_surface",
        coverage=coverage,
    )
    surface_temps.clear()
    coord.data["slave_4"] = original_bedroom

    # Exercise VentilationConceptPayload across all sources and all 5 VentilationLevelReached
    # values plus sustained under-ventilation hint.
    din_cases: tuple[tuple[str, VentilationConceptConfig, int, float | None], ...] = (
        (
            "din_below_fl",
            VentilationConceptConfig(living_area_m2=100.0),
            20,
            7.5,
        ),
        (
            "din_fl",
            VentilationConceptConfig(living_area_m2=100.0),
            40,
            None,
        ),
        (
            "din_mixed_rl",
            VentilationConceptConfig(living_area_m2=100.0, planner_reduced_m3h=70.0),
            80,
            None,
        ),
        (
            "din_planner_nl",
            VentilationConceptConfig(
                planner_moisture_protection_m3h=30.0,
                planner_reduced_m3h=65.0,
                planner_nominal_m3h=100.0,
                planner_intensive_m3h=130.0,
            ),
            110,
            None,
        ),
        (
            "din_il",
            VentilationConceptConfig(living_area_m2=100.0),
            160,
            None,
        ),
    )
    for label, concept_cfg, airflow, below_hours in din_cases:
        evaluation = evaluate_ventilation_concept(
            concept_cfg,
            total_supply_air_flow=airflow,
            total_extract_air_flow=airflow,
            totals_complete=True,
            below_moisture_protection_hours=below_hours,
            total_room_volume_m3=120.0,
        )
        monkeypatch.setattr(
            coord, "ventilation_concept_config", lambda cfg=concept_cfg: cfg, raising=False
        )
        monkeypatch.setattr(
            coord, "ventilation_concept_evaluation", lambda ev=evaluation: ev, raising=False
        )
        house_din = ws_call(hass, WS_TYPE_HOUSE_OVERVIEW, language="en")
        assert_matches_typeddict(
            house_din,
            HouseOverviewPayload,
            path=f"live.ws.house_overview.{label}",
            coverage=coverage,
        )
        if label == "din_below_fl":
            assert any(
                a["code"] == "din_under_ventilation" and a["severity"] == "warning"
                for a in house_din["alerts"]
            )
            climate_din = ws_call(hass, WS_TYPE_CLIMATE_HISTORY_META, scope="house", language="en")
            assert_matches_typeddict(
                climate_din,
                ClimateHistoryMetaPayload,
                path=f"live.ws.climate_history_meta.{label}",
                coverage=coverage,
            )

    for conn_type, port in ((CONNECTION_RTU_OVER_TCP, 5020), (CONNECTION_MODBUS_TCP, 502)):
        hass.config_entries.async_update_entry(
            entry,
            data={
                CONF_CONNECTION_TYPE: conn_type,
                CONF_HOST: "192.0.2.10",
                CONF_NETWORK_PORT: port,
            },
        )
        assert_matches_typeddict(
            ws_call(hass, WS_TYPE_SYSTEM_HEALTH, language="en"),
            SystemHealthPayload,
            path=f"live.ws.system_health.{conn_type}",
            coverage=coverage,
        )
    hass.config_entries.async_update_entry(entry, data={CONF_PORT: _SERIAL_PORT})

    # Exercise every SelfTestRunStatus branch (idle, running, completed, cancelled, failed)
    # and both self-test control WS commands.
    ts_iso = dt_util.utcnow().isoformat()
    for st_status in ("idle", "running", "completed", "cancelled", "failed"):
        _attach_rich_self_test_runner(coord, ts_iso=ts_iso, status=st_status)
        assert_matches_typeddict(
            ws_call(hass, WS_TYPE_SYSTEM_HEALTH, language="en"),
            SystemHealthPayload,
            path=f"live.ws.system_health.self_test_{st_status}",
            coverage=coverage,
            forbid_secrets=_SERIAL_SECRETS,
        )

    assert isinstance(coord.client, FakeCoordinatorClient)
    coord.client.next_read_state = RoomState(
        supply_air_flow=40,
        extract_air_flow=40,
        operation_mode="manual",
    )
    runner = SelfTestRunner(coord, sleep=lambda _s: asyncio.sleep(60))
    setattr(coord, "self_test", runner)
    started_res = ws_call(hass, WS_TYPE_START_SELF_TEST, unit="slave_3")
    assert_matches_typeddict(
        started_res,
        StartSelfTestResponsePayload,
        path="live.ws.start_self_test",
        coverage=coverage,
    )
    assert started_res == {
        "started": True,
        "entry_id": entry.entry_id,
        "target_room_keys": ["slave_3"],
    }
    cancelled_res = ws_call(hass, WS_TYPE_CANCEL_SELF_TEST)
    assert_matches_typeddict(
        cancelled_res,
        CancelSelfTestResponsePayload,
        path="live.ws.cancel_self_test",
        coverage=coverage,
    )
    assert cancelled_res == {"cancelled": True}
    await runner.async_shutdown()

    # Exercise admin filter maintenance WS command against the live store.
    live_filter_conn = FakeWsConnection(is_admin=True)
    ack_handler(
        hass,
        live_filter_conn,
        ack_schema({"id": 201, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "slave_4"}),
    )
    await hass.async_block_till_done()
    assert live_filter_conn.errors == []
    assert_matches_typeddict(
        live_filter_conn.results[0][1],
        AcknowledgeFilterCheckResponsePayload,
        path="live.ws.acknowledge_filter_check",
        coverage=coverage,
    )

    # Exercise every GatewayClockStateKind and GatewayPairingPayload Literal arm for full schema coverage.
    from custom_components.meltem_ventilation.gateway_pairing import PairingSnapshot
    from custom_components.meltem_ventilation.models import (
        GatewayClockStatus,
        GatewayIdentityInfo,
    )

    coord._gateway_identity = GatewayIdentityInfo(
        product_id=116808,
        software_version=65332,
        oem_number=107,
        software_build_date="2023-10-18",
        product_name="BRDG-02EM23",
    )
    now_iso = dt_util.utcnow().isoformat()
    now_ts = int(dt_util.utcnow().timestamp())
    hass.config.time_zone = "UTC"
    clock_variants = (
        None,
        GatewayClockStatus(
            utc_timestamp=None,
            local_timestamp=None,
            uptime_seconds=100,
            dst_type=0,
            tz_offset_minutes=0,
        ),
        GatewayClockStatus(
            utc_timestamp=now_ts,
            local_timestamp=now_ts,
            uptime_seconds=100,
            dst_type=0,
            tz_offset_minutes=0,
        ),
        GatewayClockStatus(
            utc_timestamp=now_ts,
            local_timestamp=now_ts + 3600,
            uptime_seconds=100,
            dst_type=4,
            tz_offset_minutes=60,
        ),
        GatewayClockStatus(
            utc_timestamp=now_ts - 600,
            local_timestamp=now_ts - 600,
            uptime_seconds=100,
            dst_type=0,
            tz_offset_minutes=0,
        ),
    )
    pairing_variants = (
        PairingSnapshot(status="idle"),
        PairingSnapshot(
            status="running",
            mode="p2p",
            series_choice="auto",
            current_pass=1,
            total_passes=2,
            slave=10,
            started_at=dt_util.utcnow().isoformat(),
        ),
        PairingSnapshot(
            status="verifying",
            mode="broadcast",
            series_choice="m_wrg_ii",
            current_pass=1,
            total_passes=1,
            slave=10,
            detected_series="m_wrg_ii",
        ),
        PairingSnapshot(
            status="awaiting_completion",
            mode="p2p",
            series_choice="m_wrg_s",
            current_pass=1,
            total_passes=1,
            slave=10,
            detected_series="m_wrg_s",
            product_id=116819,
            sw_version=2584,
            sw_build_date="2022-12-07",
            started_at=now_iso,
            finished_at=now_iso,
        ),
        PairingSnapshot(status="cancelled"),
        PairingSnapshot(status="failed", error_code="no_answer"),
    )
    for variant_idx, clock_status in enumerate(clock_variants):
        coord._gateway_clock_status = clock_status
        assert_matches_typeddict(
            build_system_health_response(hass, language="en", is_admin=True),
            SystemHealthPayload,
            path=f"live.system_health.clock_{variant_idx}",
            coverage=coverage,
            forbid_secrets=_SERIAL_SECRETS,
        )
    for variant_idx, snap in enumerate(pairing_variants):
        coord.pairing._snapshot = snap
        assert_matches_typeddict(
            build_system_health_response(hass, language="en", is_admin=True),
            SystemHealthPayload,
            path=f"live.system_health.pairing_{variant_idx}",
            coverage=coverage,
            forbid_secrets=_SERIAL_SECRETS,
        )
    coord.pairing._snapshot = PairingSnapshot()
    _validate_transport_error_kinds(hass, entry, coord, coverage)

    # Exercise set_integration_settings across all Literal arms of RoomSortModeKind,
    # DinInsulationLevelKind, and FilterCheckModeKind plus non-None optional fields.
    await _exercise_set_integration_settings(hass, entry, coverage)
    await _exercise_typed_mutation_contracts(
        hass, coord, coverage, monkeypatch, now_iso=now_iso, now_ts=now_ts
    )

    # 5. Meta-assertions: 100% of registered Meltem WS commands and 100% of schemas.py contracts.
    registered_meltem_commands = {
        cmd for cmd in hass.data["websocket_api"] if cmd.startswith(f"{DOMAIN}/")
    }
    expected_commands = {
        WS_TYPE_DASHBOARD_CONFIG,
        WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
        WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
        WS_TYPE_START_SELF_TEST,
        WS_TYPE_CANCEL_SELF_TEST,
        WS_TYPE_START_UNIT_PAIRING,
        WS_TYPE_CANCEL_UNIT_PAIRING,
        WS_TYPE_COMPLETE_UNIT_PAIRING,
        WS_TYPE_UNBIND_UNIT,
        WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
        WS_TYPE_REBOOT_GATEWAY,
        WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
        WS_TYPE_SET_INTEGRATION_SETTINGS,
        WS_TYPE_SET_UNIT_SETTINGS,
        WS_TYPE_SYNC_DEVICE_SETTINGS,
        WS_TYPE_COPY_DEVICE_SETTINGS,
        WS_TYPE_REFRESH_SCHEDULE,
        WS_TYPE_SAVE_SCHEDULE_POINT,
        WS_TYPE_DELETE_SCHEDULE_POINT,
        WS_TYPE_CLEAR_SCHEDULE,
        WS_TYPE_COPY_SCHEDULE,
    } | {cmd for spec in WIDGET_COMMAND_SPECS for cmd in (spec.ws_type, spec.subscribe_type)}
    assert registered_meltem_commands == expected_commands
    assert covered_commands == registered_meltem_commands
    _assert_full_schema_coverage(coverage)
