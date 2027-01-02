"""Wire-protocol helpers for Meltem persistent settings tags and weekly schedules.

All register traffic flows through :class:`MeltemRoomDevice` and the shared
:class:`TransportPolicy`, keeping ``modbus_client.py`` concise and ensuring
strict allowlist enforcement, interruptible settle sleeps, pre-selector
quarantine checks, and rate pacing.
"""

from __future__ import annotations

import logging
from dataclasses import replace
from typing import Final, Literal

from modbus_connection import AcknowledgeError, ModbusError, ModbusExceptionError, ModbusUnit

from .coercion import is_strict_int
from .const import (
    READ_ONLY_DIAGNOSTIC_TAG_IDS,
    SCHEDULE_COMMAND_ADD,
    SCHEDULE_COMMAND_DELETE,
    SCHEDULE_COMMAND_DELETE_ALL,
    SCHEDULE_COMMAND_EDIT,
    SCHEDULE_COMMAND_READ,
    SCHEDULE_MAX_SLOTS,
    SCHEDULE_POLL_MAX_RETRIES,
    SCHEDULE_POLL_RETRY_SECONDS,
    SCHEDULE_RESULT_EMPTY,
    SCHEDULE_RESULT_OK,
    SCHEDULE_SETTLE_SECONDS,
    SCHEDULE_STATUS_FINISHED,
    TAG_READ_RETRY_SETTLE_SECONDS,
    TAG_READ_SETTLE_SECONDS,
    TAG_WRITE_SETTLE_SECONDS,
    TAG_WRITE_STATUS_MAX_RETRIES,
    TAG_WRITE_STATUS_RETRY_SECONDS,
    TAG_WRITE_STATUS_SUCCESS,
)
from .device import MeltemRoomDevice, TransportPolicy
from .device_settings import (
    DeviceSettingSpec,
    decode_device_setting_raw,
    encode_device_setting_value,
    get_device_setting_by_tag_id,
)
from .modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemSettingBusyError,
    MeltemUnsupportedSettingError,
    translate_setting_modbus_error,
)
from .models import DeviceSettingValue, RoomConfig, ScheduleSwitchPoint
from .schedule import (
    decode_schedule_registers,
    encode_schedule_registers,
    is_empty_schedule_payload,
)

__all__ = [
    "async_add_schedule_point",
    "async_clear_schedule",
    "async_delete_schedule_point",
    "async_edit_schedule_point",
    "async_read_device_setting",
    "async_read_diagnostic_tag",
    "async_read_schedule_slot",
    "async_write_device_setting",
]

_LOGGER = logging.getLogger(__name__)

type _TagWriteField = Literal["tag_id", "subindex", "value_low", "value_high"]


class _ScheduleCommandRejectedError(MeltemModbusError):
    """Raised when the unit finishes a schedule command with a non-OK result code."""


_SCHEDULE_SLOT_FIELDS: Final[tuple[str, ...]] = (
    "slot",
    "weekday",
    "hour",
    "minute",
    "mode",
    "value_1",
    "value_2",
)


def _translate_setting_error(
    err: ModbusError,
    unit: ModbusUnit,
    description: str,
) -> MeltemModbusError:
    return translate_setting_modbus_error(
        err,
        unit,
        quarantined_message=f"Skipped {description} because reads are paused: {err}",
        connection_message=f"Lost the Meltem gateway while {description}: {err}",
        unsupported_message=f"Unit rejected {description}: {err}",
        busy_message=f"Unit reported busy while {description}: {err}",
        modbus_message=f"Modbus error while {description}: {err}",
    )


