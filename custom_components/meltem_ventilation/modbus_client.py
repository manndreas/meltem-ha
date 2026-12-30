"""Runtime Modbus client for Meltem Modbus ventilation units.

This module contains the long-lived :class:`MeltemModbusClient` that the
coordinator uses for all reads and writes during normal operation, and the pure
helpers that plan a room read. ``mode_codec.py`` encodes the mode commands and
decodes the mode registers.

The register blocks live in ``device/``. Setup-time helpers (link parameters,
scans, profile probes, and pure utility functions) live in ``modbus_helpers.py``.
"""

from __future__ import annotations

import logging
import math
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from typing import Any, Final, Literal

from modbus_connection import (
    AcknowledgeError,
    ModbusConnectionError,
    ModbusError,
    ModbusExceptionError,
    ModbusUnit,
)

from .const import (
    CO2_PROFILES,
    CONTROL_SETTING_REGISTERS,
    DEFAULT_GATEWAY_DEVICE_ID,
    ENTITY_PROFILES,
    EXTERNAL_INPUT_LIMITS,
    EXTERNAL_INPUT_REGISTERS,
    FIXED_TIMEOUT,
    HUMIDITY_PROFILES,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    PLAIN_PROFILES,
    READ_GROUP_ENTITY_KEYS,
    REGISTER_CURRENT_LEVEL,
    REQUEST_GAP_SECONDS,
    VOC_PROFILES,
)
from .device import MeltemGateway, MeltemRoomDevice
from .device.transport import NO_ANSWER_ERRORS, ReadQuarantinedError, RequestOutcome
from .environment import absolute_humidity
from .modbus_device_config import (
    async_add_schedule_point,
    async_clear_schedule,
    async_delete_schedule_point,
    async_edit_schedule_point,
    async_read_device_setting,
    async_read_diagnostic_tag,
    async_read_schedule,
    async_read_schedule_slot,
    async_write_device_setting,
)
from .modbus_helpers import (
    PLAUSIBLE_RANGES,
    MeltemConnectionError,
    MeltemModbusError,
    detect_slave_details,
    discover_gateway_nodes,
    is_plausible,
    new_transport_policy,
    normalize_control_setting,
    normalize_external_input_setting,
    prepare_unit,
    translate_modbus_error,
)
from .mode_codec import (
    RAW_AIRFLOW_MAX,
    ModeRead,
    ModeWrite,
    apply_mode_read,
    clear_intensive_writes,
    operating_mode_writes,
    preset_mode_writes,
    scale_raw_level_to_airflow,
    time_program_writes,
)
from .models import (
    EMPTY_ROOM_STATE,
    DeviceSettingValue,
    GatewayClockStatus,
    GatewayIdentityInfo,
    GatewayRfStatistics,
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomState,
    ScheduleSwitchPoint,
    UnitProbeResult,
)

__all__ = [
    "PROFILE_SENSORS",
    "MeltemModbusClient",
    "placeholder_sensors",
]

_LOGGER = logging.getLogger(__name__)

_OPTIONAL_READ_BACKOFF_START_SECONDS: Final = 30.0
_OPTIONAL_READ_BACKOFF_MAX_SECONDS: Final = 300.0
_OPTIONAL_READ_BACKOFF_MAX_FAILURES: Final = 5
_COMPONENT_READ_BACKOFF_START_SECONDS: Final = 10.0
_COMPONENT_READ_BACKOFF_MAX_SECONDS: Final = 60.0
_COMPONENT_READ_BACKOFF_MAX_FAILURES: Final = 4

_MODE_GROUPS: Final[tuple[str, ...]] = ("flow_control", "intensive")
_MODE_ENTITY_KEYS: Final[frozenset[str]] = (
    READ_GROUP_ENTITY_KEYS["flow_control"] | READ_GROUP_ENTITY_KEYS["intensive"]
)

# Fields of 0/1 registers that ``RoomState`` holds as bool.
_FLAG_FIELDS: Final[frozenset[str]] = frozenset(
    {"error_status", "filter_change_due", "frost_protection_active", "rf_comm_status"}
)

# Float32 temperature fields where unfitted/missing sensors report IEEE-754 NaN
# (decoded to ``None`` by ``modbus-connection``).
_TEMPERATURE_FIELDS: Final[frozenset[str]] = frozenset(
    {
        "exhaust_temperature",
        "outdoor_air_temperature",
        "extract_air_temperature",
        "supply_air_temperature",
    }
)

_BRIDGE_RF_COMPONENTS: Final[frozenset[str]] = frozenset(
    {
        "rf_status",
        "device_fault",
        "value_error_status",
        "rf_signal_strength",
    }
)
_OPTIONAL_DIAGNOSTIC_COMPONENTS: Final[frozenset[str]] = _BRIDGE_RF_COMPONENTS | {"fan_motor_hours"}

# Each field with the component the -F and -FC profiles read it from. Those
# components cover only the registers of the fitted sensors (HW-10). The
# O/VOC-AUL profile reads every field from the merged ``air_quality`` block,
# which also carries the two APK-only fields.
_AIR_QUALITY_FIELDS: Final[tuple[tuple[str, str, frozenset[str]], ...]] = (
    ("humidity_extract_air", "extract_air_quality", HUMIDITY_PROFILES),
    ("co2_extract_air", "extract_air_quality", CO2_PROFILES),
    ("voc_extract_air", "air_quality", VOC_PROFILES),
    ("co2_supply_air", "air_quality", VOC_PROFILES),
    ("humidity_supply_air", "supply_air_quality", HUMIDITY_PROFILES),
    ("voc_supply_air", "air_quality", VOC_PROFILES),
)

_ABSOLUTE_HUMIDITY_PAIRS: Final[tuple[tuple[str, str, str], ...]] = (
    ("absolute_humidity_extract_air", "extract_air_temperature", "humidity_extract_air"),
    ("absolute_humidity_supply_air", "supply_air_temperature", "humidity_supply_air"),
)

# Sensors that define a profile. Only the app's register map knows the other two
# (docs/dev/MELTEM.md), so a placeholder there says nothing about the profile.
PROFILE_SENSORS: Final[frozenset[str]] = frozenset(
    {"humidity_extract_air", "humidity_supply_air", "co2_extract_air", "voc_supply_air"}
)


