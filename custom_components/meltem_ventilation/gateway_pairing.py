"""Offline gateway pairing state machine, QR/DataMatrix codec, and clock/DST helpers.

This module is strictly Home-Assistant-free so the pairing protocol, DataMatrix
parsing, EU/non-EU timezone resolution, and shielded rollback logic can be
tested and reused independently of the HA runtime.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import re
import time
from collections.abc import AsyncIterator, Callable, Coroutine, Iterable
from contextlib import asynccontextmanager
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from typing import Any, Final, Literal, Protocol
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from .coercion import is_strict_int
from .const import (
    GATEWAY_DST_TYPE_EU,
    GATEWAY_DST_TYPE_NONE,
    MAX_GATEWAY_TZ_OFFSET_MINUTES,
    MAX_GATEWAY_UNITS,
    MAX_UNIT_SLAVE,
    MIN_GATEWAY_TZ_OFFSET_MINUTES,
    MIN_UNIT_SLAVE,
    PRODUCT_ID_GATEWAY_BRDG,
    PRODUCT_ID_M_WRG_II,
    PRODUCT_ID_M_WRG_S,
)
from .modbus_helpers import MeltemConnectionError, MeltemModbusError
from .models import GatewayClockStatus

__all__ = [
    "BINDING_STATUS_COMPLETED",
    "BINDING_STATUS_IN_PROGRESS",
    "BINDING_STATUS_NODE_CREATED",
    "BINDING_STATUS_NO_ANSWER",
    "GATEWAY_CLOCK_DRIFT_THRESHOLD_SECONDS",
    "PAIRING_PASS_TIMEOUT_SECONDS",
    "PAIRING_POLL_INTERVAL_SECONDS",
    "PAIRING_VERIFY_POLL_INTERVAL_SECONDS",
    "PAIRING_VERIFY_TIMEOUT_SECONDS",
    "DetectedUnitSeries",
    "GatewayClockEvaluation",
    "GatewayClockState",
    "GatewayPairingRunner",
    "PairingCodeError",
    "PairingCodeErrorCode",
    "PairingCompletionInfo",
    "PairingGatewayClient",
    "PairingMode",
    "PairingSeriesChoice",
    "PairingSnapshot",
    "PairingStateError",
    "PairingStatus",
    "ParsedPairingCode",
    "ResolvedGatewayTimeSettings",
    "async_sleep",
    "evaluate_gateway_clock",
    "parse_pairing_code",
    "resolve_gateway_time_settings",
]

_LOGGER = logging.getLogger(__name__)

# Patched by tests for fast deterministic execution.
async_sleep = asyncio.sleep

BINDING_STATUS_IN_PROGRESS: Final = 1
BINDING_STATUS_COMPLETED: Final = 2
BINDING_STATUS_NODE_CREATED: Final = 5
BINDING_STATUS_NO_ANSWER: Final = 100

_HARD_BINDING_ERROR_CODES: Final[frozenset[int]] = frozenset({102, 103, 105, 200, 201})

GATEWAY_CLOCK_DRIFT_THRESHOLD_SECONDS: Final = 120
PAIRING_PASS_TIMEOUT_SECONDS: Final = 45.0
PAIRING_VERIFY_TIMEOUT_SECONDS: Final = 15.0
PAIRING_POLL_INTERVAL_SECONDS: Final = 1.0
PAIRING_VERIFY_POLL_INTERVAL_SECONDS: Final = 1.0

type PairingMode = Literal["p2p", "broadcast"]
type PairingSeriesChoice = Literal["auto", "m_wrg_ii", "m_wrg_s"]
type DetectedUnitSeries = Literal["m_wrg_ii", "m_wrg_s"]
type PairingStatus = Literal[
    "idle",
    "running",
    "verifying",
    "awaiting_completion",
    "cancelled",
    "failed",
]
type PairingCodeErrorCode = Literal[
    "empty",
    "gateway_code_scanned",
    "invalid_format",
    "invalid_zero_serial",
]
type GatewayClockState = Literal["synced", "no_ntp", "tz_mismatch", "clock_drift"]

_CONTROL_CHARS_RE: Final = re.compile(r"[\x00-\x1f\x7f]+")
_R_TOKEN_RE: Final = re.compile(r"^R([0-9A-F]{6})$")
_BARE_SERIAL_RE: Final = re.compile(r"^R?([0-9A-F]{6})$")

_PAIRING_CODE_ERROR_MESSAGES: Final[dict[PairingCodeErrorCode, str]] = {
    "empty": "Pairing code is empty",
    "gateway_code_scanned": "A gateway QR code was scanned instead of a ventilation unit code",
    "invalid_format": "Pairing code does not contain a valid 6-digit hexadecimal R-code",
    "invalid_zero_serial": "Pairing code serial must not be zero",
}

_SERIES_PRODUCT_ID: Final[dict[DetectedUnitSeries, int]] = {
    "m_wrg_ii": PRODUCT_ID_M_WRG_II,
    "m_wrg_s": PRODUCT_ID_M_WRG_S,
}


# ---------------------------------------------------------------------------
#  DataMatrix / R-code parser
# ---------------------------------------------------------------------------


class PairingCodeError(ValueError):
    """Structured error raised when a scanned or typed pairing code is invalid.

    Never embeds raw user input in the exception message so secret R-codes
    cannot leak into logs, diagnostics, or UI responses.
    """

    def __init__(self, code: PairingCodeErrorCode) -> None:
        self.code: PairingCodeErrorCode = code
        super().__init__(_PAIRING_CODE_ERROR_MESSAGES[code])


@dataclass(frozen=True, slots=True)
class ParsedPairingCode:
    """Validated serial number and optional series hint parsed from a unit label."""

    serial_int: int
    serial_hex: str
    app_setup_code: str
    detected_series: DetectedUnitSeries | None = None


def parse_pairing_code(raw: str) -> ParsedPairingCode:
    """Parse a Meltem unit DataMatrix string or bare R-code without echoing raw input."""

    if not isinstance(raw, str):
        raise PairingCodeError("invalid_format")
    cleaned = _CONTROL_CHARS_RE.sub("", raw).strip().upper()
    if not cleaned:
        raise PairingCodeError("empty")

    if "BRDG-" in cleaned or "?P" in cleaned:
        raise PairingCodeError("gateway_code_scanned")

    detected_series: DetectedUnitSeries | None = None
    if "VMD-22RPS44" in cleaned:
        detected_series = "m_wrg_ii"
    elif "VMD-22RES22" in cleaned:
        detected_series = "m_wrg_s"

    serial_hex: str | None = None
    if "?" in cleaned:
        for token in cleaned.split("?"):
            if (match := _R_TOKEN_RE.fullmatch(token.strip())) is not None:
                serial_hex = match.group(1)
                break
    elif (match := _BARE_SERIAL_RE.fullmatch(cleaned)) is not None:
        serial_hex = match.group(1)

    if serial_hex is None:
        raise PairingCodeError("invalid_format")

    serial_int = int(serial_hex, 16)
    if serial_int == 0:
        raise PairingCodeError("invalid_zero_serial")

    return ParsedPairingCode(
        serial_int=serial_int,
        serial_hex=serial_hex,
        app_setup_code=f"R{serial_hex}",
        detected_series=detected_series,
    )


# ---------------------------------------------------------------------------
#  Gateway timezone & DST resolution
# ---------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class ResolvedGatewayTimeSettings:
    """Gateway DST mode and signed timezone offset derived from an IANA timezone."""

    tz_name: str
    dst_type: int
    tz_offset_minutes: int
    effective_offset_minutes: int
    dst_rule_supported: bool


@dataclass(frozen=True, slots=True)
class GatewayClockEvaluation:
    """Comparison of a live gateway clock block against Home Assistant's clock and timezone."""

    state: GatewayClockState
    drift_seconds: int | None
    expected: ResolvedGatewayTimeSettings
    observed_offset_minutes: int | None
    dst_rule_supported: bool