async def _read_tag_raw_and_decode(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    spec: DeviceSettingSpec,
    *,
    expected_raw: int | None = None,
) -> tuple[int, DeviceSettingValue]:
    """Select ``spec.tag_id`` in 40911, wait for settle, and read 40901..40902."""

    description = f"reading device setting tag {spec.tag_id} ({spec.key}) for room {room.key}"
    try:
        with policy.selector_writes():
            await device.async_select_tag_read(spec.tag_id)
        await policy.async_sleep(TAG_READ_SETTLE_SECONDS)
    except ModbusError as err:
        raise _translate_setting_error(err, unit, description) from err

    for attempt in range(2):
        if attempt > 0:
            try:
                await policy.async_sleep(TAG_READ_RETRY_SETTLE_SECONDS)
            except ModbusError as err:
                raise _translate_setting_error(err, unit, description) from err
        try:
            raw = await device.async_read_tag_value()
        except AcknowledgeError as err:
            if attempt == 0:
                continue
            raise _translate_setting_error(err, unit, description) from err
        except ModbusError as err:
            raise _translate_setting_error(err, unit, description) from err

        if raw is None:
            if attempt == 0:
                continue
            raise MeltemModbusError(
                f"Tag {spec.tag_id} ({spec.key}) returned no value for room {room.key}"
            )
        try:
            decoded = decode_device_setting_raw(spec, raw)
        except MeltemModbusError:
            if attempt == 0:
                continue
            raise
        if expected_raw is not None and raw != expected_raw and attempt == 0:
            continue
        return raw, decoded

    raise AssertionError("Unreachable tag read retry loop exit")  # pragma: no cover


async def async_read_device_setting(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    tag_id: int,
    *,
    staged_tag_ids: dict[int, int] | None = None,
) -> DeviceSettingValue:
    """Read and decode one allowlisted device setting tag for ``room``."""

    spec = get_device_setting_by_tag_id(tag_id, profile=room.profile)
    try:
        _raw, decoded = await _read_tag_raw_and_decode(device, policy, unit, room, spec)
    except MeltemUnsupportedSettingError:
        if staged_tag_ids is not None and staged_tag_ids.get(room.slave) == spec.tag_id:
            staged_tag_ids.pop(room.slave, None)
        raise
    if staged_tag_ids is not None and staged_tag_ids.get(room.slave) == spec.tag_id:
        staged_tag_ids.pop(room.slave, None)
    return decoded


async def async_read_diagnostic_tag(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    tag_id: int,
) -> int:
    """Read one read-only diagnostic tag (``40911`` -> ``40901..40902``) as ``0..65535``."""

    if not is_strict_int(tag_id) or tag_id not in READ_ONLY_DIAGNOSTIC_TAG_IDS:
        raise MeltemModbusError(f"Forbidden or unknown diagnostic tag ID: {tag_id!r}")
    description = f"reading diagnostic tag {tag_id} for room {room.key}"
    try:
        with policy.selector_writes():
            await device.async_select_diagnostic_tag_read(tag_id)
        await policy.async_sleep(TAG_READ_SETTLE_SECONDS)
    except ModbusError as err:
        raise _translate_setting_error(err, unit, description) from err

    for attempt in range(2):
        if attempt > 0:
            try:
                await policy.async_sleep(TAG_READ_RETRY_SETTLE_SECONDS)
            except ModbusError as err:
                raise _translate_setting_error(err, unit, description) from err
        try:
            raw = await device.async_read_tag_value()
        except AcknowledgeError as err:
            if attempt == 0:
                continue
            raise _translate_setting_error(err, unit, description) from err
        except ModbusError as err:
            raise _translate_setting_error(err, unit, description) from err

        if raw is None or not 0 <= raw <= 0xFFFF:
            if attempt == 0:
                continue
            raise MeltemModbusError(
                f"Diagnostic tag {tag_id} returned invalid value {raw!r} for room {room.key}"
            )
        return int(raw)

    raise AssertionError("Unreachable diagnostic tag read retry loop exit")  # pragma: no cover