def placeholder_sensors(room: RoomConfig) -> frozenset[str]:
    """Return the profile sensors of a unit that can report a "no sensor" placeholder."""

    return frozenset(
        name
        for name, _component, profiles in _AIR_QUALITY_FIELDS
        if name in PROFILE_SENSORS
        and name in PLAUSIBLE_RANGES
        and room.profile in profiles
        and room.supports(name)
    )


type _BackoffKey = tuple[int, str]


@dataclass(slots=True, frozen=True)
class _FieldRead:
    """Where one due ``RoomState`` field is read from."""

    component: str
    attribute: str
    group: str


@dataclass(slots=True)
class _ReadJob:
    """Per-group outcome tracking for one room read."""

    errors: dict[str, str] = field(default_factory=dict)
    skipped_groups: set[str] = field(default_factory=set)
    # Groups with no valid answer, rather than an exception response from the unit.
    timeouts: set[str] = field(default_factory=set)
    # Set once the unit timed out; the rest of the job is skipped then.
    silent_error: ModbusError | None = None
    attempted_groups: set[str] = field(default_factory=set)
    value_groups: set[str] = field(default_factory=set)
    unit_success_groups: set[str] = field(default_factory=set)
    missing_sensor_values: set[str] = field(default_factory=set)
    sensor_values: set[str] = field(default_factory=set)

    def skip(self, groups: tuple[str, ...]) -> None:
        """Keep existing health unchanged when a component is backed off."""

        self.skipped_groups.update(groups)

    def record_error(self, groups: tuple[str, ...], error: Exception | str) -> None:
        """Keep the first swallowed error of each affected group."""

        for group in groups:
            self.errors.setdefault(group, str(error))
            if isinstance(error, NO_ANSWER_ERRORS):
                self.timeouts.add(group)


@dataclass(slots=True)
class _ReadBackoff:
    """Growing pause per ``(slave, component)`` for reads a unit refuses."""

    start_seconds: float = _OPTIONAL_READ_BACKOFF_START_SECONDS
    max_seconds: float = _OPTIONAL_READ_BACKOFF_MAX_SECONDS
    max_failures: int = _OPTIONAL_READ_BACKOFF_MAX_FAILURES
    failures: dict[_BackoffKey, int] = field(default_factory=dict)
    until: dict[_BackoffKey, float] = field(default_factory=dict)

    def is_active(self, key: _BackoffKey) -> bool:
        """Return whether the read is still paused."""

        paused_until = self.until.get(key)
        if paused_until is None:
            return False
        if time.monotonic() >= paused_until:
            del self.until[key]
            return False
        return True

    def mark_failure(self, key: _BackoffKey, *, now: float | None = None) -> None:
        """Pause the read twice as long as last time, up to the maximum."""

        failures = min(self.failures.get(key, 0) + 1, self.max_failures)
        self.failures[key] = failures
        base = time.monotonic() if now is None else now
        self.until[key] = base + min(
            self.max_seconds,
            self.start_seconds * 2 ** (failures - 1),
        )

    def clear(self, key: _BackoffKey) -> None:
        self.failures.pop(key, None)
        self.until.pop(key, None)

    def clear_slave(self, slave: int) -> None:
        for key in [k for k in self.failures if k[0] == slave]:
            self.failures.pop(key, None)
        for key in [k for k in self.until if k[0] == slave]:
            self.until.pop(key, None)

    def clear_all(self) -> None:
        self.failures.clear()
        self.until.clear()


