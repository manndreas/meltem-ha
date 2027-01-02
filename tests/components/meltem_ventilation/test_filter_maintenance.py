"""Tests for filter lifecycle tracking, reminders, hints, and maintenance history."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta, timezone
from typing import cast
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.storage import Store

from custom_components.meltem_ventilation.coercion import MAX_ROOM_KEY_LENGTH
from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.filter_maintenance import (
    CONF_FILTER_CHECK_DAYS,
    CONF_FILTER_CHECK_MODE,
    CONF_FILTER_HEATING_SEASON_HINT,
    DEFAULT_FILTER_CHECK_DAYS,
    DEFAULT_FILTER_CHECK_MODE,
    DEFAULT_FILTER_HEATING_SEASON_HINT,
    FILTER_CHECK_MODES,
    HEATING_SEASON_HINT_MONTHS,
    HEATING_SEASON_MAX_REMAINING_DAYS,
    MAX_FILTER_CHECK_DAYS,
    MAX_HISTORY_PER_UNIT,
    MAX_PLAUSIBLE_FILTER_DAYS,
    MAX_STORED_UNITS,
    MIN_FILTER_CHECK_DAYS,
    RESET_DETECT_MIN_JUMP_DAYS,
    RESET_DETECT_MIN_NEW_DAYS,
    SAVE_DELAY_SECONDS,
    SAVE_INTERVAL_SECONDS,
    STORAGE_KEY_PREFIX,
    STORAGE_VERSION,
    WINTER_DUE_MONTHS,
    FilterChangeRecord,
    FilterCheckConfig,
    FilterMaintenanceStore,
    UnitFilterLifecycle,
    detect_filter_reset,
    is_filter_check_recommended,
    is_heating_season_hint_active,
)

from .common import MonotonicClock

_FIXED_UTC_NOW = datetime(2026, 9, 15, 10, 30, tzinfo=UTC)
_CET_PLUS_2 = timezone(timedelta(hours=2))


def _make_store() -> MagicMock:
    return MagicMock(spec=Store)


def _entry_store(hass: HomeAssistant, entry_id: str) -> Store[dict[str, object]]:
    return Store(hass, STORAGE_VERSION, f"{STORAGE_KEY_PREFIX}_{entry_id}")


def _freeze_utcnow(monkeypatch: pytest.MonkeyPatch, moment: datetime = _FIXED_UTC_NOW) -> str:
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.filter_maintenance.dt_util.utcnow",
        lambda: moment,
    )
    return moment.isoformat()


def test_filter_check_config_defaults_and_effective_thresholds() -> None:
    default_cfg = FilterCheckConfig()
    assert default_cfg.mode == DEFAULT_FILTER_CHECK_MODE == "half_year"
    assert default_cfg.threshold_days == DEFAULT_FILTER_CHECK_DAYS == 182
    assert default_cfg.heating_season_hint is DEFAULT_FILTER_HEATING_SEASON_HINT is True
    assert FILTER_CHECK_MODES == ("off", "half_year", "custom")
    assert default_cfg.effective_threshold_days == 182

    off_cfg = FilterCheckConfig(mode="off", threshold_days=90)
    assert off_cfg.effective_threshold_days is None

    half_year_cfg = FilterCheckConfig(mode="half_year", threshold_days=90)
    assert half_year_cfg.effective_threshold_days == DEFAULT_FILTER_CHECK_DAYS

    custom_cfg = FilterCheckConfig(mode="custom", threshold_days=90)
    assert custom_cfg.effective_threshold_days == 90


def test_filter_check_config_from_options_valid_and_boundary_values() -> None:
    assert FilterCheckConfig.from_options(None) == FilterCheckConfig()
    assert FilterCheckConfig.from_options(cast(dict[str, object], "bad")) == FilterCheckConfig()

    min_cfg = FilterCheckConfig.from_options(
        {
            CONF_FILTER_CHECK_MODE: "custom",
            CONF_FILTER_CHECK_DAYS: MIN_FILTER_CHECK_DAYS,
            CONF_FILTER_HEATING_SEASON_HINT: False,
        }
    )
    assert min_cfg == FilterCheckConfig(
        mode="custom",
        threshold_days=MIN_FILTER_CHECK_DAYS,
        heating_season_hint=False,
    )

    max_cfg = FilterCheckConfig.from_options(
        {
            CONF_FILTER_CHECK_MODE: "off",
            CONF_FILTER_CHECK_DAYS: MAX_FILTER_CHECK_DAYS,
            CONF_FILTER_HEATING_SEASON_HINT: True,
        }
    )
    assert max_cfg == FilterCheckConfig(
        mode="off",
        threshold_days=MAX_FILTER_CHECK_DAYS,
        heating_season_hint=True,
    )

    half_cfg = FilterCheckConfig.from_options({CONF_FILTER_CHECK_MODE: "half_year"})
    assert half_cfg == FilterCheckConfig(
        mode="half_year",
        threshold_days=DEFAULT_FILTER_CHECK_DAYS,
        heating_season_hint=True,
    )


@pytest.mark.parametrize(
    "options",
    [
        {
            CONF_FILTER_CHECK_MODE: "invalid",
            CONF_FILTER_CHECK_DAYS: MIN_FILTER_CHECK_DAYS - 1,
            CONF_FILTER_HEATING_SEASON_HINT: "false",
        },
        {
            CONF_FILTER_CHECK_MODE: 123,
            CONF_FILTER_CHECK_DAYS: MAX_FILTER_CHECK_DAYS + 1,
            CONF_FILTER_HEATING_SEASON_HINT: 0,
        },
        {
            CONF_FILTER_CHECK_MODE: None,
            CONF_FILTER_CHECK_DAYS: True,
            CONF_FILTER_HEATING_SEASON_HINT: 1,
        },
        {
            CONF_FILTER_CHECK_MODE: False,
            CONF_FILTER_CHECK_DAYS: 180.0,
            CONF_FILTER_HEATING_SEASON_HINT: None,
        },
        {
            CONF_FILTER_CHECK_MODE: "half_year ",
            CONF_FILTER_CHECK_DAYS: "180",
            CONF_FILTER_HEATING_SEASON_HINT: [],
        },
    ],
)
def test_filter_check_config_from_options_invalid_values_fall_back(
    options: dict[str, object],
) -> None:
    assert FilterCheckConfig.from_options(options) == FilterCheckConfig()


@pytest.mark.parametrize(
    ("previous_days", "new_days", "expected"),
    [
        (None, 365, False),
        (100, None, False),
        (True, 365, False),
        (100, True, False),
        (-1, 365, False),
        (10, -1, False),
        (10, MAX_PLAUSIBLE_FILTER_DAYS + 1, False),
        (10, 65535, False),
        (MAX_PLAUSIBLE_FILTER_DAYS + 1, 365, False),
        (180, 179, False),
        (180, 180, False),
        (170, 199, False),
        (171, 200, False),
        (170, 200, True),
        (0, RESET_DETECT_MIN_NEW_DAYS, True),
        (0, RESET_DETECT_MIN_NEW_DAYS - 1, False),
        (365 - RESET_DETECT_MIN_JUMP_DAYS, 365, True),
        (365 - RESET_DETECT_MIN_JUMP_DAYS + 1, 365, False),
        (10, 365, True),
        (10, MAX_PLAUSIBLE_FILTER_DAYS, True),
    ],
)
def test_detect_filter_reset_boundaries(
    previous_days: object,
    new_days: object,
    expected: bool,
) -> None:
    assert detect_filter_reset(cast(int | None, previous_days), cast(int | None, new_days)) is (
        expected
    )


def test_is_filter_check_recommended_modes_and_edge_cases() -> None:
    half_year = FilterCheckConfig(mode="half_year", threshold_days=60)
    custom = FilterCheckConfig(mode="custom", threshold_days=90)
    off = FilterCheckConfig(mode="off", threshold_days=182)

    assert (
        is_filter_check_recommended(
            days_until_filter_change=None,
            filter_change_due=False,
            config=off,
            acknowledged=False,
        )
        is False
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=100,
            filter_change_due=True,
            config=half_year,
            acknowledged=False,
        )
        is False
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=None,
            filter_change_due=True,
            config=half_year,
            acknowledged=False,
        )
        is False
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=None,
            filter_change_due=False,
            config=half_year,
            acknowledged=False,
        )
        is None
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=-1,
            filter_change_due=None,
            config=half_year,
            acknowledged=False,
        )
        is None
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=MAX_PLAUSIBLE_FILTER_DAYS + 1,
            filter_change_due=False,
            config=half_year,
            acknowledged=False,
        )
        is None
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=cast(int, True),
            filter_change_due=False,
            config=half_year,
            acknowledged=False,
        )
        is None
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=0,
            filter_change_due=False,
            config=half_year,
            acknowledged=False,
        )
        is False
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=100,
            filter_change_due=False,
            config=half_year,
            acknowledged=True,
        )
        is False
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=183,
            filter_change_due=False,
            config=half_year,
            acknowledged=False,
        )
        is False
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=182,
            filter_change_due=None,
            config=half_year,
            acknowledged=False,
        )
        is True
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=91,
            filter_change_due=False,
            config=custom,
            acknowledged=False,
        )
        is False
    )
    assert (
        is_filter_check_recommended(
            days_until_filter_change=90,
            filter_change_due=False,
            config=custom,
            acknowledged=False,
        )
        is True
    )


def test_is_heating_season_hint_active_all_months_and_boundaries() -> None:
    enabled = FilterCheckConfig(heating_season_hint=True)
    disabled = FilterCheckConfig(heating_season_hint=False)

    assert HEATING_SEASON_HINT_MONTHS == frozenset({9, 10})
    assert WINTER_DUE_MONTHS == frozenset({11, 12, 1, 2, 3})
    assert HEATING_SEASON_MAX_REMAINING_DAYS == 212

    for month in range(1, 13):
        now = datetime(2026, month, 15, 12, 0, tzinfo=UTC)
        active = is_heating_season_hint_active(
            days_until_filter_change=60,
            filter_change_due=False,
            config=enabled,
            now=now,
        )
        assert active is (month in HEATING_SEASON_HINT_MONTHS)

    sept_1 = datetime(2026, 9, 1, 12, 0, tzinfo=UTC)
    sept_15 = datetime(2026, 9, 15, 12, 0, tzinfo=UTC)
    oct_15 = datetime(2026, 10, 15, 12, 0, tzinfo=UTC)

    assert (
        is_heating_season_hint_active(
            days_until_filter_change=60,
            filter_change_due=False,
            config=disabled,
            now=sept_15,
        )
        is False
    )
    assert (
        is_heating_season_hint_active(
            days_until_filter_change=60,
            filter_change_due=True,
            config=enabled,
            now=sept_15,
        )
        is False
    )
    for bad_days in (None, True, 0, -5, HEATING_SEASON_MAX_REMAINING_DAYS + 1):
        assert (
            is_heating_season_hint_active(
                days_until_filter_change=bad_days,
                filter_change_due=False,
                config=enabled,
                now=sept_15,
            )
            is False
        )

    # Due in October (not winter) -> False
    assert (
        is_heating_season_hint_active(
            days_until_filter_change=30,
            filter_change_due=False,
            config=enabled,
            now=sept_15,
        )
        is False
    )
    # Early September with due date at end of March (211 days -> March 31) -> True
    assert (sept_1 + timedelta(days=211)).month == 3
    assert (
        is_heating_season_hint_active(
            days_until_filter_change=211,
            filter_change_due=False,
            config=enabled,
            now=sept_1,
        )
        is True
    )
    # Due in every winter month (Nov, Dec, Jan, Feb, Mar) -> True
    for days_to_winter in (50, 80, 110, 140, 175):
        due_month = (sept_15 + timedelta(days=days_to_winter)).month
        assert due_month in WINTER_DUE_MONTHS
        assert (
            is_heating_season_hint_active(
                days_until_filter_change=days_to_winter,
                filter_change_due=None,
                config=enabled,
                now=sept_15,
            )
            is True
        )
    # Within max remaining days from Oct 15 lands in May -> False
    assert (
        is_heating_season_hint_active(
            days_until_filter_change=HEATING_SEASON_MAX_REMAINING_DAYS,
            filter_change_due=False,
            config=enabled,
            now=oct_15,
        )
        is False
    )
    # Oct 15 + 160 days lands in March -> True
    assert (
        is_heating_season_hint_active(
            days_until_filter_change=160,
            filter_change_due=False,
            config=enabled,
            now=oct_15,
        )
        is True
    )


async def test_persistence_roundtrip_and_remove(hass: HomeAssistant) -> None:
    store = await FilterMaintenanceStore.async_create(hass, "entry_roundtrip")
    assert store.unit_lifecycle("living_room") == UnitFilterLifecycle()
    assert store.is_check_acknowledged("living_room") is False
    assert store.last_change("living_room") is None
    assert store.last_change_datetime("living_room") is None
    assert store.history("living_room") == ()

    assert store.observe_days("living_room", 120) is False
    ack_time = datetime(2026, 5, 1, 8, 0, tzinfo=UTC)
    assert (
        await store.async_acknowledge_check("living_room", current_days=120, now=ack_time)
        == ack_time.isoformat()
    )
    assert store.is_check_acknowledged("living_room", threshold_days=182, current_days=120) is True

    reset_time = datetime(2026, 9, 1, 9, 15, tzinfo=_CET_PLUS_2)
    assert store.observe_days("living_room", 365, now=reset_time) is False
    assert store.is_check_acknowledged("living_room", threshold_days=182, current_days=120) is True
    assert store.observe_days("living_room", 365, now=reset_time) is True
    assert store.is_check_acknowledged("living_room") is False
    await store.async_flush()

    expected_record = FilterChangeRecord(
        changed_at="2026-09-01T07:15:00+00:00",
        previous_remaining_days=120,
        new_remaining_days=365,
    )

    restored = await FilterMaintenanceStore.async_create(hass, "entry_roundtrip")
    assert restored.unit_lifecycle("living_room") == store.unit_lifecycle("living_room")
    assert restored.last_change("living_room") == expected_record
    assert restored.last_change_datetime("living_room") == datetime(2026, 9, 1, 7, 15, tzinfo=UTC)
    assert restored.history("living_room") == (expected_record,)

    await FilterMaintenanceStore.async_remove(hass, "entry_roundtrip")
    assert await _entry_store(hass, "entry_roundtrip").async_load() is None
    fresh = await FilterMaintenanceStore.async_create(hass, "entry_roundtrip")
    assert fresh.unit_lifecycle("living_room") == UnitFilterLifecycle()


async def test_async_create_recovers_from_load_errors_and_malformed_storage(
    hass: HomeAssistant,
    caplog: pytest.LogCaptureFixture,
) -> None:
    with (
        caplog.at_level(logging.WARNING),
        patch.object(Store, "async_load", new=AsyncMock(return_value=["not-a-mapping"])),
    ):
        malformed = await FilterMaintenanceStore.async_create(hass, "malformed")
    assert malformed.diagnostics() == {}
    assert "Ignoring malformed Meltem filter maintenance data" in caplog.text

    caplog.clear()
    with (
        caplog.at_level(logging.ERROR),
        patch.object(Store, "async_load", new=AsyncMock(side_effect=OSError("disk error"))),
    ):
        errored = await FilterMaintenanceStore.async_create(hass, "errored")
    assert errored.diagnostics() == {}
    assert "Could not load Meltem filter maintenance data" in caplog.text


def test_defensive_loading_ignores_legacy_fields_and_enforces_limits() -> None:
    assert FilterMaintenanceStore(_make_store(), {"units": "not-a-mapping"}).diagnostics() == {}

    many_records = [
        {
            "changed_at": f"2026-01-{day:02d}T12:00:00+02:00",
            "source": "manual" if day % 2 else "auto_detected",
            "previous_remaining_days": day,
            "new_remaining_days": 365,
            "article_number": f"ART-{day}",
            "note": f"Legacy note {day}",
        }
        for day in range(1, MAX_HISTORY_PER_UNIT + 6)
    ]

    store = FilterMaintenanceStore(
        _make_store(),
        {
            "units": {
                123: {"last_observed_days": 100},
                "": {"last_observed_days": 100},
                "k" * (MAX_ROOM_KEY_LENGTH + 1): {"last_observed_days": 100},
                "bad\nkey": {"last_observed_days": 100},
                "not_a_mapping": "bad",
                "all_invalid": {
                    "last_observed_days": -5,
                    "check_acknowledged_at": "2026-01-01T00:00:00",  # naive -> rejected
                    "check_acknowledged_days": 100,
                    "history": "not-a-list",
                },
                "glitch_days": {
                    "last_observed_days": 65535,
                    "check_acknowledged_at": None,
                    "history": [],
                },
                "overflow_ack": {
                    "last_observed_days": True,
                    "check_acknowledged_at": "0001-01-01T00:00:00+02:00",
                    "check_acknowledged_days": 50,
                    "history": [
                        "not-a-mapping",
                        {"changed_at": "bad-ts"},
                        {
                            "changed_at": "2026-02-01T10:00:00Z",
                            "source": "manual",
                            "previous_remaining_days": -1,
                            "new_remaining_days": 65535,
                            "article_number": "200335",
                            "note": "legacy note ignored",
                        },
                        {
                            "changed_at": "2026-02-02T10:00:00+02:00",
                            "previous_remaining_days": 12,
                            "new_remaining_days": 360,
                        },
                    ],
                },
                "trimmed": {
                    "last_observed_days": 250,
                    "check_acknowledged_at": "2026-03-01T12:00:00+02:00",
                    "check_acknowledged_days": 250,
                    "history": many_records,
                },
            }
        },
    )

    assert set(store.diagnostics()) == {"overflow_ack", "trimmed"}

    overflow_unit = store.unit_lifecycle("overflow_ack")
    assert overflow_unit.last_observed_days is None
    assert overflow_unit.check_acknowledged_at is None
    assert overflow_unit.check_acknowledged_days is None
    assert overflow_unit.history == (
        FilterChangeRecord(
            changed_at="2026-02-01T10:00:00+00:00",
            previous_remaining_days=None,
            new_remaining_days=None,
        ),
        FilterChangeRecord(
            changed_at="2026-02-02T08:00:00+00:00",
            previous_remaining_days=12,
            new_remaining_days=360,
        ),
    )

    trimmed_unit = store.unit_lifecycle("trimmed")
    assert trimmed_unit.last_observed_days == 250
    assert trimmed_unit.check_acknowledged_at == "2026-03-01T10:00:00+00:00"
    assert trimmed_unit.check_acknowledged_days == 250
    assert len(trimmed_unit.history) == MAX_HISTORY_PER_UNIT
    assert trimmed_unit.history[0].changed_at == "2026-01-01T10:00:00+00:00"
    assert trimmed_unit.history[-1].previous_remaining_days == MAX_HISTORY_PER_UNIT


def test_defensive_loading_caps_stored_units_and_history_inspection() -> None:
    huge_units = {
        f"unit_{idx}": {"last_observed_days": 100} for idx in range(MAX_STORED_UNITS + 50)
    }
    store = FilterMaintenanceStore(_make_store(), {"units": huge_units})
    assert len(store.diagnostics()) == MAX_STORED_UNITS

    # Corrupted huge history list is bounded before iterating all entries.
    huge_history = ["invalid"] * (MAX_HISTORY_PER_UNIT * 4) + [
        {"changed_at": "2026-05-01T12:00:00+00:00", "previous_remaining_days": 10}
    ]
    bounded = FilterMaintenanceStore(
        _make_store(),
        {"units": {"room": {"last_observed_days": 100, "history": huge_history}}},
    )
    assert bounded.history("room") == ()


def test_observe_days_debouncing_glitch_rejection_reset_trimming_and_closed_guard(
    monotonic_clock: MonotonicClock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    expected_now = _freeze_utcnow(monkeypatch)
    mock_store = _make_store()
    store = FilterMaintenanceStore(mock_store, None)
    events: list[str | None] = []
    store.add_listener(events.append)

    # Invalid and implausible glitch inputs ignored
    assert store.observe_days("room", None) is False
    assert store.observe_days("room", -1) is False
    assert store.observe_days("room", cast(int, True)) is False
    assert store.observe_days("room", MAX_PLAUSIBLE_FILTER_DAYS + 1) is False
    assert store.observe_days("room", 65535) is False
    mock_store.async_delay_save.assert_not_called()

    # First observation updates days and schedules save without notifying listeners
    assert store.observe_days("room", 180) is False
    assert store.unit_lifecycle("room").last_observed_days == 180
    assert mock_store.async_delay_save.call_count == 1
    assert mock_store.async_delay_save.call_args.args[1] == SAVE_DELAY_SECONDS
    assert events == []

    # 0xFFFF hardware glitch after valid reading must NOT trigger a false reset
    assert store.observe_days("room", 65535) is False
    assert store.unit_lifecycle("room").last_observed_days == 180
    assert store.history("room") == ()
    assert events == []

    # Unchanged observation does not schedule save
    monotonic_clock.now += SAVE_INTERVAL_SECONDS + 1.0
    assert store.observe_days("room", 180) is False
    assert mock_store.async_delay_save.call_count == 1

    # Countdown update schedules save within rate limit rules
    assert store.observe_days("room", 100) is False
    assert mock_store.async_delay_save.call_count == 2
    assert events == []

    # Reset jump requires two consecutive confirmed samples before recording history.
    assert store.observe_days("room", 365) is False
    assert store.history("room") == ()
    assert events == []
    assert store.observe_days("room", 365) is True
    assert events == ["room"]
    latest = store.last_change("room")
    assert latest == FilterChangeRecord(
        changed_at=expected_now,
        previous_remaining_days=100,
        new_remaining_days=365,
    )

    # Repeated confirmed resets trim history to MAX_HISTORY_PER_UNIT
    for index in range(MAX_HISTORY_PER_UNIT + 3):
        assert store.observe_days("room", 50) is False
        naive_ts = datetime(2026, 10, 1, 0, index)
        assert store.observe_days("room", 365, now=naive_ts) is False
        assert store.observe_days("room", 365, now=naive_ts) is True
    assert len(store.history("room")) == MAX_HISTORY_PER_UNIT
    assert store.history("room")[0].changed_at == (
        datetime(2026, 10, 1, 0, MAX_HISTORY_PER_UNIT + 2, tzinfo=UTC).isoformat()
    )

    # Closed store ignores further observations and _schedule_save
    mock_store.async_delay_save.reset_mock()
    store.close()
    assert store.observe_days("room", 10) is False
    store._schedule_save()
    mock_store.async_delay_save.assert_not_called()


def test_delayed_save_rate_limiting_and_coalescing(monotonic_clock: MonotonicClock) -> None:
    mock_store = _make_store()
    store = FilterMaintenanceStore(mock_store, None)

    store.observe_days("room", 180)
    assert mock_store.async_delay_save.call_count == 1
    data_fn, delay = mock_store.async_delay_save.call_args.args
    assert delay == SAVE_DELAY_SECONDS

    # Subsequent changes while pending coalesce
    monotonic_clock.now += SAVE_INTERVAL_SECONDS - 1.0
    store.observe_days("room", 179)
    assert mock_store.async_delay_save.call_count == 1

    # Simulate Store firing its save callback
    saved = data_fn()
    assert saved["units"]["room"]["last_observed_days"] == 179

    # Next update within interval schedules remaining interval
    monotonic_clock.now = 115.0
    store.observe_days("room", 178)
    assert mock_store.async_delay_save.call_count == 2
    _, second_delay = mock_store.async_delay_save.call_args.args
    assert second_delay == SAVE_INTERVAL_SECONDS - 15.0


async def test_flush_short_circuits_when_clean_and_preserves_dirty_on_error(
    monotonic_clock: MonotonicClock,
) -> None:
    mock_store = _make_store()
    store = FilterMaintenanceStore(mock_store, None)

    # Clean store never writes to disk on flush (protects history during failed setup retries).
    await store.async_flush()
    mock_store.async_save.assert_not_called()

    # Mutate -> flush writes once; subsequent flush without changes is a no-op.
    store.observe_days("room", 150)
    await store.async_flush()
    assert mock_store.async_save.await_count == 1
    await store.async_flush()
    assert mock_store.async_save.await_count == 1

    # Failed flush keeps dirty flag set so a later flush retries.
    store.observe_days("room", 149)
    mock_store.async_save.side_effect = RuntimeError("disk full")
    with pytest.raises(RuntimeError, match="disk full"):
        await store.async_flush()
    mock_store.async_save.side_effect = None
    await store.async_flush()
    assert mock_store.async_save.await_count == 3


async def test_flush_preserves_concurrent_schedule_save_timestamp(
    monotonic_clock: MonotonicClock,
) -> None:
    mock_store = _make_store()
    store = FilterMaintenanceStore(mock_store, None)

    async def _async_save(_data: dict[str, object]) -> None:
        monotonic_clock.now = 105.0
        store.observe_days("room", 150)

    mock_store.async_save.side_effect = _async_save
    store.observe_days("room", 151)
    mock_store.async_delay_save.reset_mock()

    await store.async_flush()
    assert mock_store.async_delay_save.call_count == 1
    assert mock_store.async_delay_save.call_args.args[1] == SAVE_INTERVAL_SECONDS - 5.0

    monotonic_clock.now = 165.0
    store.observe_days("room", 149)
    assert mock_store.async_delay_save.call_count == 1

    monotonic_clock.now = 210.0
    store.observe_days("room", 148)
    assert mock_store.async_delay_save.call_count == 2
    assert mock_store.async_delay_save.call_args.args[1] == SAVE_DELAY_SECONDS


async def test_acknowledge_check_active_days_validation_noop_and_closed_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    expected_now = _freeze_utcnow(monkeypatch)
    mock_store = _make_store()
    store = FilterMaintenanceStore(mock_store, None)
    notified: list[str | None] = []
    store.add_listener(notified.append)

    ack = await store.async_acknowledge_check("bath", current_days=-3)
    assert ack == expected_now
    unit = store.unit_lifecycle("bath")
    assert unit.check_acknowledged_at == expected_now
    assert unit.check_acknowledged_days is None
    assert notified == ["bath"]
    mock_store.async_save.assert_awaited_once()

    # Providing concrete days when previously None updates state; flush error still notifies.
    mock_store.async_save.side_effect = RuntimeError("disk full")
    with pytest.raises(RuntimeError, match="disk full"):
        await store.async_acknowledge_check("bath", current_days=150)
    assert notified == ["bath", "bath"]
    assert store.unit_lifecycle("bath").check_acknowledged_days == 150

    # Active check_acknowledged_days validation against current_days & threshold_days.
    assert store.is_check_acknowledged("bath", threshold_days=182, current_days=150) is True
    assert store.is_check_acknowledged("bath", threshold_days=182, current_days=140) is True
    assert store.is_check_acknowledged("bath", threshold_days=182, current_days=160) is False
    assert store.is_check_acknowledged("bath", threshold_days=120, current_days=110) is False

    # Redundant re-acknowledgement (same or lower current_days under valid threshold) is a no-op.
    mock_store.async_save.reset_mock()
    mock_store.async_save.side_effect = None
    later = datetime(2026, 9, 20, 10, 0, tzinfo=UTC)
    assert (
        await store.async_acknowledge_check("bath", current_days=140, threshold_days=182, now=later)
        == expected_now
    )
    mock_store.async_save.assert_not_called()

    # Lowering threshold below ack_days invalidates previous ack, so re-acking updates & flushes.
    assert (
        await store.async_acknowledge_check("bath", current_days=110, threshold_days=120, now=later)
        == later.isoformat()
    )
    assert store.unit_lifecycle("bath").check_acknowledged_days == 110
    mock_store.async_save.assert_awaited_once()

    # Small upward countdown increase (< 30 days) clears acknowledgement and notifies listeners.
    notified.clear()
    assert store.observe_days("bath", 125) is False
    assert store.unit_lifecycle("bath").check_acknowledged_at is None
    assert store.unit_lifecycle("bath").check_acknowledged_days is None
    assert notified == ["bath"]

    # Closed store raises HomeAssistantError without saving or notifying.
    mock_store.async_save.reset_mock()
    store.close()
    with pytest.raises(HomeAssistantError, match="closed"):
        await store.async_acknowledge_check("bath", current_days=80)
    mock_store.async_save.assert_not_called()


async def test_listener_removal_closed_and_error_isolation(
    caplog: pytest.LogCaptureFixture,
) -> None:
    store = FilterMaintenanceStore(_make_store(), None)
    received: list[str | None] = []

    def _boom(_room_key: str | None) -> None:
        raise ValueError("listener failure")

    remove_boom = store.add_listener(_boom)
    remove_ok = store.add_listener(received.append)

    with caplog.at_level(logging.ERROR):
        await store.async_acknowledge_check("bedroom", current_days=100)

    assert received == ["bedroom"]
    assert "Failed to notify filter maintenance listener" in caplog.text

    remove_boom()
    remove_boom()
    remove_ok()
    await store.async_acknowledge_check("bedroom", current_days=110)
    assert received == ["bedroom"]

    store.close()
    remove_closed = store.add_listener(received.append)
    remove_closed()


async def test_diagnostics_filtering_pruning_and_detachment() -> None:
    store = FilterMaintenanceStore(_make_store(), None)
    store.observe_days("empty_history_room", 200)
    store.observe_days("living_room", 100)
    store.observe_days("living_room", 365, now=datetime(2026, 8, 1, 12, 0, tzinfo=UTC))
    store.observe_days("living_room", 365, now=datetime(2026, 8, 1, 12, 0, tzinfo=UTC))
    ack_iso = await store.async_acknowledge_check(
        "living_room",
        current_days=180,
        now=datetime(2026, 8, 2, 12, 0, tzinfo=UTC),
    )

    snapshot = store.diagnostics()
    assert snapshot == {
        "empty_history_room": {
            "last_observed_days": 200,
            "check_acknowledged_at": None,
            "history_count": 0,
            "last_changed_at": None,
        },
        "living_room": {
            "last_observed_days": 365,
            "check_acknowledged_at": ack_iso,
            "history_count": 1,
            "last_changed_at": "2026-08-01T12:00:00+00:00",
        },
    }

    # Filtering by valid_room_keys excludes orphaned rooms.
    filtered = store.diagnostics(valid_room_keys=("living_room",))
    assert set(filtered) == {"living_room"}

    serialized = json.dumps(snapshot)
    assert "last_change_source" not in serialized
    assert "last_change_article_number" not in serialized
    assert "note" not in serialized

    # Mutating returned snapshot does not affect internal state.
    living = snapshot["living_room"]
    assert isinstance(living, dict)
    living["history_count"] = 999
    snapshot["injected"] = {}
    assert "injected" not in store.diagnostics()
    living_after = store.diagnostics()["living_room"]
    assert isinstance(living_after, dict)
    assert living_after["history_count"] == 1

    # Pruning unknown rooms removes orphaned keys cleanly.
    assert store.prune_unknown_rooms(("living_room",)) is True
    assert store.prune_unknown_rooms(("living_room",)) is False
    assert set(store.diagnostics()) == {"living_room"}
    store.close()
    assert store.prune_unknown_rooms(()) is False


async def test_coordinator_acknowledge_filter_check_error_and_offline_paths(
    hass: HomeAssistant,
) -> None:
    from ._coordinator_test_helpers import build_coordinator

    coordinator, _ = build_coordinator(hass)
    try:
        # Unknown room raises ServiceValidationError.
        with pytest.raises(ServiceValidationError) as invalid_err:
            await coordinator.async_acknowledge_filter_check("unknown_room")
        assert invalid_err.value.translation_domain == DOMAIN
        assert invalid_err.value.translation_key == "invalid_unit_device"

        # Missing store raises HomeAssistantError.
        coordinator.filter_maintenance = None
        with pytest.raises(HomeAssistantError, match="unavailable"):
            await coordinator.async_acknowledge_filter_check("unit_1")

        # Offline / unavailable filter group still acknowledges cleanly with current_days=None.
        store = await FilterMaintenanceStore.async_create(hass, coordinator.entry_id)
        coordinator.filter_maintenance = store
        coordinator.last_update_success = False
        ack_at = await coordinator.async_acknowledge_filter_check("unit_1")
        assert ack_at
        assert store.unit_lifecycle("unit_1").check_acknowledged_days is None
    finally:
        await coordinator.async_shutdown()


async def test_two_sample_confirmation_blocks_single_sample_zero_and_spike_glitches() -> None:
    """Single-sample 0->240 or upward glitches must never log fake filter replacements."""
    store = FilterMaintenanceStore(_make_store(), None)
    events: list[str | None] = []
    store.add_listener(events.append)

    # Cold-boot cache glitch: 0 -> 240 -> 240 must NOT log a replacement.
    assert store.observe_days("cold_boot", 0) is False
    assert store.unit_lifecycle("cold_boot").last_observed_days is None
    assert store.observe_days("cold_boot", 240) is False
    assert store.observe_days("cold_boot", 240) is False
    assert store.unit_lifecycle("cold_boot").last_observed_days == 240
    assert store.history("cold_boot") == ()

    # Mid-lifecycle transient zero glitch: 240 -> 0 -> 240 -> 240 must NOT log a replacement.
    assert store.observe_days("mid_zero", 240) is False
    assert store.observe_days("mid_zero", 0) is False
    assert store.unit_lifecycle("mid_zero").last_observed_days == 240
    assert store.observe_days("mid_zero", 240) is False
    assert store.observe_days("mid_zero", 240) is False
    assert store.history("mid_zero") == ()

    # Single-sample upward spike glitch: 120 -> 365 -> 120 keeps ack and logs no history.
    assert store.observe_days("spike", 120) is False
    await store.async_acknowledge_check("spike", current_days=120)
    assert store.observe_days("spike", 365) is False
    assert store.unit_lifecycle("spike").last_observed_days == 120
    assert store.is_check_acknowledged("spike", threshold_days=182, current_days=120) is True
    assert store.observe_days("spike", 120) is False
    assert store.history("spike") == ()
    assert store.is_check_acknowledged("spike", threshold_days=182, current_days=120) is True

    # Wild inconsistent jump (120 -> 365 -> 210) does not confirm 365; requires consistent pair.
    assert store.observe_days("noisy", 120) is False
    assert store.observe_days("noisy", 365) is False
    assert store.observe_days("noisy", 210) is False
    assert store.history("noisy") == ()
    assert store.observe_days("noisy", 210) is True
    latest_noisy = store.last_change("noisy")
    assert latest_noisy is not None
    assert latest_noisy.new_remaining_days == 210

    # Midnight crossover during real reset (120 -> 365 -> 364) confirms cleanly.
    assert store.observe_days("midnight", 120) is False
    assert store.observe_days("midnight", 365) is False
    assert store.observe_days("midnight", 364) is True
    latest_midnight = store.last_change("midnight")
    assert latest_midnight is not None
    assert latest_midnight.previous_remaining_days == 120
    assert latest_midnight.new_remaining_days == 364

    # Natural 1 -> 0 countdown and confirmed 0 -> 0 allow subsequent confirmed reset.
    assert store.observe_days("natural_zero", 1) is False
    assert store.observe_days("natural_zero", 0) is False
    assert store.unit_lifecycle("natural_zero").last_observed_days == 0
    assert store.observe_days("natural_zero", 365) is False
    assert store.observe_days("natural_zero", 365) is True

    assert store.observe_days("due_zero", 0) is False
    assert store.observe_days("due_zero", 0) is False
    assert store.unit_lifecycle("due_zero").last_observed_days == 0
    assert store.observe_days("due_zero", 365) is False
    assert store.observe_days("due_zero", 365) is True

    # Explicit filter_change_due plausibility check on 0-day readings.
    assert store.observe_days("flag_check", 150) is False
    assert store.observe_days("flag_check", 0, filter_change_due=False) is False
    assert store.observe_days("flag_check", 0, filter_change_due=False) is False
    assert store.unit_lifecycle("flag_check").last_observed_days == 150
    assert store.observe_days("flag_check", 0, filter_change_due=True) is False
    assert store.unit_lifecycle("flag_check").last_observed_days == 0

    # Pending glitch trackers are pruned with unknown rooms.
    assert store.observe_days("orphan", 100) is False
    assert store.observe_days("orphan", 365) is False
    assert store.observe_days("orphan_zero", 0) is False
    assert store.prune_unknown_rooms(("cold_boot",)) is True
    assert "orphan" not in store._pending_reset_days
    assert "orphan_zero" not in store._pending_zero_rooms


async def test_offline_acknowledge_falls_back_to_last_observed_days() -> None:
    """Offline ack after a prior observation retains last_observed_days for invalidation."""
    store = FilterMaintenanceStore(_make_store(), None)
    store.observe_days("living", 160)
    await store.async_acknowledge_check("living", current_days=None, threshold_days=182)
    assert store.unit_lifecycle("living").check_acknowledged_days == 160
    assert store.is_check_acknowledged("living", threshold_days=182, current_days=150) is True
    assert store.is_check_acknowledged("living", threshold_days=90, current_days=85) is False