async def _write_staged_tag_registers(
    device: MeltemRoomDevice,
    unit: ModbusUnit,
    room: RoomConfig,
    spec: DeviceSettingSpec,
    expected_raw: int,
    *,
    staged_tag_ids: dict[int, int],
) -> None:
    """Write all 4 tag-staging registers ``40949..40952``, tracking interrupted writes."""

    description = f"writing device setting tag {spec.tag_id} ({spec.key}) for room {room.key}"
    fields: tuple[tuple[_TagWriteField, int], ...] = (
        ("tag_id", spec.tag_id),
        ("subindex", 0),
        ("value_low", expected_raw & 0xFFFF),
        ("value_high", (expected_raw >> 16) & 0xFFFF),
    )
    started = False
    for field_name, reg_value in fields:
        try:
            await device.async_write_tag_field(field_name, reg_value)
        except ModbusExceptionError as err:
            # If the very first register was rejected, nothing was staged on the unit.
            if started:
                staged_tag_ids[room.slave] = spec.tag_id
            raise _translate_setting_error(err, unit, description) from err
        except ModbusError as err:
            staged_tag_ids[room.slave] = spec.tag_id
            raise _translate_setting_error(err, unit, description) from err
        except BaseException:
            staged_tag_ids[room.slave] = spec.tag_id
            raise
        started = True
    staged_tag_ids[room.slave] = spec.tag_id


async def _poll_tag_write_status(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    spec: DeviceSettingSpec,
) -> tuple[int | None, MeltemModbusError | None]:
    """Wait for tag NVM commit and poll ``40954`` up to the configured retries."""

    description = f"polling tag {spec.tag_id} ({spec.key}) write status for room {room.key}"
    try:
        await policy.async_sleep(TAG_WRITE_SETTLE_SECONDS)
    except ModbusError as err:
        raise _translate_setting_error(err, unit, description) from err

    write_status: int | None = None
    status_error: MeltemModbusError | None = None
    for attempt in range(TAG_WRITE_STATUS_MAX_RETRIES + 1):
        if attempt > 0:
            try:
                await policy.async_sleep(TAG_WRITE_STATUS_RETRY_SECONDS)
            except ModbusError as err:
                raise _translate_setting_error(err, unit, description) from err
        try:
            write_status = await device.async_read_tag_write_status()
        except AcknowledgeError as err:
            status_error = _translate_setting_error(err, unit, description)
            continue
        except ModbusError as err:
            translated = _translate_setting_error(err, unit, description)
            if isinstance(translated, MeltemConnectionError):
                raise translated from err
            return None, translated
        if write_status == TAG_WRITE_STATUS_SUCCESS:
            return write_status, None
    return write_status, status_error


async def async_write_device_setting(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    tag_id: int,
    value: DeviceSettingValue,
    *,
    staged_tag_ids: dict[int, int],
) -> DeviceSettingValue:
    """Write one allowlisted device setting tag and verify NVM commit via readback."""

    spec = get_device_setting_by_tag_id(tag_id, profile=room.profile)
    expected_raw, normalized = encode_device_setting_value(spec, value, profile=room.profile)
    await _write_staged_tag_registers(
        device, unit, room, spec, expected_raw, staged_tag_ids=staged_tag_ids
    )
    write_status, status_error = await _poll_tag_write_status(device, policy, unit, room, spec)

    if write_status == TAG_WRITE_STATUS_SUCCESS:
        readback_raw, decoded = await _read_tag_raw_and_decode(
            device, policy, unit, room, spec, expected_raw=expected_raw
        )
        if readback_raw != expected_raw and not (spec.domain == "switch" and decoded is normalized):
            raise MeltemModbusError(
                f"Device setting tag {spec.tag_id} ({spec.key}) readback mismatch for room "
                f"{room.key}: expected raw {expected_raw}, got {readback_raw}"
            )
        staged_tag_ids.pop(room.slave, None)
        return normalized

    # Probe ground-truth NVM when the unit is not already read-quarantined.
    if not policy.read_delayed(room.slave):
        try:
            readback_raw, decoded = await _read_tag_raw_and_decode(
                device, policy, unit, room, spec, expected_raw=expected_raw
            )
        except MeltemConnectionError:
            raise
        except MeltemModbusError:
            pass
        else:
            if isinstance(status_error, MeltemSettingBusyError) and (
                readback_raw == expected_raw or (spec.domain == "switch" and decoded is normalized)
            ):
                staged_tag_ids.pop(room.slave, None)
                return decoded

    if status_error is not None:
        raise status_error
    raise MeltemModbusError(
        f"Device setting tag {spec.tag_id} ({spec.key}) write failed for room {room.key} "
        f"with status {write_status}"
    )