class MeltemModbusClient:
    """Async access to every Meltem unit behind one gateway.

    ``unit_factory`` hands out one ``ModbusUnit`` per Modbus address; all of
    them share one retry policy. Reads and writes are serialized by the
    coordinator, and the link serializes the requests themselves.
    """

    def __init__(
        self,
        unit_factory: Callable[[int], ModbusUnit],
        *,
        port: str,
        max_requests_per_second: float | None = None,
        on_request: Callable[[RequestOutcome], None] | None = None,
        on_link_recycle: Callable[[], None] | None = None,
        message_spacing: float = REQUEST_GAP_SECONDS,
        timeout: float = FIXED_TIMEOUT,
    ) -> None:
        self._unit_factory = unit_factory
        self._port = port
        self._message_spacing = message_spacing
        self._timeout = timeout
        self._policy = new_transport_policy(
            timeout=timeout,
            on_request=on_request,
            on_link_recycle=on_link_recycle,
        )
        if max_requests_per_second is not None:
            self.update_request_rate(max_requests_per_second)
        self._units: dict[int, ModbusUnit] = {}
        self._gateway_device: MeltemGateway | None = None
        self._devices: dict[tuple[int, str], MeltemRoomDevice] = {}
        self._component_backoff = _ReadBackoff(
            start_seconds=_COMPONENT_READ_BACKOFF_START_SECONDS,
            max_seconds=_COMPONENT_READ_BACKOFF_MAX_SECONDS,
            max_failures=_COMPONENT_READ_BACKOFF_MAX_FAILURES,
        )
        # Avoid repeatedly polling a status block that a unit refuses.
        self._mode_backoff = _ReadBackoff()
        # Mode registers an interrupted command wrote without its commit (HW-8).
        self._staged_mode_registers: dict[int, frozenset[str]] = {}
        # Tag ID whose 40949..40952 write sequence was interrupted mid-flight.
        self._staged_tag_ids: dict[int, int] = {}

    def staged_tag_id(self, slave: int) -> int | None:
        """Return the tag ID left staged by an interrupted 40949..40952 write, if any."""

        return self._staged_tag_ids.get(slave)

    def clear_slave_state(self, slave: int) -> None:
        """Clear cached staged registers, read backoffs, and transport state for one unit."""

        self._staged_mode_registers.pop(slave, None)
        self._staged_tag_ids.pop(slave, None)
        self._component_backoff.clear_slave(slave)
        self._mode_backoff.clear_slave(slave)
        self._policy.clear_unit_state(slave)

    def clear_after_gateway_reboot(self) -> None:
        """Clear staged registers, backoffs, and read quarantine after a gateway reboot."""

        self._staged_mode_registers.clear()
        self._staged_tag_ids.clear()
        self._component_backoff.clear_all()
        self._mode_backoff.clear_all()
        self._policy.clear_read_quarantine()

    def seconds_since_successful_read(self, slave: int) -> float | None:
        """Return the age of the last answered register read for one unit.

        Every optional read swallows its error, so this is the only reliable
        signal that a unit behind the gateway went silent.
        """

        return self._policy.seconds_since_read_answer(slave)

    def read_quarantined(self, slave: int) -> bool:
        """Return whether an unanswered read has not yet been cleared by a unit response."""

        return self._policy.read_quarantined(slave)

    def transport_diagnostics(self) -> dict[str, float | int | None]:
        """Return the health counters of the gateway link."""

        return self._policy.diagnostics()

    def update_request_rate(self, max_requests_per_second: float) -> None:
        """Apply the shared read-telegram limit, including retries."""

        self._policy.update_request_rate(max_requests_per_second)

    def shutdown(self) -> None:
        """Reject every later operation, so a late readback cannot reach the link."""

        self._policy.shutdown()

    def unit_for(self, slave: int) -> ModbusUnit:
        """Return the unit handle the client itself uses for ``slave``.

        Raw reads through it share the client's request-rate limit and read
        quarantine; the gateway tools use it for register snapshots.
        """

        return self._unit(slave)

    def _unit(self, slave: int) -> ModbusUnit:
        unit = self._units.get(slave)
        if unit is None:
            unit = self._units[slave] = prepare_unit(
                self._unit_factory(slave),
                slave,
                self._policy,
                message_spacing=self._message_spacing,
                timeout=self._timeout,
            )
        return unit

    def _gateway(self) -> MeltemGateway:
        if self._gateway_device is None:
            self._gateway_device = MeltemGateway(self._unit(DEFAULT_GATEWAY_DEVICE_ID))
        return self._gateway_device

    def _room_device(self, room: RoomConfig) -> MeltemRoomDevice:
        key = (room.slave, room.profile)
        device = self._devices.get(key)
        if device is None:
            device = self._devices[key] = MeltemRoomDevice(
                self._unit(room.slave),
                exhaust_temperature_only=room.profile in PLAIN_PROFILES,
                has_co2=room.profile in CO2_PROFILES,
            )
        return device

    def _ensure_open(self) -> None:
        if self._policy.closed:
            raise MeltemConnectionError(f"Meltem gateway client on {self._port} was shut down")

    @asynccontextmanager
    async def _gateway_operation(
        self, description: str, *, slave: int | None = None
    ) -> AsyncIterator[None]:
        """Run one gateway operation and translate its errors."""

        self._ensure_open()
        try:
            yield
        except MeltemModbusError:
            raise
        except ModbusError as err:
            unit = self._units.get(slave) if slave is not None else None
            raise translate_modbus_error(
                err,
                unit,
                quarantined_message=f"Skipped {description} because reads are paused: {err}",
                connection_message=(
                    f"Lost the Meltem gateway on {self._port} while {description}: {err}"
                ),
                modbus_message=f"Modbus error while {description}: {err}",
            ) from err
        except Exception:
            _LOGGER.exception("Unexpected error while %s", description)
            raise

    # ------------------------------------------------------------------
    #  Gateway operations
    # ------------------------------------------------------------------

    async def _read_gateway[T](
        self, description: str, read: Callable[[MeltemGateway], Awaitable[T]]
    ) -> T:
        async with self._gateway_operation(description, slave=DEFAULT_GATEWAY_DEVICE_ID):
            return await read(self._gateway())

    async def async_read_gateway_uptime(self) -> int:
        """Read the gateway's uptime register pair."""

        return await self._read_gateway(
            "reading gateway uptime", lambda gateway: gateway.async_read_uptime()
        )

    async def async_read_gateway_node_count(self) -> int:
        """Read how many devices are registered with the gateway."""

        return await self._read_gateway(
            "reading gateway device count", lambda gateway: gateway.async_read_node_count()
        )

    async def async_read_gateway_rf_statistics(self) -> GatewayRfStatistics:
        """Read the gateway's hourly RF message counters and load."""

        return await self._read_gateway(
            "reading gateway RF statistics", lambda gateway: gateway.async_read_rf_statistics()
        )

    async def async_read_gateway_mac(self) -> str:
        """Read the gateway's Ethernet MAC address."""

        return await self._read_gateway(
            "reading gateway MAC address", lambda gateway: gateway.async_read_mac()
        )

    async def async_read_gateway_utc_clock(self) -> int:
        """Read the gateway's UTC clock register pair."""

        return await self._read_gateway(
            "reading gateway UTC clock", lambda gateway: gateway.async_read_utc_clock()
        )

    async def async_read_gateway_identity(self) -> GatewayIdentityInfo:
        """Read the gateway's identity, firmware build date, and product name."""

        return await self._read_gateway(
            "reading gateway identity", lambda gateway: gateway.async_read_identity()
        )

    async def async_read_gateway_clock_status(self) -> GatewayClockStatus:
        """Read the gateway's UTC/local clock, uptime, DST type, and TZ offset block."""

        return await self._read_gateway(
            "reading gateway clock status", lambda gateway: gateway.async_read_clock_status()
        )

    async def async_write_gateway_time_settings(
        self, dst_type: int, tz_offset_minutes: int
    ) -> None:
        """Write the gateway's DST mode (``41021``) and signed TZ offset (``41022``)."""

        async with self._gateway_operation(
            "writing gateway time settings", slave=DEFAULT_GATEWAY_DEVICE_ID
        ):
            await self._gateway().async_write_time_settings(dst_type, tz_offset_minutes)

    async def async_soft_reboot_gateway(self) -> None:
        """Send a non-destructive soft-reboot command (``41107 = 12345``) to the gateway."""

        async with self._gateway_operation(
            "soft-rebooting the gateway", slave=DEFAULT_GATEWAY_DEVICE_ID
        ):
            await self._gateway().async_soft_reboot()

    async def async_abort_gateway_binding(self) -> None:
        """Abort any active RF binding operation on the gateway."""

        async with self._gateway_operation(
            "aborting gateway binding", slave=DEFAULT_GATEWAY_DEVICE_ID
        ):
            await self._gateway().async_abort_binding()

    async def async_write_binding_product_id(self, product_id: int) -> None:
        """Write the 32-bit target product ID into gateway binding registers ``43000..43001``."""

        async with self._gateway_operation(
            "writing gateway binding product ID", slave=DEFAULT_GATEWAY_DEVICE_ID
        ):
            await self._gateway().async_write_binding_product_id(product_id)

    async def async_write_binding_serial(self, serial: int) -> None:
        """Write the 32-bit target serial into gateway binding registers ``43002..43003``."""

        async with self._gateway_operation(
            "writing gateway binding serial", slave=DEFAULT_GATEWAY_DEVICE_ID
        ):
            await self._gateway().async_write_binding_serial(serial)

    async def async_create_gateway_node(self, slave: int) -> None:
        """Allocate an unbound virtual node at ``slave`` on the gateway."""

        async with self._gateway_operation(
            f"creating gateway node {slave}", slave=DEFAULT_GATEWAY_DEVICE_ID
        ):
            await self._gateway().async_create_node(slave)

    async def async_start_gateway_binding(
        self, slave: int, *, mode: Literal["p2p", "broadcast"]
    ) -> None:
        """Start P2P or broadcast RF binding on ``slave``."""

        async with self._gateway_operation(
            f"starting {mode} gateway binding for node {slave}",
            slave=DEFAULT_GATEWAY_DEVICE_ID,
        ):
            await self._gateway().async_start_binding(slave, mode=mode)

    async def async_remove_gateway_node(self, slave: int) -> None:
        """Remove a virtual RF node at ``slave`` from the gateway."""

        async with self._gateway_operation(
            f"removing gateway node {slave}", slave=DEFAULT_GATEWAY_DEVICE_ID
        ):
            await self._gateway().async_remove_node(slave)

    async def async_read_gateway_binding_status(self) -> int:
        """Read the gateway's RF binding status register ``43900``."""

        return await self._read_gateway(
            "reading gateway binding status",
            lambda gateway: gateway.async_read_binding_status(),
        )

    def _raw_unit_device(self, slave: int) -> MeltemRoomDevice:
        return MeltemRoomDevice(
            self._unit(slave),
            exhaust_temperature_only=True,
            has_co2=False,
        )

    async def async_read_unit_software_build_date(self, slave: int) -> str | None:
        """Read one unit's firmware build date from ``40009..40010``."""

        async with self._gateway_operation(
            f"reading firmware build date for unit {slave}", slave=slave
        ):
            return await self._raw_unit_device(slave).async_read_software_build_date()

    async def async_read_unit_received_product_id(self, slave: int) -> int | None:
        """Read one unit's RF-received product ID from ``40021..40022``."""

        async with self._gateway_operation(
            f"reading received product ID for unit {slave}", slave=slave
        ):
            return await self._raw_unit_device(slave).async_read_received_product_id()

    async def async_read_unit_software_version(self, slave: int) -> int | None:
        """Read one unit's firmware version from ``40004``."""

        async with self._gateway_operation(
            f"reading firmware version for unit {slave}", slave=slave
        ):
            return await self._raw_unit_device(slave).async_read_software_version()

    async def async_read_unit_app_setup_code(self, slave: int) -> str | None:
        """Read one unit's six-digit DataMatrix code by Modbus address."""

        async with self._gateway_operation(f"reading app setup code for unit {slave}", slave=slave):
            return await self._raw_unit_device(slave).async_read_app_setup_code()

    async def async_validate_gateway(self) -> None:
        """Read the gateway's node count once to prove the link works.

        The gateway unit is acquired before the error translation, so a
        conflicting link configuration surfaces unchanged.
        """

        self._ensure_open()
        gateway = self._gateway()
        async with self._gateway_operation(
            "validating the gateway", slave=DEFAULT_GATEWAY_DEVICE_ID
        ):
            await gateway.async_read_node_count()

    async def async_disconnect_gateway(self) -> None:
        """Release the live connection so a replacement endpoint can be checked."""

        async with self._gateway_operation("disconnecting the gateway"):
            try:
                await self._unit(DEFAULT_GATEWAY_DEVICE_ID).disconnect()
            except ModbusConnectionError as err:
                _LOGGER.debug("Dropping the Meltem gateway link failed: %s", err)
            finally:
                self._policy.clear_read_quarantine()

    async def discover_gateway_units(
        self, start: int, end: int, *, strict: bool = False
    ) -> list[int]:
        """Discover configured unit addresses using the current gateway link.

        With ``strict`` a failed read raises instead of reporting no units.
        """

        async with self._gateway_operation("discovering units"):
            return await discover_gateway_nodes(
                self._unit(DEFAULT_GATEWAY_DEVICE_ID),
                self._port,
                start=start,
                end=end,
                strict=strict,
            )

    async def probe_slave_details(
        self,
        slave: int,
    ) -> UnitProbeResult:
        """Probe one configured unit using the current gateway link."""

        async with self._gateway_operation(f"probing unit {slave}"):
            return await detect_slave_details(self._unit(slave))

    # ------------------------------------------------------------------
    #  Room reads
    # ------------------------------------------------------------------

    async def async_read_room_app_setup_code(self, room: RoomConfig) -> str | None:
        """Read one room's DataMatrix code without adding it to regular polling."""

        async with self._gateway_operation(
            f"reading app setup code for room {room.key}", slave=room.slave
        ):
            return await self._room_device(room).async_read_app_setup_code()

    async def async_read_external_input_setting(self, room: RoomConfig, key: str) -> int:
        """Read one documented external-input setting without changing it."""

        if key not in EXTERNAL_INPUT_REGISTERS:
            raise MeltemModbusError(f"Unknown external input setting {key!r}")
        async with self._gateway_operation(f"reading {key} for room {room.key}", slave=room.slave):
            register = self._room_device(room).external_input(key)
            await register.async_update()
        value = register.value
        minimum, maximum, _step = EXTERNAL_INPUT_LIMITS[key]
        if value is None or not minimum <= value <= maximum:
            raise MeltemModbusError(f"Invalid {key} readback: {value}")
        return int(value)

    async def read_room_state(
        self,
        room: RoomConfig,
        previous_state: RoomState | None = None,
        refresh_plan: RefreshPlan | None = None,
        *,
        disabled_entities: frozenset[str] = frozenset(),
    ) -> RoomState:
        """Read one room like ``read_room`` and return only its state."""

        return (
            await self.read_room(
                room,
                previous_state,
                refresh_plan,
                disabled_entities=disabled_entities,
            )
        ).state

    async def read_room(
        self,
        room: RoomConfig,
        previous_state: RoomState | None = None,
        refresh_plan: RefreshPlan | None = None,
        *,
        disabled_entities: frozenset[str] = frozenset(),
    ) -> RoomRead:
        """Read all relevant state for one room and report what the read did.

        ``RefreshPlan`` decides which groups are due in the current scheduler
        tick. Values outside the plan are copied forward from ``previous_state``.
        """

        previous_state = EMPTY_ROOM_STATE if previous_state is None else previous_state
        refresh_plan = RefreshPlan() if refresh_plan is None else refresh_plan

        async with self._gateway_operation(f"reading room {room.key}"):
            if self._policy.read_delayed(room.slave):
                return RoomRead(previous_state, ReadJobOutcome())
            device = self._room_device(room)
            job = _ReadJob()
            answered_before = self._policy.answered_requests
            due = _due_fields(room, refresh_plan, disabled_entities=disabled_entities)
            updated = await self._poll(device, _due_reads(due), job, slave=room.slave)
            fresh = _fresh_values(device, due, updated, job)
            state = replace(previous_state, **fresh) if fresh else previous_state
            if refresh_plan.refresh_airflow:
                block = await self._read_mode_block(
                    room, device, job, disabled_entities=disabled_entities
                )
                if block is not None or "airflow" in updated:
                    state = apply_mode_read(room, state, block)
            answered = self._policy.answered_requests > answered_before
            supported_groups = refresh_plan.read_groups_for(
                room, disabled_entities=disabled_entities
            )
            health_updates = _updated_read_health(previous_state, supported_groups, job)
            recorded = frozenset(health_updates)
            supported = frozenset(supported_groups)
            return RoomRead(
                state.with_read_health_updates(health_updates),
                ReadJobOutcome(
                    attempted_groups=frozenset(job.attempted_groups) & supported,
                    recorded_groups=recorded,
                    errors={group: job.errors[group] for group in recorded if group in job.errors},
                    answered=answered,
                    value_groups=frozenset(job.value_groups) & supported,
                    unit_success_groups=frozenset(job.unit_success_groups) & supported,
                    missing_sensor_values=frozenset(job.missing_sensor_values),
                    sensor_values=frozenset(job.sensor_values),
                ),
            )

    async def read_balanced_target_readback(self, room: RoomConfig) -> int | None:
        """Read the exact set-side airflow target used to confirm balanced writes.

        Returns ``None`` when the register holds no raw ``0..200`` airflow, for
        example a quick-mode code that the app or keypad wrote after the write.
        """

        async with self._gateway_operation(
            f"reading balanced airflow target register {REGISTER_CURRENT_LEVEL} for room {room.key}",
            slave=room.slave,
        ):
            readback = self._room_device(room).current_level_readback
            await readback.async_update()
            raw_level = readback.value
        if raw_level is None or not 0 <= raw_level <= RAW_AIRFLOW_MAX:
            return None
        return scale_raw_level_to_airflow(room, int(raw_level))

    def _record_component_poll_outcome(
        self,
        *,
        slave: int,
        component: str,
        groups: tuple[str, ...],
        error: Exception | None,
        updated: bool,
        job: _ReadJob,
        finished_at: float,
    ) -> None:
        if updated:
            job.attempted_groups.update(groups)
            self._component_backoff.clear((slave, component))
            if component not in _BRIDGE_RF_COMPONENTS:
                job.unit_success_groups.update(groups)
            return
        if error is None or isinstance(error, ReadQuarantinedError):
            job.skip(groups)
            return
        job.attempted_groups.update(groups)
        job.record_error(groups, error)
        if isinstance(error, NO_ANSWER_ERRORS):
            job.silent_error = error
        if isinstance(error, AcknowledgeError) or (
            component in _OPTIONAL_DIAGNOSTIC_COMPONENTS and isinstance(error, ModbusExceptionError)
        ):
            self._component_backoff.mark_failure((slave, component), now=finished_at)
        else:
            self._component_backoff.clear((slave, component))

    async def _poll(
        self,
        device: MeltemRoomDevice,
        reads: dict[str, tuple[str, ...]],
        job: _ReadJob,
        *,
        slave: int,
    ) -> set[str]:
        """Read the due components and record failures per health group.

        ``reads`` maps each component to the health groups its outcome counts
        for. A timeout or protocol error means there was no valid answer, so
        the mode reads are skipped. A timeout before anything answered also
        stops the poll itself instead of timing out once per block.
        """

        if not reads:
            return set()
        active_reads: dict[str, tuple[str, ...]] = {}
        for component, groups in reads.items():
            if self._component_backoff.is_active((slave, component)):
                job.skip(groups)
                continue
            active_reads[component] = groups
        if not active_reads:
            return set()

        try:
            report = await device.async_poll(list(active_reads))
        except ModbusConnectionError:
            for component in active_reads:
                self._component_backoff.clear((slave, component))
            raise
        except NO_ANSWER_ERRORS as err:
            job.silent_error = err
            for component, groups in active_reads.items():
                self._component_backoff.clear((slave, component))
                job.attempted_groups.update(groups)
                job.record_error(groups, err)
            return set()
        finished_at = time.monotonic()
        for component, groups in active_reads.items():
            self._record_component_poll_outcome(
                slave=slave,
                component=component,
                groups=groups,
                error=report.failed.get(component),
                updated=component in report.updated,
                job=job,
                finished_at=finished_at,
            )
        return report.updated

    # ------------------------------------------------------------------
    #  Writes
    # ------------------------------------------------------------------

    async def async_write_external_input_setting(
        self, room: RoomConfig, key: str, value: int
    ) -> int:
        """Write one documented external-input setting register."""

        stepped = normalize_external_input_setting(key, value)
        async with self._gateway_operation(f"writing {key} for room {room.key}", slave=room.slave):
            register = self._room_device(room).external_input(key)
            await register.write("value", stepped)
        return stepped

    async def write_level(
        self,
        room: RoomConfig,
        level: int,
        *,
        clear_intensive: bool = False,
        clear_stale_scheduler: bool = False,
    ) -> None:
        """Write off/manual mode and target level for one room."""

        mode = OPERATION_MODE_OFF if level <= 0 else OPERATION_MODE_MANUAL
        await self._write_mode_registers(
            room,
            "writing level",
            *operating_mode_writes(
                room,
                mode,
                level,
                level,
                clear_intensive=clear_intensive,
                clear_stale_scheduler=clear_stale_scheduler,
            ),
        )

    async def write_unbalanced_levels(
        self,
        room: RoomConfig,
        supply_level: int,
        extract_level: int,
        *,
        clear_intensive: bool = False,
        clear_stale_scheduler: bool = False,
    ) -> None:
        """Write unbalanced mode with separate supply and extract levels."""

        await self._write_mode_registers(
            room,
            "writing unbalanced levels",
            *operating_mode_writes(
                room,
                OPERATION_MODE_UNBALANCED,
                supply_level,
                extract_level,
                clear_intensive=clear_intensive,
                clear_stale_scheduler=clear_stale_scheduler,
            ),
        )

    async def write_operating_mode(
        self,
        room: RoomConfig,
        operation_mode: str,
        balanced_level: int,
        extract_level: int,
        *,
        clear_intensive: bool = False,
        clear_stale_scheduler: bool = False,
    ) -> None:
        """Write one operating mode using the documented control registers."""

        await self._write_mode_registers(
            room,
            "writing operating mode",
            *operating_mode_writes(
                room,
                operation_mode,
                balanced_level,
                extract_level,
                clear_intensive=clear_intensive,
                clear_stale_scheduler=clear_stale_scheduler,
            ),
        )

    async def write_preset_mode(
        self,
        room: RoomConfig,
        preset_mode: str,
        *,
        clear_stale_scheduler: bool = False,
    ) -> None:
        """Write one confirmed app-style preset mode."""

        await self._write_mode_registers(
            room,
            "writing preset mode",
            *preset_mode_writes(room, preset_mode, clear_stale_scheduler=clear_stale_scheduler),
        )

    async def clear_intensive(
        self,
        room: RoomConfig,
        *,
        base_state: RoomState | None = None,
        clear_stale_scheduler: bool = False,
    ) -> None:
        """Cancel a running intensive override and restore the known base mode.

        When ``base_state`` carries a known pre-override mode, writing it back
        to ``41120..41122`` alongside ``41123/41124 = 0`` ensures the unit exits
        intensive even when ``41120..41121`` were unwritten or zeroed by an app
        command, and overwrites any stale staged base registers.
        """

        await self._write_mode_registers(
            room,
            "clearing intensive mode",
            *clear_intensive_writes(room, base_state, clear_stale_scheduler=clear_stale_scheduler),
        )

    async def write_time_program(
        self,
        room: RoomConfig,
        enabled: bool,
        *,
        clear_stale_intensive: bool = False,
    ) -> None:
        """Enable or disable the weekly time program via ``41126`` + ``41132 = 0``."""

        await self._write_mode_registers(
            room,
            "writing time program",
            *time_program_writes(enabled, clear_stale_intensive=clear_stale_intensive),
        )

    # ------------------------------------------------------------------
    #  Persistent device settings & weekly schedule CRUD
    # ------------------------------------------------------------------

    async def read_device_setting(self, room: RoomConfig, tag_id: int) -> DeviceSettingValue:
        """Read one allowlisted persistent device setting tag for ``room``."""

        self._ensure_open()
        return await async_read_device_setting(
            self._room_device(room),
            self._policy,
            self._unit(room.slave),
            room,
            tag_id,
            staged_tag_ids=self._staged_tag_ids,
        )

    async def async_read_diagnostic_tag(self, room: RoomConfig, tag_id: int) -> int:
        """Read one read-only diagnostic tag (for example Tag 33) for ``room``."""

        self._ensure_open()
        return await async_read_diagnostic_tag(
            self._room_device(room),
            self._policy,
            self._unit(room.slave),
            room,
            tag_id,
        )

    async def write_device_setting(
        self,
        room: RoomConfig,
        tag_id: int,
        value: DeviceSettingValue,
    ) -> DeviceSettingValue:
        """Write one allowlisted persistent device setting tag and verify readback."""

        self._ensure_open()
        return await async_write_device_setting(
            self._room_device(room),
            self._policy,
            self._unit(room.slave),
            room,
            tag_id,
            value,
            staged_tag_ids=self._staged_tag_ids,
        )

    async def read_schedule_slot(self, room: RoomConfig, slot: int) -> ScheduleSwitchPoint | None:
        """Read one weekly schedule slot ``0..41``, returning ``None`` if empty."""

        self._ensure_open()
        return await async_read_schedule_slot(
            self._room_device(room), self._policy, self._unit(room.slave), room, slot
        )

    async def read_schedule(self, room: RoomConfig) -> list[ScheduleSwitchPoint]:
        """Read all compacted weekly schedule switchpoints, stopping at the first empty slot."""

        self._ensure_open()
        return await async_read_schedule(
            self._room_device(room), self._policy, self._unit(room.slave), room
        )

    async def add_schedule_point(self, room: RoomConfig, point: ScheduleSwitchPoint) -> None:
        """Add one weekly schedule switchpoint to ``room``."""

        self._ensure_open()
        await async_add_schedule_point(
            self._room_device(room), self._policy, self._unit(room.slave), room, point
        )

    async def edit_schedule_point(
        self,
        room: RoomConfig,
        slot: int,
        point: ScheduleSwitchPoint,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> None:
        """Edit one weekly schedule switchpoint in place or via DELETE + ADD."""

        self._ensure_open()
        await async_edit_schedule_point(
            self._room_device(room),
            self._policy,
            self._unit(room.slave),
            room,
            slot,
            point,
            expected_timestamp=expected_timestamp,
        )

    async def delete_schedule_point(
        self,
        room: RoomConfig,
        slot: int,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> None:
        """Verify and delete one weekly schedule switchpoint."""

        self._ensure_open()
        await async_delete_schedule_point(
            self._room_device(room),
            self._policy,
            self._unit(room.slave),
            room,
            slot,
            expected_timestamp=expected_timestamp,
        )

    async def clear_schedule(self, room: RoomConfig) -> None:
        """Clear all weekly schedule switchpoints on ``room``."""

        self._ensure_open()
        await async_clear_schedule(
            self._room_device(room), self._policy, self._unit(room.slave), room
        )

    async def write_control_setting(
        self,
        room: RoomConfig,
        setting_key: str,
        value: int,
    ) -> int:
        """Write one humidity/CO2 control setting register."""

        stepped = normalize_control_setting(setting_key, value)
        if room.profile not in ENTITY_PROFILES[setting_key]:
            raise MeltemModbusError(
                f"Unsupported control setting {setting_key!r} for room {room.key}"
            )
        async with self._gateway_operation(
            f"writing control setting for room {room.key}", slave=room.slave
        ):
            await self._room_device(room).control_settings.write(setting_key, stepped)
        # Allow the coordinator's immediate confirmation read after this write.
        self._component_backoff.clear((room.slave, "control_settings"))
        return stepped

    async def _write_mode_registers(
        self, room: RoomConfig, action: str, *writes: ModeWrite
    ) -> None:
        """Write mode registers in order, then activate them with APPLY.

        A register written before an interrupted command stays staged on the
        unit and takes effect with the next APPLY, so a later command that does
        not write it again logs a warning (HW-8).
        """

        staged = self._staged_mode_registers.get(room.slave, frozenset())
        written: list[str] = []
        try:
            async with self._gateway_operation(f"{action} for room {room.key}", slave=room.slave):
                device = self._room_device(room)
                for name, value in writes:
                    try:
                        await device.mode.write(name, value)
                    except ModbusExceptionError:
                        # The unit refused this register, so it holds nothing staged.
                        raise
                    except BaseException:
                        # A write without a response may still have reached the unit.
                        written.append(name)
                        raise
                    written.append(name)
                if left_over := staged - {name for name, _ in writes}:
                    _LOGGER.warning(
                        "Room %s (slave %s): %s also applies %s, left staged by an "
                        "interrupted command",
                        room.key,
                        room.slave,
                        action,
                        ", ".join(sorted(left_over)),
                    )
                await device.command.write("apply", 0)
        except BaseException:
            if written:
                self._staged_mode_registers[room.slave] = staged | frozenset(written)
            raise
        self._staged_mode_registers.pop(room.slave, None)
        # Let the post-write readback try a refused or warming-up status map again.
        self._mode_backoff.clear((room.slave, "mode_status"))
        self._component_backoff.clear((room.slave, "mode_status"))

    # ------------------------------------------------------------------
    #  Mode family (optional reads with backoff)
    # ------------------------------------------------------------------

    async def _read_mode_block(
        self,
        room: RoomConfig,
        device: MeltemRoomDevice,
        job: _ReadJob,
        *,
        disabled_entities: frozenset[str] = frozenset(),
    ) -> ModeRead | None:
        """Read the read-only current-state map, backing off on exception responses.

        The set registers at 41120..41124 remain the write interface. A timeout
        or protocol error skips the rest of the job. Transient ``0x05``
        acknowledgements use the short component backoff (10..60 s) so newly
        bound units warm up smoothly without waiting 30..300 s.
        """

        if not room.supports_any(_MODE_ENTITY_KEYS - disabled_entities):
            return None
        key = (room.slave, "mode_status")
        if self._mode_backoff.is_active(key) or self._component_backoff.is_active(key):
            job.skip(_MODE_GROUPS)
            return None
        if job.silent_error is not None:
            job.record_error(_MODE_GROUPS, job.silent_error)
            return None

        status = device.mode_status
        try:
            await status.async_update()
        except ModbusConnectionError:
            raise
        except ReadQuarantinedError:
            job.skip(_MODE_GROUPS)
            return None
        except ModbusError as err:
            job.attempted_groups.update(_MODE_GROUPS)
            if isinstance(err, NO_ANSWER_ERRORS):
                job.silent_error = err
            elif isinstance(err, AcknowledgeError):
                self._component_backoff.mark_failure(key)
            elif isinstance(err, ModbusExceptionError):
                self._mode_backoff.mark_failure(key)
            job.record_error(_MODE_GROUPS, err)
            return None

        job.attempted_groups.update(_MODE_GROUPS)
        if (
            status.mode is None
            or status.current_level is None
            or status.extract_target_level is None
            or status.override_mode is None
            or status.override_current_level is None
            or status.override_extract_target_level is None
            or status.scheduler_state is None
        ):
            job.record_error(_MODE_GROUPS, "Invalid mode status readback")
            return None

        self._mode_backoff.clear(key)
        self._component_backoff.clear(key)
        job.unit_success_groups.update(_MODE_GROUPS)
        return ModeRead(
            mode=int(status.mode),
            current_level=int(status.current_level),
            extract_target_level=int(status.extract_target_level),
            override_mode=int(status.override_mode),
            override_current_level=int(status.override_current_level),
            override_extract_target_level=int(status.override_extract_target_level),
            scheduler_state=int(status.scheduler_state),
        )


# ----------------------------------------------------------------------
#  Read planning
# ----------------------------------------------------------------------


def _due_fields(
    room: RoomConfig,
    plan: RefreshPlan,
    *,
    disabled_entities: frozenset[str] = frozenset(),
) -> dict[str, _FieldRead]:
    """Map every ``RoomState`` field this plan reads to where it comes from.

    The order is the gateway's usual read order: each component is read at the
    position of its first due field.
    """

    due: dict[str, _FieldRead] = {}

    def add(
        name: str,
        component: str,
        group: str,
        when: bool,
        *,
        attribute: str | None = None,
        gated: bool = True,
    ) -> None:
        if when and (not gated or (room.supports(name) and name not in disabled_entities)):
            due[name] = _FieldRead(component, attribute or name, group)

    extended = room.profile not in PLAIN_PROFILES
    merged_air_quality = room.profile in VOC_PROFILES
    temperatures = plan.refresh_temperatures
    environment = plan.refresh_environment

    add("extract_air_flow", "airflow", "flow", plan.refresh_airflow)
    add("supply_air_flow", "airflow", "flow", plan.refresh_airflow)
    add("exhaust_temperature", "temperatures", "temperature", temperatures)
    add("outdoor_air_temperature", "temperatures", "temperature", extended and temperatures)
    add("extract_air_temperature", "temperatures", "temperature", extended and temperatures)
    add("supply_air_temperature", "supply_temperature", "temperature", extended and temperatures)
    # A separate group, so a refused air-quality read leaves the temperatures available.
    for name, component, profiles in _AIR_QUALITY_FIELDS:
        target_component = "air_quality" if merged_air_quality else component
        add(
            name,
            target_component,
            "air_quality",
            environment and room.profile in profiles,
            attribute="value" if target_component == "supply_air_quality" else name,
        )
    add("error_status", "status", "status", plan.refresh_status)
    add("frost_protection_active", "status", "status", plan.refresh_status)
    add("filter_change_due", "status", "filter", plan.refresh_filter)
    add(
        "days_until_filter_change",
        "days_until_filter_change",
        "filter",
        plan.refresh_filter,
        attribute="value",
    )
    add(
        "operating_hours",
        "operating_hours",
        "hours",
        plan.refresh_operating_hours,
        attribute="value",
    )
    add(
        "fan_motor_hours",
        "fan_motor_hours",
        "fan_hours",
        plan.refresh_operating_hours,
        attribute="value",
    )
    # Feeds the device info, not an entity, so no supported key gates it.
    add(
        "software_version",
        "software_version",
        "hours",
        plan.refresh_operating_hours,
        attribute="value",
        gated=False,
    )
    for key in CONTROL_SETTING_REGISTERS:
        add(
            key,
            "control_settings",
            "control_settings",
            plan.refresh_control_settings and room.profile in ENTITY_PROFILES[key],
        )
    add("rf_last_seen_age_seconds", "rf_status", "rf_last_seen", plan.refresh_status)
    add("rf_comm_status", "rf_status", "rf_last_seen", plan.refresh_status)
    add(
        "device_fault",
        "device_fault",
        "device_fault",
        plan.refresh_rf_diagnostics,
        attribute="value",
    )
    add(
        "value_error_status",
        "value_error_status",
        "value_error",
        plan.refresh_rf_diagnostics,
        attribute="value",
    )
    add(
        "rf_signal_strength",
        "rf_signal_strength",
        "rf_signal",
        plan.refresh_rf_diagnostics,
        attribute="value",
    )
    return due


def _due_reads(due: dict[str, _FieldRead]) -> dict[str, tuple[str, ...]]:
    """Map each component to read to the health groups its outcome counts for."""

    reads: dict[str, tuple[str, ...]] = {}
    for source in due.values():
        groups = reads.get(source.component, ())
        if source.group not in groups:
            reads[source.component] = (*groups, source.group)
    return reads


def _coerce_field_value(name: str, value: Any) -> Any:
    """Convert one validated register value to the type ``RoomState`` stores."""

    if name == "rf_last_seen_age_seconds":
        return None if value == 0xFFFF else value
    if name == "device_fault":
        return None if value == 0xFFFF else bool(value)
    if name == "value_error_status":
        return bool(value) if value in (0, 1) else None
    if name in _FLAG_FIELDS:
        return bool(value)
    return value


def _apply_nan_temperatures(
    values: dict[str, Any], nan_temperatures: list[str], job: _ReadJob
) -> None:
    """Clear partial NaN temperature fields to unknown; fail when no valid temperature arrived."""

    if not nan_temperatures:
        return
    if "temperature" in job.value_groups and "temperature" not in job.errors:
        for name in nan_temperatures:
            _LOGGER.debug("Sensor %s reports no value (NaN)", name)
            values[name] = None
        return
    job.record_error(("temperature",), f"Invalid {nan_temperatures[0]} readback: None")


def _update_absolute_humidities(
    values: dict[str, Any], due: dict[str, _FieldRead], updated: set[str]
) -> None:
    """Derive absolute humidity from fresh paired temperature and humidity readings."""

    for result_key, temperature_key, humidity_key in _ABSOLUTE_HUMIDITY_PAIRS:
        temp_source = due.get(temperature_key)
        hum_source = due.get(humidity_key)
        if (temp_source is not None and temp_source.component in updated) or (
            hum_source is not None and hum_source.component in updated
        ):
            values[result_key] = absolute_humidity(
                values.get(temperature_key), values.get(humidity_key)
            )


def _fresh_values(
    device: MeltemRoomDevice, due: dict[str, _FieldRead], updated: set[str], job: _ReadJob
) -> dict[str, Any]:
    """Return the due fields whose component answered with a usable value.

    Hardware "no sensor" sentinels — 239 or 32767 on air-quality registers, or
    IEEE-754 NaN (decoded to ``None``) on an individual temperature register —
    clear only that field to unknown instead of keeping a stale value, while the
    rest of the group stays healthy. Non-finite floats (``±Inf``), unexpected
    ``None`` readbacks, and temperature polls where every updated temperature
    register decoded to ``NaN`` still fail the read group.
    """

    values: dict[str, Any] = {}
    nan_temperatures: list[str] = []
    for name, source in due.items():
        if source.component not in updated:
            continue
        value = getattr(getattr(device, source.component), source.attribute)
        if value is None and name in _TEMPERATURE_FIELDS:
            # FloatField decodes IEEE-754 NaN (unfitted/missing sensor) to None.
            nan_temperatures.append(name)
            continue
        if value is None or (isinstance(value, float) and not math.isfinite(value)):
            job.record_error((source.group,), f"Invalid {name} readback: {value!r}")
            continue
        if name in PLAUSIBLE_RANGES:
            if not is_plausible(name, int(value)):
                _LOGGER.debug("Sensor %s reports no value (raw %r)", name, value)
                values[name] = None
                job.missing_sensor_values.add(name)
                continue
            job.sensor_values.add(name)
        coerced = _coerce_field_value(name, value)
        values[name] = coerced
        if coerced is not None and source.component not in _BRIDGE_RF_COMPONENTS:
            job.value_groups.add(source.group)
    _apply_nan_temperatures(values, nan_temperatures, job)
    _update_absolute_humidities(values, due, updated)
    return values


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _updated_read_health(
    previous_state: RoomState,
    supported_groups: tuple[str, ...],
    job: _ReadJob,
) -> dict[str, ReadHealth]:
    """Return health updates for the supported groups selected by this read plan."""

    updates: dict[str, ReadHealth] = {}
    now = _utcnow()
    now_monotonic = time.monotonic()
    for group_key in supported_groups:
        error = job.errors.get(group_key)
        if error is not None:
            updates[group_key] = previous_state.read_health_for(group_key).failed(
                now, error, timed_out=group_key in job.timeouts
            )
        elif group_key in job.attempted_groups and group_key not in job.skipped_groups:
            updates[group_key] = ReadHealth(
                last_attempt=now,
                last_successful_read=now,
                last_success_monotonic=now_monotonic,
            )
    return updates
