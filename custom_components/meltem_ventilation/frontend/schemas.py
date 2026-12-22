"""Typed WebSocket payload schemas for Meltem Modbus frontend cards.

This module is the single source of truth for WebSocket wire contracts and is
compiled into ``frontend/src/generated/ws_types.ts`` by
``tools/generate_ws_types.py``.
"""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

type AlertSeverity = Literal["error", "warning", "info"]
type LevelSourceKind = Literal["pending", "target", "measured"]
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


class HouseUnitSummaryPayload(TypedDict):
    """Compact live summary for one configured Meltem ventilation unit."""

    key: str
    name: str
    profile: str
    profile_label: str
    slave: int
    device_id: str | None
    max_airflow: int
    available: bool
    supply_air_flow: int | None
    extract_air_flow: int | None
    airflow_balance: int | None
    operation_mode: str | None
    preset_mode: str | None
    intensive_active: bool | None
    frost_protection_active: bool | None
    error_status: bool | None
    filter_change_due: bool | None
    days_until_filter_change: int | None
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
    max_common_airflow: int
    total_supply_air_flow: int | None
    total_extract_air_flow: int | None
    total_airflow_balance: int | None
    totals_complete: bool
    unknown_units: list[str]
    heat_recovery_power_w: float | None
    heat_recovery_energy_kwh: float | None
    heat_loss_power_w: float | None
    heat_loss_energy_kwh: float | None
    active_cross_ventilation: ActiveCrossVentilationPayload
    gateway_entities: dict[str, str]
    alerts: list[AlertItemPayload]
    units: list[HouseUnitSummaryPayload]
    labels: NotRequired[dict[str, str]]


class RoomOverviewPayload(TypedDict):
    """Live room ventilation control and telemetry summary payload."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    unit_key: str | None
    device_id: str | None
    slave: int | None
    name: str
    profile: str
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
    frost_protection_active: bool | None
    data_health_stale: bool | None
    write_status: WriteStatusKind | None
    write_status_detail: str | None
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
    co2_extract_air: int | None
    voc_supply_air: int | None
    voc_extract_air: int | None
    heat_recovery_efficiency: float | None
    heat_recovery_status: str | None
    heat_recovery_power_w: float | None
    heat_recovery_energy_kwh: float | None
    heat_loss_power_w: float | None
    heat_loss_energy_kwh: float | None
    days_until_filter_change: int | None
    filter_change_due: bool | None
    entities: dict[str, str]
    alerts: list[AlertItemPayload]
    labels: NotRequired[dict[str, str]]


class CrossVentilationUnitPayload(TypedDict):
    """Live unit state and constraints for the cross-ventilation studio."""

    key: str
    name: str
    profile: str
    profile_label: str
    slave: int
    device_id: str | None
    max_airflow: int
    available: bool
    frost_protection_active: bool | None
    supply_air_flow: int | None
    extract_air_flow: int | None
    extract_air_temperature: float | None
    humidity_extract_air: int | None
    co2_extract_air: int | None
    navigation_path: str


class CrossVentilationPayload(TypedDict):
    """Live cross-ventilation studio payload across all configured units."""

    found: bool
    language: str
    server_now_utc: str
    entry_id: str | None
    gateway_device_id: str | None
    gateway_connected: bool | None
    max_common_airflow: int
    active_cross_ventilation: ActiveCrossVentilationPayload
    units: list[CrossVentilationUnitPayload]
    labels: NotRequired[dict[str, str]]
