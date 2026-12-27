"""Tests for persistent cumulative diagnostics."""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime
from typing import cast
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from modbus_connection import ModbusUnit

from custom_components.meltem_ventilation.cumulative_diagnostics import (
    SAVE_DELAY_SECONDS,
    SAVE_INTERVAL_SECONDS,
    STORAGE_KEY_PREFIX,
    STORAGE_VERSION,
    CumulativeDiagnostics,
)
from custom_components.meltem_ventilation.device.transport import RequestOutcome, TransportPolicy

_FIXED_UTC_NOW = datetime(2026, 12, 1, 8, 30, tzinfo=UTC)


class _MonotonicClock:
    def __init__(self, now: float = 100.0) -> None:
        self.now = now

    def monotonic(self) -> float:
        return self.now


@pytest.fixture
def monotonic_clock(monkeypatch: pytest.MonkeyPatch) -> _MonotonicClock:
    clock = _MonotonicClock()
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.cumulative_diagnostics.time",
        clock,
    )
    return clock


def _make_store() -> MagicMock:
    return MagicMock(spec=Store)


def _entry_store(hass: HomeAssistant, entry_id: str) -> Store[dict[str, object]]:
    return Store(hass, STORAGE_VERSION, f"{STORAGE_KEY_PREFIX}_{entry_id}")


def _freeze_utcnow(monkeypatch: pytest.MonkeyPatch, moment: datetime = _FIXED_UTC_NOW) -> str:
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.cumulative_diagnostics.dt_util.utcnow",
        lambda: moment,
    )
    return moment.isoformat()


async def test_counters_are_restored_after_recreation(hass: HomeAssistant) -> None:
    diagnostics = await CumulativeDiagnostics.async_create(hass, "entry")
    period_started_at = diagnostics.period_started_at
    diagnostics.record_request("success")
    diagnostics.record_request("no_answer")
    diagnostics.record_request("modbus_exception")
    diagnostics.record_link_recycle()
    diagnostics.record_read_failure("room", "flow")
    diagnostics.record_read_failure("room", "flow")
    diagnostics.record_write_issue("room", "airflow_levels", "mismatch")
    await diagnostics.async_flush()

    restored = await CumulativeDiagnostics.async_create(hass, "entry")

    assert restored.period_started_at == period_started_at
    assert restored.request_attempts == 3
    assert restored.request_failures == 2
    assert restored.successful_attempts == 1
    assert restored.link_recycles == 1
    assert restored.failed_read_groups == 2
    assert restored.write_issues == 1
    assert restored.diagnostics() == {
        "period_started_at": period_started_at,
        "transport": {
            "request_attempts": 3,
            "request_failures": 2,
            "request_failures_by_category": {
                "no_answer": 1,
                "modbus_exception": 1,
                "other": 0,
            },
            "successful_attempts": 1,
            "link_recycles": 1,
        },
        "read_failures": {"room": {"flow": 2}},
        "write_issues": {"room": {"readback_mismatch": {"airflow_levels": 1}}},
    }


