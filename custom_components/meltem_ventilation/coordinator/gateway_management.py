"""Gateway clock, reboot, RF pairing, and unbinding orchestration for the coordinator."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import Iterable, Mapping
from enum import StrEnum
from typing import TYPE_CHECKING, Any

from homeassistant.config_entries import ConfigSubentry
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import device_registry as dr
from homeassistant.util import dt as dt_util
from modbus_connection import (
    ModbusConnectionError,
    ModbusExceptionError,
    ModbusProtocolError,
    ModbusTimeoutError,
)

from ..coercion import is_strict_int
from ..const import (
    CONF_ROOM_ORDER,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DOMAIN,
    GATEWAY_CLOCK_REFRESH_SECONDS,
    GATEWAY_CLOCK_RETRY_SECONDS,
    II_PROFILES,
    MAX_UNIT_SLAVE,
    MIN_UNIT_SLAVE,
    MODEL_PROFILE_LABELS,
    S_PROFILES,
    profile_label,
)
from ..device.transport import ReadQuarantinedError
from ..flow_helpers import new_unit, schedule_reload_if_unmanaged
from ..gateway_pairing import (
    PairingCodeError,
    PairingMode,
    PairingSeriesChoice,
    PairingSnapshot,
    PairingStateError,
    parse_pairing_code,
    resolve_gateway_time_settings,
)
from ..identifiers import room_identifier, room_identifiers
from ..modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    MeltemSettingBusyError,
    MeltemUnsupportedSettingError,
)
from ..models import GatewayClockStatus, GatewayIdentityInfo, UnitProbeResult
from ..units import room_config, unit_rooms, unit_subentries, unit_subentry
from ..ventilation_concept import CONF_ROOM_VOLUMES, CONF_SURFACE_TEMPERATURE_ENTITIES

if TYPE_CHECKING:
    from . import MeltemDataUpdateCoordinator

__all__ = [
    "GatewayMaintenanceState",
    "async_cancel_unit_pairing",
    "async_complete_unit_pairing",
    "async_read_gateway_clock_status",
    "async_read_gateway_identity",
    "async_soft_reboot_gateway",
    "async_start_unit_pairing",
    "async_sync_gateway_time_settings",
    "async_unbind_unit",
    "ensure_no_exclusive_operation",
    "is_soft_reboot_in_progress",
    "prepare_unit_pairing_completion",
    "schedule_gateway_clock_refresh",
    "store_gateway_clock_status",
    "update_new_unit_issue",
]

_LOGGER = logging.getLogger(__name__)


class GatewayMaintenanceState(StrEnum):
    """Exclusive gateway-wide maintenance state guarding bus-critical workflows."""

    IDLE = "idle"
    SOFT_REBOOT = "soft_reboot"
    PAIRING = "pairing"
    SELF_TEST = "self_test"


def is_soft_reboot_in_progress(coordinator: object) -> bool:
    """Return whether a gateway soft-reboot is currently active for ``coordinator``."""

    return getattr(coordinator, "maintenance_state", None) == GatewayMaintenanceState.SOFT_REBOOT


def schedule_gateway_clock_refresh(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    retry: bool,
) -> None:
    """Schedule the next periodic or retry gateway clock read."""

    delay = GATEWAY_CLOCK_RETRY_SECONDS if retry else GATEWAY_CLOCK_REFRESH_SECONDS
    coordinator._next_gateway_clock_refresh_at = coordinator._monotonic_now() + delay


def store_gateway_clock_status(
    coordinator: MeltemDataUpdateCoordinator,
    status: GatewayClockStatus,
) -> None:
    """Cache the latest gateway clock snapshot and schedule its next refresh."""

    coordinator._gateway_clock_status = status
    coordinator._gateway_clock_read_at_utc = dt_util.utcnow()
    schedule_gateway_clock_refresh(coordinator, retry=status.utc_timestamp is None)


async def async_read_gateway_identity(
    coordinator: MeltemDataUpdateCoordinator,
) -> GatewayIdentityInfo:
    """Read and cache the gateway's identity registers under the shared gateway lock."""

    async with coordinator._gateway_lock:
        identity = await coordinator.client.async_read_gateway_identity()
    coordinator._gateway_identity = identity
    coordinator._notify_frontend_diagnostics()
    return identity


