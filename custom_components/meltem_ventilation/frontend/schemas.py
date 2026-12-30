"""Typed WebSocket payload schemas for Meltem Modbus frontend cards.

This module is the single source of truth for WebSocket wire contracts and is
compiled into ``frontend/src/generated/ws_types.ts`` by
``tools/generate_ws_types.py``. Because that code generator parses this file
with the standard-library AST (without importing Home Assistant), every type
alias referenced by a ``TypedDict`` here must be declared locally in this
module.
"""

from __future__ import annotations

from typing import Literal, TypedDict

__all__ = [
    "ActiveCrossVentilationPayload",
    "AlertItemPayload",
    "AlertSeverity",
    "ClimateChartScope",
    "ClimateCompareUnitPayload",
    "ClimateHistoryMetaPayload",
    "ClimateHistoryUnitOptionPayload",
    "ClimateMatrixPayload",
    "ClimateMatrixUnitPayload",
    "ConnectionKind",
    "CrossVentilationPayload",
    "CrossVentilationUnitPayload",
    "FilterEndDiscColorKind",
    "FilterHistoryEntryPayload",
    "FilterMaintenanceItemPayload",
    "FilterMaintenancePayload",
    "FilterNoteKeyKind",
    "FilterPositionKind",
    "FilterReferenceGuidePayload",
    "FilterReferenceItemPayload",
    "HeatRecoveryStatusKind",
    "HouseOverviewPayload",
    "HouseUnitSummaryPayload",
    "LevelSourceKind",
    "MoldRiskBasis",
    "MoldRiskLevel",
    "RoomOverviewPayload",
    "SelfTestRunStatus",
    "SelfTestStepKey",
    "SelfTestStepVerdict",
    "SelfTestUnitVerdict",
    "SettingFieldPayload",
    "SettingUnitKind",
    "SystemHealthCumulativeCountersPayload",
    "SystemHealthGatewayPayload",
    "SystemHealthPayload",
    "SystemHealthReadGroupPayload",
    "SystemHealthSelfTestPayload",
    "SystemHealthSelfTestStepPayload",
    "SystemHealthSelfTestUnitPayload",
    "SystemHealthUnitPayload",
    "SystemHealthWriteItemPayload",
    "UnitSeriesKind",
    "UnitSettingsPayload",
    "VentilationConceptPayload",
    "VentilationConceptSource",
    "VentilationLevelReached",
    "WriteStatusKind",
]

type AlertSeverity = Literal["error", "warning", "info"]
type ClimateChartScope = Literal["room", "house"]
type ConnectionKind = Literal["serial", "rtu_over_tcp", "modbus_tcp"]
type FilterEndDiscColorKind = Literal["turquoise", "yellow"]
type FilterNoteKeyKind = Literal[
    "outdoor_standard",
    "outdoor_carbon",
    "extract_standard",
    "s_standard_both",
    "s_outdoor_allergy",
    "s_outdoor_carbon",
]
type FilterPositionKind = Literal["outdoor", "extract", "both"]
type HeatRecoveryStatusKind = Literal[
    "ok",
    "missing_readings",
    "fans_stopped",
    "temperature_spread_too_small",
]
type LevelSourceKind = Literal["pending", "target", "measured"]
type MoldRiskBasis = Literal["extract_air", "surface_temperature"]
type MoldRiskLevel = Literal["low", "elevated", "high"]
type SelfTestStepKey = Literal["low", "medium", "high"]
type SelfTestStepVerdict = Literal["pass", "warn", "fail", "aborted"]
type SelfTestUnitVerdict = Literal["pass", "warn", "fail", "skipped", "aborted"]
type SelfTestRunStatus = Literal["idle", "running", "completed", "cancelled", "failed"]
type SettingUnitKind = Literal["%", "ppm", "min"]
type UnitSeriesKind = Literal["m_wrg_ii", "m_wrg_s"]
type VentilationConceptSource = Literal["din_formula", "planner", "mixed"]
type VentilationLevelReached = Literal[
    "below_moisture_protection",
    "moisture_protection",
    "reduced",
    "nominal",
    "intensive",
]
type WriteStatusKind = Literal[
    "pending",
    "confirmed",
    "mismatch",
    "unconfirmed",
    "unverifiable",
    "failed",
    "superseded",
]


class AlertItemPayload(TypedDict):
    """Top-first alert rendered inside house and room cards."""

    code: str
    severity: AlertSeverity
    title: str
    detail: str
    unit_key: str | None
    entity_id: str | None
    navigation_path: str | None


class ActiveCrossVentilationPayload(TypedDict):
    """Detected active one-sided opposing airflow across configured rooms."""

    active: bool
    supply_units: list[str]
    extract_units: list[str]
    supply_flow: int
    extract_flow: int


