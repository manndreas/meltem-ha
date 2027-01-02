"""Typed WebSocket payload schemas for Meltem Modbus frontend cards.

This module is the single source of truth for WebSocket wire contracts and is
compiled into ``frontend/src/generated/ws_types.ts`` by
``tools/generate_ws_types.py``. Because that code generator parses this file
with the standard-library AST (without importing Home Assistant), every type
alias referenced by a ``TypedDict`` here must be declared locally in this
module.
"""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

__all__ = [
    "AcknowledgeFilterCheckResponsePayload",
    "ActiveCrossVentilationPayload",
    "AlertItemPayload",
    "AlertSeverity",
    "CancelSelfTestResponsePayload",
    "ClimateChartScope",
    "ClimateCompareUnitPayload",
    "ClimateHistoryMetaPayload",
    "ClimateHistoryUnitOptionPayload",
    "ClimateMatrixPayload",
    "ClimateMatrixUnitPayload",
    "CompleteUnitPairingResponsePayload",
    "ConnectionKind",
    "CopyDeviceSettingsResponsePayload",
    "CopyDeviceSettingsUnitResultPayload",
    "CopyScheduleResponsePayload",
    "CopyScheduleUnitResultPayload",
    "CrossVentFavoritePayload",
    "CrossVentilationPayload",
    "CrossVentilationUnitPayload",
    "DeleteCrossVentFavoriteResponsePayload",
    "DeviceConfigHubPayload",
    "DeviceConfigHubUnitPayload",
    "DeviceSettingScalarKind",
    "DinInsulationLevelKind",
    "FilterCheckModeKind",
    "FilterEndDiscColorKind",
    "FilterHistoryEntryPayload",
    "FilterMaintenanceItemPayload",
    "FilterMaintenancePayload",
    "FilterNoteKeyKind",
    "FilterPositionKind",
    "FilterReferenceGuidePayload",
    "FilterReferenceItemPayload",
    "GatewayClockStateKind",
    "GatewayPairingPayload",
    "HeatRecoveryStatusKind",
    "HouseOverviewPayload",
    "HouseUnitSummaryPayload",
    "IntegrationSettingsGatewayPayload",
    "IntegrationSettingsPayload",
    "IntegrationSettingsRoomPayload",
    "LevelSourceKind",
    "MoldRiskBasis",
    "MoldRiskLevel",
    "PairingModeKind",
    "PairingSeriesKind",
    "PairingStatusKind",
    "PresetAirflowsPayload",
    "RebootGatewayResponsePayload",
    "RoomOverviewPayload",
    "RoomSortModeKind",
    "SaveCrossVentFavoriteResponsePayload",
    "ScheduleCopyTargetPayload",
    "ScheduleModeKind",
    "ScheduleSwitchPointPayload",
    "SelfTestRunStatus",
    "SelfTestStepKey",
    "SelfTestStepVerdict",
    "SelfTestUnitVerdict",
    "SetIntegrationSettingsResponsePayload",
    "SetUnitSettingsResponsePayload",
    "SettingFieldPayload",
    "SettingUnitKind",
    "StartSelfTestResponsePayload",
    "SwitchSettingFieldPayload",
    "SyncDeviceSettingsResponsePayload",
    "SyncGatewayTimeSettingsResponsePayload",
    "SystemHealthCumulativeCountersPayload",
    "SystemHealthGatewayPayload",
    "SystemHealthPayload",
    "SystemHealthReadGroupPayload",
    "SystemHealthSelfTestPayload",
    "SystemHealthSelfTestStepPayload",
    "SystemHealthSelfTestUnitPayload",
    "SystemHealthUnitPayload",
    "SystemHealthWriteItemPayload",
    "TransportErrorKind",
    "UnbindUnitResponsePayload",
    "UnitScheduleMutationResponsePayload",
    "UnitSchedulePayload",
    "UnitSeriesKind",
    "UnitSettingsPayload",
    "UnitTargetPayload",
    "VentilationConceptPayload",
    "VentilationConceptSource",
    "VentilationLevelReached",
    "WriteStatusKind",
]