def _last_sunday(year: int, month: int) -> date:
    """Return the last Sunday of a 31-day month (March or October)."""

    last_day = date(year, month, 31)
    offset = (last_day.weekday() + 1) % 7
    return last_day - timedelta(days=offset)


def _offset_minutes(dt_value: datetime) -> int:
    offset = dt_value.utcoffset()
    if offset is None:
        return 0
    return round(offset.total_seconds() / 60.0)


def _matches_eu_dst_rule(tz: ZoneInfo, year: int) -> tuple[bool, int]:
    """Return ``(matches_eu_rule, winter_standard_offset_minutes)`` for ``tz`` in ``year``."""

    spring_sun = _last_sunday(year, 3)
    autumn_sun = _last_sunday(year, 10)
    spring_utc = datetime(year, 3, spring_sun.day, 1, 0, tzinfo=UTC)
    autumn_utc = datetime(year, 10, autumn_sun.day, 1, 0, tzinfo=UTC)

    winter_off = _offset_minutes(datetime(year, 1, 15, 12, 0, tzinfo=UTC).astimezone(tz))
    summer_off = winter_off + 60

    winter_checks = (
        datetime(year, 2, 15, 12, 0, tzinfo=UTC),
        spring_utc - timedelta(minutes=1),
        autumn_utc,
        datetime(year, 11, 15, 12, 0, tzinfo=UTC),
        datetime(year, 12, 15, 12, 0, tzinfo=UTC),
    )
    summer_checks = (
        spring_utc,
        datetime(year, 5, 15, 12, 0, tzinfo=UTC),
        datetime(year, 7, 15, 12, 0, tzinfo=UTC),
        datetime(year, 9, 15, 12, 0, tzinfo=UTC),
        autumn_utc - timedelta(minutes=1),
    )
    matches = all(_offset_minutes(ts.astimezone(tz)) == winter_off for ts in winter_checks) and all(
        _offset_minutes(ts.astimezone(tz)) == summer_off for ts in summer_checks
    )
    return matches, winter_off


