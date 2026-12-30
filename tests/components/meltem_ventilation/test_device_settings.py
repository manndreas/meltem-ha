"""Exhaustive tests for the persistent device-setting tag allowlist and codecs."""

from __future__ import annotations

import math

import pytest

from custom_components.meltem_ventilation.const import (
    ALL_PROFILES,
    ALLOWED_USER_TAG_IDS,
    HUMIDITY_PROFILES,
    II_PROFILES,
    MODEL_PROFILES,
    S_PROFILES,
    VOC_PROFILES,
)
from custom_components.meltem_ventilation.device_settings import (
    DEVICE_SETTING_RANGE_PAIRS,
    DEVICE_SETTING_SPECS,
    DEVICE_SETTINGS_BY_KEY,
    DEVICE_SETTINGS_BY_TAG_ID,
    TEMPERATURE_PROGRAM_MAX_KEY,
    TEMPERATURE_PROGRAM_MIN_KEY,
    TIER1_DEVICE_SETTING_KEYS,
    TIER1_DEVICE_SETTING_TAG_IDS,
    decode_device_setting_raw,
    device_setting_step,
    device_setting_write_key,
    device_settings_for_profile,
    encode_device_setting_value,
    get_device_setting_by_key,
    get_device_setting_by_tag_id,
    validate_temperature_program_bounds,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError


class TestCatalogIntegrity:
    def test_exact_thirty_three_tag_allowlist_and_uniqueness(self) -> None:
        assert len(DEVICE_SETTING_SPECS) == 33
        assert len(DEVICE_SETTINGS_BY_KEY) == 33
        assert len(DEVICE_SETTINGS_BY_TAG_ID) == 33
        assert frozenset(DEVICE_SETTINGS_BY_TAG_ID) == ALLOWED_USER_TAG_IDS
        assert TIER1_DEVICE_SETTING_TAG_IDS == frozenset({11, 12, 13, 14, 15})
        assert TIER1_DEVICE_SETTING_KEYS == (
            "intensive_airflow",
            "intensive_duration",
            "keypad_low_airflow",
            "keypad_medium_airflow",
            "keypad_high_airflow",
        )
        assert DEVICE_SETTING_RANGE_PAIRS == (
            (TEMPERATURE_PROGRAM_MIN_KEY, TEMPERATURE_PROGRAM_MAX_KEY),
        )

    @pytest.mark.parametrize(
        ("profile", "expected_total", "expected_numbers", "expected_switches"),
        [
            ("s_plain", 21, 18, 3),
            ("s_f", 24, 21, 3),
            ("s_fc", 24, 21, 3),
            ("ii_plain", 26, 23, 3),
            ("ii_f", 29, 26, 3),
            ("ii_fc", 29, 26, 3),
            ("ii_fc_voc", 33, 29, 4),
        ],
    )
    def test_per_profile_setting_counts(
        self,
        profile: str,
        expected_total: int,
        expected_numbers: int,
        expected_switches: int,
    ) -> None:
        specs = device_settings_for_profile(profile)
        assert len(specs) == expected_total
        assert sum(1 for spec in specs if spec.domain == "number") == expected_numbers
        assert sum(1 for spec in specs if spec.domain == "switch") == expected_switches

    def test_profile_gates_match_hardware_capabilities(self) -> None:
        for tag_id in (65, 81, 82):
            assert DEVICE_SETTINGS_BY_TAG_ID[tag_id].profiles == HUMIDITY_PROFILES
        for tag_id in (44, 45, 58, 122, 132):
            assert DEVICE_SETTINGS_BY_TAG_ID[tag_id].profiles == II_PROFILES
        for tag_id in (151, 152, 153, 154):
            assert DEVICE_SETTINGS_BY_TAG_ID[tag_id].profiles == VOC_PROFILES
        gated = {44, 45, 58, 65, 81, 82, 122, 132, 151, 152, 153, 154}
        for tag_id in ALLOWED_USER_TAG_IDS - gated:
            assert DEVICE_SETTINGS_BY_TAG_ID[tag_id].profiles == ALL_PROFILES

    def test_all_airflow_tags_use_nominal_zero_or_ten_to_hundred_scale(self) -> None:
        airflow_specs = [spec for spec in DEVICE_SETTING_SPECS if spec.unit == "m³/h"]
        assert airflow_specs
        for spec in airflow_specs:
            assert spec.write_max == 100
            assert spec.read_max_raw == 100
            if spec.tag_id == 9:
                assert spec.write_min == 10
                assert spec.read_min_raw == 10
            else:
                assert spec.write_min == 0
                assert spec.read_min_raw == 0
            for profile in II_PROFILES:
                if profile in spec.profiles:
                    assert device_setting_step(spec, profile) == 1
            for profile in S_PROFILES:
                if profile in spec.profiles:
                    assert device_setting_step(spec, profile) == 10


class TestAllowlistAndProfileGating:
    def test_all_forbidden_and_out_of_range_tags_are_rejected(self) -> None:
        forbidden: set[int] = (set(range(256)) - ALLOWED_USER_TAG_IDS) | {60110, 0xFFFF, -1}
        assert len(forbidden) == 226
        assert 33 in forbidden
        for tag_id in sorted(forbidden):
            with pytest.raises(MeltemModbusError, match="Forbidden or unknown"):
                get_device_setting_by_tag_id(tag_id)

    @pytest.mark.parametrize("bad_tag", [True, False, None, "11", 11.0, object()])
    def test_non_strict_int_tags_are_rejected(self, bad_tag: object) -> None:
        with pytest.raises(MeltemModbusError, match="Forbidden or unknown"):
            get_device_setting_by_tag_id(bad_tag)

    def test_profile_gated_tags_raise_on_incompatible_profiles(self) -> None:
        for tag_id in (44, 45, 58, 65, 81, 82, 122, 132, 151, 152, 153, 154):
            spec = DEVICE_SETTINGS_BY_TAG_ID[tag_id]
            for profile in MODEL_PROFILES:
                if profile in spec.profiles:
                    assert get_device_setting_by_tag_id(tag_id, profile=profile) == spec
                    assert get_device_setting_by_key(spec.key, profile=profile) == spec
                else:
                    with pytest.raises(MeltemModbusError, match="not supported on profile"):
                        get_device_setting_by_tag_id(tag_id, profile=profile)
                    with pytest.raises(MeltemModbusError, match="not supported on profile"):
                        get_device_setting_by_key(spec.key, profile=profile)
                    with pytest.raises(MeltemModbusError, match="not supported on profile"):
                        encode_device_setting_value(spec, spec.default, profile=profile)

    def test_unknown_key_is_rejected(self) -> None:
        assert get_device_setting_by_key("intensive_airflow").tag_id == 11
        assert device_setting_write_key("intensive_airflow") == "device_setting:intensive_airflow"
        with pytest.raises(MeltemModbusError, match="Unknown device setting key"):
            get_device_setting_by_key("factory_reset")
        with pytest.raises(MeltemModbusError, match="Unknown device setting key"):
            device_setting_write_key("factory_reset")


class TestEncodingAndDecoding:
    @pytest.mark.parametrize(
        ("profile", "value", "expected"),
        [
            ("s_plain", 0, (0, 0)),
            ("s_plain", 14.6, (10, 10)),
            ("s_plain", 15.0, (20, 20)),
            ("s_plain", 94, (90, 90)),
            ("s_plain", 95, (100, 100)),
            ("s_plain", 97, (100, 100)),
            ("s_plain", 100, (100, 100)),
            ("s_plain", 150, (100, 100)),
            ("s_plain", -10, (0, 0)),
            ("ii_plain", 97, (97, 97)),
            ("ii_plain", 33, (33, 33)),
        ],
    )
    def test_airflow_tag_encoding_respects_profile_step_without_97_clamping(
        self,
        profile: str,
        value: int | float,
        expected: tuple[int, int],
    ) -> None:
        spec = DEVICE_SETTINGS_BY_TAG_ID[11]
        assert encode_device_setting_value(spec, value, profile=profile) == expected

    def test_read_plausibility_accepts_fine_grained_values_on_s_profiles(self) -> None:
        spec = DEVICE_SETTINGS_BY_TAG_ID[11]
        # Raw values written at step 1 by the Meltem app must stay readable even on M-WRG-S.
        assert decode_device_setting_raw(spec, 33) == 33
        assert decode_device_setting_raw(spec, 97) == 97
        assert decode_device_setting_raw(spec, 100) == 100
        with pytest.raises(MeltemModbusError, match="Implausible raw value"):
            decode_device_setting_raw(spec, 101)
        with pytest.raises(MeltemModbusError, match="Implausible raw value"):
            decode_device_setting_raw(spec, -1)

    def test_standby_tags_7_8_and_9_tolerances(self) -> None:
        tag_7 = DEVICE_SETTINGS_BY_TAG_ID[7]
        assert encode_device_setting_value(tag_7, 0, profile="ii_plain") == (1, 1)
        assert encode_device_setting_value(tag_7, 1, profile="ii_plain") == (1, 1)
        assert encode_device_setting_value(tag_7, 300, profile="ii_plain") == (255, 255)
        assert decode_device_setting_raw(tag_7, 1) == 1
        with pytest.raises(MeltemModbusError, match="Implausible raw value"):
            decode_device_setting_raw(tag_7, 0)

        tag_8 = DEVICE_SETTINGS_BY_TAG_ID[8]
        # Write clamps to 5..255, while readback accepts existing 1..4 values.
        assert encode_device_setting_value(tag_8, 2, profile="ii_plain") == (5, 5)
        assert encode_device_setting_value(tag_8, 255, profile="ii_plain") == (255, 255)
        assert decode_device_setting_raw(tag_8, 1) == 1
        assert decode_device_setting_raw(tag_8, 4) == 4
        with pytest.raises(MeltemModbusError, match="Implausible raw value"):
            decode_device_setting_raw(tag_8, 0)

        tag_9 = DEVICE_SETTINGS_BY_TAG_ID[9]
        assert encode_device_setting_value(tag_9, 5, profile="s_plain") == (10, 10)
        assert encode_device_setting_value(tag_9, 15, profile="s_plain") == (20, 20)
        assert decode_device_setting_raw(tag_9, 10) == 10
        with pytest.raises(MeltemModbusError, match="Implausible raw value"):
            decode_device_setting_raw(tag_9, 9)

    @pytest.mark.parametrize("tag_id", [81, 82])
    @pytest.mark.parametrize(
        ("value", "expected_raw", "expected_display"),
        [
            (-5.0, 0, 0.0),
            (0.0, 0, 0.0),
            (3.0, 6, 3.0),
            (3.24, 6, 3.0),
            (3.25, 7, 3.5),
            (3.75, 8, 4.0),
            (30.5, 61, 30.5),
            (50.0, 100, 50.0),
            (60.0, 100, 50.0),
        ],
    )
    def test_temperature_tags_use_deterministic_half_up_scaling(
        self,
        tag_id: int,
        value: float,
        expected_raw: int,
        expected_display: float,
    ) -> None:
        spec = DEVICE_SETTINGS_BY_TAG_ID[tag_id]
        raw, display = encode_device_setting_value(spec, value, profile="ii_f")
        assert raw == expected_raw
        assert display == expected_display
        assert isinstance(display, float)
        assert decode_device_setting_raw(spec, raw) == expected_display

    def test_voc_threshold_tag_152_defaults_and_step(self) -> None:
        spec = DEVICE_SETTINGS_BY_TAG_ID[152]
        assert spec.default == 1500
        assert encode_device_setting_value(spec, 1504, profile="ii_fc_voc") == (1500, 1500)
        assert encode_device_setting_value(spec, 1505, profile="ii_fc_voc") == (1510, 1510)
        assert encode_device_setting_value(spec, 5000, profile="ii_fc_voc") == (4000, 4000)
        assert decode_device_setting_raw(spec, 1503) == 1503

    def test_switch_tags_and_invalid_value_types(self) -> None:
        switch_spec = DEVICE_SETTINGS_BY_TAG_ID[10]
        assert encode_device_setting_value(switch_spec, True, profile="ii_plain") == (1, True)
        assert encode_device_setting_value(switch_spec, False, profile="ii_plain") == (0, False)
        assert decode_device_setting_raw(switch_spec, 1) is True
        assert decode_device_setting_raw(switch_spec, 0) is False
        with pytest.raises(MeltemModbusError, match="expects a boolean"):
            encode_device_setting_value(switch_spec, 1, profile="ii_plain")
        with pytest.raises(MeltemModbusError, match="Implausible raw value"):
            decode_device_setting_raw(switch_spec, 2)
        with pytest.raises(MeltemModbusError, match="Implausible raw value"):
            decode_device_setting_raw(switch_spec, True)

        num_spec = DEVICE_SETTINGS_BY_TAG_ID[11]
        for bad_value in (True, False, math.nan, math.inf, -math.inf):
            with pytest.raises(MeltemModbusError, match="finite numeric"):
                encode_device_setting_value(num_spec, bad_value, profile="ii_plain")

    def test_keypad_enabled_and_led_on_time_tags(self) -> None:
        keypad = DEVICE_SETTINGS_BY_TAG_ID[19]
        assert keypad.key == "keypad_enabled"
        assert keypad.group == "keypad"
        assert keypad.domain == "switch"
        assert keypad.profiles == ALL_PROFILES
        assert keypad.raw_true == 2
        assert encode_device_setting_value(keypad, True, profile="ii_plain") == (2, True)
        assert encode_device_setting_value(keypad, False, profile="ii_plain") == (0, False)
        assert encode_device_setting_value(keypad, True, profile="s_plain") == (2, True)
        assert decode_device_setting_raw(keypad, 0) is False
        assert decode_device_setting_raw(keypad, 1) is True
        assert decode_device_setting_raw(keypad, 2) is True
        assert decode_device_setting_raw(keypad, 3) is True
        with pytest.raises(MeltemModbusError, match="Implausible raw value"):
            decode_device_setting_raw(keypad, 4)

        for tag_id, key in ((122, "mode_led_on_time"), (132, "status_led_on_time")):
            spec = DEVICE_SETTINGS_BY_TAG_ID[tag_id]
            assert spec.key == key
            assert spec.group == "standby"
            assert spec.domain == "number"
            assert spec.unit == "s"
            assert spec.profiles == II_PROFILES
            assert spec.default == 10
            assert encode_device_setting_value(spec, 0, profile="ii_plain") == (0, 0)
            assert encode_device_setting_value(spec, 15, profile="ii_plain") == (15, 15)
            assert encode_device_setting_value(spec, 200, profile="ii_plain") == (180, 180)
            assert decode_device_setting_raw(spec, 180) == 180
            with pytest.raises(MeltemModbusError, match="Implausible raw value"):
                decode_device_setting_raw(spec, 181)

    def test_temperature_program_bounds_validation(self) -> None:
        validate_temperature_program_bounds(None, None)
        validate_temperature_program_bounds(3.0, None)
        validate_temperature_program_bounds(None, 30.0)
        validate_temperature_program_bounds(15.0, 15.0)
        validate_temperature_program_bounds(3.0, 30.0)
        with pytest.raises(MeltemModbusError, match="minimum supply temperature"):
            validate_temperature_program_bounds(30.5, 30.0)