def _validate_slot_index(slot: int) -> None:
    if not is_strict_int(slot) or not 0 <= slot < SCHEDULE_MAX_SLOTS:
        raise MeltemModbusError(
            f"Schedule slot must be an integer in 0..{SCHEDULE_MAX_SLOTS - 1}, got {slot!r}"
        )


async def _poll_schedule_status(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    *,
    expected_command: int,
    allow_empty: bool,
) -> int:
    """Wait for a schedule command to finish and verify ``49000..49002``."""

    description = f"polling schedule command {expected_command} status for room {room.key}"
    last_tuple: tuple[int | None, int | None, int | None] = (None, None, None)
    for attempt in range(SCHEDULE_POLL_MAX_RETRIES):
        delay = SCHEDULE_SETTLE_SECONDS if attempt == 0 else SCHEDULE_POLL_RETRY_SECONDS
        try:
            await policy.async_sleep(delay)
            await device.schedule_control.async_update()
        except AcknowledgeError as err:
            if attempt + 1 < SCHEDULE_POLL_MAX_RETRIES:
                continue
            raise _translate_setting_error(err, unit, description) from err
        except ModbusError as err:
            raise _translate_setting_error(err, unit, description) from err

        control = device.schedule_control
        cmd = control.command
        status = control.status
        result = control.result
        last_tuple = (cmd, status, result)
        if cmd == expected_command and status == SCHEDULE_STATUS_FINISHED:
            if result == SCHEDULE_RESULT_OK:
                return SCHEDULE_RESULT_OK
            if allow_empty and result == SCHEDULE_RESULT_EMPTY:
                return SCHEDULE_RESULT_EMPTY
            raise _ScheduleCommandRejectedError(
                f"Schedule command {expected_command} failed for room {room.key} "
                f"with result {result}"
            )

    raise MeltemSettingBusyError(
        f"Schedule command {expected_command} did not finish for room {room.key}: "
        f"command={last_tuple[0]}, status={last_tuple[1]}, result={last_tuple[2]}"
    )


async def _write_schedule_slot_registers(
    device: MeltemRoomDevice,
    unit: ModbusUnit,
    room: RoomConfig,
    registers: tuple[int, int, int, int, int, int, int],
    *,
    action: str,
) -> None:
    """Write ``49011..49017`` before issuing a schedule ``ADD`` or ``EDIT`` command."""

    description = f"{action} for room {room.key}"
    try:
        for field_name, reg_value in zip(_SCHEDULE_SLOT_FIELDS, registers, strict=True):
            await device.schedule_slot.write(field_name, reg_value)
    except ModbusError as err:
        raise _translate_setting_error(err, unit, description) from err


async def _issue_schedule_command(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    command: int,
    *,
    action: str,
) -> None:
    description = f"{action} for room {room.key}"
    try:
        await device.schedule_control.write("command", command)
    except ModbusError as err:
        raise _translate_setting_error(err, unit, description) from err
    await _poll_schedule_status(
        device, policy, unit, room, expected_command=command, allow_empty=False
    )


