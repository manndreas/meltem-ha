"""Exhaustive tests for the weekly schedule codec and validators."""

from __future__ import annotations

import pytest

from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import ScheduleSwitchPoint
from custom_components.meltem_ventilation.schedule import (
    decode_schedule_registers,
    encode_schedule_registers,
    is_empty_schedule_payload,
    schedule_modes_for_profile,
    schedules_equal,
    validate_schedule_batch_addition,
    validate_schedule_edit,
    validate_schedule_point,
)


class TestScheduleCodec:
    @pytest.mark.parametrize(
        ("profile", "expected"),
        [
            ("s_plain", ("off", "low", "medium", "high", "manual", "unbalanced")),
            ("ii_plain", ("off", "low", "medium", "high", "manual", "unbalanced")),
            (
                "s_f",
                ("off", "low", "medium", "high", "manual", "unbalanced", "humidity_control"),
            ),
            (
                "ii_f",
                ("off", "low", "medium", "high", "manual", "unbalanced", "humidity_control"),
            ),
            (
                "s_fc",
                (
                    "off",
                    "low",
                    "medium",
                    "high",
                    "manual",
                    "unbalanced",
                    "humidity_control",
                    "co2_control",
                    "automatic",
                ),
            ),
            (
                "ii_fc_voc",
                (
                    "off",
                    "low",
                    "medium",
                    "high",
                    "manual",
                    "unbalanced",
                    "humidity_control",
                    "co2_control",
                    "automatic",
                ),
            ),
        ],
    )
    def test_schedule_modes_for_profile(self, profile: str, expected: tuple[str, ...]) -> None:
        assert schedule_modes_for_profile(profile) == expected

    @pytest.mark.parametrize(
        ("profile", "point", "expected_regs"),
        [
            ("s_plain", ScheduleSwitchPoint(0, 0, 6, 30, "off"), (0, 0, 6, 30, 1, 0, 0)),
            ("ii_plain", ScheduleSwitchPoint(1, 1, 7, 0, "low"), (1, 1, 7, 0, 3, 228, 0)),
            ("s_plain", ScheduleSwitchPoint(2, 2, 8, 15, "medium"), (2, 2, 8, 15, 3, 229, 0)),
            ("ii_plain", ScheduleSwitchPoint(3, 3, 9, 45, "high"), (3, 3, 9, 45, 3, 230, 0)),
            (
                "s_plain",
                ScheduleSwitchPoint(4, 4, 10, 0, "manual", supply_airflow=10),
                (4, 4, 10, 0, 3, 201, 0),
            ),
            (
                "s_plain",
                ScheduleSwitchPoint(5, 4, 11, 0, "manual", supply_airflow=100),
                (5, 4, 11, 0, 3, 210, 0),
            ),
            (
                "ii_plain",
                ScheduleSwitchPoint(
                    6, 5, 12, 0, "unbalanced", supply_airflow=40, extract_airflow=60
                ),
                (6, 5, 12, 0, 4, 204, 206),
            ),
            (
                "s_plain",
                ScheduleSwitchPoint(
                    7, 5, 13, 0, "unbalanced", supply_airflow=0, extract_airflow=100
                ),
                (7, 5, 13, 0, 4, 0, 210),
            ),
            (
                "ii_plain",
                ScheduleSwitchPoint(
                    8, 5, 14, 0, "unbalanced", supply_airflow=100, extract_airflow=0
                ),
                (8, 5, 14, 0, 4, 210, 0),
            ),
            (
                "ii_f",
                ScheduleSwitchPoint(9, 6, 18, 0, "humidity_control"),
                (9, 6, 18, 0, 2, 112, 0),
            ),
            (
                "ii_fc",
                ScheduleSwitchPoint(10, 6, 19, 0, "co2_control"),
                (10, 6, 19, 0, 2, 144, 0),
            ),
            (
                "ii_fc_voc",
                ScheduleSwitchPoint(11, 6, 20, 0, "automatic"),
                (11, 6, 20, 0, 2, 16, 0),
            ),
        ],
    )
    def test_encode_and_decode_roundtrip_for_all_modes(
        self,
        profile: str,
        point: ScheduleSwitchPoint,
        expected_regs: tuple[int, int, int, int, int, int, int],
    ) -> None:
        encoded = encode_schedule_registers(point, profile=profile)
        assert encoded == expected_regs
        assert decode_schedule_registers(encoded) == point

    def test_is_empty_schedule_payload(self) -> None:
        assert is_empty_schedule_payload((0, 0, 0, 0, 0, 0, 0))
        assert is_empty_schedule_payload((12, 0, 0, 0, 0, 0, 0))
        assert not is_empty_schedule_payload((0, 0, 0, 0, 1, 0, 0))
        assert not is_empty_schedule_payload((0, 0, 0))
        assert not is_empty_schedule_payload((0, False, 0, 0, 0, 0, 0))

    @pytest.mark.parametrize(
        "registers",
        [
            (0, 0, 8, 0, 1, 0),
            (0, 0, 8, 0, 1, 0, False),
            (42, 0, 8, 0, 1, 0, 0),
            (0, 7, 8, 0, 1, 0, 0),
            (0, 0, 24, 0, 1, 0, 0),
            (0, 0, 8, 60, 1, 0, 0),
            (0, 0, 0, 0, 0, 0, 0),
            (0, 0, 8, 0, 3, 200, 0),
            (0, 0, 8, 0, 3, 211, 0),
            (0, 0, 8, 0, 3, 205, 1),
            (0, 0, 8, 0, 4, 0, 0),
            (0, 0, 8, 0, 4, 211, 0),
            (0, 0, 8, 0, 4, 205, 200),
            (0, 0, 8, 0, 2, 224, 0),
            (0, 0, 8, 0, 9, 0, 0),
        ],
    )
    def test_decode_rejects_invalid_register_payloads(self, registers: tuple[int, ...]) -> None:
        with pytest.raises(MeltemModbusError):
            decode_schedule_registers(registers)