type AlertSeverity = Literal["error", "warning", "info"]
type ClimateChartScope = Literal["room", "house"]
type ConnectionKind = Literal["serial", "rtu_over_tcp", "modbus_tcp"]
type DeviceSettingScalarKind = bool | int | float
type DinInsulationLevelKind = Literal["high", "low"]
type FilterCheckModeKind = Literal["off", "half_year", "custom"]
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
type GatewayClockStateKind = Literal["synced", "no_ntp", "tz_mismatch", "clock_drift", "unknown"]
type HeatRecoveryStatusKind = Literal[
    "ok",
    "missing_readings",
    "fans_stopped",
    "temperature_spread_too_small",
]
type LevelSourceKind = Literal["pending", "target", "measured"]
type MoldRiskBasis = Literal["extract_air", "surface_temperature"]
type MoldRiskLevel = Literal["low", "elevated", "high"]
type PairingModeKind = Literal["p2p", "broadcast"]
type PairingSeriesKind = Literal["auto", "m_wrg_ii", "m_wrg_s"]
type PairingStatusKind = Literal[
    "idle",
    "running",
    "verifying",
    "awaiting_completion",
    "cancelled",
    "failed",
]
type RoomSortModeKind = Literal["floor_and_name", "name", "slave", "custom"]
type ScheduleModeKind = Literal[
    "off",
    "low",
    "medium",
    "high",
    "manual",
    "unbalanced",
    "humidity_control",
    "co2_control",
    "automatic",
]
type SelfTestStepKey = Literal["low", "medium", "high"]
type SelfTestStepVerdict = Literal["pass", "warn", "fail", "aborted"]
type SelfTestUnitVerdict = Literal["pass", "warn", "fail", "skipped", "aborted"]
type SelfTestRunStatus = Literal["idle", "running", "completed", "cancelled", "failed"]
type SettingUnitKind = Literal["%", "ppm", "min", "s", "m³/h", "°C"]
type TransportErrorKind = Literal[
    "serial_open",
    "tcp_connect",
    "gateway_timeout",
    "unit_timeout",
    "read_quarantined",
    "modbus_error",
]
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


class CrossVentFavoritePayload(TypedDict):
    """One saved per-gateway cross-ventilation preset."""

    id: str
    name: str
    supply_rooms: list[str]
    extract_rooms: list[str]
    flow: int
    created_at: str


class SaveCrossVentFavoriteResponsePayload(TypedDict):
    """Response returned after saving or updating a cross-ventilation favorite."""

    favorite: CrossVentFavoritePayload
    saved_favorites: list[CrossVentFavoritePayload]


class DeleteCrossVentFavoriteResponsePayload(TypedDict):
    """Response returned after deleting a cross-ventilation favorite."""

    deleted: bool
    id: str
    saved_favorites: list[CrossVentFavoritePayload]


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
    initializing: bool
    supply_air_flow: int | None
    extract_air_flow: int | None
    air_change_rate: float | None
    air_change_rate_entity_id: str | None
    operation_mode: str | None
    operation_mode_entity_id: str | None
    default_sensor_mode: str | None
    operation_mode_options: list[str]
    preset_mode: str | None
    preset_mode_entity_id: str | None
    intensive_active: bool | None
    intensive_entity_id: str | None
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
    initializing: bool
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
    saved_favorites: NotRequired[list[CrossVentFavoritePayload]]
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
    initializing: bool
    gateway_connected: bool | None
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
    time_program_entity_id: str | None
    time_program_write_status: WriteStatusKind | None
    frost_protection_active: bool | None
    write_status: WriteStatusKind | None
    write_status_detail: str | None
    write_status_at: str | None
    operation_mode_options: list[str]
    sensor_control_options: list[str]
    preset_options: list[str]
    preset_low_airflow: int | None
    preset_medium_airflow: int | None
    preset_high_airflow: int | None
    preset_intensive_airflow: int | None
    preset_intensive_duration: int | None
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
    initializing: bool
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
    initializing: bool
    max_common_airflow: int
    outdoor_air_temperature: float | None
    active_cross_ventilation: ActiveCrossVentilationPayload
    saved_favorites: NotRequired[list[CrossVentFavoritePayload]]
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
    initializing: bool
    gateway_connected: bool | None
    operation_mode: str | None
    humidity_starting_point: int | None
    co2_starting_point: int | None
    din_moisture_protection_m3h: float | None
    din_nominal_m3h: float | None
    status_entities: dict[str, list[str]]
    entities: dict[str, str]
    live: dict[str, float | None]
    available_units: list[ClimateHistoryUnitOptionPayload]
    compare_units: list[ClimateCompareUnitPayload]