async def async_read_schedule_slot(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    slot: int,
) -> ScheduleSwitchPoint | None:
    """Read one schedule slot ``0..41``, returning ``None`` when the slot is empty."""

    _validate_slot_index(slot)
    description = f"reading schedule slot {slot} for room {room.key}"
    try:
        with policy.selector_writes():
            await device.schedule_slot.write("slot", slot)
            await device.schedule_control.write("command", SCHEDULE_COMMAND_READ)
    except ModbusError as err:
        raise _translate_setting_error(err, unit, description) from err

    result = await _poll_schedule_status(
        device, policy, unit, room, expected_command=SCHEDULE_COMMAND_READ, allow_empty=True
    )
    if result == SCHEDULE_RESULT_EMPTY:
        return None

    try:
        await device.schedule_slot.async_update()
    except ModbusError as err:
        raise _translate_setting_error(err, unit, description) from err

    slot_block = device.schedule_slot
    raw_values = (
        slot_block.slot,
        slot_block.weekday,
        slot_block.hour,
        slot_block.minute,
        slot_block.mode,
        slot_block.value_1,
        slot_block.value_2,
    )
    if any(value is None for value in raw_values):
        raise MeltemModbusError(f"Schedule slot {slot} readback was incomplete for room {room.key}")
    registers = tuple(int(value) for value in raw_values if value is not None)
    if registers[0] != slot:
        raise MeltemModbusError(
            f"Schedule slot mismatch for room {room.key}: expected slot {slot}, got {registers[0]}"
        )
    if is_empty_schedule_payload(registers):
        return None
    return decode_schedule_registers(registers)


async def async_add_schedule_point(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    point: ScheduleSwitchPoint,
) -> None:
    """Add one switchpoint via ``49011..49017`` followed by ``49000 = 4``."""

    registers = encode_schedule_registers(point, profile=room.profile)
    await _write_schedule_slot_registers(
        device, unit, room, registers, action="adding schedule switchpoint"
    )
    await _issue_schedule_command(
        device, policy, unit, room, SCHEDULE_COMMAND_ADD, action="adding schedule switchpoint"
    )


async def _verify_slot_before_mutation(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    slot: int,
    expected_timestamp: tuple[int, int, int] | None,
) -> ScheduleSwitchPoint:
    current = await async_read_schedule_slot(device, policy, unit, room, slot)
    if current is None:
        raise MeltemModbusError(f"Schedule slot {slot} is empty for room {room.key}")
    if (
        expected_timestamp is not None
        and (current.day_of_week, current.hour, current.minute) != expected_timestamp
    ):
        raise MeltemModbusError(
            f"Schedule slot {slot} timestamp mismatch for room {room.key}: "
            f"expected {expected_timestamp}, found "
            f"{(current.day_of_week, current.hour, current.minute)}"
        )
    return current


async def _delete_slot_raw(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    slot: int,
) -> None:
    description = f"deleting schedule slot {slot} for room {room.key}"
    try:
        await device.schedule_slot.write("slot", slot)
    except ModbusError as err:
        raise _translate_setting_error(err, unit, description) from err
    await _issue_schedule_command(
        device, policy, unit, room, SCHEDULE_COMMAND_DELETE, action=f"deleting schedule slot {slot}"
    )


async def _rollback_deleted_schedule_point(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    original: ScheduleSwitchPoint,
    cause: BaseException,
) -> None:
    """Best-effort restore of a deleted switchpoint when a fallback ADD fails or cancels."""

    if policy.closed or isinstance(cause, MeltemConnectionError):
        _LOGGER.warning(
            "Skipping schedule rollback for room %s because the gateway link is unavailable",
            room.key,
        )
        return
    if policy.read_delayed(room.slave):
        _LOGGER.warning(
            "Skipping schedule rollback for room %s while unit reads are quarantined",
            room.key,
        )
        return
    try:
        await async_add_schedule_point(device, policy, unit, room, original)
    except MeltemModbusError as rollback_err:
        _LOGGER.warning(
            "Failed to roll back schedule switchpoint for room %s after edit error: %s",
            room.key,
            rollback_err,
        )


async def _delete_previous_slot_after_add(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    old_slot: int,
    old_timestamp: tuple[int, int, int],
) -> None:
    """Verify the shifted old slot still matches ``old_timestamp`` and delete it."""

    await _verify_slot_before_mutation(device, policy, unit, room, old_slot, old_timestamp)
    await _delete_slot_raw(device, policy, unit, room, old_slot)