class VentilationConceptPayload(TypedDict):
    """DIN 1946-6 whole-home ventilation concept targets and live coverage."""

    source: VentilationConceptSource
    living_area_m2: float | None
    area_outside_standard_range: bool
    moisture_protection_m3h: float | None
    reduced_m3h: float | None
    nominal_m3h: float | None
    intensive_m3h: float | None
    current_airflow_m3h: int | None
    moisture_protection_coverage_pct: float | None
    nominal_coverage_pct: float | None
    level_reached: VentilationLevelReached | None
    covers_moisture_protection: bool | None
    covers_nominal: bool | None
    below_moisture_protection_hours: float | None
    under_ventilation_hint: bool
    total_room_volume_m3: float | None
    house_air_change_rate: float | None
    entity_id: str | None


class HouseUnitSummaryPayload(TypedDict):
    """Compact live summary for one configured Meltem ventilation unit."""

    key: str
    name: str
    device_id: str | None
    max_airflow: int
    available: bool
    supply_air_flow: int | None
    extract_air_flow: int | None
    air_change_rate: float | None
    air_change_rate_entity_id: str | None
    operation_mode: str | None
    operation_mode_entity_id: str | None
    default_sensor_mode: str | None
    preset_mode: str | None
    preset_mode_entity_id: str | None
    intensive_active: bool | None
    intensive_entity_id: str | None
    external_override_active: bool | None
    filter_change_due: bool | None
    days_until_filter_change: int | None
    write_status: WriteStatusKind | None
    write_status_detail: str | None
    navigation_path: str


class HouseOverviewPayload(TypedDict):
    """Live whole-house overview and gateway summary payload."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    gateway_device_id: str | None
    gateway_connected: bool | None
    configured_unit_count: int
    available_unit_count: int
    pending_unit_count: int
    write_issue_unit_count: int
    max_common_airflow: int
    total_supply_air_flow: int | None
    total_extract_air_flow: int | None
    total_airflow_balance: int | None
    totals_complete: bool
    unknown_units: list[str]
    outdoor_air_temperature: float | None
    outdoor_temperature_entity_id: str | None
    heat_recovery_power_w: float | None
    heat_recovery_energy_kwh: float | None
    heat_loss_power_w: float | None
    heat_loss_energy_kwh: float | None
    ventilation_concept: VentilationConceptPayload | None
    active_cross_ventilation: ActiveCrossVentilationPayload
    gateway_entities: dict[str, str]
    alerts: list[AlertItemPayload]
    units: list[HouseUnitSummaryPayload]


class RoomOverviewPayload(TypedDict):
    """Live room ventilation control and telemetry summary payload."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    unit_key: str | None
    device_id: str | None
    name: str
    profile_label: str
    max_airflow: int
    navigation_path: str
    available: bool
    supply_level: int | None
    extract_level: int | None
    supply_measured: int | None
    extract_measured: int | None
    level_source: LevelSourceKind | None
    airflow_linked: bool
    operation_mode: str | None
    preset_mode: str | None
    intensive_active: bool | None
    external_override_active: bool | None
    time_program_active: bool | None
    frost_protection_active: bool | None
    write_status: WriteStatusKind | None
    write_status_detail: str | None
    write_status_at: str | None
    sensor_control_options: list[str]
    preset_options: list[str]
    supports_intensive: bool
    supports_humidity: bool
    supports_co2: bool
    supports_voc: bool
    supports_hrv: bool
    extract_air_temperature: float | None
    supply_air_temperature: float | None
    outdoor_air_temperature: float | None
    exhaust_temperature: float | None
    humidity_extract_air: int | None
    humidity_supply_air: int | None
    absolute_humidity_extract_air: float | None
    absolute_humidity_supply_air: float | None
    dehumidification_possible: bool | None
    dew_point_extract_air: float | None
    mold_risk: MoldRiskLevel | None
    mold_risk_basis: MoldRiskBasis | None
    mold_risk_surface_rh: float | None
    mold_risk_dew_point_margin_k: float | None
    mold_risk_extract_air_moving: bool | None
    room_volume_m3: float | None
    air_change_rate: float | None
    co2_extract_air: int | None
    voc_supply_air: int | None
    voc_extract_air: int | None
    heat_recovery_efficiency: float | None
    heat_recovery_status: HeatRecoveryStatusKind | None
    heat_recovery_power_w: float | None
    heat_recovery_energy_kwh: float | None
    heat_loss_power_w: float | None
    heat_loss_energy_kwh: float | None
    days_until_filter_change: int | None
    filter_change_due: bool | None
    entities: dict[str, str]
    alerts: list[AlertItemPayload]