async def async_read_gateway_clock_status(
    coordinator: MeltemDataUpdateCoordinator,
) -> GatewayClockStatus:
    """Read and cache the gateway's clock/timezone block under the shared gateway lock."""

    try:
        async with coordinator._gateway_lock:
            status = await coordinator.client.async_read_gateway_clock_status()
    except MeltemModbusError:
        schedule_gateway_clock_refresh(coordinator, retry=True)
        coordinator._schedule_next_tick()
        raise
    store_gateway_clock_status(coordinator, status)
    coordinator._schedule_next_tick()
    coordinator._notify_frontend_diagnostics()
    return status


def ensure_no_exclusive_operation(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    allow_awaiting_completion: bool = False,
    ignore_soft_reboot: bool = False,
    ignore_state: GatewayMaintenanceState | None = None,
) -> None:
    """Reject gateway maintenance operations while an exclusive operation is active."""

    effective_ignore = (
        GatewayMaintenanceState.SOFT_REBOOT
        if ignore_soft_reboot and ignore_state is None
        else ignore_state
    )
    active = coordinator.maintenance_state
    if (
        active is GatewayMaintenanceState.SOFT_REBOOT
        and effective_ignore is not GatewayMaintenanceState.SOFT_REBOOT
    ):
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="gateway_communication_failed",
        )
    if (
        active is GatewayMaintenanceState.SELF_TEST
        and effective_ignore is not GatewayMaintenanceState.SELF_TEST
    ) or (
        coordinator.self_test.is_running
        and effective_ignore is not GatewayMaintenanceState.SELF_TEST
    ):
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="self_test_already_running",
        )
    if effective_ignore is GatewayMaintenanceState.PAIRING:
        return
    if coordinator.pairing.is_running or (
        not allow_awaiting_completion
        and (
            active is GatewayMaintenanceState.PAIRING
            or coordinator.pairing.snapshot.status == "awaiting_completion"
        )
    ):
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="pairing_already_running",
        )


async def async_sync_gateway_time_settings(
    coordinator: MeltemDataUpdateCoordinator,
) -> GatewayClockStatus:
    """Write Home Assistant's timezone and EU DST rule to the gateway and re-read clock."""

    ensure_no_exclusive_operation(coordinator)
    tz_name = str(coordinator.hass.config.time_zone or "UTC")
    try:
        resolved = resolve_gateway_time_settings(tz_name, now=dt_util.utcnow())
    except ValueError as err:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="invalid_gateway_timezone",
            translation_placeholders={"timezone": tz_name},
        ) from err

    async with coordinator._gateway_lock:
        await coordinator.client.async_write_gateway_time_settings(
            resolved.dst_type, resolved.tz_offset_minutes
        )
        status = await coordinator.client.async_read_gateway_clock_status()
        store_gateway_clock_status(coordinator, status)
        if status.uptime_seconds is not None:
            uptime_read = coordinator.optional_gateway_reads.get("uptime")
            if uptime_read is not None and uptime_read.enabled:
                uptime_read.store_value(status.uptime_seconds)
        if status.utc_timestamp is not None:
            utc_read = coordinator.optional_gateway_reads.get("utc_clock")
            if utc_read is not None and utc_read.enabled:
                utc_read.store_value(dt_util.utc_from_timestamp(status.utc_timestamp))
    coordinator._notify_frontend_diagnostics()
    return status


def _is_expected_reboot_disconnect(err: MeltemModbusError) -> bool:
    """Return whether ``err`` reflects an immediate USB/TCP reset during soft-reboot.

    Modbus exception responses (such as 0x02 Illegal Data Address, 0x03 Illegal
    Data Value, or 0x05 Acknowledge) prove the gateway rejected or did not
    execute the reset command and must not be treated as success.
    """

    if isinstance(err, MeltemConnectionError):
        return True
    if isinstance(
        err,
        (MeltemReadQuarantinedError, MeltemSettingBusyError, MeltemUnsupportedSettingError),
    ):
        return False
    cause = err.__cause__
    if isinstance(cause, (ModbusExceptionError, ReadQuarantinedError)):
        return False
    return isinstance(cause, (ModbusConnectionError, ModbusTimeoutError, ModbusProtocolError))