async def _edit_schedule_point_at_capacity(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    slot: int,
    current: ScheduleSwitchPoint,
    normalized_point: ScheduleSwitchPoint,
) -> None:
    """Fallback DELETE + ADD when 42 total slots or 6 per-day slots prevent ADD-first."""

    delete_dispatched = False
    try:
        description = f"deleting schedule slot {slot} for room {room.key}"
        try:
            await device.schedule_slot.write("slot", slot)
        except ModbusError as err:
            raise _translate_setting_error(err, unit, description) from err
        delete_dispatched = True
        await _issue_schedule_command(
            device,
            policy,
            unit,
            room,
            SCHEDULE_COMMAND_DELETE,
            action=f"deleting schedule slot {slot}",
        )
        await async_add_schedule_point(device, policy, unit, room, normalized_point)
    except BaseException as err:
        if delete_dispatched:
            failure = err
            await policy.run_shielded(
                lambda: _rollback_deleted_schedule_point(
                    device, policy, unit, room, current, failure
                )
            )
        raise


async def async_edit_schedule_point(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    slot: int,
    point: ScheduleSwitchPoint,
    *,
    expected_timestamp: tuple[int, int, int] | None = None,
) -> None:
    """Edit one schedule slot in place, or move timestamps via ADD-before-DELETE.

    When the timestamp changes, attempting ``ADD`` before ``DELETE`` preserves
    the original switchpoint on any transport error or cancellation. Only when
    the unit rejects ``ADD`` cleanly (e.g. at the 42-slot or 6-per-day limit)
    does this fall back to ``DELETE`` + ``ADD`` with cancellation-shielded
    rollback.
    """

    _validate_slot_index(slot)
    normalized_point = replace(point, slot=slot)
    registers = encode_schedule_registers(normalized_point, profile=room.profile)
    current = await _verify_slot_before_mutation(
        device, policy, unit, room, slot, expected_timestamp
    )
    old_ts = (current.day_of_week, current.hour, current.minute)
    new_ts = (normalized_point.day_of_week, normalized_point.hour, normalized_point.minute)
    if old_ts == new_ts:
        await _write_schedule_slot_registers(
            device, unit, room, registers, action=f"editing schedule slot {slot}"
        )
        await _issue_schedule_command(
            device,
            policy,
            unit,
            room,
            SCHEDULE_COMMAND_EDIT,
            action=f"editing schedule slot {slot}",
        )
        return

    try:
        await async_add_schedule_point(device, policy, unit, room, normalized_point)
    except _ScheduleCommandRejectedError:
        await _edit_schedule_point_at_capacity(
            device, policy, unit, room, slot, current, normalized_point
        )
        return

    # Firmware auto-sorts chronologically on ADD: inserting earlier shifts the old slot by +1.
    old_slot = slot + (1 if new_ts < old_ts else 0)
    await policy.run_shielded(
        lambda: _delete_previous_slot_after_add(device, policy, unit, room, old_slot, old_ts)
    )


async def async_delete_schedule_point(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
    slot: int,
    *,
    expected_timestamp: tuple[int, int, int] | None = None,
) -> None:
    """Verify a schedule slot and delete it via ``49011 = slot``, ``49000 = 2``."""

    _validate_slot_index(slot)
    await _verify_slot_before_mutation(device, policy, unit, room, slot, expected_timestamp)
    await _delete_slot_raw(device, policy, unit, room, slot)


async def async_clear_schedule(
    device: MeltemRoomDevice,
    policy: TransportPolicy,
    unit: ModbusUnit,
    room: RoomConfig,
) -> None:
    """Clear all schedule switchpoints atomically via ``DELETEALL`` (``49000 = 3``)."""

    await _issue_schedule_command(
        device, policy, unit, room, SCHEDULE_COMMAND_DELETE_ALL, action="clearing schedule"
    )