class CrossVentilationUnitPayload(TypedDict):
    """Live unit state and constraints for the cross-ventilation studio."""

    key: str
    name: str
    device_id: str | None
    max_airflow: int
    available: bool
    frost_protection_active: bool | None
    supply_air_flow: int | None
    extract_air_flow: int | None
    level_source: LevelSourceKind | None
    operation_mode: str | None
    operation_mode_entity_id: str | None
    default_sensor_mode: str | None
    write_status: WriteStatusKind | None
    write_status_detail: str | None
    extract_air_temperature: float | None
    humidity_extract_air: int | None
    co2_extract_air: int | None
    entities: dict[str, str]


class CrossVentilationPayload(TypedDict):
    """Live cross-ventilation studio payload across all configured units."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    gateway_device_id: str | None
    gateway_connected: bool | None
    max_common_airflow: int
    outdoor_air_temperature: float | None
    active_cross_ventilation: ActiveCrossVentilationPayload
    gateway_entities: dict[str, str]
    units: list[CrossVentilationUnitPayload]


class ClimateHistoryUnitOptionPayload(TypedDict):
    """Selectable room entry for switching or comparing units in the climate chart card."""

    key: str
    name: str
    available: bool


class ClimateCompareUnitPayload(TypedDict):
    """Per-room enabled entities and live readings for whole-house multi-room comparison curves."""

    key: str
    name: str
    available: bool
    entities: dict[str, str]
    live: dict[str, float | None]


class ClimateHistoryMetaPayload(TypedDict):
    """In-memory entity IDs, thresholds, and live readings for the climate history chart."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    scope: ClimateChartScope
    unit_key: str | None
    name: str
    profile_label: str
    available: bool
    operation_mode: str | None
    humidity_starting_point: int | None
    co2_starting_point: int | None
    entities: dict[str, str]
    live: dict[str, float | None]
    available_units: list[ClimateHistoryUnitOptionPayload]
    compare_units: list[ClimateCompareUnitPayload]


class ClimateMatrixUnitPayload(TypedDict):
    """Compact live climate, air quality, and airflow row for one configured unit."""

    key: str
    name: str
    available: bool
    operation_mode: str | None
    intensive_active: bool | None
    frost_protection_active: bool | None
    supply_air_flow: int | None
    extract_air_flow: int | None
    extract_air_temperature: float | None
    humidity_extract_air: int | None
    absolute_humidity_extract_air: float | None
    absolute_humidity_supply_air: float | None
    dehumidification_possible: bool | None
    dew_point_extract_air: float | None
    mold_risk: MoldRiskLevel | None
    co2_extract_air: int | None
    voc_supply_air: int | None
    voc_extract_air: int | None
    heat_recovery_efficiency: float | None
    heat_recovery_power_w: float | None
    navigation_path: str
    entities: dict[str, str]


class ClimateMatrixPayload(TypedDict):
    """Whole-house multi-room climate comparison table payload."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    outdoor_air_temperature: float | None
    outdoor_temperature_entity_id: str | None
    units: list[ClimateMatrixUnitPayload]


class SettingFieldPayload(TypedDict):
    """Writable configuration number metadata, current value, and readback status."""

    key: str
    entity_id: str | None
    enabled: bool
    value: int | None
    min_value: int
    max_value: int
    step: int
    unit: SettingUnitKind
    write_status: WriteStatusKind | None
    write_status_detail: str | None


class UnitSettingsPayload(TypedDict):
    """Sensor control curves and optional external-input configuration for one unit."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    unit_key: str | None
    device_url: str | None
    name: str
    profile_label: str
    max_airflow: int
    available: bool
    operation_mode: str | None
    control_settings_available: bool
    supports_humidity_control: bool
    supports_co2_control: bool
    humidity_extract_air: int | None
    co2_extract_air: int | None
    humidity_settings: list[SettingFieldPayload]
    co2_settings: list[SettingFieldPayload]
    external_input_enabled: bool
    external_input_settings: list[SettingFieldPayload]
    entities: dict[str, str]


class FilterHistoryEntryPayload(TypedDict):
    """One auto-detected filter replacement event for a ventilation unit."""

    changed_at: str
    previous_remaining_days: int | None
    new_remaining_days: int | None


class FilterReferenceItemPayload(TypedDict):
    """Manufacturer specification for one permitted Meltem filter cartridge."""

    article_number: str
    filter_type: str
    position: FilterPositionKind
    filter_class: str
    standard: bool
    end_disc_color: FilterEndDiscColorKind | None
    note_key: FilterNoteKeyKind
    shop_url: str


class FilterReferenceGuidePayload(TypedDict):
    """Filter catalog and maintenance constraints for one Meltem unit series."""

    series: UnitSeriesKind
    series_label: str
    recommended_kit_articles: str
    heat_exchanger_vacuum_allowed: bool
    flaps_block_when_powered: bool
    legacy_soiling_monitor_possible: bool
    shop_url: str
    filters: list[FilterReferenceItemPayload]


