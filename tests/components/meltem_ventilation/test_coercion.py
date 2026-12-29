"""Tests for pure-Python type guards and coercion helpers."""

from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta, timezone, tzinfo
from decimal import Decimal

import pytest

from custom_components.meltem_ventilation import coercion
from custom_components.meltem_ventilation.models import gateway_connected


class TestStrictIntAndFiniteNumber:
    @pytest.mark.parametrize("value", [0, 1, -42, 10**400])
    def test_is_strict_int_accepts_integers(self, value: int) -> None:
        assert coercion.is_strict_int(value) is True

    @pytest.mark.parametrize("value", [True, False, 0.0, 1.5, "42", Decimal(1), None])
    def test_is_strict_int_rejects_bools_and_non_ints(self, value: object) -> None:
        assert coercion.is_strict_int(value) is False

    @pytest.mark.parametrize("value", [0, -7, 42, 0.0, -0.0, 3.5, -1e100])
    def test_is_finite_number_accepts_finite_ints_and_floats(self, value: int | float) -> None:
        assert coercion.is_finite_number(value) is True

    @pytest.mark.parametrize(
        "value",
        [
            True,
            False,
            float("nan"),
            float("inf"),
            float("-inf"),
            10**400,
            -(10**400),
            Decimal("1.5"),
            "3.5",
            None,
        ],
    )
    def test_is_finite_number_rejects_bools_non_finite_and_overflow_ints(
        self, value: object
    ) -> None:
        assert coercion.is_finite_number(value) is False


class TestOptionalIntCoercions:
    def test_opt_int_and_opt_int_or_none(self) -> None:
        assert coercion.opt_int(5) == 5
        assert coercion.opt_int(5, default=1) == 5
        assert coercion.opt_int(True, default=1) == 1
        assert coercion.opt_int("5", default=2) == 2
        assert coercion.opt_int(None) == 0

        assert coercion.opt_int_or_none(7) == 7
        assert coercion.opt_int_or_none(0) == 0
        assert coercion.opt_int_or_none(False) is None
        assert coercion.opt_int_or_none("7") is None
        assert coercion.opt_int_or_none(7.0) is None
        assert coercion.opt_int_or_none(None) is None

    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            (42, 42),
            (-7, -7),
            ("42", 42),
            ("  -12  ", -12),
            ("+9", 9),
            ("", None),
            ("   ", None),
            ("not-an-int", None),
            ("3.5", None),
            ("9" * 5000, None),
            (True, None),
            (False, None),
            (3.5, None),
            (3.0, None),
            (None, None),
        ],
    )
    def test_coerce_optional_int(self, raw: object, expected: int | None) -> None:
        assert coercion.coerce_optional_int(raw) == expected


class TestFloatAndStringCoercions:
    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            (0, 0.0),
            (2, 2.0),
            (2.5, 2.5),
            (-0.0, 0.0),
            (Decimal("0"), 0.0),
            (Decimal("-0.0"), 0.0),
            (Decimal("1.5"), 1.5),
        ],
    )
    def test_coerce_non_negative_float_accepts_valid_values_and_canonicalizes_zero(
        self, raw: object, expected: float
    ) -> None:
        result = coercion.coerce_non_negative_float(raw)
        assert result == expected
        assert isinstance(result, float)
        assert math.copysign(1.0, result) == 1.0

    @pytest.mark.parametrize(
        "raw",
        [
            -1,
            -0.001,
            Decimal("-0.001"),
            True,
            False,
            float("nan"),
            float("inf"),
            float("-inf"),
            Decimal("NaN"),
            Decimal("sNaN"),
            Decimal("Infinity"),
            Decimal("-Infinity"),
            Decimal("1e400"),
            10**400,
            -(10**400),
            "2.5",
            None,
        ],
    )
    def test_coerce_non_negative_float_rejects_invalid_and_overflow_values(
        self, raw: object
    ) -> None:
        assert coercion.coerce_non_negative_float(raw) is None

    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            ("  hi  ", "hi"),
            ("ok", "ok"),
            ("", None),
            ("   ", None),
            ("\t\n ", None),
            (123, None),
            (True, None),
            (None, None),
        ],
    )
    def test_opt_str(self, raw: object, expected: str | None) -> None:
        assert coercion.opt_str(raw) == expected

    def test_opt_finite_round_handles_rounding_negative_zero_and_overflow(self) -> None:
        assert coercion.opt_finite_round(1.26) == 1.3
        assert coercion.opt_finite_round(1.256, ndigits=2) == 1.26
        assert coercion.opt_finite_round(5) == 5.0

        neg_zero = coercion.opt_finite_round(-0.04, ndigits=1)
        assert neg_zero == 0.0
        assert neg_zero is not None
        assert math.copysign(1.0, neg_zero) == 1.0

        assert coercion.opt_finite_round(float("inf")) is None
        assert coercion.opt_finite_round(float("nan")) is None
        assert coercion.opt_finite_round(True) is None
        assert coercion.opt_finite_round(10**400) is None
        assert coercion.opt_finite_round(1.7e308, ndigits=-308) is None
        assert coercion.opt_finite_round("1.5") is None
        assert coercion.opt_finite_round(None) is None