def _is_fixed_offset_zone(tz: ZoneInfo, year: int) -> bool:
    """Return whether ``tz`` has no UTC-offset transitions during ``year``."""

    offsets = {
        _offset_minutes(datetime(year, month, 15, 12, 0, tzinfo=UTC).astimezone(tz))
        for month in range(1, 13)
    }
    return len(offsets) == 1


def resolve_gateway_time_settings(
    tz_name: str,
    *,
    now: datetime | None = None,
) -> ResolvedGatewayTimeSettings:
    """Compute gateway ``41021`` (DST type) and ``41022`` (TZ offset minutes) for ``tz_name``.

    EU DST zones use ``dst_type = 4`` with the winter standard offset year-round
    so the gateway's built-in EU rule never double-adds +60 min in summer.
    Fixed-offset zones use ``dst_type = 0`` with ``dst_rule_supported = True``.
    Non-EU DST zones use ``dst_type = 0`` with the current effective UTC offset
    and ``dst_rule_supported = False``.
    """

    try:
        tz = ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, ValueError, KeyError) as err:
        raise ValueError(f"Unknown timezone: {tz_name!r}") from err

    ref_utc = datetime.now(UTC) if now is None else now.astimezone(UTC)
    effective_offset = _offset_minutes(ref_utc.astimezone(tz))
    year = ref_utc.year

    is_eu, winter_offset = _matches_eu_dst_rule(tz, year)
    if is_eu:
        dst_type = GATEWAY_DST_TYPE_EU
        tz_offset = winter_offset
        dst_rule_supported = True
    elif _is_fixed_offset_zone(tz, year):
        dst_type = GATEWAY_DST_TYPE_NONE
        tz_offset = effective_offset
        dst_rule_supported = True
    else:
        dst_type = GATEWAY_DST_TYPE_NONE
        tz_offset = effective_offset
        dst_rule_supported = False

    if not MIN_GATEWAY_TZ_OFFSET_MINUTES <= tz_offset <= MAX_GATEWAY_TZ_OFFSET_MINUTES:
        raise ValueError(
            f"Resolved timezone offset {tz_offset} min is outside gateway range "
            f"{MIN_GATEWAY_TZ_OFFSET_MINUTES}..{MAX_GATEWAY_TZ_OFFSET_MINUTES}"
        )

    return ResolvedGatewayTimeSettings(
        tz_name=tz_name,
        dst_type=dst_type,
        tz_offset_minutes=tz_offset,
        effective_offset_minutes=effective_offset,
        dst_rule_supported=dst_rule_supported,
    )


def evaluate_gateway_clock(
    status: GatewayClockStatus,
    *,
    tz_name: str,
    now_utc: datetime,
    sampled_at_utc: datetime | None = None,
) -> GatewayClockEvaluation:
    """Classify the gateway's clock and timezone alignment relative to ``tz_name`` and ``now_utc``.

    When ``status`` was cached earlier, pass ``sampled_at_utc`` so UTC clock drift
    and the sampled ``local - utc`` delta are compared against the instant the
    registers were read, while ``dst_type`` and ``tz_offset_minutes`` are still
    checked against ``now_utc`` (catching seasonal DST switches in non-EU zones).
    """

    ref_utc = now_utc.astimezone(UTC)
    sample_utc = ref_utc if sampled_at_utc is None else sampled_at_utc.astimezone(UTC)
    expected = resolve_gateway_time_settings(tz_name, now=ref_utc)
    expected_at_sample = (
        expected
        if sampled_at_utc is None
        else resolve_gateway_time_settings(tz_name, now=sample_utc)
    )
    if status.utc_timestamp is None:
        return GatewayClockEvaluation(
            state="no_ntp",
            drift_seconds=None,
            expected=expected,
            observed_offset_minutes=None,
            dst_rule_supported=expected.dst_rule_supported,
        )

    drift_seconds = status.utc_timestamp - round(sample_utc.timestamp())
    observed_offset_minutes: int | None = None
    local_offset_mismatch = False
    if status.local_timestamp is not None:
        delta_seconds = status.local_timestamp - status.utc_timestamp
        observed_offset_minutes = round(delta_seconds / 60.0)
        local_offset_mismatch = (
            abs(delta_seconds - expected_at_sample.effective_offset_minutes * 60) > 60
        )

    if abs(drift_seconds) > GATEWAY_CLOCK_DRIFT_THRESHOLD_SECONDS:
        state: GatewayClockState = "clock_drift"
    elif (
        status.dst_type != expected.dst_type
        or status.tz_offset_minutes != expected.tz_offset_minutes
        or local_offset_mismatch
    ):
        state = "tz_mismatch"
    else:
        state = "synced"

    return GatewayClockEvaluation(
        state=state,
        drift_seconds=drift_seconds,
        expected=expected,
        observed_offset_minutes=observed_offset_minutes,
        dst_rule_supported=expected.dst_rule_supported,
    )