async def _async_shielded_reboot_cleanup(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    needs_disconnect: bool,
    needs_clear: bool,
) -> None:
    """Release the serial FD and clear reboot state even if the caller is cancelled."""

    async def _cleanup() -> None:
        if needs_disconnect:
            with contextlib.suppress(MeltemModbusError):
                await coordinator.client.async_disconnect_gateway()
        if needs_clear:
            coordinator.client.clear_after_gateway_reboot()

    cleanup_task: asyncio.Task[None] = asyncio.create_task(_cleanup())
    cancelled = False
    while not cleanup_task.done():
        try:
            await asyncio.wait({cleanup_task})
        except asyncio.CancelledError:
            cancelled = True
    if cancelled:
        if not cleanup_task.cancelled():
            cleanup_task.exception()
        raise asyncio.CancelledError
    cleanup_task.result()


async def _async_probe_gateway_after_reboot(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    probe_attempts: int,
    probe_interval: float,
) -> tuple[bool | None, int | None]:
    """Wait for the gateway to answer uptime after a soft-reboot.

    Returns ``(True, uptime)`` when ready, ``(False, None)`` on timeout, or
    ``(None, None)`` if unloading/stopping.
    """

    for attempt in range(probe_attempts):
        if coordinator._unloading or coordinator._polling_stopped:
            return None, None
        try:
            uptime = await coordinator.client.async_read_gateway_uptime()
        except MeltemModbusError:
            with contextlib.suppress(MeltemModbusError):
                await coordinator.client.async_disconnect_gateway()
            if attempt + 1 < probe_attempts:
                await coordinator._async_sleep(probe_interval)
        else:
            uptime_read = coordinator.optional_gateway_reads.get("uptime")
            if uptime_read is not None and uptime_read.enabled:
                uptime_read.store_value(uptime)
            return True, uptime
    return False, None


async def _async_refresh_after_reboot(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    pre_uptime: int | None,
    post_uptime: int | None,
) -> None:
    """Refresh clock and optional gateway reads once post-reboot readiness is confirmed."""

    if (
        pre_uptime is not None
        and post_uptime is not None
        and post_uptime >= pre_uptime
        and post_uptime > 30
    ):
        _LOGGER.warning(
            "Meltem gateway uptime did not reset after soft-reboot (before=%ss, after=%ss)",
            pre_uptime,
            post_uptime,
        )
    coordinator._on_transport_success()
    try:
        store_gateway_clock_status(
            coordinator,
            await coordinator.client.async_read_gateway_clock_status(),
        )
    except MeltemModbusError:
        schedule_gateway_clock_refresh(coordinator, retry=True)
    for read in coordinator.optional_gateway_reads.values():
        read.schedule_retry(0.0)
    await coordinator._async_read_optional_gateway_values_due()