class ClimateMatrixUnitPayload(TypedDict):
    """Compact live climate, air quality, and airflow row for one configured unit."""

    key: str
    name: str
    available: bool
    initializing: bool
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
    gateway_connected: bool | None
    initializing: bool
    outdoor_air_temperature: float | None
    outdoor_temperature_entity_id: str | None
    units: list[ClimateMatrixUnitPayload]


class SettingFieldPayload(TypedDict):
    """Writable configuration number metadata, current value, and readback status."""

    key: str
    entity_id: str | None
    enabled: bool
    value: float | None
    min_value: float
    max_value: float
    step: float
    unit: SettingUnitKind
    synced: bool
    write_status: WriteStatusKind | None
    write_status_detail: str | None


class SwitchSettingFieldPayload(TypedDict):
    """Writable boolean device setting switch metadata, value, and readback status."""

    key: str
    entity_id: str | None
    enabled: bool
    value: bool | None
    synced: bool
    write_status: WriteStatusKind | None
    write_status_detail: str | None


class UnitTargetPayload(TypedDict):
    """Selectable target unit for copy-settings panels."""

    key: str
    name: str
    profile_label: str
    available: bool


class UnitSettingsPayload(TypedDict):
    """Persistent device settings, sensor control curves, and optional external-input state."""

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
    initializing: bool
    gateway_connected: bool | None
    can_manage: bool
    operation_mode: str | None
    available_programs: list[str]
    control_settings_available: bool
    supports_humidity_control: bool
    supports_co2_control: bool
    humidity_extract_air: int | None
    co2_extract_air: int | None
    humidity_settings: list[SettingFieldPayload]
    co2_settings: list[SettingFieldPayload]
    external_input_enabled: bool
    external_input_settings: list[SettingFieldPayload]
    device_settings: dict[str, SettingFieldPayload]
    device_switches: dict[str, SwitchSettingFieldPayload]
    device_settings_synced_count: int
    device_settings_total_count: int
    copy_targets: list[UnitTargetPayload]
    entities: dict[str, str]


class ScheduleSwitchPointPayload(TypedDict):
    """One weekly schedule switchpoint stored on the ventilation unit."""

    slot: int
    day_of_week: int
    hour: int
    minute: int
    mode: ScheduleModeKind
    supply_airflow: int | None
    extract_airflow: int | None


class PresetAirflowsPayload(TypedDict):
    """Synced keypad preset airflows used to label low/medium/high schedule modes."""

    low: int | None
    medium: int | None
    high: int | None


class ScheduleCopyTargetPayload(TypedDict):
    """Target unit option for copy-schedule panels with profile compatibility info."""

    key: str
    name: str
    profile_label: str
    available: bool
    incompatible_modes: list[ScheduleModeKind]


