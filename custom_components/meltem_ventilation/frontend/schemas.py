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
    total_supply_air_flow: int | None
    total_extract_air_flow: int | None
    total_airflow_balance: int | None
    totals_complete: bool
    unknown_units: list[str]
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
    name: str
    profile: str
    profile_label: str
    max_airflow: int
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
    write_status: WriteStatusKind | None
    alerts: list[AlertItemPayload]
    labels: NotRequired[dict[str, str]]