class TestGatewayConnectedGuard:
    @pytest.mark.parametrize(
        ("age", "expected"),
        [
            (0.0, True),
            (10.0, True),
            (999.0, False),
            (None, None),
            (True, None),
            (False, None),
            (float("nan"), None),
            (float("inf"), None),
            (float("-inf"), None),
            (10**400, None),
        ],
    )
    def test_gateway_connected_handles_non_finite_and_bool_ages(
        self, age: float | int | None, expected: bool | None
    ) -> None:
        assert gateway_connected({"seconds_since_any_answer": age}) is expected


class _NullOffsetTz(tzinfo):
    """Custom tzinfo returning ``None`` from ``utcoffset()`` (treated as naive by Python)."""

    def utcoffset(self, dt: datetime | None) -> timedelta | None:
        return None

    def dst(self, dt: datetime | None) -> timedelta | None:
        return None

    def tzname(self, dt: datetime | None) -> str | None:
        return None


class TestUtcIsoParsing:
    def test_ensure_utc_normalizes_utc_naive_null_offset_and_aware_datetimes(self) -> None:
        already_utc = datetime(2026, 12, 1, 8, 30, tzinfo=UTC)
        assert coercion.ensure_utc(already_utc) is already_utc

        naive = datetime(2026, 12, 1, 8, 30)
        assert coercion.ensure_utc(naive) == already_utc

        null_offset = datetime(2026, 12, 1, 8, 30, tzinfo=_NullOffsetTz())
        assert coercion.ensure_utc(null_offset) == already_utc

        cet_plus_2 = timezone(timedelta(hours=2))
        aware = datetime(2026, 12, 1, 10, 30, tzinfo=cet_plus_2)
        converted = coercion.ensure_utc(aware)
        assert converted == already_utc
        assert converted.tzinfo is UTC

    @pytest.mark.parametrize(
        ("raw", "require_tz", "expected"),
        [
            (
                "2026-12-01T08:30:00Z",
                True,
                datetime(2026, 12, 1, 8, 30, tzinfo=UTC),
            ),
            (
                "  2026-12-01T10:30:00+02:00  ",
                True,
                datetime(2026, 12, 1, 8, 30, tzinfo=UTC),
            ),
            (
                "2026-12-01T08:30:00",
                False,
                datetime(2026, 12, 1, 8, 30, tzinfo=UTC),
            ),
            ("2026-12-01T08:30:00", True, None),
            ("9999-12-31T23:59:59-05:00", True, None),
            ("9999-12-31T23:59:59-05:00", False, None),
            ("0001-01-01T00:00:00+05:00", True, None),
            ("0001-01-01T00:00:00+05:00", False, None),
            ("not-a-timestamp", False, None),
            ("", False, None),
            ("   ", True, None),
            (None, True, None),
            (12345, False, None),
        ],
    )
    def test_parse_iso_utc(self, raw: object, require_tz: bool, expected: datetime | None) -> None:
        result = coercion.parse_iso_utc(raw, require_tz=require_tz)
        assert result == expected
        if expected is not None:
            assert result is not None
            assert result.tzinfo is UTC

    @pytest.mark.parametrize(
        ("raw", "require_tz", "expected"),
        [
            ("2026-11-02T14:00:00+02:00", True, "2026-11-02T12:00:00+00:00"),
            ("2026-11-02T12:00:00Z", True, "2026-11-02T12:00:00+00:00"),
            ("2026-11-02T12:00:00", False, "2026-11-02T12:00:00+00:00"),
            ("2026-11-02T12:00:00", True, None),
            ("9999-12-31T23:59:59-05:00", True, None),
            ("0001-01-01T00:00:00+05:00", True, None),
            ("bad", True, None),
            (42, True, None),
        ],
    )
    def test_normalize_iso_utc(self, raw: object, require_tz: bool, expected: str | None) -> None:
        assert coercion.normalize_iso_utc(raw, require_tz=require_tz) == expected