class FilterMaintenanceItemPayload(TypedDict):
    """Filter maintenance status for one unit, sorted by urgency."""

    unit_key: str
    name: str
    profile_label: str
    series: UnitSeriesKind
    available: bool
    filter_change_due: bool | None
    days_until_filter_change: int | None
    check_recommended: bool | None
    check_acknowledged: bool
    heating_season_hint: bool
    last_changed_at: str | None
    history: list[FilterHistoryEntryPayload]
    operating_hours: int | None
    fan_motor_hours: int | None
    filter_entity_id: str | None
    days_entity_id: str | None
    check_entity_id: str | None
    last_change_entity_id: str | None
    operating_hours_entity_id: str | None
    fan_motor_hours_entity_id: str | None
    navigation_path: str


class FilterMaintenancePayload(TypedDict):
    """Dedicated filter maintenance status payload across all configured units."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    can_manage: bool
    check_threshold_days: int | None
    filters: list[FilterMaintenanceItemPayload]
    reference_guides: list[FilterReferenceGuidePayload]


class SystemHealthReadGroupPayload(TypedDict):
    """Per-group read health summary with redacted error details."""

    group: str
    stale: bool | None
    consecutive_failures: int
    last_successful_read: str | None
    last_attempt: str | None
    last_error: str | None


class SystemHealthWriteItemPayload(TypedDict):
    """Recent write confirmation outcome for one room write key."""

    write_key: str
    status: WriteStatusKind
    last_error: str | None


class SystemHealthUnitPayload(TypedDict):
    """Reachability, read-group health, write outcomes, and opt-in RF details for one unit."""

    key: str
    name: str
    profile_label: str
    slave: int
    device_url: str | None
    navigation_path: str
    available: bool
    connectivity: bool | None
    data_health_stale: bool | None
    last_successful_update: str | None
    last_room_error: str | None
    rf_signal_strength: int | None
    rf_last_seen_age_seconds: int | None
    rf_comm_status: bool | None
    error_status: bool | None
    device_fault: bool | None
    value_error_status: bool | None
    read_groups: list[SystemHealthReadGroupPayload]
    recent_writes: list[SystemHealthWriteItemPayload]
    entities: dict[str, str]


class SystemHealthGatewayPayload(TypedDict):
    """In-memory gateway transport, link, and strictly opt-in diagnostic metrics."""

    connected: bool | None
    connection_type: ConnectionKind
    configured_unit_count: int
    available_unit_count: int
    reported_device_count: int | None
    mean_response_time_ms: float | None
    request_success_rate: float | None
    last_answer_iso: str | None
    consecutive_timeouts: int
    backoff_seconds: float | None
    last_job_error: str | None
    uptime_days: float | None
    rf_load_current_hour: float | None
    rf_messages_current_hour: int | None
    device_url: str | None
    entities: dict[str, str]


class SystemHealthCumulativeCountersPayload(TypedDict):
    """Strictly opt-in persisted cumulative communication counters and reset handle."""

    any_enabled: bool
    period_started_at: str | None
    modbus_attempts_total: int | None
    modbus_failures_total: int | None
    link_recycles_total: int | None
    failed_read_groups_total: int | None
    write_issues_total: int | None
    reset_button_entity_id: str | None
    entities: dict[str, str]


class SystemHealthSelfTestStepPayload(TypedDict):
    """Measured outcome of one self-test airflow step."""

    step: SelfTestStepKey
    target_airflow: int
    supply_measured: int | None
    extract_measured: int | None
    supply_deviation: int | None
    extract_deviation: int | None
    settle_seconds: float
    verdict: SelfTestStepVerdict
    detail: str | None


class SystemHealthSelfTestUnitPayload(TypedDict):
    """Per-unit self-test verdict, step results, and restore status."""

    room_key: str
    name: str
    slave: int
    verdict: SelfTestUnitVerdict
    restored: bool
    restore_error: str | None
    skip_reason: str | None
    abort_reason: str | None
    steps: list[SystemHealthSelfTestStepPayload]


class SystemHealthSelfTestPayload(TypedDict):
    """Live progress and latest report for the admin-only unit self-test."""

    status: SelfTestRunStatus
    can_run: bool
    started_at: str | None
    finished_at: str | None
    current_room_key: str | None
    current_step: SelfTestStepKey | None
    completed_units: int
    total_units: int
    units: list[SystemHealthSelfTestUnitPayload]


class SystemHealthPayload(TypedDict):
    """Gateway diagnostics, per-unit communication health, and admin quick links payload."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    gateway: SystemHealthGatewayPayload | None
    units: list[SystemHealthUnitPayload]
    cumulative: SystemHealthCumulativeCountersPayload
    integration_url: str | None
    repairs_url: str | None
    issue_report_url: str | None
    self_test: SystemHealthSelfTestPayload | None