async def async_soft_reboot_gateway(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Perform a locked, non-destructive gateway soft-reboot and wait for readiness."""

    from . import (
        GATEWAY_REBOOT_PROBE_ATTEMPTS,
        GATEWAY_REBOOT_PROBE_INTERVAL_SECONDS,
        GATEWAY_REBOOT_WAIT_SECONDS,
    )

    # Claim the exclusive soft-reboot state synchronously before awaiting the gateway lock.
    coordinator.claim_maintenance_state(GatewayMaintenanceState.SOFT_REBOOT)
    pre_uptime = (
        coordinator._gateway_clock_status.uptime_seconds
        if coordinator._gateway_clock_status is not None
        else None
    )
    ready = False
    try:
        async with coordinator._gateway_lock:
            ensure_no_exclusive_operation(
                coordinator, ignore_state=GatewayMaintenanceState.SOFT_REBOOT
            )
            reboot_sent = False
            disconnected = False
            cleared = False
            try:
                reboot_sent = True
                try:
                    await coordinator.client.async_soft_reboot_gateway()
                except MeltemModbusError as err:
                    if not _is_expected_reboot_disconnect(err):
                        reboot_sent = False
                        raise HomeAssistantError(
                            translation_domain=DOMAIN,
                            translation_key="gateway_communication_failed",
                        ) from err
                    _LOGGER.debug(
                        "Gateway soft-reboot write returned %s (expected if USB reset immediately)",
                        err,
                    )

                await _async_shielded_reboot_cleanup(
                    coordinator, needs_disconnect=True, needs_clear=False
                )
                disconnected = True

                await coordinator._async_sleep(GATEWAY_REBOOT_WAIT_SECONDS)
                if coordinator._unloading or coordinator._polling_stopped:
                    return

                probe_result, post_uptime = await _async_probe_gateway_after_reboot(
                    coordinator,
                    probe_attempts=GATEWAY_REBOOT_PROBE_ATTEMPTS,
                    probe_interval=GATEWAY_REBOOT_PROBE_INTERVAL_SECONDS,
                )
                if probe_result is None:
                    return
                ready = probe_result

                coordinator.client.clear_after_gateway_reboot()
                cleared = True
                if ready:
                    await _async_refresh_after_reboot(
                        coordinator, pre_uptime=pre_uptime, post_uptime=post_uptime
                    )
            finally:
                if reboot_sent and (not disconnected or not cleared):
                    await _async_shielded_reboot_cleanup(
                        coordinator,
                        needs_disconnect=not disconnected,
                        needs_clear=not cleared,
                    )
    finally:
        coordinator.release_maintenance_state(GatewayMaintenanceState.SOFT_REBOOT)

    coordinator._notify_frontend_diagnostics()
    if not ready:
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="gateway_reboot_timeout",
        )
    coordinator._schedule_next_tick()


def update_new_unit_issue(
    coordinator: MeltemDataUpdateCoordinator,
    reported: Iterable[int],
    configured: Iterable[int] | None = None,
) -> tuple[int, ...]:
    """Update ``new_unit_issue`` while excluding any active or uncommitted pairing slave."""

    known: set[int] = (
        {room.slave for room in coordinator.rooms} if configured is None else set(configured)
    )
    if (reserved := coordinator.pairing.active_or_pending_slave) is not None:
        known.add(reserved)
    return coordinator.new_unit_issue.update(reported, known)


async def async_start_unit_pairing(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    mode: PairingMode,
    series: PairingSeriesChoice = "auto",
    pairing_code: str | None = None,
    target_slave: int | None = None,
    owner_flow_id: str | None = None,
) -> PairingSnapshot:
    """Validate inputs and launch a background RF pairing session."""

    ensure_no_exclusive_operation(coordinator)

    effective_series: PairingSeriesChoice = series
    serial_int: int | None = None
    if mode == "p2p":
        try:
            parsed = parse_pairing_code(pairing_code or "")
        except PairingCodeError as err:
            if err.code == "empty":
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="pairing_code_empty",
                ) from err
            if err.code == "gateway_code_scanned":
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="pairing_code_gateway_code_scanned",
                ) from err
            if err.code == "invalid_zero_serial":
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="pairing_code_invalid_zero_serial",
                ) from err
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="pairing_code_invalid_format",
            ) from err
        serial_int = parsed.serial_int
        if effective_series == "auto" and parsed.detected_series is not None:
            effective_series = parsed.detected_series

    coordinator.claim_maintenance_state(GatewayMaintenanceState.PAIRING)
    try:
        return await coordinator.pairing.start(
            mode=mode,
            series=effective_series,
            serial_int=serial_int,
            target_slave=target_slave,
            owner_flow_id=owner_flow_id,
        )
    except PairingStateError as err:
        coordinator.release_maintenance_state(GatewayMaintenanceState.PAIRING)
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="pairing_already_running",
        ) from err
    except ValueError as err:
        coordinator.release_maintenance_state(GatewayMaintenanceState.PAIRING)
        raise ServiceValidationError(str(err)) from err
    except BaseException:
        coordinator.release_maintenance_state(GatewayMaintenanceState.PAIRING)
        raise


async def async_cancel_unit_pairing(
    coordinator: MeltemDataUpdateCoordinator,
) -> PairingSnapshot:
    """Cancel an active pairing session or undo an uncommitted paired node."""

    was_active_or_pending = (
        coordinator.pairing.is_running
        or coordinator.pairing.snapshot.status == "awaiting_completion"
    )
    slave = coordinator.pairing.active_or_pending_slave
    try:
        snapshot = await coordinator.pairing.cancel()
    finally:
        coordinator.release_maintenance_state(GatewayMaintenanceState.PAIRING)
    if was_active_or_pending:
        target_slave = slave if slave is not None else snapshot.slave
        if target_slave is not None:
            coordinator.client.clear_slave_state(target_slave)
    return snapshot


def build_paired_unit_room(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    name: str | None,
    profile: str,
) -> tuple[dict[str, Any], int]:
    """Validate pairing completion inputs and build the room subentry payload."""

    if (
        coordinator.pairing.snapshot.status != "awaiting_completion"
        or coordinator.pairing.pending_completion is None
    ):
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="pairing_not_awaiting_completion",
        )
    if profile not in MODEL_PROFILE_LABELS:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="invalid_unit_profile",
        )
    info = coordinator.pairing.pending_completion
    if info.detected_series is not None:
        allowed_profiles = II_PROFILES if info.detected_series == "m_wrg_ii" else S_PROFILES
        if profile not in allowed_profiles:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_unit_profile",
            )
    existing = unit_rooms(coordinator._entry)
    if info.slave in existing:
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="unit_slot_already_configured",
            translation_placeholders={"slave": str(info.slave)},
        )
    probe = UnitProbeResult(
        profile=profile.split("_", 1)[1] if "_" in profile else "plain",
        preview=None,
        product_id=info.product_id,
        app_setup_code=info.app_setup_code,
    )
    room = new_unit(info.slave, profile, probe, existing.values())
    if name is not None and (cleaned_name := name.strip()):
        room["name"] = cleaned_name
    return room, info.slave


def prepare_unit_pairing_completion(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    name: str | None = None,
    profile: str,
) -> dict[str, Any]:
    """Consume an awaiting-completion pairing session for ``ConfigSubentryFlow`` creation."""

    from . import PENDING_DEVICE_NAME_RESET_KEY

    room, slave = build_paired_unit_room(coordinator, name=name, profile=profile)
    existing = unit_rooms(coordinator._entry)
    coordinator.new_unit_issue.restore((*existing, slave))
    coordinator._unbound_slaves.discard(slave)
    pending_resets: set[tuple[str, str]] = coordinator.hass.data.setdefault(
        PENDING_DEVICE_NAME_RESET_KEY, set()
    )
    pending_resets.add((coordinator._entry_id, str(room[CONF_UNIT_KEY])))
    coordinator.pairing.mark_completed()
    coordinator.release_maintenance_state(GatewayMaintenanceState.PAIRING)
    return room


async def async_complete_unit_pairing(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    name: str | None = None,
    profile: str,
) -> ConfigSubentry:
    """Commit an awaiting-completion paired unit as a config subentry and clear stale names."""

    room, slave = build_paired_unit_room(coordinator, name=name, profile=profile)
    existing = unit_rooms(coordinator._entry)
    subentry = unit_subentry(room)
    coordinator.new_unit_issue.restore((*existing, slave))
    coordinator._unbound_slaves.discard(slave)
    coordinator.hass.config_entries.async_add_subentry(coordinator._entry, subentry)
    cfg = room_config(subentry)
    dev_reg = dr.async_get(coordinator.hass)
    device = dev_reg.async_get_or_create(
        config_entry_id=coordinator._entry_id,
        config_subentry_id=subentry.subentry_id,
        identifiers=room_identifiers(cfg),
        manufacturer="Meltem",
        model=profile_label(cfg.profile),
        name=cfg.name,
    )
    if device.name_by_user is not None:
        dev_reg.async_update_device(device.id, name_by_user=None)
    schedule_reload_if_unmanaged(coordinator.hass, coordinator._entry)
    coordinator.pairing.mark_completed()
    coordinator.release_maintenance_state(GatewayMaintenanceState.PAIRING)
    return subentry


def prune_room_options(coordinator: MeltemDataUpdateCoordinator, room_key: str) -> None:
    """Remove per-room option entries for a deleted subentry."""

    options = dict(coordinator._entry.options)
    options_changed = False
    for opt_key in (CONF_ROOM_VOLUMES, CONF_SURFACE_TEMPERATURE_ENTITIES):
        raw_map = options.get(opt_key)
        if isinstance(raw_map, Mapping) and room_key in raw_map:
            updated_map = {k: v for k, v in raw_map.items() if k != room_key}
            if updated_map:
                options[opt_key] = updated_map
            else:
                options.pop(opt_key, None)
            options_changed = True
    raw_order = options.get(CONF_ROOM_ORDER)
    if isinstance(raw_order, list) and room_key in raw_order:
        updated_order = [item for item in raw_order if item != room_key]
        if updated_order:
            options[CONF_ROOM_ORDER] = updated_order
        else:
            options.pop(CONF_ROOM_ORDER, None)
        options_changed = True
    if options_changed:
        coordinator.hass.config_entries.async_update_entry(coordinator._entry, options=options)


def remove_unbound_subentry(coordinator: MeltemDataUpdateCoordinator, slave: int) -> bool:
    """Remove the HA config subentry for an unbound slave and clean up associated state."""

    matching_subentry = next(
        (sub for sub in unit_subentries(coordinator._entry) if int(sub.data[CONF_SLAVE]) == slave),
        None,
    )
    removed = False
    if matching_subentry is not None:
        room_key = str(matching_subentry.data[CONF_UNIT_KEY])
        dev_reg = dr.async_get(coordinator.hass)
        device = dev_reg.async_get_device_by_identifier(
            room_identifier(room_key), coordinator._entry_id
        )
        if device is not None and device.name_by_user is not None:
            dev_reg.async_update_device(device.id, name_by_user=None)

        prune_room_options(coordinator, room_key)
        remaining_rooms = [
            room_config(sub)
            for sub in unit_subentries(coordinator._entry)
            if sub.subentry_id != matching_subentry.subentry_id
        ]
        coordinator.prune_stores_for_rooms(remaining_rooms)

        coordinator.hass.config_entries.async_remove_subentry(
            coordinator._entry, matching_subentry.subentry_id
        )
        schedule_reload_if_unmanaged(coordinator.hass, coordinator._entry)
        removed = True
    remaining_slaves = {int(sub.data[CONF_SLAVE]) for sub in unit_subentries(coordinator._entry)}
    coordinator.new_unit_issue.restore((*remaining_slaves, slave))
    coordinator._unbound_slaves.discard(slave)
    return removed


async def async_unbind_unit(
    coordinator: MeltemDataUpdateCoordinator,
    slave: int,
    *,
    remove_from_ha: bool = True,
) -> None:
    """Remove a unit RF node from the gateway and optionally remove its HA subentry."""

    if not is_strict_int(slave) or not MIN_UNIT_SLAVE <= slave <= MAX_UNIT_SLAVE:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="invalid_slave_address",
            translation_placeholders={"slave": str(slave)},
        )
    ensure_no_exclusive_operation(coordinator, allow_awaiting_completion=True)
    if coordinator.pairing.snapshot.status == "awaiting_completion":
        if coordinator.pairing.active_or_pending_slave == slave:
            await coordinator.pairing.cancel()
            coordinator.release_maintenance_state(GatewayMaintenanceState.PAIRING)
            coordinator.client.clear_slave_state(slave)
            coordinator.new_unit_issue.restore((*{r.slave for r in coordinator.rooms}, slave))
            coordinator._notify_frontend_diagnostics()
            return
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="pairing_already_running",
        )

    async with coordinator._gateway_lock:
        await coordinator.client.async_remove_gateway_node(slave)
        coordinator.client.clear_slave_state(slave)

    if remove_from_ha:
        if not remove_unbound_subentry(coordinator, slave):
            coordinator._notify_frontend_diagnostics()
        return

    coordinator.new_unit_issue.restore((*{r.slave for r in coordinator.rooms}, slave))
    matching_rooms = [room for room in coordinator.rooms if room.slave == slave]
    if matching_rooms:
        coordinator._unbound_slaves.add(slave)
        for room in matching_rooms:
            coordinator._scheduler.remove_room_jobs(room.key)
        coordinator._limit_next_update_to(room.key for room in matching_rooms)
        coordinator.async_update_listeners()
    coordinator._schedule_next_tick()
    coordinator._notify_frontend_diagnostics()
