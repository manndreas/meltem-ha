"""Tests for persistent cumulative diagnostics."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.cumulative_diagnostics import (
    STORAGE_KEY_PREFIX,
    STORAGE_VERSION,
    CumulativeDiagnostics,
)
from custom_components.meltem_ventilation.device.transport import TransportPolicy


async def test_counters_are_restored_after_recreation(hass: HomeAssistant) -> None:
    diagnostics = await CumulativeDiagnostics.async_create(hass, "entry")
    period_started_at = diagnostics.period_started_at
    diagnostics.record_request("success")
    diagnostics.record_request("no_answer")
    diagnostics.record_link_recycle()
    diagnostics.record_read_failure("room", "flow")
    diagnostics.record_write_issue("room", "airflow_levels", "mismatch")
    await diagnostics.async_flush()

    restored = await CumulativeDiagnostics.async_create(hass, "entry")

    assert restored.period_started_at == period_started_at
    assert restored.request_attempts == 2
    assert restored.request_failures == 1
    assert restored.link_recycles == 1
    assert restored.failed_read_groups == 1
    assert restored.write_issues == 1


async def test_invalid_counter_fields_default_to_zero(hass: HomeAssistant) -> None:
    store: Store[dict[str, object]] = Store(
        hass,
        STORAGE_VERSION,
        f"{STORAGE_KEY_PREFIX}_invalid",
    )
    await store.async_save(
        {
            "period_started_at": "not-a-timestamp",
            "transport": {
                "request_attempts": "many",
                "request_failures": {"no_answer": -1, "other": True},
                "link_recycles": 2,
            },
            "read_failures": {"room": {"flow": "bad"}},
            "write_issues": "bad",
        }
    )

    diagnostics = await CumulativeDiagnostics.async_create(hass, "invalid")

    assert diagnostics.request_attempts == 0
    assert diagnostics.request_failures == 0
    assert diagnostics.link_recycles == 2
    assert diagnostics.failed_read_groups == 0
    assert diagnostics.write_issues == 0


async def test_snapshot_has_nested_breakdowns(hass: HomeAssistant) -> None:
    diagnostics = await CumulativeDiagnostics.async_create(hass, DOMAIN)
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


def test_save_requests_are_rate_limited(monkeypatch: pytest.MonkeyPatch) -> None:
    clock = SimpleNamespace(now=100.0)
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.cumulative_diagnostics.time",
        SimpleNamespace(monotonic=lambda: clock.now),
    )
    store = MagicMock()
    diagnostics = CumulativeDiagnostics(store, None)

    diagnostics.record_request("success")
    diagnostics.record_request("no_answer")
    assert store.async_delay_save.call_count == 1

    clock.now += 60.0
    diagnostics.record_request("success")
    assert store.async_delay_save.call_count == 2


def test_save_after_initial_delay_schedules_remaining_interval(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clock = SimpleNamespace(now=100.0)
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.cumulative_diagnostics.time",
        SimpleNamespace(monotonic=lambda: clock.now),
    )
    store = MagicMock()
    diagnostics = CumulativeDiagnostics(store, None)

    diagnostics.record_request("success")
    assert store.async_delay_save.call_count == 1
    data_fn, delay = store.async_delay_save.call_args.args
    assert delay == 10.0

    # Simulate Store firing its 10s delay timer at t=110.0
    clock.now = 110.0
    saved = data_fn()
    assert saved["transport"]["request_attempts"] == 1

    # A new event at t=115.0 (within the 60s window) must still schedule a delayed save
    clock.now = 115.0
    diagnostics.record_write_issue("room", "airflow_levels", "failed")
    assert store.async_delay_save.call_count == 2
    _, second_delay = store.async_delay_save.call_args.args
    assert second_delay == 45.0

    # Subsequent events while that timer is pending do not reset it
    clock.now = 120.0
    diagnostics.record_request("success")
    assert store.async_delay_save.call_count == 2


async def test_reset_clears_persisted_counters_and_notifies_listeners(hass: HomeAssistant) -> None:
    diagnostics = await CumulativeDiagnostics.async_create(hass, "reset_entry")
    diagnostics.record_request("no_answer")
    diagnostics.record_link_recycle()
    diagnostics.record_read_failure("room", "flow")
    diagnostics.record_write_issue("room", "airflow_levels", "failed")
    notified = 0

    def _listener() -> None:
        nonlocal notified
        notified += 1

    remove = diagnostics.add_reset_listener(_listener)
    await diagnostics.async_reset()
    assert notified == 1
    assert diagnostics.request_attempts == 0
    assert diagnostics.request_failures == 0
    assert diagnostics.link_recycles == 0
    assert diagnostics.failed_read_groups == 0
    assert diagnostics.write_issues == 0

    restored = await CumulativeDiagnostics.async_create(hass, "reset_entry")
    assert restored.request_attempts == 0
    assert restored.request_failures == 0

    remove()
    await diagnostics.async_reset()
    assert notified == 1


async def test_request_attempts_clamped_to_loaded_failures(hass: HomeAssistant) -> None:
    store: Store[dict[str, object]] = Store(
        hass,
        STORAGE_VERSION,
        f"{STORAGE_KEY_PREFIX}_inconsistent",
    )
    await store.async_save(
        {
            "period_started_at": "2026-11-02T12:00:00+00:00",
            "transport": {
                "request_attempts": "bad",
                "request_failures": {"no_answer": 3, "other": 2},
                "link_recycles": 1,
            },
        }
    )

    diagnostics = await CumulativeDiagnostics.async_create(hass, "inconsistent")

    assert diagnostics.request_attempts == 5
    assert diagnostics.request_failures == 5
    assert (
        diagnostics.sensor_attributes("gateway_modbus_attempts_total")["successful_attempts"] == 0
    )
    transport = diagnostics.diagnostics()["transport"]
    assert isinstance(transport, dict)
    assert transport["successful_attempts"] == 0


async def test_async_create_recovers_from_load_errors_and_non_mapping_data(
    hass: HomeAssistant,
) -> None:
    with patch.object(Store, "async_load", new=AsyncMock(return_value=["not-a-mapping"])):
        malformed = await CumulativeDiagnostics.async_create(hass, "malformed")
    assert malformed.request_attempts == 0
    assert malformed.request_failures == 0

    with patch.object(Store, "async_load", new=AsyncMock(side_effect=OSError("disk error"))):
        errored = await CumulativeDiagnostics.async_create(hass, "errored")
    assert errored.request_attempts == 0
    assert errored.request_failures == 0


async def test_async_remove_deletes_persisted_counters(hass: HomeAssistant) -> None:
    diagnostics = await CumulativeDiagnostics.async_create(hass, "removable")
    diagnostics.record_request("no_answer")
    await diagnostics.async_flush()

    await CumulativeDiagnostics.async_remove(hass, "removable")

    recreated = await CumulativeDiagnostics.async_create(hass, "removable")
    assert recreated.request_attempts == 0
    assert recreated.request_failures == 0


async def test_sensor_values_attributes_and_ignored_write_statuses(hass: HomeAssistant) -> None:
    diagnostics = await CumulativeDiagnostics.async_create(hass, "sensors")
    diagnostics.record_request("success")
    diagnostics.record_request("no_answer")
    diagnostics.record_link_recycle()
    diagnostics.record_read_failure("room", "flow")
    diagnostics.record_write_issue("room", "airflow_levels", "confirmed")
    diagnostics.record_write_issue("room", "airflow_levels", "failed")

    assert diagnostics.sensor_value("gateway_modbus_attempts_total") == 2
    assert diagnostics.sensor_value("gateway_modbus_failures_total") == 1
    assert diagnostics.sensor_value("gateway_link_recycles_total") == 1
    assert diagnostics.sensor_value("gateway_failed_read_groups_total") == 1
    assert diagnostics.sensor_value("gateway_write_issues_total") == 1
    assert diagnostics.sensor_attributes("gateway_modbus_attempts_total") == {
        "period_started_at": diagnostics.period_started_at,
        "failures_by_category": {"no_answer": 1, "modbus_exception": 0, "other": 0},
        "successful_attempts": 1,
    }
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
    store = MagicMock()
    store.async_save = AsyncMock()
    diagnostics = CumulativeDiagnostics(store, None)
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

    assert diagnostics.request_attempts == 1
    assert diagnostics.request_failures == 0
    assert diagnostics.link_recycles == 0
    assert diagnostics.failed_read_groups == 0
    assert diagnostics.write_issues == 0
    assert notified == 0
    store.async_delay_save.assert_not_called()
    store.async_save.assert_not_called()


async def test_late_transport_callback_after_shutdown_does_not_schedule_save() -> None:
    store = MagicMock()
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

    task = asyncio.create_task(policy.run(MagicMock(), 2, _slow_op, is_read=True))
    await started.wait()

    diagnostics.close()
    policy.shutdown()
    release.set()
    assert await task == "ok"

    assert diagnostics.request_attempts == 0
    store.async_delay_save.assert_not_called()


async def test_reset_notifies_listeners_even_if_flush_raises() -> None:
    store = MagicMock()
    store.async_save = AsyncMock(side_effect=RuntimeError("save failed"))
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
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clock = SimpleNamespace(now=100.0)
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.cumulative_diagnostics.time",
        SimpleNamespace(monotonic=lambda: clock.now),
    )
    store = MagicMock()
    diagnostics = CumulativeDiagnostics(store, None)

    async def _async_save(_data: dict[str, object]) -> None:
        clock.now = 105.0
        diagnostics.record_request("success")

    store.async_save = AsyncMock(side_effect=_async_save)

    await diagnostics.async_flush()

    assert store.async_delay_save.call_count == 1
    assert diagnostics._last_save_scheduled_at == 150.0


@pytest.mark.parametrize(
    ("raw_timestamp", "expected"),
    [
        ("2026-11-02T14:00:00+02:00", "2026-11-02T12:00:00+00:00"),
        ("2026-11-02T12:00:00Z", "2026-11-02T12:00:00+00:00"),
    ],
)
def test_aware_timestamps_are_normalized_to_utc(raw_timestamp: str, expected: str) -> None:
    diagnostics = CumulativeDiagnostics(MagicMock(), {"period_started_at": raw_timestamp})
    assert diagnostics.period_started_at == expected


@pytest.mark.parametrize(
    "invalid_timestamp",
    [
        "2026-11-02T12:00:00",
        "0001-01-01T00:00:00+02:00",
        "9999-12-31T23:00:00-02:00",
        12345,
    ],
)
def test_naive_overflowing_and_non_string_timestamps_start_new_period(
    invalid_timestamp: object,
) -> None:
    diagnostics = CumulativeDiagnostics(MagicMock(), {"period_started_at": invalid_timestamp})
    assert diagnostics.period_started_at.endswith("+00:00")
    assert diagnostics.period_started_at != invalid_timestamp


def test_stored_non_string_keys_and_non_mapping_sections_are_ignored() -> None:
    diagnostics = CumulativeDiagnostics(
        MagicMock(),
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


def test_snapshots_and_attributes_are_detached_from_internal_state() -> None:
    diagnostics = CumulativeDiagnostics(MagicMock(), None)
    diagnostics.record_request("no_answer")
    diagnostics.record_request("unexpected_runtime_outcome")  # type: ignore[arg-type]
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
    write_issues["room"]["readback_mismatch"]["airflow_levels"] = 999

    attempts_attrs = diagnostics.sensor_attributes("gateway_modbus_attempts_total")
    failures_by_cat = attempts_attrs["failures_by_category"]
    assert isinstance(failures_by_cat, dict)
    failures_by_cat["other"] = 999

    assert diagnostics.request_attempts == 2
    assert diagnostics.request_failures == 2
    assert diagnostics.successful_attempts == 0
    assert diagnostics.failed_read_groups == 1
    assert diagnostics.write_issues == 1
    assert diagnostics.sensor_attributes("gateway_modbus_failures_total")[
        "failures_by_category"
    ] == {
        "no_answer": 1,
        "modbus_exception": 0,
        "other": 1,
    }