class UnitSchedulePayload(TypedDict):
    """In-memory weekly schedule and time-program control payload for one unit."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    unit_key: str | None
    name: str
    profile_label: str
    available: bool
    initializing: bool
    gateway_connected: bool | None
    can_manage: bool
    today_day_of_week: int
    today_minute_of_day: int
    time_program_active: bool | None
    time_program_entity_id: str | None
    time_program_write_status: WriteStatusKind | None
    allowed_modes: list[ScheduleModeKind]
    points: list[ScheduleSwitchPointPayload]
    synced_at: str | None
    max_slots: int
    max_per_day: int
    preset_airflows: PresetAirflowsPayload
    copy_targets: list[ScheduleCopyTargetPayload]


class DeviceConfigHubUnitPayload(TypedDict):
    """Per-unit summary row for the whole-house device settings and schedule hub."""

    key: str
    name: str
    profile: str
    profile_label: str
    available: bool
    initializing: bool
    room_path: str
    entity_id: str | None
    low_airflow: int | None
    medium_airflow: int | None
    high_airflow: int | None
    intensive_airflow: int | None
    intensive_duration: int | None
    time_program_active: bool | None
    schedule_count: int
    schedule_synced: bool
    standby_pause_time: int | None
    standby_close_flaps: bool | None
    filter_buzzer_enabled: bool | None
    synced_tag_count: int
    total_tag_count: int
    differs_from_majority: bool
    differing_columns: list[str]


class DeviceConfigHubPayload(TypedDict):
    """Whole-house comparison matrix payload for persistent settings and schedules."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    gateway_connected: bool | None
    initializing: bool
    can_manage: bool
    units: list[DeviceConfigHubUnitPayload]


class IntegrationSettingsRoomPayload(TypedDict):
    """Per-room metadata and building-physics settings in configured UI order."""

    key: str
    name: str
    profile_label: str
    slave: int
    floor_name: str | None
    has_humidity_sensor: bool
    volume_m3: float | None
    surface_temperature_entity: str | None
    device_url: str | None


class IntegrationSettingsGatewayPayload(TypedDict):
    """In-memory gateway hardware, clock, slot availability, and self-test state for Settings."""

    connected: bool | None
    model_id: str | None
    sw_version: str | None
    sw_build_date: str | None
    clock_status: GatewayClockStateKind
    free_slot_count: int
    free_slaves: list[int]
    max_units: int
    self_test_running: bool


