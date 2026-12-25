"""Tests for pure-Python type guards and coercion helpers."""

from __future__ import annotations

import math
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