# ---------------------------------------------------------------------------
#  Gateway pairing state machine
# ---------------------------------------------------------------------------


class PairingStateError(RuntimeError):
    """Raised when a pairing action is invalid in the runner's current state."""

    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(code)


class PairingGatewayClient(Protocol):
    """Minimal async gateway client contract consumed by :class:`GatewayPairingRunner`."""

    async def discover_gateway_units(
        self, start: int, end: int, *, strict: bool = False
    ) -> list[int]: ...

    async def async_abort_gateway_binding(self) -> None: ...

    async def async_write_binding_product_id(self, product_id: int) -> None: ...

    async def async_write_binding_serial(self, serial: int) -> None: ...

    async def async_create_gateway_node(self, slave: int) -> None: ...

    async def async_start_gateway_binding(self, slave: int, *, mode: PairingMode) -> None: ...

    async def async_remove_gateway_node(self, slave: int) -> None: ...

    async def async_read_gateway_binding_status(self) -> int: ...

    async def async_read_unit_received_product_id(self, slave: int) -> int | None: ...

    async def async_read_unit_software_version(self, slave: int) -> int | None: ...

    async def async_read_unit_software_build_date(self, slave: int) -> str | None: ...

    async def async_read_unit_app_setup_code(self, slave: int) -> str | None: ...


@dataclass(frozen=True, slots=True)
class PairingCompletionInfo:
    """Internal-only metadata for a verified bound unit awaiting subentry creation.

    Kept separate from :class:`PairingSnapshot` so ``app_setup_code`` is never
    leaked into public snapshots, logs, or WebSocket status payloads.
    """

    slave: int
    detected_series: DetectedUnitSeries | None
    product_id: int | None
    sw_version: int | None
    sw_build_date: str | None
    app_setup_code: str | None


@dataclass(frozen=True, slots=True)
class PairingSnapshot:
    """Public, secret-free pairing status snapshot."""

    status: PairingStatus = "idle"
    mode: PairingMode | None = None
    series_choice: PairingSeriesChoice | None = None
    current_pass: int = 0
    total_passes: int = 0
    slave: int | None = None
    detected_series: DetectedUnitSeries | None = None
    product_id: int | None = None
    sw_version: int | None = None
    sw_build_date: str | None = None
    error_code: str | None = None
    started_at: str | None = None
    pass_started_at: str | None = None
    finished_at: str | None = None

    def to_dict(self) -> dict[str, object]:
        """Serialize the secret-free snapshot to a JSON-compatible dict."""

        return {
            "status": self.status,
            "mode": self.mode,
            "series_choice": self.series_choice,
            "current_pass": self.current_pass,
            "total_passes": self.total_passes,
            "slave": self.slave,
            "detected_series": self.detected_series,
            "product_id": self.product_id,
            "sw_version": self.sw_version,
            "sw_build_date": self.sw_build_date,
            "error_code": self.error_code,
            "started_at": self.started_at,
            "pass_started_at": self.pass_started_at,
            "finished_at": self.finished_at,
        }


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _series_from_product_id(product_id: int | None) -> DetectedUnitSeries | None:
    if product_id == PRODUCT_ID_M_WRG_II:
        return "m_wrg_ii"
    if product_id == PRODUCT_ID_M_WRG_S:
        return "m_wrg_s"
    return None


def _passes_for_series(
    series: PairingSeriesChoice,
) -> tuple[tuple[DetectedUnitSeries, int], ...]:
    if series == "auto":
        return (
            ("m_wrg_ii", _SERIES_PRODUCT_ID["m_wrg_ii"]),
            ("m_wrg_s", _SERIES_PRODUCT_ID["m_wrg_s"]),
        )
    return ((series, _SERIES_PRODUCT_ID[series]),)


