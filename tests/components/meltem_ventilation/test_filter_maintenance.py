"""Tests for filter lifecycle tracking, reminders, hints, and maintenance history."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta, timezone
from typing import cast
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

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
    MAX_ARTICLE_NUMBER_LENGTH,
    MAX_FILTER_CHECK_DAYS,
    MAX_HISTORY_PER_UNIT,
    MAX_NOTE_LENGTH,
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
    sanitize_article_number,
    sanitize_note,
)

_FIXED_UTC_NOW = datetime(2026, 9, 15, 10, 30, tzinfo=UTC)
_CET_PLUS_2 = timezone(timedelta(hours=2))


class _MonotonicClock:
    def __init__(self, now: float = 100.0) -> None:
        self.now = now

    def monotonic(self) -> float:
        return self.now


@pytest.fixture
def monotonic_clock(monkeypatch: pytest.MonkeyPatch) -> _MonotonicClock:
    clock = _MonotonicClock()
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.filter_maintenance.time",
        clock,
    )
    return clock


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

    for month in range(1, 13):
        now = datetime(2026, month, 15, 12, 0, tzinfo=UTC)
        active = is_heating_season_hint_active(
            days_until_filter_change=60,
            filter_change_due=False,
            config=enabled,
            now=now,
        )
        assert active is (month in HEATING_SEASON_HINT_MONTHS)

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
    # Within max remaining days (185) from Oct 15 lands in April -> False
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


def test_sanitize_article_number_and_note() -> None:
    assert sanitize_article_number(None) is None
    assert sanitize_article_number("") is None
    assert sanitize_article_number("    ") is None
    assert sanitize_article_number("  F7-12345  ") == "F7-12345"
    assert sanitize_article_number(" " + "A" * MAX_ARTICLE_NUMBER_LENGTH + " ") == (
        "A" * MAX_ARTICLE_NUMBER_LENGTH
    )

    assert sanitize_note(None) is None
    assert sanitize_note("") is None
    assert sanitize_note("   ") is None
    assert sanitize_note("  Changed both filters  ") == "Changed both filters"
    assert sanitize_note(" " + "N" * MAX_NOTE_LENGTH + " ") == "N" * MAX_NOTE_LENGTH

    with pytest.raises(ValueError, match="article_number"):
        sanitize_article_number("A" * (MAX_ARTICLE_NUMBER_LENGTH + 1))

    with pytest.raises(ValueError, match="note"):
        sanitize_note("N" * (MAX_NOTE_LENGTH + 1))

    for bad in (
        "abc\x00def",
        "abc\ndef",
        "abc\rdef",
        "abc\tdef",
        "abc\x1fdef",
        "abc\x7fdef",
        "ok\n",
    ):
        with pytest.raises(ValueError, match="control characters"):
            sanitize_article_number(bad)
        with pytest.raises(ValueError, match="control characters"):
            sanitize_note(bad)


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
    assert store.is_check_acknowledged("living_room") is True

    reset_time = datetime(2026, 9, 1, 9, 15, tzinfo=_CET_PLUS_2)
    assert store.observe_days("living_room", 365, now=reset_time) is True
    assert store.is_check_acknowledged("living_room") is False

    annotated = await store.async_log_filter_change(
        "living_room",
        article_number="  M-WRG-F7  ",
        note="  Replaced after summer  ",
        annotate_latest=True,
    )
    assert annotated == FilterChangeRecord(
        changed_at="2026-09-01T07:15:00+00:00",
        source="auto_detected",
        previous_remaining_days=120,
        new_remaining_days=365,
        article_number="M-WRG-F7",
        note="Replaced after summer",
    )

    restored = await FilterMaintenanceStore.async_create(hass, "entry_roundtrip")
    assert restored.unit_lifecycle("living_room") == store.unit_lifecycle("living_room")
    assert restored.last_change("living_room") == annotated
    assert restored.last_change_datetime("living_room") == datetime(2026, 9, 1, 7, 15, tzinfo=UTC)
    assert restored.history("living_room") == (annotated,)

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


def test_defensive_loading_discards_malformed_entries_and_enforces_limits() -> None:
    assert FilterMaintenanceStore(_make_store(), {"units": "not-a-mapping"}).diagnostics() == {}

    many_records = [
        {
            "changed_at": f"2026-01-{day:02d}T12:00:00+02:00",
            "source": "manual" if day % 2 else "auto_detected",
            "previous_remaining_days": day,
            "new_remaining_days": 365,
            "article_number": f"ART-{day}",
            "note": f"Note {day}",
        }
        for day in range(1, MAX_HISTORY_PER_UNIT + 6)
    ]

    store = FilterMaintenanceStore(
        _make_store(),
        {
            "units": {
                123: {"last_observed_days": 100},
                "": {"last_observed_days": 100},
                "not_a_mapping": "bad",
                "all_invalid": {
                    "last_observed_days": -5,
                    "check_acknowledged_at": "2026-01-01T00:00:00",  # naive -> rejected
                    "check_acknowledged_days": 100,
                    "history": "not-a-list",
                },
                "overflow_ack": {
                    "last_observed_days": True,
                    "check_acknowledged_at": "0001-01-01T00:00:00+02:00",
                    "check_acknowledged_days": 50,
                    "history": [
                        "not-a-mapping",
                        {"changed_at": "bad-ts", "source": "manual"},
                        {"changed_at": "2026-02-01T10:00:00Z", "source": "unknown"},
                        {
                            "changed_at": "2026-02-01T10:00:00Z",
                            "source": "manual",
                            "previous_remaining_days": -1,
                            "new_remaining_days": True,
                            "article_number": 999,
                            "note": "bad\x00note",
                        },
                        {
                            "changed_at": "2026-02-02T10:00:00+02:00",
                            "source": "auto_detected",
                            "previous_remaining_days": 12,
                            "new_remaining_days": 360,
                            "article_number": "A" * (MAX_ARTICLE_NUMBER_LENGTH + 5),
                            "note": "N" * (MAX_NOTE_LENGTH + 5),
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
            source="manual",
            previous_remaining_days=None,
            new_remaining_days=None,
            article_number=None,
            note=None,
        ),
        FilterChangeRecord(
            changed_at="2026-02-02T08:00:00+00:00",
            source="auto_detected",
            previous_remaining_days=12,
            new_remaining_days=360,
            article_number=None,
            note=None,
        ),
    )

    trimmed_unit = store.unit_lifecycle("trimmed")
    assert trimmed_unit.last_observed_days == 250
    assert trimmed_unit.check_acknowledged_at == "2026-03-01T10:00:00+00:00"
    assert trimmed_unit.check_acknowledged_days == 250
    assert len(trimmed_unit.history) == MAX_HISTORY_PER_UNIT
    assert trimmed_unit.history[0].changed_at == "2026-01-01T10:00:00+00:00"
    assert trimmed_unit.history[-1].article_number == f"ART-{MAX_HISTORY_PER_UNIT}"


def test_observe_days_debouncing_reset_trimming_and_closed_guard(
    monotonic_clock: _MonotonicClock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    expected_now = _freeze_utcnow(monkeypatch)
    mock_store = _make_store()
    store = FilterMaintenanceStore(mock_store, None)
    events: list[str | None] = []
    store.add_listener(events.append)

    # Invalid inputs ignored
    assert store.observe_days("room", None) is False
    assert store.observe_days("room", -1) is False
    assert store.observe_days("room", cast(int, True)) is False
    mock_store.async_delay_save.assert_not_called()

    # First observation updates days and schedules save without notifying listeners
    assert store.observe_days("room", 180) is False
    assert store.unit_lifecycle("room").last_observed_days == 180
    assert mock_store.async_delay_save.call_count == 1
    assert mock_store.async_delay_save.call_args.args[1] == SAVE_DELAY_SECONDS
    assert events == []

    # Unchanged observation does not schedule save
    monotonic_clock.now += SAVE_INTERVAL_SECONDS + 1.0
    assert store.observe_days("room", 180) is False
    assert mock_store.async_delay_save.call_count == 1

    # Countdown update schedules save within rate limit rules
    assert store.observe_days("room", 100) is False
    assert mock_store.async_delay_save.call_count == 2
    assert events == []

    # Reset jump records history, clears acknowledgement, notifies listener
    assert store.observe_days("room", 365) is True
    assert events == ["room"]
    latest = store.last_change("room")
    assert latest == FilterChangeRecord(
        changed_at=expected_now,
        source="auto_detected",
        previous_remaining_days=100,
        new_remaining_days=365,
    )

    # Repeated resets trim history to MAX_HISTORY_PER_UNIT
    for index in range(MAX_HISTORY_PER_UNIT + 3):
        assert store.observe_days("room", 50) is False
        naive_ts = datetime(2026, 10, 1, 0, index)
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


def test_delayed_save_rate_limiting_and_coalescing(monotonic_clock: _MonotonicClock) -> None:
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


async def test_flush_preserves_concurrent_schedule_save_timestamp(
    monotonic_clock: _MonotonicClock,
) -> None:
    mock_store = _make_store()
    store = FilterMaintenanceStore(mock_store, None)

    async def _async_save(_data: dict[str, object]) -> None:
        monotonic_clock.now = 105.0
        store.observe_days("room", 150)

    mock_store.async_save.side_effect = _async_save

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


async def test_acknowledge_check_and_closed_and_flush_failure(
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

    # Flush error still notifies listeners
    mock_store.async_save.side_effect = RuntimeError("disk full")
    with pytest.raises(RuntimeError, match="disk full"):
        await store.async_acknowledge_check("bath", current_days=90)
    assert notified == ["bath", "bath"]
    assert store.unit_lifecycle("bath").check_acknowledged_days == 90

    # Closed store returns "" without saving or notifying
    mock_store.async_save.reset_mock()
    mock_store.async_save.side_effect = None
    store.close()
    assert await store.async_acknowledge_check("bath", current_days=80) == ""
    mock_store.async_save.assert_not_called()


async def test_log_filter_change_manual_annotate_validation_and_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    expected_now = _freeze_utcnow(monkeypatch)
    mock_store = _make_store()
    store = FilterMaintenanceStore(mock_store, None)
    notified: list[str | None] = []
    store.add_listener(notified.append)

    # Validation errors happen before mutating or saving
    with pytest.raises(ValueError, match="article_number"):
        await store.async_log_filter_change("office", article_number="BAD\nART")
    with pytest.raises(ValueError, match="note"):
        await store.async_log_filter_change("office", note="X" * (MAX_NOTE_LENGTH + 1))
    assert store.history("office") == ()
    mock_store.async_save.assert_not_called()

    # Acknowledge check first to prove manual change clears acknowledgement
    await store.async_acknowledge_check("office", current_days=120)
    assert store.is_check_acknowledged("office") is True

    # annotate_latest=True when history is empty falls back to creating a manual record
    first = await store.async_log_filter_change(
        "office",
        article_number=" F7-01 ",
        note=" Initial replacement ",
        annotate_latest=True,
        current_days=120,
    )
    assert first == FilterChangeRecord(
        changed_at=expected_now,
        source="manual",
        previous_remaining_days=120,
        new_remaining_days=None,
        article_number="F7-01",
        note="Initial replacement",
    )
    assert store.is_check_acknowledged("office") is False

    # Naive changed_at is treated as UTC; aware non-UTC is converted to UTC
    second = await store.async_log_filter_change(
        "office",
        changed_at=datetime(2026, 10, 5, 14, 0),
        current_days=-10,
    )
    assert second.changed_at == "2026-10-05T14:00:00+00:00"
    assert second.previous_remaining_days is None

    third = await store.async_log_filter_change(
        "office",
        changed_at=datetime(2026, 11, 5, 14, 0, tzinfo=_CET_PLUS_2),
        now=datetime(2026, 11, 6, 0, 0, tzinfo=UTC),
        article_number="G4-99",
        note="Winter set",
    )
    assert third.changed_at == "2026-11-05T12:00:00+00:00"
    assert len(store.history("office")) == 3

    # Annotating latest keeps changed_at, source, remaining days, and acknowledgement
    await store.async_acknowledge_check("office", current_days=180)
    updated = await store.async_log_filter_change(
        "office",
        article_number="  ",
        note="Updated note",
        annotate_latest=True,
    )
    assert updated == FilterChangeRecord(
        changed_at="2026-11-05T12:00:00+00:00",
        source="manual",
        previous_remaining_days=None,
        new_remaining_days=None,
        article_number=None,
        note="Updated note",
    )
    assert store.is_check_acknowledged("office") is True
    assert len(store.history("office")) == 3

    # Using fallback `now` when `changed_at` is None
    fallback_dt = datetime(2026, 12, 1, 9, 0, tzinfo=_CET_PLUS_2)
    fourth = await store.async_log_filter_change("office", now=fallback_dt)
    assert fourth.changed_at == "2026-12-01T07:00:00+00:00"

    # Trim to MAX_HISTORY_PER_UNIT on manual logs
    for idx in range(MAX_HISTORY_PER_UNIT):
        await store.async_log_filter_change(
            "office",
            changed_at=datetime(2027, 1, idx + 1, 12, 0, tzinfo=UTC),
        )
    assert len(store.history("office")) == MAX_HISTORY_PER_UNIT

    # Flush failure still notifies listeners
    before_count = len(notified)
    mock_store.async_save.side_effect = RuntimeError("save error")
    with pytest.raises(RuntimeError, match="save error"):
        await store.async_log_filter_change("office")
    assert len(notified) == before_count + 1

    # Closed store raises RuntimeError without saving
    mock_store.async_save.reset_mock()
    mock_store.async_save.side_effect = None
    store.close()
    with pytest.raises(RuntimeError, match="closed"):
        await store.async_log_filter_change("office", article_number="F7")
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
    await store.async_acknowledge_check("bedroom", current_days=99)
    assert received == ["bedroom"]

    store.close()
    remove_closed = store.add_listener(received.append)
    remove_closed()


async def test_diagnostics_excludes_notes_and_is_detached() -> None:
    store = FilterMaintenanceStore(_make_store(), None)
    store.observe_days("empty_history_room", 200)
    store.observe_days("living_room", 100)
    await store.async_log_filter_change(
        "living_room",
        changed_at=datetime(2026, 8, 1, 12, 0, tzinfo=UTC),
        article_number="M-WRG-F7-SET",
        note="Private supplier invoice #998877 from John Doe",
        current_days=100,
    )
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
            "last_change_source": None,
            "last_change_article_number": None,
        },
        "living_room": {
            "last_observed_days": 100,
            "check_acknowledged_at": ack_iso,
            "history_count": 1,
            "last_changed_at": "2026-08-01T12:00:00+00:00",
            "last_change_source": "manual",
            "last_change_article_number": "M-WRG-F7-SET",
        },
    }

    serialized = json.dumps(snapshot)
    assert "Private supplier" not in serialized
    assert "John Doe" not in serialized
    assert "note" not in serialized

    # Mutating returned snapshot does not affect internal state
    living = snapshot["living_room"]
    assert isinstance(living, dict)
    living["history_count"] = 999
    snapshot["injected"] = {}
    assert "injected" not in store.diagnostics()
    living_after = store.diagnostics()["living_room"]
    assert isinstance(living_after, dict)
    assert living_after["history_count"] == 1