async def test_invalid_counter_fields_default_to_zero(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _entry_store(hass, "invalid").async_save(
        {
            "period_started_at": "not-a-timestamp",
            "transport": {
                "request_attempts": "many",
                "request_failures": {"no_answer": -1, "modbus_exception": 1.5, "other": True},
                "link_recycles": 2,
            },
            "read_failures": {"room": {"flow": "bad"}},
            "write_issues": "bad",
        }
    )
    expected_period = _freeze_utcnow(monkeypatch)

    diagnostics = await CumulativeDiagnostics.async_create(hass, "invalid")

    assert diagnostics.period_started_at == expected_period
    assert diagnostics.request_attempts == 0
    assert diagnostics.request_failures == 0
    assert diagnostics.successful_attempts == 0
    assert diagnostics.link_recycles == 2
    assert diagnostics.failed_read_groups == 0
    assert diagnostics.write_issues == 0
    assert diagnostics.diagnostics()["read_failures"] == {}
    assert diagnostics.diagnostics()["write_issues"] == {}


def test_snapshot_has_nested_breakdowns() -> None:
    diagnostics = CumulativeDiagnostics(_make_store(), None)
    diagnostics.record_request("modbus_exception")
    diagnostics.record_read_failure("room", "temperature")
    diagnostics.record_write_issue("room", "operation_mode", "unconfirmed")

    snapshot = diagnostics.diagnostics()

    transport = snapshot.get("transport")
    assert isinstance(transport, dict)
    assert transport["request_failures_by_category"] == {
        "no_answer": 0,
        "modbus_exception": 1,
        "other": 0,
    }
    assert snapshot["read_failures"] == {"room": {"temperature": 1}}
    assert snapshot["write_issues"] == {"room": {"unconfirmed": {"operation_mode": 1}}}


def test_save_requests_are_rate_limited(monotonic_clock: _MonotonicClock) -> None:
    store = _make_store()
    diagnostics = CumulativeDiagnostics(store, None)

    diagnostics.record_request("success")
    diagnostics.record_request("no_answer")
    assert store.async_delay_save.call_count == 1
    assert store.async_delay_save.call_args.args[1] == SAVE_DELAY_SECONDS

    monotonic_clock.now += SAVE_INTERVAL_SECONDS - 1.0
    diagnostics.record_request("success")
    assert store.async_delay_save.call_count == 1

    monotonic_clock.now += 1.0
    diagnostics.record_request("success")
    assert store.async_delay_save.call_count == 2
    assert store.async_delay_save.call_args.args[1] == SAVE_DELAY_SECONDS


def test_save_after_initial_delay_schedules_remaining_interval(
    monotonic_clock: _MonotonicClock,
) -> None:
    store = _make_store()
    diagnostics = CumulativeDiagnostics(store, None)

    diagnostics.record_request("success")
    assert store.async_delay_save.call_count == 1
    data_fn, delay = store.async_delay_save.call_args.args
    assert delay == SAVE_DELAY_SECONDS

    # Simulate Store firing its initial delay timer at t=110.0.
    monotonic_clock.now = 110.0
    saved = data_fn()
    assert saved["transport"]["request_attempts"] == 1

    # A new event at t=115.0 (within the 60s window) must still schedule a delayed save.
    monotonic_clock.now = 115.0
    diagnostics.record_write_issue("room", "airflow_levels", "failed")
    assert store.async_delay_save.call_count == 2
    second_data_fn, second_delay = store.async_delay_save.call_args.args
    assert second_delay == SAVE_INTERVAL_SECONDS - 15.0

    # Subsequent events while that timer is pending coalesce without rescheduling it.
    monotonic_clock.now = 120.0
    diagnostics.record_request("success")
    assert store.async_delay_save.call_count == 2
    second_saved = second_data_fn()
    assert second_saved["transport"]["request_attempts"] == 2
    assert second_saved["write_issues"] == {"room": {"send_failure": {"airflow_levels": 1}}}


async def test_reset_clears_persisted_counters_and_notifies_listeners(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    initial_period = "2026-01-01T00:00:00+00:00"
    await _entry_store(hass, "reset_entry").async_save({"period_started_at": initial_period})

    diagnostics = await CumulativeDiagnostics.async_create(hass, "reset_entry")
    assert diagnostics.period_started_at == initial_period
    diagnostics.record_request("no_answer")
    diagnostics.record_link_recycle()
    diagnostics.record_read_failure("room", "flow")
    diagnostics.record_write_issue("room", "airflow_levels", "failed")
    # Persist non-zero counters first so reloading after reset proves storage was overwritten.
    await diagnostics.async_flush()
    pre_reset = await CumulativeDiagnostics.async_create(hass, "reset_entry")
    assert pre_reset.request_attempts == 1
    assert pre_reset.request_failures == 1
    assert pre_reset.link_recycles == 1
    assert pre_reset.failed_read_groups == 1
    assert pre_reset.write_issues == 1

    notified = 0

    def _listener() -> None:
        nonlocal notified
        notified += 1

    remove = diagnostics.add_reset_listener(_listener)
    expected_period = _freeze_utcnow(monkeypatch)
    await diagnostics.async_reset()

    assert notified == 1
    assert diagnostics.period_started_at == expected_period
    assert diagnostics.request_attempts == 0
    assert diagnostics.request_failures == 0
    assert diagnostics.link_recycles == 0
    assert diagnostics.failed_read_groups == 0
    assert diagnostics.write_issues == 0

    restored = await CumulativeDiagnostics.async_create(hass, "reset_entry")
    assert restored.diagnostics() == diagnostics.diagnostics()

    remove()
    remove()
    await diagnostics.async_reset()
    assert notified == 1


@pytest.mark.parametrize("raw_attempts", ["bad", 2])
async def test_request_attempts_clamped_to_loaded_failures(
    hass: HomeAssistant,
    raw_attempts: object,
) -> None:
    entry_id = f"inconsistent_{raw_attempts}"
    await _entry_store(hass, entry_id).async_save(
        {
            "period_started_at": "2026-11-02T12:00:00+00:00",
            "transport": {
                "request_attempts": raw_attempts,
                "request_failures": {"no_answer": 3, "other": 2},
                "link_recycles": 1,
            },
        }
    )

    diagnostics = await CumulativeDiagnostics.async_create(hass, entry_id)

    assert diagnostics.period_started_at == "2026-11-02T12:00:00+00:00"
    assert diagnostics.request_attempts == 5
    assert diagnostics.request_failures == 5
    assert diagnostics.successful_attempts == 0
    assert diagnostics.link_recycles == 1
    assert (
        diagnostics.sensor_attributes("gateway_modbus_attempts_total")["successful_attempts"] == 0
    )
    transport = diagnostics.diagnostics()["transport"]
    assert isinstance(transport, dict)
    assert transport["successful_attempts"] == 0


async def test_async_create_recovers_from_load_errors_and_non_mapping_data(
    hass: HomeAssistant,
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    expected_period = _freeze_utcnow(monkeypatch)

    with (
        caplog.at_level(logging.WARNING),
        patch.object(Store, "async_load", new=AsyncMock(return_value=["not-a-mapping"])),
    ):
        malformed = await CumulativeDiagnostics.async_create(hass, "malformed")
    assert malformed.period_started_at == expected_period
    assert malformed.request_attempts == 0
    assert malformed.request_failures == 0
    assert malformed.link_recycles == 0
    assert malformed.failed_read_groups == 0
    assert malformed.write_issues == 0
    assert "Ignoring malformed cumulative Meltem diagnostics" in caplog.text

    caplog.clear()
    with (
        caplog.at_level(logging.ERROR),
        patch.object(Store, "async_load", new=AsyncMock(side_effect=OSError("disk error"))),
    ):
        errored = await CumulativeDiagnostics.async_create(hass, "errored")
    assert errored.period_started_at == expected_period
    assert errored.request_attempts == 0
    assert errored.request_failures == 0
    assert errored.link_recycles == 0
    assert errored.failed_read_groups == 0
    assert errored.write_issues == 0
    assert "Could not load cumulative Meltem diagnostics" in caplog.text


async def test_async_remove_deletes_persisted_counters(hass: HomeAssistant) -> None:
    diagnostics = await CumulativeDiagnostics.async_create(hass, "removable")
    diagnostics.record_request("no_answer")
    await diagnostics.async_flush()
    store = _entry_store(hass, "removable")
    assert await store.async_load() is not None

    await CumulativeDiagnostics.async_remove(hass, "removable")

    assert await store.async_load() is None
    recreated = await CumulativeDiagnostics.async_create(hass, "removable")
    assert recreated.request_attempts == 0
    assert recreated.request_failures == 0


def test_sensor_values_attributes_and_ignored_write_statuses() -> None:
    store = _make_store()
    diagnostics = CumulativeDiagnostics(store, None)
    diagnostics.record_write_issue("room", "airflow_levels", "confirmed")
    store.async_delay_save.assert_not_called()

    diagnostics.record_request("success")
    diagnostics.record_request("no_answer")
    diagnostics.record_link_recycle()
    diagnostics.record_read_failure("room", "flow")
    diagnostics.record_write_issue("room", "airflow_levels", "failed")

    assert diagnostics.sensor_value("gateway_modbus_attempts_total") == 2
    assert diagnostics.sensor_value("gateway_modbus_failures_total") == 1
    assert diagnostics.sensor_value("gateway_link_recycles_total") == 1
    assert diagnostics.sensor_value("gateway_failed_read_groups_total") == 1
    assert diagnostics.sensor_value("gateway_write_issues_total") == 1
    expected_transport_attrs = {
        "period_started_at": diagnostics.period_started_at,
        "failures_by_category": {"no_answer": 1, "modbus_exception": 0, "other": 0},
        "successful_attempts": 1,
    }
    assert (
        diagnostics.sensor_attributes("gateway_modbus_attempts_total") == expected_transport_attrs
    )
    assert (
        diagnostics.sensor_attributes("gateway_modbus_failures_total") == expected_transport_attrs
    )
    assert diagnostics.sensor_attributes("gateway_link_recycles_total") == {
        "period_started_at": diagnostics.period_started_at,
    }
    assert diagnostics.sensor_attributes("gateway_failed_read_groups_total") == {
        "period_started_at": diagnostics.period_started_at,
        "by_room_and_group": {"room": {"flow": 1}},
    }
    assert diagnostics.sensor_attributes("gateway_write_issues_total") == {
        "period_started_at": diagnostics.period_started_at,
        "by_room_category_and_command": {"room": {"send_failure": {"airflow_levels": 1}}},
    }
    with pytest.raises(KeyError, match="unknown_sensor"):
        diagnostics.sensor_value("unknown_sensor")


async def test_closed_diagnostics_ignores_late_updates_reset_and_listeners() -> None:
    store = _make_store()
    diagnostics = CumulativeDiagnostics(store, None)
    period_started_at = diagnostics.period_started_at
    diagnostics.record_request("success")
    notified = 0

    def _listener() -> None:
        nonlocal notified
        notified += 1

    diagnostics.add_reset_listener(_listener)
    store.async_delay_save.reset_mock()
    diagnostics.close()

    remove_late = diagnostics.add_reset_listener(_listener)
    remove_late()
    diagnostics.record_request("no_answer")
    diagnostics.record_link_recycle()
    diagnostics.record_read_failure("room", "flow")
    diagnostics.record_write_issue("room", "airflow_levels", "failed")
    diagnostics._schedule_save()
    await diagnostics.async_reset()

    assert diagnostics.period_started_at == period_started_at
    assert diagnostics.request_attempts == 1
    assert diagnostics.request_failures == 0
    assert diagnostics.link_recycles == 0
    assert diagnostics.failed_read_groups == 0
    assert diagnostics.write_issues == 0
    assert notified == 0
    store.async_delay_save.assert_not_called()
    store.async_save.assert_not_called()


@pytest.mark.parametrize("shutdown_policy", [False, True])
async def test_late_transport_callback_after_shutdown_does_not_schedule_save(
    shutdown_policy: bool,
) -> None:
    store = _make_store()
    diagnostics = CumulativeDiagnostics(store, None)
    policy = TransportPolicy(
        disconnect_after_timeouts=3,
        link_quiet_seconds=10.0,
        connection_retry_delay=0.05,
        on_request=diagnostics.record_request,
        on_link_recycle=diagnostics.record_link_recycle,
    )
    started = asyncio.Event()
    release = asyncio.Event()

    async def _slow_op() -> str:
        started.set()
        await release.wait()
        return "ok"

    task = asyncio.create_task(policy.run(MagicMock(spec=ModbusUnit), 2, _slow_op, is_read=True))
    try:
        await started.wait()
        diagnostics.close()
        if shutdown_policy:
            policy.shutdown()
        release.set()
        assert await task == "ok"
    finally:
        policy.shutdown()
        release.set()
        if not task.done():
            await task

    assert diagnostics.request_attempts == 0
    store.async_delay_save.assert_not_called()


async def test_reset_notifies_listeners_even_if_flush_raises() -> None:
    store = _make_store()
    store.async_save.side_effect = RuntimeError("save failed")
    diagnostics = CumulativeDiagnostics(store, None)
    diagnostics.record_request("no_answer")
    notified = 0

    def _failing_listener() -> None:
        raise ValueError("listener boom")

    def _listener() -> None:
        nonlocal notified
        notified += 1

    diagnostics.add_reset_listener(_failing_listener)
    diagnostics.add_reset_listener(_listener)

    with pytest.raises(RuntimeError, match="save failed"):
        await diagnostics.async_reset()

    assert notified == 1
    assert diagnostics.request_attempts == 0
    assert diagnostics.request_failures == 0


async def test_flush_preserves_concurrent_schedule_save_timestamp(
    monotonic_clock: _MonotonicClock,
) -> None:
    store = _make_store()
    diagnostics = CumulativeDiagnostics(store, None)

    async def _async_save(_data: dict[str, object]) -> None:
        monotonic_clock.now = 105.0
        diagnostics.record_request("success")

    store.async_save.side_effect = _async_save

    await diagnostics.async_flush()

    assert store.async_delay_save.call_count == 1
    assert store.async_delay_save.call_args.args[1] == SAVE_INTERVAL_SECONDS - 5.0

    # If async_flush had overwritten the timestamp to t=105.0 after awaiting save,
    # a new event 60s later (t=165.0) would schedule another save immediately.
    monotonic_clock.now = 165.0
    diagnostics.record_request("success")
    assert store.async_delay_save.call_count == 1

    # Once 60s have elapsed since the effective schedule anchor (t=150.0), saving resumes.
    monotonic_clock.now = 210.0
    diagnostics.record_request("success")
    assert store.async_delay_save.call_count == 2
    assert store.async_delay_save.call_args.args[1] == SAVE_DELAY_SECONDS


@pytest.mark.parametrize(
    ("raw_timestamp", "expected"),
    [
        ("2026-11-02T14:00:00+02:00", "2026-11-02T12:00:00+00:00"),
        ("2026-11-02T12:00:00Z", "2026-11-02T12:00:00+00:00"),
    ],
)
def test_aware_timestamps_are_normalized_to_utc(raw_timestamp: str, expected: str) -> None:
    diagnostics = CumulativeDiagnostics(_make_store(), {"period_started_at": raw_timestamp})
    assert diagnostics.period_started_at == expected


@pytest.mark.parametrize(
    "invalid_timestamp",
    [
        "2026-11-02T12:00:00",
        "0001-01-01T00:00:00+02:00",
        "9999-12-31T23:00:00-02:00",
        "not-a-timestamp",
        12345,
    ],
)
def test_naive_overflowing_and_non_string_timestamps_start_new_period(
    monkeypatch: pytest.MonkeyPatch,
    invalid_timestamp: object,
) -> None:
    expected_period = _freeze_utcnow(monkeypatch)
    diagnostics = CumulativeDiagnostics(_make_store(), {"period_started_at": invalid_timestamp})
    assert diagnostics.period_started_at == expected_period


def test_stored_non_string_keys_and_non_mapping_sections_are_ignored() -> None:
    diagnostics = CumulativeDiagnostics(
        _make_store(),
        {
            "transport": "not-a-mapping",
            "read_failures": {
                123: {"flow": 5},
                "empty_room": {"flow": 0, 456: 2},
                "room": {"flow": 3, "zero": 0, 789: 4},
            },
            "write_issues": {
                123: {"send_failure": {"airflow_levels": 2}},
                "room": {
                    "send_failure": {"airflow_levels": 2, 1: 9, "zero": 0},
                    "empty_category": {"cmd": 0},
                },
            },
        },
    )

    assert diagnostics.request_attempts == 0
    assert diagnostics.failed_read_groups == 3
    assert diagnostics.write_issues == 2
    assert diagnostics.diagnostics()["read_failures"] == {"room": {"flow": 3}}
    assert diagnostics.diagnostics()["write_issues"] == {
        "room": {"send_failure": {"airflow_levels": 2}}
    }


def test_unknown_request_outcome_falls_back_to_other_category() -> None:
    diagnostics = CumulativeDiagnostics(_make_store(), None)
    diagnostics.record_request("no_answer")
    diagnostics.record_request(cast(RequestOutcome, "unexpected_runtime_outcome"))

    assert diagnostics.request_attempts == 2
    assert diagnostics.request_failures == 2
    assert diagnostics.successful_attempts == 0
    assert diagnostics.sensor_attributes("gateway_modbus_failures_total")[
        "failures_by_category"
    ] == {
        "no_answer": 1,
        "modbus_exception": 0,
        "other": 1,
    }


def test_snapshots_and_attributes_are_detached_from_internal_state() -> None:
    diagnostics = CumulativeDiagnostics(_make_store(), None)
    diagnostics.record_request("no_answer")
    diagnostics.record_request("other")
    diagnostics.record_read_failure("room", "flow")
    diagnostics.record_write_issue("room", "airflow_levels", "mismatch")

    snapshot = diagnostics.diagnostics()
    transport = snapshot["transport"]
    read_failures = snapshot["read_failures"]
    write_issues = snapshot["write_issues"]
    assert isinstance(transport, dict)
    assert isinstance(read_failures, dict)
    assert isinstance(write_issues, dict)
    transport["request_failures_by_category"]["no_answer"] = 999
    read_failures["room"]["flow"] = 999
    read_failures["extra_room"] = {"temp": 1}
    write_issues["room"]["readback_mismatch"]["airflow_levels"] = 999
    write_issues["room"]["extra_category"] = {"cmd": 1}

    attempts_attrs = diagnostics.sensor_attributes("gateway_modbus_attempts_total")
    failures_by_cat = attempts_attrs["failures_by_category"]
    assert isinstance(failures_by_cat, dict)
    failures_by_cat["other"] = 999

    read_attrs = diagnostics.sensor_attributes("gateway_failed_read_groups_total")
    by_room_and_group = read_attrs["by_room_and_group"]
    assert isinstance(by_room_and_group, dict)
    by_room_and_group["room"]["flow"] = 999
    by_room_and_group["extra_room"] = {"flow": 1}

    write_attrs = diagnostics.sensor_attributes("gateway_write_issues_total")
    by_room_cat_cmd = write_attrs["by_room_category_and_command"]
    assert isinstance(by_room_cat_cmd, dict)
    by_room_cat_cmd["room"]["readback_mismatch"]["airflow_levels"] = 999
    by_room_cat_cmd["extra_room"] = {"send_failure": {"cmd": 1}}

    assert diagnostics.request_attempts == 2
    assert diagnostics.request_failures == 2
    assert diagnostics.successful_attempts == 0
    assert diagnostics.failed_read_groups == 1
    assert diagnostics.write_issues == 1
    assert diagnostics.diagnostics() == {
        "period_started_at": diagnostics.period_started_at,
        "transport": {
            "request_attempts": 2,
            "request_failures": 2,
            "request_failures_by_category": {
                "no_answer": 1,
                "modbus_exception": 0,
                "other": 1,
            },
            "successful_attempts": 0,
            "link_recycles": 0,
        },
        "read_failures": {"room": {"flow": 1}},
        "write_issues": {"room": {"readback_mismatch": {"airflow_levels": 1}}},
    }