class TestScheduleValidators:
    @pytest.mark.parametrize(
        ("profile", "point", "match"),
        [
            ("ii_plain", ScheduleSwitchPoint(-1, 0, 8, 0, "low"), "Schedule slot"),
            ("ii_plain", ScheduleSwitchPoint(42, 0, 8, 0, "low"), "Schedule slot"),
            ("ii_plain", ScheduleSwitchPoint(True, 0, 8, 0, "low"), "Schedule slot"),
            ("ii_plain", ScheduleSwitchPoint(0, -1, 8, 0, "low"), "day_of_week"),
            ("ii_plain", ScheduleSwitchPoint(0, 7, 8, 0, "low"), "day_of_week"),
            ("ii_plain", ScheduleSwitchPoint(0, 0, 24, 0, "low"), "Schedule hour"),
            ("ii_plain", ScheduleSwitchPoint(0, 0, 8, 60, "low"), "Schedule minute"),
            ("ii_plain", ScheduleSwitchPoint(0, 0, 8, 0, "turbo"), "Unsupported schedule mode"),
            ("ii_plain", ScheduleSwitchPoint(0, 0, 8, 0, "humidity_control"), "not supported"),
            ("ii_f", ScheduleSwitchPoint(0, 0, 8, 0, "co2_control"), "not supported"),
            ("ii_f", ScheduleSwitchPoint(0, 0, 8, 0, "automatic"), "not supported"),
            ("ii_plain", ScheduleSwitchPoint(0, 0, 8, 0, "manual", supply_airflow=0), "10..100"),
            ("ii_plain", ScheduleSwitchPoint(0, 0, 8, 0, "manual", supply_airflow=15), "10..100"),
            ("ii_plain", ScheduleSwitchPoint(0, 0, 8, 0, "manual", supply_airflow=110), "10..100"),
            ("ii_plain", ScheduleSwitchPoint(0, 0, 8, 0, "manual", supply_airflow=None), "10..100"),
            (
                "ii_plain",
                ScheduleSwitchPoint(0, 0, 8, 0, "manual", supply_airflow=30, extract_airflow=30),
                "must not specify extract_airflow",
            ),
            (
                "ii_plain",
                ScheduleSwitchPoint(0, 0, 8, 0, "unbalanced", supply_airflow=0, extract_airflow=0),
                "0/0",
            ),
            (
                "ii_plain",
                ScheduleSwitchPoint(
                    0, 0, 8, 0, "unbalanced", supply_airflow=15, extract_airflow=20
                ),
                "0..100",
            ),
            (
                "ii_plain",
                ScheduleSwitchPoint(
                    0, 0, 8, 0, "unbalanced", supply_airflow=20, extract_airflow=None
                ),
                "0..100",
            ),
            (
                "ii_plain",
                ScheduleSwitchPoint(0, 0, 8, 0, "low", supply_airflow=20),
                "does not accept explicit airflow",
            ),
            (
                "ii_plain",
                ScheduleSwitchPoint(0, 0, 8, 0, "off", extract_airflow=20),
                "does not accept explicit airflow",
            ),
        ],
    )
    def test_validate_schedule_point_rejects_invalid_inputs(
        self, profile: str, point: ScheduleSwitchPoint, match: str
    ) -> None:
        with pytest.raises(MeltemModbusError, match=match):
            validate_schedule_point(point, profile=profile)

    def test_batch_addition_limits_duplicates_and_profile_gate(self) -> None:
        existing = [ScheduleSwitchPoint(i, 0, 6 + i, 0, "medium") for i in range(5)]
        # Adding a 6th point on Monday and a 1st point on Tuesday succeeds.
        validate_schedule_batch_addition(
            existing,
            [
                ScheduleSwitchPoint(0, 0, 20, 0, "low"),
                ScheduleSwitchPoint(0, 1, 8, 0, "high"),
            ],
            profile="ii_plain",
        )

        # Empty batch rejected.
        with pytest.raises(MeltemModbusError, match="At least one"):
            validate_schedule_batch_addition(existing, [], profile="ii_plain")

        # 7th point on Monday rejected.
        with pytest.raises(MeltemModbusError, match="cannot exceed 6"):
            validate_schedule_batch_addition(
                existing,
                [
                    ScheduleSwitchPoint(0, 0, 20, 0, "low"),
                    ScheduleSwitchPoint(0, 0, 21, 0, "off"),
                ],
                profile="ii_plain",
            )

        # Duplicate against existing rejected.
        with pytest.raises(MeltemModbusError, match="Duplicate"):
            validate_schedule_batch_addition(
                existing,
                [ScheduleSwitchPoint(0, 0, 6, 0, "high")],
                profile="ii_plain",
            )

        # Duplicate inside additions rejected.
        with pytest.raises(MeltemModbusError, match="Duplicate"):
            validate_schedule_batch_addition(
                [],
                [
                    ScheduleSwitchPoint(0, 2, 9, 30, "low"),
                    ScheduleSwitchPoint(0, 2, 9, 30, "high"),
                ],
                profile="ii_plain",
            )

        # Total > 42 rejected.
        full = [
            ScheduleSwitchPoint(day * 6 + idx, day, 6 + idx, 0, "low")
            for day in range(7)
            for idx in range(6)
        ]
        assert len(full) == 42
        with pytest.raises(MeltemModbusError, match="cannot exceed 42"):
            validate_schedule_batch_addition(
                full,
                [ScheduleSwitchPoint(0, 0, 22, 0, "off")],
                profile="ii_plain",
            )

    def test_validate_schedule_edit_rules(self) -> None:
        monday_six = [ScheduleSwitchPoint(i, 0, 6 + i, 0, "low") for i in range(6)]
        tuesday_one = [ScheduleSwitchPoint(6, 1, 8, 0, "medium")]
        existing = [*monday_six, *tuesday_one]

        # Editing an existing Monday slot in place stays within 6/day.
        validate_schedule_edit(
            existing,
            0,
            ScheduleSwitchPoint(0, 0, 6, 0, "high"),
            profile="ii_plain",
        )
        # Moving Tuesday slot to a different Tuesday time succeeds.
        validate_schedule_edit(
            existing,
            6,
            ScheduleSwitchPoint(6, 1, 9, 30, "high"),
            profile="ii_plain",
        )
        # Invalid or missing slot rejected.
        with pytest.raises(MeltemModbusError, match="Schedule slot"):
            validate_schedule_edit(
                existing, 42, ScheduleSwitchPoint(0, 1, 9, 0, "low"), profile="ii_plain"
            )
        with pytest.raises(MeltemModbusError, match="does not exist"):
            validate_schedule_edit(
                existing, 9, ScheduleSwitchPoint(9, 1, 9, 0, "low"), profile="ii_plain"
            )
        # Colliding timestamp with another slot rejected.
        with pytest.raises(MeltemModbusError, match="Duplicate"):
            validate_schedule_edit(
                existing, 0, ScheduleSwitchPoint(0, 0, 7, 0, "high"), profile="ii_plain"
            )
        # Moving Tuesday slot onto already-full Monday rejected.
        with pytest.raises(MeltemModbusError, match="cannot exceed 6"):
            validate_schedule_edit(
                existing, 6, ScheduleSwitchPoint(6, 0, 22, 0, "high"), profile="ii_plain"
            )

    def test_schedules_equal_ignores_slot_indices_and_order(self) -> None:
        left = [
            ScheduleSwitchPoint(0, 0, 8, 0, "medium"),
            ScheduleSwitchPoint(1, 2, 18, 30, "manual", supply_airflow=50),
        ]
        right = [
            ScheduleSwitchPoint(9, 2, 18, 30, "manual", supply_airflow=50),
            ScheduleSwitchPoint(4, 0, 8, 0, "medium"),
        ]
        different = [
            ScheduleSwitchPoint(0, 0, 8, 0, "high"),
            ScheduleSwitchPoint(1, 2, 18, 30, "manual", supply_airflow=50),
        ]
        assert schedules_equal(left, right)
        assert not schedules_equal(left, different)
