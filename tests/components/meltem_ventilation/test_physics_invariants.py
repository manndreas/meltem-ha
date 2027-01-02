"""Deterministic property-based invariant tests for physics, DIN 1946-6, and mode codec."""

from __future__ import annotations

import math
import random
from typing import Final

import pytest

from custom_components.meltem_ventilation.const import (
    ALL_PROFILES,
    APP_PROGRAM_OPERATION_MODES,
    APP_UNBALANCED_PRESET_BASE,
    MODE_MANUAL,
    MODE_UNBALANCED,
    MODEL_PROFILES,
    OPERATION_MODE_INACTIVE,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_INTENSIVE,
    PRESET_MODE_TO_RAW_CODE,
    SENSOR_OPERATION_MODES,
    profile_max_airflow,
)
from custom_components.meltem_ventilation.environment import (
    MIN_EFFICIENCY_DELTA_T_C,
    VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K,
    absolute_humidity,
    air_change_rate,
    dew_point,
    heat_loss_power,
    heat_recovery_efficiency,
    heat_recovery_efficiency_status,
    heat_recovery_power,
    surface_relative_humidity,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.mode_codec import (
    CLEAR_INTENSIVE,
    CLEAR_SCHEDULER,
    RAW_AIRFLOW_MAX,
    ModeRead,
    ModeWrite,
    apply_mode_read,
    operating_mode_writes,
    operation_mode_options,
    preset_mode_writes,
    scale_airflow_to_raw,
    scale_raw_level_to_airflow,
)
from custom_components.meltem_ventilation.models import RoomConfig, RoomState
from custom_components.meltem_ventilation.ventilation_concept import (
    DIN_STANDARD_AREA_MAX_M2,
    DIN_STANDARD_AREA_MIN_M2,
    UNDER_VENTILATION_ALERT_HOURS,
    DinInsulationLevel,
    VentilationConceptConfig,
    VentilationLevelReached,
    din_1946_6_base_nominal,
    evaluate_ventilation_concept,
    resolve_ventilation_targets,
    validate_planner_levels,
    validate_ventilation_concept_config,
)

_SEED: Final = 42
_LEVEL_ORDER: Final[dict[VentilationLevelReached, int]] = {
    "below_moisture_protection": 0,
    "moisture_protection": 1,
    "reduced": 2,
    "nominal": 3,
    "intensive": 4,
}


def _mode_read_from_writes(writes: tuple[ModeWrite, ...]) -> ModeRead:
    """Translate encoded mode-block register writes into the corresponding status ``ModeRead``."""

    reg_map = dict(writes)
    if reg_map.get("preset_mode") == MODE_MANUAL and reg_map.get("preset_value") is not None:
        return ModeRead(
            mode=0,
            current_level=0,
            extract_target_level=0,
            override_mode=reg_map["preset_mode"],
            override_current_level=reg_map["preset_value"],
        )
    return ModeRead(
        mode=reg_map.get("mode", 0),
        current_level=reg_map.get("current_level", 0),
        extract_target_level=reg_map.get("extract_target_level", 0),
    )


class TestEnvironmentPhysicsInvariants:
    """Energy/mass conservation and psychrometric bounds across randomized operating regimes."""

    def test_wrg_heating_energy_mass_conservation_and_first_law_cap(self) -> None:
        """Recovered + loss == gross, 0 <= efficiency <= 100, and 1st-law extract cap hold."""

        rng = random.Random(_SEED)
        for idx in range(400):
            outdoor = rng.uniform(-25.0, 18.0)
            extract = outdoor + rng.uniform(0.1, 35.0)
            # Cover supply below outdoor, between outdoor and extract, and above extract.
            supply = rng.uniform(outdoor - 5.0, extract + 5.0)

            regime = idx % 4
            if regime == 0:
                flow = rng.randint(10, 100)
                supply_flow, extract_flow = flow, flow
            elif regime == 1:
                # Frost-protection unbalanced regime: extract strictly exceeds supply.
                extract_flow = rng.randint(20, 100)
                supply_flow = rng.randint(1, extract_flow - 1)
            elif regime == 2:
                # Over-supply unbalanced regime: supply strictly exceeds extract.
                supply_flow = rng.randint(20, 100)
                extract_flow = rng.randint(1, supply_flow - 1)
            else:
                supply_flow = rng.randint(1, 100)
                extract_flow = rng.randint(1, 100)

            recovered = heat_recovery_power(outdoor, extract, supply, supply_flow, extract_flow)
            loss = heat_loss_power(outdoor, extract, supply, supply_flow, extract_flow)
            eff = heat_recovery_efficiency(outdoor, extract, supply, supply_flow, extract_flow)
            status = heat_recovery_efficiency_status(
                outdoor, extract, supply, supply_flow, extract_flow
            )

            assert recovered is not None and math.isfinite(recovered)
            assert loss is not None and math.isfinite(loss)
            assert recovered >= 0.0
            assert loss >= 0.0

            delta_t = extract - outdoor
            gross = max(supply_flow, extract_flow) * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * delta_t
            extract_available = extract_flow * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * delta_t

            assert math.isclose(recovered + loss, gross, rel_tol=1e-9, abs_tol=1e-9)
            assert recovered <= extract_available + 1e-9
            assert recovered <= gross + 1e-9

            if delta_t >= MIN_EFFICIENCY_DELTA_T_C:
                assert status == "ok"
                assert eff is not None and math.isfinite(eff)
                assert 0.0 <= eff <= 100.0
                assert math.isclose((eff / 100.0) * gross, recovered, rel_tol=1e-9, abs_tol=1e-9)
                if supply_flow < extract_flow:
                    assert eff <= (100.0 * supply_flow / extract_flow) + 1e-9
            else:
                assert status == "temperature_spread_too_small"
                assert eff is None

    def test_wrg_summer_cooling_and_zero_or_one_sided_flow_invariants(self) -> None:
        """Summer cooling reports zero heating powers; zero/one-sided flows behave consistently."""

        rng = random.Random(_SEED + 1)
        for _ in range(250):
            extract = rng.uniform(16.0, 28.0)
            outdoor = extract + rng.uniform(0.0, 20.0)
            supply = rng.uniform(extract - 3.0, outdoor + 3.0)
            supply_flow = rng.randint(1, 100)
            extract_flow = rng.randint(1, 100)

            assert heat_recovery_power(outdoor, extract, supply, supply_flow, extract_flow) == 0.0
            assert heat_loss_power(outdoor, extract, supply, supply_flow, extract_flow) == 0.0

            eff = heat_recovery_efficiency(outdoor, extract, supply, supply_flow, extract_flow)
            status = heat_recovery_efficiency_status(
                outdoor, extract, supply, supply_flow, extract_flow
            )
            if abs(extract - outdoor) >= MIN_EFFICIENCY_DELTA_T_C:
                assert status == "ok"
                assert eff is not None and math.isfinite(eff)
                assert 0.0 <= eff <= 100.0
            else:
                assert status == "temperature_spread_too_small"
                assert eff is None

        for _ in range(200):
            outdoor = rng.uniform(-15.0, 35.0)
            extract = rng.uniform(15.0, 28.0)
            supply = rng.uniform(-10.0, 30.0)
            nonzero = rng.randint(1, 100)

            # Both fans stopped -> zero heating recovery and zero heating loss.
            assert heat_recovery_power(outdoor, extract, supply, 0, 0) == 0.0
            assert heat_loss_power(outdoor, extract, supply, 0, 0) == 0.0
            assert heat_recovery_efficiency(outdoor, extract, supply, 0, 0) is None
            assert heat_recovery_efficiency_status(outdoor, extract, supply, 0, 0) == "fans_stopped"

            # One-sided airflow -> zero recovery, undefined loss (unventilated duct), fans_stopped.
            for s_flow, e_flow in ((nonzero, 0), (0, nonzero)):
                assert heat_recovery_power(outdoor, extract, supply, s_flow, e_flow) == 0.0
                assert heat_loss_power(outdoor, extract, supply, s_flow, e_flow) is None
                assert heat_recovery_efficiency(outdoor, extract, supply, s_flow, e_flow) is None
                assert (
                    heat_recovery_efficiency_status(outdoor, extract, supply, s_flow, e_flow)
                    == "fans_stopped"
                )

    def test_psychrometric_and_air_change_rate_monotonicity_and_bounds(self) -> None:
        """Dew point, absolute/surface humidity, and ACH respect physical bounds and ordering."""

        rng = random.Random(_SEED + 2)
        for _ in range(300):
            temp = rng.uniform(-20.0, 45.0)
            rh_low = rng.uniform(1.0, 90.0)
            rh_high = rng.uniform(rh_low + 0.5, 100.0)
            cold_surface = temp - rng.uniform(0.0, 20.0)

            dp_low = dew_point(temp, rh_low)
            dp_high = dew_point(temp, rh_high)
            ah_low = absolute_humidity(temp, rh_low)
            ah_high = absolute_humidity(temp, rh_high)
            surf_same = surface_relative_humidity(temp, rh_low, temp)
            surf_cold = surface_relative_humidity(temp, rh_low, cold_surface)

            assert dp_low is not None and dp_high is not None
            assert ah_low is not None and ah_high is not None
            assert surf_same is not None and surf_cold is not None

            assert dp_low < dp_high <= temp + 1e-9
            assert 0.0 < ah_low < ah_high
            assert math.isclose(surf_same, rh_low, rel_tol=1e-9, abs_tol=1e-9)
            assert rh_low - 1e-9 <= surf_cold <= 100.0

            s_flow = rng.randint(0, 100)
            e_flow = rng.randint(0, 100)
            volume = rng.uniform(5.0, 400.0)
            ach = air_change_rate(s_flow, e_flow, volume)
            ach_swapped = air_change_rate(e_flow, s_flow, volume)
            assert ach is not None and ach_swapped is not None
            assert ach >= 0.0 and math.isfinite(ach)
            assert math.isclose(ach, ach_swapped, rel_tol=1e-12, abs_tol=1e-12)


class TestDin19466VentilationConceptInvariants:
    """Monotonicity and stage consistency for DIN 1946-6 across 20..400 m² and 1..16 units."""

    def test_din_base_nominal_and_targets_strictly_monotonic_across_20_to_400_m2(self) -> None:
        """Targets increase monotonically with dwelling area and preserve FL < RL < NL < IL."""

        rng = random.Random(_SEED + 10)
        areas = sorted(
            {
                20.0,
                DIN_STANDARD_AREA_MIN_M2,
                209.5,
                DIN_STANDARD_AREA_MAX_M2,
                210.5,
                400.0,
                *(round(rng.uniform(20.0, 400.0), 2) for _ in range(300)),
            }
        )

        prev_base = 0.0
        for area in areas:
            base = din_1946_6_base_nominal(area)
            assert math.isfinite(base)
            assert base > prev_base
            prev_base = base

            high_cfg = VentilationConceptConfig(living_area_m2=area, insulation_level="high")
            low_cfg = VentilationConceptConfig(living_area_m2=area, insulation_level="low")
            assert validate_ventilation_concept_config(high_cfg) is None
            assert validate_ventilation_concept_config(low_cfg) is None

            high_t = resolve_ventilation_targets(high_cfg)
            low_t = resolve_ventilation_targets(low_cfg)
            assert high_t is not None and low_t is not None

            for targets in (high_t, low_t):
                assert targets.moisture_protection_m3h is not None
                assert targets.reduced_m3h is not None
                assert targets.nominal_m3h is not None
                assert targets.intensive_m3h is not None
                assert targets.moisture_protection_m3h.is_integer()
                assert targets.reduced_m3h.is_integer()
                assert targets.nominal_m3h.is_integer()
                assert targets.intensive_m3h.is_integer()
                assert (
                    0.0
                    < targets.moisture_protection_m3h
                    < targets.reduced_m3h
                    < targets.nominal_m3h
                    < targets.intensive_m3h
                )
                expected_outside = not (
                    DIN_STANDARD_AREA_MIN_M2 <= area <= DIN_STANDARD_AREA_MAX_M2
                )
                assert targets.area_outside_standard_range is expected_outside

            assert high_t.moisture_protection_m3h is not None
            assert low_t.moisture_protection_m3h is not None
            assert low_t.moisture_protection_m3h > high_t.moisture_protection_m3h
            assert low_t.reduced_m3h == high_t.reduced_m3h
            assert low_t.nominal_m3h == high_t.nominal_m3h
            assert low_t.intensive_m3h == high_t.intensive_m3h

    def test_stage_consistency_and_airflow_monotonicity_across_1_to_16_units(self) -> None:
        """Evaluated DIN stages, flags, and coverage remain exact across 1..16 simulated units."""

        rng = random.Random(_SEED + 11)
        insulation_choices: tuple[DinInsulationLevel, ...] = ("high", "low")

        for _ in range(400):
            area = round(rng.uniform(20.0, 400.0), 1)
            insulation = rng.choice(insulation_choices)
            unit_count = rng.randint(1, 16)
            supply_flows = [rng.randint(0, 100) for _ in range(unit_count)]
            extract_flows = [rng.randint(0, 100) for _ in range(unit_count)]
            total_supply = sum(supply_flows)
            total_extract = sum(extract_flows)
            below_hours = rng.uniform(0.0, 12.0)
            volume_m3 = round(area * rng.uniform(2.3, 3.2), 1)

            cfg = VentilationConceptConfig(living_area_m2=area, insulation_level=insulation)
            ev = evaluate_ventilation_concept(
                cfg,
                total_supply_air_flow=total_supply,
                total_extract_air_flow=total_extract,
                totals_complete=True,
                below_moisture_protection_hours=below_hours,
                total_room_volume_m3=volume_m3,
            )
            assert ev is not None
            expected_flow = max(total_supply, total_extract)
            assert ev.current_airflow_m3h == expected_flow

            fl = ev.targets.moisture_protection_m3h
            rl = ev.targets.reduced_m3h
            nl = ev.targets.nominal_m3h
            il = ev.targets.intensive_m3h
            assert fl is not None and rl is not None and nl is not None and il is not None

            if expected_flow >= il:
                expected_level: VentilationLevelReached = "intensive"
            elif expected_flow >= nl:
                expected_level = "nominal"
            elif expected_flow >= rl:
                expected_level = "reduced"
            elif expected_flow >= fl:
                expected_level = "moisture_protection"
            else:
                expected_level = "below_moisture_protection"

            assert ev.level_reached == expected_level
            assert ev.covers_moisture_protection is (expected_flow >= fl)
            assert ev.covers_nominal is (expected_flow >= nl)
            assert ev.moisture_protection_coverage_pct == round(expected_flow / fl * 100.0, 1)
            assert ev.nominal_coverage_pct == round(expected_flow / nl * 100.0, 1)
            assert ev.under_ventilation_hint is (
                expected_flow < fl and below_hours >= UNDER_VENTILATION_ALERT_HOURS
            )

            # Raising whole-home airflow must never decrease stage ordinal, coverage, or ACH.
            delta_flow = rng.randint(1, 150)
            higher = evaluate_ventilation_concept(
                cfg,
                total_supply_air_flow=total_supply + delta_flow,
                total_extract_air_flow=total_extract + delta_flow,
                totals_complete=True,
                below_moisture_protection_hours=below_hours,
                total_room_volume_m3=volume_m3,
            )
            assert higher is not None and higher.level_reached is not None
            assert ev.level_reached is not None
            assert _LEVEL_ORDER[higher.level_reached] >= _LEVEL_ORDER[ev.level_reached]
            assert higher.moisture_protection_coverage_pct is not None
            assert ev.moisture_protection_coverage_pct is not None
            assert higher.moisture_protection_coverage_pct >= ev.moisture_protection_coverage_pct
            assert higher.nominal_coverage_pct is not None
            assert ev.nominal_coverage_pct is not None
            assert higher.nominal_coverage_pct >= ev.nominal_coverage_pct
            assert higher.house_air_change_rate is not None
            assert ev.house_air_change_rate is not None
            assert higher.house_air_change_rate >= ev.house_air_change_rate

    def test_inverted_planner_levels_always_rejected(self) -> None:
        """Any non-monotonic planner override tuple fails validation and resolves to None."""

        rng = random.Random(_SEED + 12)
        for _ in range(250):
            base = sorted(round(rng.uniform(10.0, 500.0), 1) for _ in range(4))
            # Swap two distinct adjacent values to create a strict inversion.
            idx = rng.randint(0, 2)
            if base[idx] == base[idx + 1]:
                base[idx + 1] += 5.0
            base[idx], base[idx + 1] = base[idx + 1], base[idx]
            fl, rl, nl, il = base

            assert (
                validate_planner_levels(
                    moisture_protection=fl,
                    reduced=rl,
                    nominal=nl,
                    intensive=il,
                )
                == "invalid_planner_order"
            )
            cfg = VentilationConceptConfig(
                planner_moisture_protection_m3h=fl,
                planner_reduced_m3h=rl,
                planner_nominal_m3h=nl,
                planner_intensive_m3h=il,
            )
            assert validate_ventilation_concept_config(cfg) == "invalid_planner_order"
            assert resolve_ventilation_targets(cfg) is None


class TestModeCodecInvariants:
    """Round-trip, clamping, and profile boundary invariants across all s_* and ii_* profiles."""

    def test_airflow_scaling_clamping_monotonicity_and_exact_round_trip(self) -> None:
        """Raw 0..200 scaling clamps out-of-range values and round-trips every valid m³/h."""

        rng = random.Random(_SEED + 20)
        assert set(MODEL_PROFILES) == ALL_PROFILES

        for profile in MODEL_PROFILES:
            room = RoomConfig(key=f"unit_{profile}", name=profile, profile=profile, slave=2)
            max_flow = profile_max_airflow(profile)

            # Exact integer round-trip across the entire legal airflow range.
            prev_raw = -1
            for level in range(max_flow + 1):
                raw = scale_airflow_to_raw(room, level)
                assert 0 <= raw <= RAW_AIRFLOW_MAX
                assert raw >= prev_raw
                prev_raw = raw
                assert scale_raw_level_to_airflow(room, raw) == level

            # Randomized clamping and monotonicity outside and inside [0, max_flow].
            samples = sorted(rng.randint(-500, 500) for _ in range(300))
            last_raw = 0
            for sample in samples:
                raw = scale_airflow_to_raw(room, sample)
                assert 0 <= raw <= RAW_AIRFLOW_MAX
                assert raw >= last_raw
                if sample <= 0:
                    assert raw == 0
                elif sample >= max_flow:
                    assert raw == RAW_AIRFLOW_MAX
                last_raw = raw

    def test_mode_and_preset_encode_decode_round_trip_and_profile_boundaries(self) -> None:
        """Encoded modes/presets decode identically and unsupported modes fail closed."""

        rng = random.Random(_SEED + 21)
        all_special_modes = frozenset(SENSOR_OPERATION_MODES) | frozenset(
            APP_PROGRAM_OPERATION_MODES
        )

        for profile in MODEL_PROFILES:
            room = RoomConfig(key=f"unit_{profile}", name=profile, profile=profile, slave=2)
            max_flow = profile_max_airflow(profile)
            allowed_options = set(operation_mode_options(room))

            # Randomized manual and unbalanced round-trips.
            for _ in range(60):
                supply = rng.randint(1, max_flow)
                extract = rng.randint(0, max_flow)
                clear_int = rng.choice((False, True))
                clear_sched = rng.choice((False, True))

                manual_writes = operating_mode_writes(
                    room,
                    OPERATION_MODE_MANUAL,
                    supply,
                    extract,
                    clear_intensive=clear_int,
                    clear_stale_scheduler=clear_sched,
                )
                if clear_int:
                    assert all(pair in manual_writes for pair in CLEAR_INTENSIVE)
                if clear_sched:
                    assert all(pair in manual_writes for pair in CLEAR_SCHEDULER)
                decoded_manual = apply_mode_read(
                    room, RoomState(), _mode_read_from_writes(manual_writes)
                )
                assert decoded_manual.operation_mode == OPERATION_MODE_MANUAL
                assert decoded_manual.target_level == supply
                assert decoded_manual.extract_target_level is None

                unbal_writes = operating_mode_writes(
                    room,
                    OPERATION_MODE_UNBALANCED,
                    supply,
                    extract,
                    clear_intensive=clear_int,
                    clear_stale_scheduler=clear_sched,
                )
                decoded_unbal = apply_mode_read(
                    room, RoomState(), _mode_read_from_writes(unbal_writes)
                )
                assert decoded_unbal.operation_mode == OPERATION_MODE_UNBALANCED
                assert decoded_unbal.target_level == supply
                assert decoded_unbal.extract_target_level == extract

            # OFF always clears intensive and decodes to target 0.
            off_writes = operating_mode_writes(
                room, OPERATION_MODE_OFF, 50, 50, clear_stale_scheduler=True
            )
            assert all(pair in off_writes for pair in CLEAR_INTENSIVE)
            assert all(pair in off_writes for pair in CLEAR_SCHEDULER)
            decoded_off = apply_mode_read(room, RoomState(), _mode_read_from_writes(off_writes))
            assert decoded_off.operation_mode == OPERATION_MODE_OFF
            assert decoded_off.target_level == 0
            assert decoded_off.extract_target_level is None

            # Every profile-supported special mode round-trips; unsupported ones raise.
            for mode in sorted(all_special_modes):
                if mode in allowed_options:
                    writes = operating_mode_writes(room, mode, 0, 0)
                    decoded = apply_mode_read(room, RoomState(), _mode_read_from_writes(writes))
                    assert decoded.operation_mode == mode
                else:
                    with pytest.raises(MeltemModbusError):
                        operating_mode_writes(room, mode, 0, 0)
            with pytest.raises(MeltemModbusError):
                operating_mode_writes(room, OPERATION_MODE_INACTIVE, 0, 0)

            # Presets round-trip, and intensive preserves the underlying base operation_mode.
            for preset in PRESET_MODE_TO_RAW_CODE:
                writes = preset_mode_writes(room, preset, clear_stale_scheduler=True)
                base_state = RoomState(operation_mode=OPERATION_MODE_MANUAL, target_level=40)
                decoded = apply_mode_read(room, base_state, _mode_read_from_writes(writes))
                if preset == PRESET_MODE_INTENSIVE:
                    assert decoded.intensive_active is True
                    assert decoded.operation_mode == OPERATION_MODE_MANUAL
                    assert decoded.target_level == 40
                else:
                    assert decoded.intensive_active is False
                    assert decoded.preset_mode == preset

            # App unbalanced raw codes 201..210 never exceed profile_max_airflow; invalid -> None.
            for raw_code in range(APP_UNBALANCED_PRESET_BASE + 1, APP_UNBALANCED_PRESET_BASE + 11):
                decoded = apply_mode_read(
                    room,
                    RoomState(),
                    ModeRead(
                        mode=MODE_UNBALANCED,
                        current_level=raw_code,
                        extract_target_level=0,
                    ),
                )
                assert decoded.target_level is not None
                assert 0 <= decoded.target_level <= max_flow

            for bad_raw in (-1, -50, APP_UNBALANCED_PRESET_BASE + 11, 65535):
                decoded_bad = apply_mode_read(
                    room,
                    RoomState(),
                    ModeRead(
                        mode=MODE_UNBALANCED,
                        current_level=bad_raw,
                        extract_target_level=bad_raw,
                    ),
                )
                assert decoded_bad.target_level is None
                assert decoded_bad.extract_target_level is None
