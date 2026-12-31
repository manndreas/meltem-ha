"""Tests for mock gateway device-setting tags, weekly schedules, and scheduler state."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from custom_components.meltem_ventilation.const import (
    MODE_CO2_CONTROL_VALUE,
    MODE_HUMIDITY_CONTROL_VALUE,
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_TEMPERATURE_PROGRAM_VALUE,
    MODE_UNBALANCED,
    PRESET_MODE_CODE_HIGH,
    PRESET_MODE_CODE_INTENSIVE,
    PRESET_MODE_CODE_INTERVAL,
    PRESET_MODE_CODE_LOW,
    PRESET_MODE_CODE_MEDIUM,
    PRESET_MODE_CODE_NIGHT,
    PROFILE_METADATA,
    REGISTER_CURRENT_LEVEL,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_MODE,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    REGISTER_SCHEDULE_COMMAND,
    REGISTER_SCHEDULE_SLOT,
    REGISTER_SCHEDULER_COMMAND,
    REGISTER_SCHEDULER_STATE,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    REGISTER_TAG_READ_SELECTOR,
    REGISTER_TAG_VALUE_HIGH,
    REGISTER_TAG_VALUE_LOW,
    REGISTER_TAG_WRITE_ID,
    REGISTER_TAG_WRITE_STATUS,
    REGISTER_TAG_WRITE_SUBINDEX,
    REGISTER_TAG_WRITE_VALUE_HIGH,
    REGISTER_TAG_WRITE_VALUE_LOW,
    SCHEDULE_COMMAND_ADD,
    SCHEDULE_COMMAND_DELETE,
    SCHEDULE_COMMAND_DELETE_ALL,
    SCHEDULE_COMMAND_EDIT,
    SCHEDULE_COMMAND_READ,
    SCHEDULE_RESULT_EMPTY,
    SCHEDULE_RESULT_OK,
    SCHEDULE_STATUS_FINISHED,
    SCHEDULER_COMMAND_CLEAR,
    SCHEDULER_COMMAND_DISABLE,
    SCHEDULER_COMMAND_ENABLE,
    TAG_WRITE_STATUS_SUCCESS,
)
from custom_components.meltem_ventilation.device_settings import device_settings_for_profile
from tools._mock_model import (
    ACKNOWLEDGE,
    COLD_TAG_REGISTERS,
    GATEWAY_ADDRESS,
    ILLEGAL_DATA_ADDRESS,
    ILLEGAL_DATA_VALUE,
    READ_ONLY_REGISTERS,
    SET_REGISTERS,
    WRITE_ONLY_REGISTERS,
    ScheduleFileError,
    load_schedule_file,
    unit_default_tags,
    word_swapped_float,
)
from tools.mock_gateway import (
    build_gateway,
    parse_args,
    parse_refused_tags,
)

from ._mock_gateway_helpers import (
    _S_MAX,
    _model,
    _read_tag,
    _read_words,
    _stage_schedule_slot,
    _status_and_airflow,
    _write_all,
    _write_tag,
)


def test_default_tags_match_quick_mode_and_profile_catalog() -> None:
    for profile in PROFILE_METADATA:
        tags = unit_default_tags(profile)
        expected_ids = {spec.tag_id for spec in device_settings_for_profile(profile)}
        assert set(tags) == expected_ids
        assert tags[11] == 80
        assert tags[12] == 15
        assert tags[13] == 20
        assert tags[14] == 30
        assert tags[15] == 60

    model, _ = _model({2: "ii_fc_voc", 3: "s_plain"})
    assert model.tag_value(2, 81) == 6
    assert model.tag_value(2, 82) == 60
    assert model.tag_value(2, 58) == 360
    assert model.tag_value(2, 152) == 1500
    assert model.tag_value(3, 13) == 20
    with pytest.raises(ValueError):
        model.tag_value(3, 58)
    with pytest.raises(ValueError):
        model.tag_value(2, True)
    with pytest.raises(ValueError):
        model.tag_value(GATEWAY_ADDRESS, 13)

    model.set_tag(2, 81, 14)
    assert model.tag_value(2, 81) == 14
    with pytest.raises(ValueError):
        model.set_tag(3, 58, 120)
    with pytest.raises(ValueError):
        model.set_tag(2, 8, 4)
    with pytest.raises(ValueError):
        model.set_tag(2, 13, True)


def test_tag_and_schedule_register_access_classes_and_cold_acknowledge() -> None:
    model, _ = _model({2: "ii_fc_voc"})

    # 41125 stays unmapped while 41126 is in SET_REGISTERS and starts cold 0x05.
    assert 41125 not in SET_REGISTERS
    assert REGISTER_SCHEDULER_COMMAND in SET_REGISTERS
    assert model.read(2, 41125, 1) == ILLEGAL_DATA_ADDRESS
    assert model.write(2, 41125, 1) == ILLEGAL_DATA_ADDRESS
    assert model.read(2, REGISTER_SCHEDULER_COMMAND, 1) == ACKNOWLEDGE

    # Read-only registers reject FC 0x06 with Illegal Data Address.
    for register in READ_ONLY_REGISTERS:
        assert model.write(2, register, 1) == ILLEGAL_DATA_ADDRESS

    # Write-only registers reject FC 0x03 with Illegal Data Address.
    for register in WRITE_ONLY_REGISTERS:
        assert model.read(2, register, 1) == ILLEGAL_DATA_ADDRESS

    # Cold 0x05 on 40901..40902 and 40954 until tag select / commit.
    assert model.read(2, REGISTER_TAG_VALUE_LOW, 2) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_VALUE_HIGH, 1) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE

    # Selecting a tag unlocks 40901..40902 while 40954 stays cold 0x05 until a write commits.
    assert _read_tag(model, 2, 13) == 20
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE

    # Writing a tag unlocks 40954 = 2 and persists in NVM across reboot.
    assert _write_tag(model, 2, 13, 25) is None
    assert _read_words(model, 2, REGISTER_TAG_WRITE_STATUS, 1) == [TAG_WRITE_STATUS_SUCCESS]
    assert model.write(2, REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_CLEAR) is None
    assert _read_words(model, 2, REGISTER_SCHEDULER_COMMAND, 1) == [SCHEDULER_COMMAND_CLEAR]
    assert REGISTER_SCHEDULER_COMMAND in model.readable_set_registers(2)

    # Reboot re-locks cold tag and set registers while preserving NVM tag values.
    model.reboot()
    assert model.read(2, REGISTER_TAG_VALUE_LOW, 2) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE
    assert model.read(2, REGISTER_SCHEDULER_COMMAND, 1) == ACKNOWLEDGE
    assert _read_tag(model, 2, 13) == 25


def test_tag_read_write_validation_and_refused_tags() -> None:
    model, _ = _model({2: "ii_f", 3: "s_plain"}, refused_tags={3: (60, 61)})

    assert model.refused_tags(3) == frozenset({60, 61})
    assert "refused tags 60-61" in model.describe()

    # Unknown, service, profile-incompatible, and unit-refused tags fail with 0x02.
    for address, bad_tag in (
        (2, 0),
        (2, 100),
        (2, 60110),
        (2, 151),
        (3, 58),
        (3, 65),
        (3, 60),
    ):
        before_writes = model.writes
        assert model.write(address, REGISTER_TAG_READ_SELECTOR, bad_tag) == ILLEGAL_DATA_ADDRESS
        assert model.writes == before_writes
        assert _write_tag(model, address, bad_tag, 10) == ILLEGAL_DATA_ADDRESS

    # Committing 40952 without staging 40949 fails with 0x02.
    model.reboot()
    assert model.write(2, REGISTER_TAG_WRITE_VALUE_HIGH, 0) == ILLEGAL_DATA_ADDRESS

    # Out-of-bounds value or non-zero subindex fails with 0x03 without mutating NVM.
    assert _write_tag(model, 2, 8, 4) == ILLEGAL_DATA_VALUE
    assert _write_tag(model, 2, 81, 101) == ILLEGAL_DATA_VALUE
    assert _write_tag(model, 2, 13, 0x10014) == ILLEGAL_DATA_VALUE
    assert model.tag_value(2, 8) == 5
    assert model.tag_value(2, 81) == 6
    assert model.write(2, REGISTER_TAG_WRITE_ID, 13) is None
    assert model.write(2, REGISTER_TAG_WRITE_SUBINDEX, 1) is None
    assert model.write(2, REGISTER_TAG_WRITE_VALUE_LOW, 25) is None
    assert model.write(2, REGISTER_TAG_WRITE_VALUE_HIGH, 0) == ILLEGAL_DATA_VALUE
    assert model.tag_value(2, 13) == 20

    # Un-refusing a tag re-enables reads and writes.
    model.refuse_tags(3, (60,), refused=False)
    assert model.refused_tags(3) == frozenset({61})
    assert _read_tag(model, 3, 60) == 10
    assert _write_tag(model, 3, 60, 20) is None
    assert _read_tag(model, 3, 60) == 20

    for bad in (-1, 0x10000, True):
        with pytest.raises(ValueError):
            model.refuse_tags(3, (bad,))
    with pytest.raises(ValueError):
        model.refuse_tags(GATEWAY_ADDRESS, (13,))


def test_live_preset_and_program_airflow_coupled_to_tag_store_and_settle() -> None:
    model, clock = _model({2: "ii_f", 3: "s_f", 4: "ii_plain"}, settle_seconds=1.5)

    # Active LOW preset updates live airflow via Tag 13 respecting settle_seconds.
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW))
    )
    clock.now += 1.5
    assert _status_and_airflow(model, address=2) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _write_tag(model, 2, 13, 25) is None
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [20, 20]
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [25, 25]

    # Updating an unrelated tag does not alter the active mode's airflow.
    assert _write_tag(model, 2, 15, 75) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [25, 25]

    # Switching to HIGH immediately uses updated Tag 15 = 75.
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_HIGH))
    )
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [75, 75]

    # Active INTERVAL updates from Tag 66; active NIGHT updates asymmetric supply/extract (60/61).
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_INTERVAL))
    )
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [30, 30]
    assert _write_tag(model, 2, 66, 45) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [45, 45]

    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_NIGHT))
    )
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [10, 10]
    assert _write_tag(model, 2, 60, 25) is None
    assert _write_tag(model, 2, 61, 15) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [15, 25]

    # TEMPERATURE_PROGRAM uses Tag 65 when supply temp (17.5 C) is inside [Tag 81/2, Tag 82/2].
    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, MODE_TEMPERATURE_PROGRAM_VALUE),
        ),
    )
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [30, 30]
    assert _write_tag(model, 2, 65, 50) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [50, 50]
    # Raising min temp (Tag 81) to 20.0 C (raw 40) pauses flow (17.5 < 20.0).
    assert _write_tag(model, 2, 81, 40) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [0, 0]
    assert _write_tag(model, 2, 81, 6) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [50, 50]

    # Plain unit stays at 0/0 in temperature_program because it has no supply temp sensor.
    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, MODE_TEMPERATURE_PROGRAM_VALUE),
        ),
        address=4,
    )
    clock.now += 1.5
    assert _read_words(model, 4, REGISTER_EXTRACT_AIR_FLOW, 2) == [0, 0]

    # Intensive (both encodings) follows Tag 11 and clamps to 97 m3/h on M-WRG-S while storing 100.
    model.intensive_status_encoding = "0/0"
    _write_all(
        model,
        ((REGISTER_PRESET_MODE, MODE_MANUAL), (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE)),
        address=3,
    )
    clock.now += 1.5
    assert _read_words(model, 3, REGISTER_EXTRACT_AIR_FLOW, 2) == [80, 80]
    assert _write_tag(model, 3, 13, 30) is None
    clock.now += 1.5
    assert _read_words(model, 3, REGISTER_EXTRACT_AIR_FLOW, 2) == [80, 80]
    assert _write_tag(model, 3, 11, 100) is None
    clock.now += 1.5
    assert _read_tag(model, 3, 11) == 100
    assert _read_words(model, 3, REGISTER_EXTRACT_AIR_FLOW, 2) == [_S_MAX, _S_MAX]

    # Non-finite supply temperature causes temperature_program to pause at 0/0.
    for reg, word in word_swapped_float(REGISTER_SUPPLY_AIR_TEMPERATURE, float("nan")).items():
        model.set_register(2, reg, word)
    assert _write_tag(model, 2, 65, 45) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [0, 0]

    # External override suppresses live tag airflow recalculation until released.
    model.set_external_override(2, True, airflow=60)
    assert _write_tag(model, 2, 65, 90) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [60, 60]


def test_schedule_register_hole_and_crud_autosort_autocompact_deleteall() -> None:
    model, _ = _model({2: "ii_f"})

    # 49003..49010 is an unmapped hole: single reads, spanning reads, and writes all fail 0x02.
    for hole_reg in range(49003, 49011):
        assert model.read(2, hole_reg, 1) == ILLEGAL_DATA_ADDRESS
        assert model.write(2, hole_reg, 0) == ILLEGAL_DATA_ADDRESS
    assert model.read(2, REGISTER_SCHEDULE_COMMAND, 18) == ILLEGAL_DATA_ADDRESS

    # Invalid command or out-of-range slot returns 0x03.
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, 5) == ILLEGAL_DATA_VALUE
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 42) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) == ILLEGAL_DATA_VALUE

    # Empty READ slot 0 returns [0, 3, 1] and zeroes 49012..49017 while keeping 49011 = 0.
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 0) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [
        SCHEDULE_COMMAND_READ,
        SCHEDULE_STATUS_FINISHED,
        SCHEDULE_RESULT_EMPTY,
    ]
    assert _read_words(model, 2, REGISTER_SCHEDULE_SLOT, 7) == [0, 0, 0, 0, 0, 0, 0]

    # ADD 3 unsorted points (Wed 14:00 LOW, Mon 08:00 MED, Fri 20:00 MANUAL 50) -> auto-sorted.
    for slot, day, hour, minute, mode_reg, v1, v2 in (
        (0, 2, 14, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0),
        (1, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0),
        (2, 4, 20, 0, MODE_MANUAL, 205, 0),
    ):
        _stage_schedule_slot(model, 2, slot, day, hour, minute, mode_reg, v1, v2)
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
        assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [
            SCHEDULE_COMMAND_ADD,
            SCHEDULE_STATUS_FINISHED,
            SCHEDULE_RESULT_OK,
        ]
    assert "schedule 3 points" in model.describe()

    expected_sorted = (
        [0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0],
        [1, 2, 14, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0],
        [2, 4, 20, 0, MODE_MANUAL, 205, 0],
    )
    for slot, expected_payload in enumerate(expected_sorted):
        assert model.write(2, REGISTER_SCHEDULE_SLOT, slot) is None
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
        assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 0]
        assert _read_words(model, 2, REGISTER_SCHEDULE_SLOT, 7) == expected_payload
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 3) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 1]
    assert _read_words(model, 2, REGISTER_SCHEDULE_SLOT, 7) == [3, 0, 0, 0, 0, 0, 0]

    # ADD rejects duplicate timestamp and profile-incompatible CO2 mode on ii_f with result 1.
    _stage_schedule_slot(model, 2, 0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [4, 3, 1]
    _stage_schedule_slot(model, 2, 0, 1, 9, 0, MODE_SENSOR_CONTROL, MODE_CO2_CONTROL_VALUE, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [4, 3, 1]
    assert len(model.schedule_points(2)) == 3

    # EDIT updates slot 1 in place; rejects out-of-range/missing slots and duplicates.
    _stage_schedule_slot(model, 2, 1, 2, 14, 0, MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_EDIT) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [1, 3, 0]
    assert model.schedule_points(2)[1].mode == "high"

    _stage_schedule_slot(model, 2, 5, 2, 15, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_EDIT) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [1, 3, 1]

    _stage_schedule_slot(model, 2, 1, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_EDIT) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [1, 3, 1]

    # DELETE middle slot 1 auto-compacts slot 2 into slot 1.
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 1) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [2, 3, 0]
    assert [point.slot for point in model.schedule_points(2)] == [0, 1]
    assert model.schedule_points(2)[1].day_of_week == 4

    # Deleting an empty slot returns error result 1.
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 2) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [2, 3, 1]

    # Enforce <= 6 switchpoints per day limit.
    for hour in (9, 10, 11, 12, 13):
        _stage_schedule_slot(model, 2, 0, 0, hour, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0)
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
        assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [4, 3, 0]
    _stage_schedule_slot(model, 2, 0, 0, 14, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [4, 3, 1]

    # DELETEALL clears all slots atomically.
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE_ALL) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [3, 3, 0]
    assert model.schedule_points(2) == []
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 0) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 1]


def test_scheduler_command_sticky_latch_and_state_transitions() -> None:
    # Deterministic Wednesday 2026-12-30 04:00 UTC (weekday == 2).
    wednesday = datetime(2026, 12, 30, 4, 0, tzinfo=UTC).timestamp()
    model, _ = _model({2: "ii_fc"}, wall_time=wednesday)

    # Start in OFF and add Mon 00:05 MED + Fri 20:00 HIGH.
    _write_all(model, ((REGISTER_MODE, MODE_OFF), (REGISTER_CURRENT_LEVEL, 0)))
    assert _status_and_airflow(model) == ([MODE_OFF, 0, 0], [0, 0])
    _stage_schedule_slot(model, 2, 0, 0, 0, 5, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    _stage_schedule_slot(model, 2, 1, 4, 20, 0, MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None

    # 41126 = 1 activates directly from OFF and applies elapsed Mon 00:05 MED.
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _status_and_airflow(model) == ([MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0], [30, 30])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Stale 41126 == 1 clobbers a normal 41120..41121 write that omits 41126 = 0.
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW))
    )
    assert _status_and_airflow(model) == ([MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0], [30, 30])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Standalone 41126 = 3 directly from active schedule (41106 == 1) restores saved prior mode (OFF).
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _status_and_airflow(model) == ([MODE_OFF, 0, 0], [0, 0])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]

    # Re-enable schedule (41106 = 1), then override with 41126 = 0 + LOW (41106: 1 -> 2).
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _status_and_airflow(model) == ([MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0], [30, 30])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Clearing 41126 = 0 alongside 41120..41121 applies LOW and transitions 41106: 1 -> 2.
    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_CLEAR),
        ),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [2]

    # Standalone 41126 = 3 after a manual override (41106 == 2) keeps the manual override (LOW).
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]

    # Writing a new base mode while 41126 holds stale 3 applies the new base mode cleanly.
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_HIGH))
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_HIGH, PRESET_MODE_CODE_HIGH],
        [60, 60],
    )
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]

    # Before the first switchpoint of the week (Mon 00:00), wrap around to Fri 20:00 HIGH.
    model.clock_offset = int(datetime(2026, 12, 28, 0, 0, tzinfo=UTC).timestamp() - wednesday)
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _status_and_airflow(model) == ([MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0], [60, 60])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Writing 41126 = 3 alongside a newly staged base mode applies that new mode directly.
    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),
        ),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]

    # Exercise remaining schedule switchpoint modes: off, manual, unbalanced, sensor, and empty.
    for mode_reg, v1, v2, expected_status, expected_flow in (
        (MODE_OFF, 0, 0, [MODE_OFF, 0, 0], [0, 0]),
        (MODE_MANUAL, 205, 0, [MODE_MANUAL, 205, 0], [50, 50]),
        (MODE_UNBALANCED, 204, 207, [MODE_UNBALANCED, 204, 207], [70, 40]),
        (
            MODE_SENSOR_CONTROL,
            MODE_HUMIDITY_CONTROL_VALUE,
            0,
            [MODE_SENSOR_CONTROL, 112, 112],
            [70, 40],
        ),
    ):
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE_ALL) is None
        _stage_schedule_slot(model, 2, 0, 0, 0, 0, mode_reg, v1, v2)
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
        _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
        assert _status_and_airflow(model) == (expected_status, expected_flow)

    # DELETEALL resets 41106 to 0; enabling with an empty schedule sets 41106 = 1 without
    # altering current status; disabling twice exercises the no-saved-status branch cleanly.
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE_ALL) is None
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [0]
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Deleting the final remaining slot via DELETE also resets 41106 to 0.
    _stage_schedule_slot(model, 2, 0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 0) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE) is None
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [0]

    # 41126 in (1, 3) during intensive or external override updates 41106 while keeping override masked.
    _stage_schedule_slot(model, 2, 0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    _write_all(
        model,
        (
            (REGISTER_PRESET_MODE, MODE_MANUAL),
            (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE),
        ),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )
    _write_all(model, ((REGISTER_PRESET_MODE, 0), (REGISTER_PRESET_VALUE, 0)))

    model.set_external_override(2, True, override_mode=3, override_sub_mode=225, airflow=55)
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]
    assert _status_and_airflow(model) == ([0, 0, 0], [55, 55])
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]
    assert _status_and_airflow(model) == ([0, 0, 0], [55, 55])
    model.set_external_override(2, False)

    # Writing REGISTER_TAG_WRITE_ID (40949) resets tag_write_status_ready until 40952 commits.
    assert _write_tag(model, 2, 13, 25) is None
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == [TAG_WRITE_STATUS_SUCCESS]
    assert model.write(2, REGISTER_TAG_WRITE_ID, 14) is None
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE


def test_capture_map_excludes_write_only_and_cold_tag_registers_from_refused() -> None:
    model, _ = _model({2: "ii_fc_voc"})
    null_entries: dict[str, int | None] = {
        str(reg): None for reg in (*WRITE_ONLY_REGISTERS, *COLD_TAG_REGISTERS, *SET_REGISTERS)
    }
    null_entries["41007"] = None

    model.apply_register_map({"metadata": {"slave": 2}, "values": null_entries})

    assert model.refused(2) == {41007}
    assert model.read(2, REGISTER_SCHEDULER_COMMAND, 1) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_VALUE_LOW, 2) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE
    assert _read_tag(model, 2, 13) == 20
    assert _write_tag(model, 2, 13, 35) is None
    assert _read_tag(model, 2, 13) == 35

    dumped = model.to_register_map()
    units = dumped["units"]
    assert isinstance(units, dict)
    unit_2 = units["2"]
    assert isinstance(unit_2, dict)
    registers = unit_2["registers"]
    assert isinstance(registers, dict)
    for write_only_reg in WRITE_ONLY_REGISTERS:
        assert str(write_only_reg) not in registers


def test_set_schedule_seeds_sorted_switchpoints_and_validates() -> None:
    from custom_components.meltem_ventilation.models import ScheduleSwitchPoint

    model, _ = _model({2: "ii_fc", 3: "s_plain"})
    model.set_schedule(
        2,
        (
            ScheduleSwitchPoint(slot=0, day_of_week=5, hour=22, minute=30, mode="low"),
            ScheduleSwitchPoint(slot=0, day_of_week=0, hour=7, minute=0, mode="automatic"),
            ScheduleSwitchPoint(
                slot=0,
                day_of_week=2,
                hour=18,
                minute=0,
                mode="unbalanced",
                supply_airflow=30,
                extract_airflow=60,
            ),
        ),
    )

    points = model.schedule_points(2)
    assert [(pt.slot, pt.day_of_week, pt.hour, pt.minute, pt.mode) for pt in points] == [
        (0, 0, 7, 0, "automatic"),
        (1, 2, 18, 0, "unbalanced"),
        (2, 5, 22, 30, "low"),
    ]
    assert (points[1].supply_airflow, points[1].extract_airflow) == (30, 60)

    # Empty sequence clears existing schedule cleanly.
    model.set_schedule(2, ())
    assert model.schedule_points(2) == []

    # Profile-incompatible mode and duplicate timestamps raise ValueError.
    with pytest.raises(ValueError, match="not supported on profile"):
        model.set_schedule(
            3, (ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode="automatic"),)
        )
    with pytest.raises(ValueError, match="Duplicate schedule switchpoint"):
        model.set_schedule(
            3,
            (
                ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode="low"),
                ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode="high"),
            ),
        )


def test_parse_refused_tags_and_cli_refuse_tag_flag() -> None:
    assert parse_refused_tags("4:58") == (4, (58,))
    assert parse_refused_tags("4:58,60,61") == (4, (58, 60, 61))
    assert parse_refused_tags("247:0,65535") == (247, (0, 65535))

    for bad in (
        "",
        "4",
        "4:",
        ":58",
        "0:58",
        "248:58",
        "-1:58",
        "+4:58",
        "4:58,",
        "4:,58",
        "4:58,,60",
        "4:65536",
        "4:-1",
        "4:abc",
    ):
        with pytest.raises(SystemExit):
            parse_args(["--refuse-tag", bad])

    args = parse_args(
        [
            "--units",
            "2:ii_fc,4:ii_plain",
            "--refuse-tag",
            "4:58,60",
            "--refuse-tag",
            "4:61",
        ]
    )
    gateway = build_gateway(args)
    assert gateway.model.refused_tags(4) == frozenset({58, 60, 61})
    assert gateway.model.refused_tags(2) == frozenset()

    # Runtime 0x02 refusal on refused tags while non-refused tags keep answering.
    for tag_id in (58, 60, 61):
        assert gateway.model.write(4, REGISTER_TAG_READ_SELECTOR, tag_id) == ILLEGAL_DATA_ADDRESS
    assert _read_tag(gateway.model, 4, 13) == 20
    assert _read_tag(gateway.model, 2, 60) == 10

    # Gateway address 1 or unconfigured unit address fails cleanly in build_gateway.
    with pytest.raises(ValueError, match="not the gateway"):
        build_gateway(parse_args(["--units", "2:ii_plain", "--refuse-tag", "1:13"]))
    with pytest.raises(ValueError, match="no unit 9 is configured"):
        build_gateway(parse_args(["--units", "2:ii_plain", "--refuse-tag", "9:13"]))


def test_load_schedule_file_and_cli_schedule_file_flag(tmp_path: Path) -> None:
    schedule_path = tmp_path / "schedules.json"
    schedule_path.write_text(
        json.dumps(
            {
                "2": [
                    {"day_of_week": 4, "hour": 22, "minute": 0, "mode": "low"},
                    {
                        "day_of_week": 0,
                        "hour": 7,
                        "minute": 30,
                        "mode": "unbalanced",
                        "supply_airflow": 30,
                        "extract_airflow": 50,
                    },
                    {
                        "day_of_week": 2,
                        "hour": 12,
                        "minute": 0,
                        "mode": "manual",
                        "supply_airflow": 40,
                    },
                ],
                "3": [{"day_of_week": 1, "hour": 8, "minute": 0, "mode": "humidity_control"}],
            }
        ),
        encoding="utf-8",
    )

    loaded = load_schedule_file(schedule_path)
    assert set(loaded) == {2, 3}
    assert len(loaded[2]) == 3

    gateway = build_gateway(
        parse_args(["--units", "2:ii_plain,3:ii_f", "--schedule-file", str(schedule_path)])
    )
    points_2 = gateway.model.schedule_points(2)
    assert [(pt.slot, pt.day_of_week, pt.hour, pt.minute, pt.mode) for pt in points_2] == [
        (0, 0, 7, 30, "unbalanced"),
        (1, 2, 12, 0, "manual"),
        (2, 4, 22, 0, "low"),
    ]
    assert (points_2[0].supply_airflow, points_2[0].extract_airflow) == (30, 50)
    assert points_2[1].supply_airflow == 40

    # Runtime Modbus 49000 READ returns the seeded, sorted switchpoints and empty sentinel.
    assert gateway.model.write(2, REGISTER_SCHEDULE_SLOT, 0) is None
    assert gateway.model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(gateway.model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 0]
    assert _read_words(gateway.model, 2, REGISTER_SCHEDULE_SLOT, 7) == [
        0,
        0,
        7,
        30,
        MODE_UNBALANCED,
        203,
        205,
    ]
    assert gateway.model.write(2, REGISTER_SCHEDULE_SLOT, 3) is None
    assert gateway.model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(gateway.model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 1]

    # Validation errors on bad schedule files.
    with pytest.raises(ScheduleFileError, match="cannot read schedule file"):
        load_schedule_file(tmp_path / "missing.json")

    for idx, payload in enumerate(
        (
            "[]",
            '{"not-a-num": []}',
            '{"1": []}',
            '{"2": "not-a-list"}',
            '{"2": ["not-an-object"]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": "low", "extra": 1}]}',
            '{"2": [{"day_of_week": 7, "hour": 8, "minute": 0, "mode": "low"}]}',
            '{"2": [{"day_of_week": true, "hour": 8, "minute": 0, "mode": "low"}]}',
            '{"2": [{"day_of_week": 0, "hour": 24, "minute": 0, "mode": "low"}]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 60, "mode": "low"}]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": ""}]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": "manual", "supply_airflow": "40"}]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": "unbalanced", "extract_airflow": true}]}',
        )
    ):
        bad_path = tmp_path / f"bad_{idx}.json"
        bad_path.write_text(payload, encoding="utf-8")
        with pytest.raises(ScheduleFileError):
            load_schedule_file(bad_path)

    # Profile mismatch on schedule seed fails cleanly during build_gateway.
    incompatible_path = tmp_path / "incompatible.json"
    incompatible_path.write_text(
        json.dumps({"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": "co2_control"}]}),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="not supported on profile"):
        build_gateway(
            parse_args(["--units", "2:ii_plain", "--schedule-file", str(incompatible_path)])
        )