class IntegrationSettingsPayload(TypedDict):
    """Live integration and dashboard runtime options for the Settings tab."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    can_manage: bool
    integration_url: str | None
    gateway_device_url: str | None
    show_sidebar_dashboard: bool
    room_sort_mode: RoomSortModeKind
    room_order: list[str]
    living_area_m2: float | None
    din_insulation_level: DinInsulationLevelKind
    planner_moisture_protection_m3h: float | None
    planner_reduced_m3h: float | None
    planner_nominal_m3h: float | None
    planner_intensive_m3h: float | None
    resolved_nominal_m3h: float | None
    outdoor_temperature_entity: str | None
    filter_check_mode: FilterCheckModeKind
    filter_check_days: int
    filter_heating_season_hint: bool
    max_requests_per_second: float
    min_requests_per_second: float
    max_requests_per_second_limit: float
    rooms: list[IntegrationSettingsRoomPayload]
    gateway: IntegrationSettingsGatewayPayload | None
    pairing: GatewayPairingPayload | None


class SetIntegrationSettingsResponsePayload(TypedDict):
    """Response returned after updating integration settings via WebSocket."""

    settings: IntegrationSettingsPayload
    changed: bool
    dashboard_reload_recommended: bool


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
    available: bool
    initializing: bool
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
    gateway_connected: bool | None
    initializing: bool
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
    initializing: bool
    connectivity: bool | None
    data_health_stale: bool | None
    last_successful_update: str | None
    last_room_error: str | None
    last_room_error_kind: TransportErrorKind | None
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
    initializing: bool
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
    last_job_error_kind: TransportErrorKind | None
    uptime_days: float | None
    rf_load_current_hour: float | None
    rf_messages_current_hour: int | None
    model_id: str | None
    sw_version: str | None
    sw_build_date: str | None
    clock_status: GatewayClockStateKind
    free_slot_count: int
    free_slaves: list[int]
    max_units: int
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
    verdict: SelfTestStepVerdict
    detail: str | None


class SystemHealthSelfTestUnitPayload(TypedDict):
    """Per-unit self-test verdict, step results, and restore status."""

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


class GatewayPairingPayload(TypedDict):
    """Secret-free live state of an admin-only gateway unit pairing session."""

    status: PairingStatusKind
    mode: PairingModeKind | None
    series_choice: PairingSeriesKind | None
    current_pass: int
    total_passes: int
    slave: int | None
    detected_series: UnitSeriesKind | None
    sw_version: int | None
    sw_build_date: str | None
    error_code: str | None
    started_at: str | None
    finished_at: str | None
    expires_at_utc: str | None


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
    can_manage_gateway: bool
    self_test: SystemHealthSelfTestPayload | None
    pairing: GatewayPairingPayload | None


class StartSelfTestResponsePayload(TypedDict):
    """Response returned after launching an admin-only background self-test."""

    started: bool
    entry_id: str
    target_room_keys: list[str]


class CancelSelfTestResponsePayload(TypedDict):
    """Response returned after requesting self-test cancellation."""

    cancelled: bool


class AcknowledgeFilterCheckResponsePayload(TypedDict):
    """Response returned after acknowledging a unit filter inspection reminder."""

    acknowledged: bool
    unit_key: str
    acknowledged_at: str


class SetUnitSettingsResponsePayload(TypedDict):
    """Response returned after applying a batch of unit settings via WebSocket."""

    unit_key: str
    applied: dict[str, DeviceSettingScalarKind]


class SyncDeviceSettingsResponsePayload(TypedDict):
    """Response returned after running a paced device-settings and schedule sync."""

    synced_rooms: list[str]
    synced_tags: int
    synced_schedules: int
    errors: dict[str, str]


class CopyDeviceSettingsUnitResultPayload(TypedDict):
    """Per-target outcome returned when copying persistent device settings."""

    unit: str
    copied: list[str]
    skipped: list[str]
    clamped: list[str]
    unsupported: list[str]
    aborted: bool


class CopyDeviceSettingsResponsePayload(TypedDict):
    """Response returned after copying persistent device settings to target units."""

    source_unit: str
    results: list[CopyDeviceSettingsUnitResultPayload]


class UnitScheduleMutationResponsePayload(TypedDict):
    """Response returned after refreshing, saving, deleting, or clearing a unit schedule."""

    unit_key: str
    synced_at: str | None
    points: list[ScheduleSwitchPointPayload]


class CopyScheduleUnitResultPayload(TypedDict):
    """Per-target outcome returned when copying a weekly schedule."""

    unit: str
    copied_count: int
    skipped: bool
    warnings: list[str]
    rearmed: bool
    aborted: bool


class CopyScheduleResponsePayload(TypedDict):
    """Response returned after copying a weekly schedule to target units."""

    source_unit: str
    results: list[CopyScheduleUnitResultPayload]


class CompleteUnitPairingResponsePayload(TypedDict):
    """Response returned after committing a paired unit as a config subentry."""

    unit_key: str
    slave: int
    name: str
    reloading: bool


class UnbindUnitResponsePayload(TypedDict):
    """Response returned after unbinding an RF unit from the gateway."""

    slave: int
    removed_from_ha: bool
    reloading: bool


class SyncGatewayTimeSettingsResponsePayload(TypedDict):
    """Response returned after writing Home Assistant timezone and DST settings to the gateway."""

    clock_status: GatewayClockStateKind
    dst_type: int | None
    tz_offset_minutes: int | None
    dst_rule_supported: bool | None
    clock_drift_seconds: int | None


class RebootGatewayResponsePayload(TypedDict):
    """Response returned after completing a gateway soft-reboot."""

    rebooted: bool
