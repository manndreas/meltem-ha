"""Pure-Python type guards and coercion helpers (no Home Assistant imports)."""

from __future__ import annotations

import math
from datetime import UTC, datetime
from decimal import Decimal
from typing import TypeIs

__all__ = [
    "coerce_non_negative_float",
    "coerce_optional_int",
    "ensure_utc",
    "is_finite_number",
    "is_strict_int",
    "normalize_iso_utc",
    "opt_finite_round",
    "opt_int",
    "opt_int_or_none",
    "opt_str",
    "parse_iso_utc",
]


def is_strict_int(value: object) -> TypeIs[int]:
    """Return True for ``int`` values excluding ``bool``."""

    return isinstance(value, int) and not isinstance(value, bool)


def is_finite_number(value: object) -> TypeIs[int | float]:
    """Return True for non-bool ``int`` or ``float`` values representable as a finite float."""

    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def opt_int(value: object, default: int = 0) -> int:
    """Return ``value`` if it is a non-bool ``int``, else ``default``."""

    return value if is_strict_int(value) else default


def opt_int_or_none(value: object) -> int | None:
    """Return ``value`` if it is a non-bool ``int``, else ``None``."""

    return value if is_strict_int(value) else None


def coerce_optional_int(value: object) -> int | None:
    """Coerce a non-bool int or integer string (e.g. stored config) to ``int``, else ``None``."""

    if is_strict_int(value):
        return value
    if isinstance(value, str):
        try:
            return int(value)
        except ValueError:
            return None
    return None


def coerce_non_negative_float(value: object) -> float | None:
    """Coerce a finite, non-negative non-bool numeric or ``Decimal`` value to ``float``."""

    if not isinstance(value, (int, float, Decimal)) or isinstance(value, bool):
        return None
    try:
        numeric = float(value)
    except OverflowError, ValueError:
        return None
    if not math.isfinite(numeric) or numeric < 0.0:
        return None
    # Canonicalize -0.0 to +0.0 so non-negative counters never format as "-0.0".
    return numeric + 0.0


def opt_str(value: object) -> str | None:
    """Return a stripped non-empty ``str`` for string inputs, else ``None``."""

    if not isinstance(value, str):
        return None
    stripped = value.strip()
    return stripped or None


def opt_finite_round(value: object, ndigits: int = 1) -> float | None:
    """Return ``round(float(value), ndigits)`` for finite non-bool numbers, else ``None``."""

    if not is_finite_number(value):
        return None
    try:
        rounded = round(float(value), ndigits)
    except OverflowError:
        return None
    # Canonicalize -0.0 (e.g. round(-0.04, 1)) to +0.0 for clean JSON serialization.
    return rounded + 0.0


def ensure_utc(value: datetime) -> datetime:
    """Return ``value`` as a UTC-aware ``datetime`` (treating naive timestamps as UTC)."""

    if value.tzinfo is UTC:
        return value
    # Python treats datetimes with tzinfo.utcoffset() is None as naive; anchor both to UTC.
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def parse_iso_utc(value: object, *, require_tz: bool = False) -> datetime | None:
    """Parse an ISO-8601 string into a UTC-aware ``datetime``, or ``None`` on invalid input.

    When ``require_tz`` is ``True``, naive timestamps without a UTC offset are rejected.
    """

    text = opt_str(value)
    if text is None:
        return None
    try:
        parsed = datetime.fromisoformat(text)
        if require_tz and parsed.tzinfo is None:
            return None
        # Offset conversion near datetime.min/max (e.g. 9999-12-31T23:59:59-05:00) raises
        # OverflowError in astimezone(UTC); treat out-of-range timestamps as unparseable.
        return ensure_utc(parsed)
    except OverflowError, ValueError:
        return None


def normalize_iso_utc(value: object, *, require_tz: bool = True) -> str | None:
    """Parse an ISO-8601 timestamp and return its canonical UTC ISO-8601 string, or ``None``."""

    parsed = parse_iso_utc(value, require_tz=require_tz)
    return parsed.isoformat() if parsed is not None else None
