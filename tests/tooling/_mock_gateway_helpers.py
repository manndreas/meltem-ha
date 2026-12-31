"""Shared test helpers and clock doubles for mock gateway model tests."""

from __future__ import annotations

import struct
from collections.abc import Iterable, Mapping

from custom_components.meltem_ventilation.const import (
    PRODUCT_ID_M_WRG,
    PRODUCT_ID_M_WRG_II,
    REGISTER_APPLY,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_MODE_STATUS,
    REGISTER_SCHEDULE_HOUR,
    REGISTER_SCHEDULE_MINUTE,
    REGISTER_SCHEDULE_MODE,
    REGISTER_SCHEDULE_SLOT,
    REGISTER_SCHEDULE_VALUE_1,
    REGISTER_SCHEDULE_VALUE_2,
    REGISTER_SCHEDULE_WEEKDAY,
    REGISTER_TAG_READ_SELECTOR,
    REGISTER_TAG_VALUE_LOW,
    REGISTER_TAG_WRITE_ID,
    REGISTER_TAG_WRITE_SUBINDEX,
    REGISTER_TAG_WRITE_VALUE_HIGH,
    REGISTER_TAG_WRITE_VALUE_LOW,
    profile_max_airflow,
)
from tools._mock_model import (
    IntensiveStatusEncoding,
    MockGatewayModel,
)

_WALL_CLOCK = 1_800_000_000.0
_MAX = profile_max_airflow("ii_fc_voc")
_S_MAX = profile_max_airflow("s_plain")

_PROFILE_EXPECTATIONS: tuple[tuple[str, int, bool, bool, bool], ...] = (
    ("s_plain", PRODUCT_ID_M_WRG, False, False, False),
    ("s_f", PRODUCT_ID_M_WRG, True, False, False),
    ("s_fc", PRODUCT_ID_M_WRG, True, True, False),
    ("ii_plain", PRODUCT_ID_M_WRG_II, False, False, False),
    ("ii_f", PRODUCT_ID_M_WRG_II, True, False, False),
    ("ii_fc", PRODUCT_ID_M_WRG_II, True, True, False),
    ("ii_fc_voc", PRODUCT_ID_M_WRG_II, True, True, True),
)


class _Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def _model(
    units: dict[int, str] | None = None,
    *,
    no_units: bool = False,
    silent_units: Iterable[int] = (),
    refused_tags: Mapping[int, Iterable[int]] | None = None,
    warmup_seconds: float = 0,
    settle_seconds: float = 0,
    intensive_status_encoding: IntensiveStatusEncoding = "3/227",
    wall_time: float = _WALL_CLOCK,
) -> tuple[MockGatewayModel, _Clock]:
    clock = _Clock()
    model = MockGatewayModel(
        {2: "ii_fc_voc"} if units is None else units,
        no_units=no_units,
        silent_units=silent_units,
        refused_tags=refused_tags,
        warmup_seconds=warmup_seconds,
        settle_seconds=settle_seconds,
        intensive_status_encoding=intensive_status_encoding,
        clock=clock,
        wall_clock=lambda: wall_time,
    )
    return model, clock


def _read_words(model: MockGatewayModel, address: int, register: int, count: int) -> list[int]:
    result = model.read(address, register, count)
    assert isinstance(result, list)
    assert len(result) == count
    return result


def _decode_word_swapped_u32(words: list[int]) -> int:
    low_word, high_word = words
    return low_word | (high_word << 16)


def _decode_word_swapped_float(words: list[int]) -> float:
    low_word, high_word = words
    return float(struct.unpack(">f", struct.pack(">HH", high_word, low_word))[0])


def _write_all(
    model: MockGatewayModel, writes: tuple[tuple[int, int], ...], *, address: int = 2
) -> None:
    for register, value in (*writes, (REGISTER_APPLY, 0)):
        assert model.write(address, register, value) is None


def _status_and_airflow(
    model: MockGatewayModel, *, address: int = 2
) -> tuple[list[int], list[int]]:
    return (
        _read_words(model, address, REGISTER_MODE_STATUS, 3),
        _read_words(model, address, REGISTER_EXTRACT_AIR_FLOW, 2),
    )


def _write_tag(model: MockGatewayModel, address: int, tag_id: int, raw: int) -> int | None:
    assert model.write(address, REGISTER_TAG_WRITE_ID, tag_id) is None
    assert model.write(address, REGISTER_TAG_WRITE_SUBINDEX, 0) is None
    assert model.write(address, REGISTER_TAG_WRITE_VALUE_LOW, raw & 0xFFFF) is None
    return model.write(address, REGISTER_TAG_WRITE_VALUE_HIGH, (raw >> 16) & 0xFFFF)


def _read_tag(model: MockGatewayModel, address: int, tag_id: int) -> int:
    assert model.write(address, REGISTER_TAG_READ_SELECTOR, tag_id) is None
    return _decode_word_swapped_u32(_read_words(model, address, REGISTER_TAG_VALUE_LOW, 2))


def _stage_schedule_slot(
    model: MockGatewayModel,
    address: int,
    slot: int,
    day: int,
    hour: int,
    minute: int,
    mode_reg: int,
    value_1: int,
    value_2: int,
) -> None:
    for register, value in (
        (REGISTER_SCHEDULE_SLOT, slot),
        (REGISTER_SCHEDULE_WEEKDAY, day),
        (REGISTER_SCHEDULE_HOUR, hour),
        (REGISTER_SCHEDULE_MINUTE, minute),
        (REGISTER_SCHEDULE_MODE, mode_reg),
        (REGISTER_SCHEDULE_VALUE_1, value_1),
        (REGISTER_SCHEDULE_VALUE_2, value_2),
    ):
        assert model.write(address, register, value) is None
