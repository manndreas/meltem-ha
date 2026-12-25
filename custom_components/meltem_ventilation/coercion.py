"""Pure-Python numeric type guards and coercion helpers (no Home Assistant imports)."""

from __future__ import annotations

import math
from decimal import Decimal
from typing import TypeIs


def is_strict_int(value: object) -> TypeIs[int]:
    """Return True for ``int`` values excluding ``bool``."""

    return isinstance(value, int) and not isinstance(value, bool)


def is_finite_number(value: object) -> TypeIs[int | float]:
    """Return True for finite ``int`` or ``float`` values excluding ``bool``."""

    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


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
    numeric = float(value)
    return numeric if math.isfinite(numeric) and numeric >= 0.0 else None


def opt_str(value: object) -> str | None:
    """Return a stripped non-empty ``str`` for string inputs, else ``None``."""

    if not isinstance(value, str):
        return None
    stripped = value.strip()
    return stripped or None


def opt_finite_round(value: object, ndigits: int = 1) -> float | None:
    """Return ``round(float(value), ndigits)`` for finite non-bool numbers, else ``None``."""

    return round(float(value), ndigits) if is_finite_number(value) else None