class GatewayPairingRunner:
    """Manage one offline RF pairing session on a Meltem M-WRG-GW gateway."""

    def __init__(
        self,
        client: PairingGatewayClient,
        *,
        on_update: Callable[[PairingSnapshot], None] | None = None,
        configured_slaves: Callable[[], Iterable[int]] | None = None,
        gateway_lock: asyncio.Lock | None = None,
        pass_timeout_seconds: float = PAIRING_PASS_TIMEOUT_SECONDS,
        verify_timeout_seconds: float = PAIRING_VERIFY_TIMEOUT_SECONDS,
        poll_interval_seconds: float = PAIRING_POLL_INTERVAL_SECONDS,
        verify_poll_interval_seconds: float = PAIRING_VERIFY_POLL_INTERVAL_SECONDS,
        create_task: Callable[[Coroutine[Any, Any, Any]], asyncio.Task[Any]] | None = None,
    ) -> None:
        self._client = client
        self._on_update = on_update
        self._configured_slaves = configured_slaves or (lambda: ())
        self._gateway_lock = gateway_lock
        self._pass_timeout_seconds = pass_timeout_seconds
        self._verify_timeout_seconds = verify_timeout_seconds
        self._poll_interval_seconds = poll_interval_seconds
        self._verify_poll_interval_seconds = verify_poll_interval_seconds
        self._create_task = create_task or asyncio.create_task
        self._snapshot = PairingSnapshot()
        self._pending_completion: PairingCompletionInfo | None = None
        self._task: asyncio.Task[None] | None = None
        self._cancel_requested = False
        self._cancel_lock = asyncio.Lock()
        self._owner_flow_id: str | None = None

    @property
    def snapshot(self) -> PairingSnapshot:
        """Return the current secret-free pairing snapshot."""

        return self._snapshot

    @property
    def pending_completion(self) -> PairingCompletionInfo | None:
        """Return internal completion metadata while awaiting subentry creation."""

        return self._pending_completion

    @property
    def owner_flow_id(self) -> str | None:
        """Return the config subentry flow ID that started the current session, if any."""

        return self._owner_flow_id

    @property
    def is_active(self) -> bool:
        """Return whether a pairing task is currently running or verifying."""

        return self._snapshot.status in {"running", "verifying"}

    @property
    def is_running(self) -> bool:
        """Return whether an RF pairing session is actively running or verifying."""

        return self.is_active

    @property
    def is_binding(self) -> bool:
        """Return whether the gateway is actively in RF binding or post-bind verification."""

        return self.is_active

    @property
    def reserved_slave(self) -> int | None:
        """Return the slave address currently owned by an active or uncommitted session."""

        if self._snapshot.status in {"running", "verifying", "awaiting_completion"}:
            return self._snapshot.slave
        return None

    @property
    def active_or_pending_slave(self) -> int | None:
        """Return the slave address owned by an active or awaiting-completion session."""

        return self.reserved_slave

    def _emit(self, snapshot: PairingSnapshot) -> None:
        self._snapshot = snapshot
        if self._on_update is not None:
            self._on_update(snapshot)

    @asynccontextmanager
    async def _bus_lock(self) -> AsyncIterator[None]:
        if self._gateway_lock is None:
            yield
            return
        async with self._gateway_lock:
            yield

    async def start(
        self,
        *,
        mode: PairingMode,
        series: PairingSeriesChoice = "auto",
        serial_int: int | None = None,
        target_slave: int | None = None,
        owner_flow_id: str | None = None,
    ) -> PairingSnapshot:
        """Validate inputs and launch a background pairing session."""

        if self._snapshot.status in {"running", "verifying", "awaiting_completion"} or (
            self._task is not None and not self._task.done()
        ):
            raise PairingStateError("already_active")
        if mode not in {"p2p", "broadcast"}:
            raise ValueError(f"Unsupported pairing mode: {mode!r}")
        if series not in {"auto", "m_wrg_ii", "m_wrg_s"}:
            raise ValueError(f"Unsupported pairing series: {series!r}")
        if mode == "p2p":
            if not is_strict_int(serial_int) or not 1 <= serial_int <= 0xFFFFFF:
                raise ValueError("P2P pairing requires a non-zero 24-bit serial number")
            resolved_serial = serial_int
        else:
            resolved_serial = 0
        if target_slave is not None and (
            not is_strict_int(target_slave) or not MIN_UNIT_SLAVE <= target_slave <= MAX_UNIT_SLAVE
        ):
            raise ValueError(
                f"Target slave must be between {MIN_UNIT_SLAVE} and {MAX_UNIT_SLAVE}, "
                f"got {target_slave!r}"
            )

        passes = _passes_for_series(series)
        self._pending_completion = None
        self._cancel_requested = False
        self._owner_flow_id = owner_flow_id
        started_at = _utc_now_iso()
        self._emit(
            PairingSnapshot(
                status="running",
                mode=mode,
                series_choice=series,
                current_pass=1,
                total_passes=len(passes),
                slave=target_slave,
                started_at=started_at,
                pass_started_at=started_at,
            )
        )
        self._task = self._create_task(
            self._run_session(
                mode=mode,
                series=series,
                passes=passes,
                serial_int=resolved_serial,
                target_slave=target_slave,
                started_at=started_at,
            )
        )
        return self._snapshot

    async def wait_for_completion(self) -> PairingSnapshot:
        """Await the active background pairing task, if any, and return the final snapshot."""

        if self._task is not None:
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
        return self._snapshot

    async def async_wait_finished(self) -> PairingSnapshot:
        """Await completion of the active pairing task and return the resulting snapshot."""

        return await self.wait_for_completion()

    def request_cancel(self) -> None:
        """Synchronously request cancellation of an active pairing session."""

        if self._snapshot.status in {"running", "verifying"} and self._task is not None:
            self._cancel_requested = True
            self._owner_flow_id = None
            self._task.cancel()

    async def cancel(self) -> PairingSnapshot:
        """Cancel an active session or undo an uncommitted ``awaiting_completion`` node."""

        async with self._cancel_lock:
            if self._snapshot.status in {"running", "verifying"} and self._task is not None:
                self._cancel_requested = True
                self._owner_flow_id = None
                self._task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await self._task
                return self._snapshot

            if (
                self._snapshot.status == "awaiting_completion"
                and self._pending_completion is not None
            ):
                slave = self._pending_completion.slave
                self._pending_completion = None
                self._owner_flow_id = None
                await self._run_shielded_cleanup(slave=slave, remove_node=True)
                self._emit(
                    replace(
                        self._snapshot,
                        status="cancelled",
                        error_code=None,
                        finished_at=_utc_now_iso(),
                    )
                )
                return self._snapshot

            return self._snapshot

    def mark_completed(self) -> PairingSnapshot:
        """Reset the runner back to ``idle`` after the caller commits the new unit subentry."""

        if self._snapshot.status != "awaiting_completion" or self._pending_completion is None:
            raise PairingStateError("not_awaiting_completion")
        self._pending_completion = None
        self._owner_flow_id = None
        self._emit(PairingSnapshot())
        return self._snapshot

    async def _async_cleanup_registers(
        self,
        *,
        slave: int | None,
        remove_node: bool,
    ) -> None:
        async with self._bus_lock():
            with contextlib.suppress(MeltemModbusError):
                await self._client.async_abort_gateway_binding()
            if remove_node and slave is not None:
                with contextlib.suppress(MeltemModbusError):
                    await self._client.async_remove_gateway_node(slave)
            with contextlib.suppress(MeltemModbusError):
                await self._client.async_write_binding_product_id(0)
            with contextlib.suppress(MeltemModbusError):
                await self._client.async_write_binding_serial(0)

    async def _run_shielded_cleanup(
        self,
        *,
        slave: int | None,
        remove_node: bool,
    ) -> None:
        cleanup_task: asyncio.Task[None] = self._create_task(
            self._async_cleanup_registers(slave=slave, remove_node=remove_node)
        )
        cancelled = False
        while not cleanup_task.done():
            try:
                await asyncio.shield(cleanup_task)
            except asyncio.CancelledError:
                cancelled = True
        if cancelled:
            raise asyncio.CancelledError

    async def _preflight_select_slave(
        self, target_slave: int | None
    ) -> tuple[int | None, str | None]:
        """Query live gateway nodes under lock and select a verified-free slave address."""

        live_slaves = set(
            await self._client.discover_gateway_units(MIN_UNIT_SLAVE, MAX_UNIT_SLAVE, strict=True)
        )
        if len(live_slaves) >= MAX_GATEWAY_UNITS:
            return None, "gateway_full"
        occupied = live_slaves | set(self._configured_slaves())
        if target_slave is not None:
            if target_slave in occupied:
                return None, "slot_occupied"
            return target_slave, None
        for candidate in range(MIN_UNIT_SLAVE, MAX_UNIT_SLAVE + 1):
            if candidate not in occupied:
                return candidate, None
        return None, "no_free_slot"

    async def _poll_binding_pass(
        self,
        *,
        deadline: float,
    ) -> tuple[Literal["completed", "no_answer", "timeout", "hard_error"], int | None]:
        """Poll ``43900`` until binding completes, fails, or hits ``deadline``."""

        while True:
            if self._cancel_requested:
                raise asyncio.CancelledError
            async with self._bus_lock():
                status_code = await self._client.async_read_gateway_binding_status()
            if status_code == BINDING_STATUS_COMPLETED:
                return "completed", status_code
            if status_code == BINDING_STATUS_NO_ANSWER:
                return "no_answer", status_code
            if status_code in _HARD_BINDING_ERROR_CODES or status_code >= 100:
                return "hard_error", status_code

            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return "timeout", status_code
            await async_sleep(min(self._poll_interval_seconds, remaining))

    async def _verify_bound_unit(
        self,
        slave: int,
    ) -> tuple[int | None, int | None]:
        """Poll ``40021..40022`` and ``40004`` up to ``verify_timeout_seconds``."""

        deadline = time.monotonic() + self._verify_timeout_seconds
        received_pid: int | None = None
        sw_version: int | None = None

        while True:
            if self._cancel_requested:
                raise asyncio.CancelledError
            if received_pid is None:
                async with self._bus_lock():
                    try:
                        pid = await self._client.async_read_unit_received_product_id(slave)
                    except MeltemConnectionError:
                        raise
                    except MeltemModbusError:
                        pid = None
                if pid is not None and pid != 0:
                    received_pid = pid

            if sw_version is None:
                async with self._bus_lock():
                    try:
                        ver = await self._client.async_read_unit_software_version(slave)
                    except MeltemConnectionError:
                        raise
                    except MeltemModbusError:
                        ver = None
                if ver is not None and ver != 0:
                    sw_version = ver

            if received_pid is not None and sw_version is not None:
                return received_pid, sw_version
            # Short-circuit immediately when an M-WRG-S answered an M-WRG-II pass.
            if received_pid == PRODUCT_ID_M_WRG_S:
                return received_pid, sw_version

            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return received_pid, sw_version
            await async_sleep(min(self._verify_poll_interval_seconds, remaining))

    async def _read_optional_unit_metadata(
        self,
        slave: int,
        *,
        mode: PairingMode,
        serial_int: int,
    ) -> tuple[str | None, str | None]:
        sw_build_date: str | None = None
        app_setup_code: str | None = None
        async with self._bus_lock():
            try:
                sw_build_date = await self._client.async_read_unit_software_build_date(slave)
            except MeltemConnectionError:
                raise
            except MeltemModbusError:
                sw_build_date = None
            try:
                app_setup_code = await self._client.async_read_unit_app_setup_code(slave)
            except MeltemConnectionError:
                raise
            except MeltemModbusError:
                app_setup_code = None
        if app_setup_code is None and mode == "p2p" and serial_int > 0:
            app_setup_code = f"R{serial_int:06X}"
        return sw_build_date, app_setup_code

    async def _start_binding_pass(
        self,
        *,
        assigned_slave: int,
        product_id: int,
        serial_int: int,
        mode: PairingMode,
    ) -> None:
        async with self._bus_lock():
            await self._client.async_abort_gateway_binding()
            await self._client.async_write_binding_product_id(product_id)
            await self._client.async_write_binding_serial(serial_int)
            await self._client.async_create_gateway_node(assigned_slave)
            await self._client.async_start_gateway_binding(assigned_slave, mode=mode)

    async def _complete_bound_pass(
        self,
        *,
        mode: PairingMode,
        series: PairingSeriesChoice,
        pass_index: int,
        total_passes: int,
        pass_series: DetectedUnitSeries,
        product_id: int,
        serial_int: int,
        assigned_slave: int,
        started_at: str,
        pass_started_at: str,
        has_next_pass: bool,
    ) -> tuple[Literal["done", "retry_m_wrg_s", "failed"], str | None]:
        self._emit(replace(self._snapshot, status="verifying"))
        received_pid, sw_version = await self._verify_bound_unit(assigned_slave)
        if received_pid == PRODUCT_ID_GATEWAY_BRDG:
            return "failed", "unexpected_gateway_product_id"
        if has_next_pass and pass_series == "m_wrg_ii" and received_pid == PRODUCT_ID_M_WRG_S:
            return "retry_m_wrg_s", None
        if received_pid is None and sw_version is None:
            return "failed", "verification_timeout"

        resolved_series = _series_from_product_id(received_pid) or pass_series
        sw_build_date, app_setup_code = await self._read_optional_unit_metadata(
            assigned_slave, mode=mode, serial_int=serial_int
        )
        await self._run_shielded_cleanup(slave=assigned_slave, remove_node=False)
        self._pending_completion = PairingCompletionInfo(
            slave=assigned_slave,
            detected_series=resolved_series,
            product_id=received_pid or product_id,
            sw_version=sw_version,
            sw_build_date=sw_build_date,
            app_setup_code=app_setup_code,
        )
        self._emit(
            PairingSnapshot(
                status="awaiting_completion",
                mode=mode,
                series_choice=series,
                current_pass=pass_index,
                total_passes=total_passes,
                slave=assigned_slave,
                detected_series=resolved_series,
                product_id=received_pid or product_id,
                sw_version=sw_version,
                sw_build_date=sw_build_date,
                started_at=started_at,
                pass_started_at=pass_started_at,
                finished_at=_utc_now_iso(),
            )
        )
        return "done", None

    def _failed_snapshot(
        self,
        *,
        mode: PairingMode,
        series: PairingSeriesChoice,
        total_passes: int,
        slave: int | None,
        error_code: str,
        started_at: str,
        current_pass: int | None = None,
        detected_series: DetectedUnitSeries | None = None,
    ) -> PairingSnapshot:
        return PairingSnapshot(
            status="failed",
            mode=mode,
            series_choice=series,
            current_pass=self._snapshot.current_pass if current_pass is None else current_pass,
            total_passes=total_passes,
            slave=slave,
            detected_series=detected_series,
            error_code=error_code,
            started_at=started_at,
            pass_started_at=self._snapshot.pass_started_at,
        )

    async def _run_binding_passes(
        self,
        state: _PairingSessionState,
        *,
        mode: PairingMode,
        series: PairingSeriesChoice,
        passes: tuple[tuple[DetectedUnitSeries, int], ...],
        serial_int: int,
        assigned_slave: int,
        started_at: str,
    ) -> str | None:
        error_code: str | None = None
        for pass_index, (pass_series, product_id) in enumerate(passes, start=1):
            has_next_pass = pass_index < len(passes)
            pass_started_at = _utc_now_iso()
            self._emit(
                PairingSnapshot(
                    status="running",
                    mode=mode,
                    series_choice=series,
                    current_pass=pass_index,
                    total_passes=len(passes),
                    slave=assigned_slave,
                    detected_series=state.detected_series,
                    started_at=started_at,
                    pass_started_at=pass_started_at,
                )
            )

            # Only set after preflight proved assigned_slave is unoccupied.
            state.node_created_by_session = True
            await self._start_binding_pass(
                assigned_slave=assigned_slave,
                product_id=product_id,
                serial_int=serial_int,
                mode=mode,
            )

            outcome, status_code = await self._poll_binding_pass(
                deadline=time.monotonic() + self._pass_timeout_seconds
            )

            if outcome == "completed":
                verify_status, verify_error = await self._complete_bound_pass(
                    mode=mode,
                    series=series,
                    pass_index=pass_index,
                    total_passes=len(passes),
                    pass_series=pass_series,
                    product_id=product_id,
                    serial_int=serial_int,
                    assigned_slave=assigned_slave,
                    started_at=started_at,
                    pass_started_at=pass_started_at,
                    has_next_pass=has_next_pass,
                )
                if verify_status == "done":
                    state.keep_bound_node = True
                    return None
                if verify_status == "retry_m_wrg_s":
                    state.detected_series = "m_wrg_s"
                    state.mismatched_s_on_pass1 = True
                    await self._run_shielded_cleanup(slave=assigned_slave, remove_node=True)
                    state.node_created_by_session = False
                    continue
                error_code = verify_error
                break

            if outcome == "hard_error":
                error_code = f"binding_error_{status_code}"
                break

            if has_next_pass:
                await self._run_shielded_cleanup(slave=assigned_slave, remove_node=True)
                state.node_created_by_session = False
                continue

            error_code = (
                "power_cycle_retry_s"
                if state.mismatched_s_on_pass1
                else ("no_answer" if outcome == "no_answer" else "timeout")
            )
            break

        return error_code

    async def _run_session(
        self,
        *,
        mode: PairingMode,
        series: PairingSeriesChoice,
        passes: tuple[tuple[DetectedUnitSeries, int], ...],
        serial_int: int,
        target_slave: int | None,
        started_at: str,
    ) -> None:
        state = _PairingSessionState()
        terminal_snapshot: PairingSnapshot | None = None

        try:
            async with self._bus_lock():
                state.assigned_slave, preflight_error = await self._preflight_select_slave(
                    target_slave
                )
            if preflight_error is not None or state.assigned_slave is None:
                terminal_snapshot = self._failed_snapshot(
                    mode=mode,
                    series=series,
                    current_pass=1,
                    total_passes=len(passes),
                    slave=target_slave,
                    error_code=preflight_error or "no_free_slot",
                    started_at=started_at,
                )
                return

            error_code = await self._run_binding_passes(
                state,
                mode=mode,
                series=series,
                passes=passes,
                serial_int=serial_int,
                assigned_slave=state.assigned_slave,
                started_at=started_at,
            )
            if state.keep_bound_node:
                return

            terminal_snapshot = self._failed_snapshot(
                mode=mode,
                series=series,
                total_passes=len(passes),
                slave=state.assigned_slave,
                detected_series=state.detected_series,
                error_code=error_code or "pairing_failed",
                started_at=started_at,
            )
        except asyncio.CancelledError:
            terminal_snapshot = replace(self._snapshot, status="cancelled", error_code=None)
            raise
        except MeltemConnectionError:
            _LOGGER.warning("Gateway connection lost during RF pairing session")
            terminal_snapshot = self._failed_snapshot(
                mode=mode,
                series=series,
                total_passes=len(passes),
                slave=state.assigned_slave,
                detected_series=state.detected_series,
                error_code="connection_lost",
                started_at=started_at,
            )
        except MeltemModbusError:
            _LOGGER.warning("Modbus error during RF pairing session")
            terminal_snapshot = self._failed_snapshot(
                mode=mode,
                series=series,
                total_passes=len(passes),
                slave=state.assigned_slave,
                detected_series=state.detected_series,
                error_code="modbus_error",
                started_at=started_at,
            )
        finally:
            if not state.keep_bound_node:
                try:
                    await self._run_shielded_cleanup(
                        slave=state.assigned_slave if state.node_created_by_session else None,
                        remove_node=state.node_created_by_session,
                    )
                finally:
                    if terminal_snapshot is not None:
                        self._emit(replace(terminal_snapshot, finished_at=_utc_now_iso()))


@dataclass(slots=True)
class _PairingSessionState:
    """Mutable per-session state shared between pass execution and cleanup."""

    assigned_slave: int | None = None
    node_created_by_session: bool = False
    keep_bound_node: bool = False
    detected_series: DetectedUnitSeries | None = None
    mismatched_s_on_pass1: bool = False
