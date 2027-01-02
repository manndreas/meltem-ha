"""Set up the Meltem Modbus integration entry and runtime objects.

This module keeps the config-entry setup path intentionally small:
- validate the configured gateway connection and normalize a serial port path
- derive each configured room's entities from its profile
- create one shared Modbus client and one shared coordinator

The Modbus link itself belongs to Home Assistant's ``modbus`` integration,
which hands out units over a connection shared with any other integration.
All actual Modbus traffic stays in ``modbus_client.py`` and all polling
decisions stay in ``coordinator.py``.
"""

from __future__ import annotations

import contextlib
import logging
import math
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import replace
from functools import partial

from homeassistant.components.modbus import async_get_unit
from homeassistant.const import EVENT_HOMEASSISTANT_STOP, Platform
from homeassistant.core import Event, HomeAssistant
from homeassistant.exceptions import (
    ConfigEntryError,
    ConfigEntryNotReady,
    HomeAssistantError,
)
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_platform
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.typing import ConfigType, Undefined

from .const import (
    CONF_MAX_REQUESTS_PER_SECOND,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DOMAIN,
    profile_label,
)
from .coordinator import PENDING_DEVICE_NAME_RESET_KEY, MeltemDataUpdateCoordinator
from .cross_vent_favorites_store import CrossVentFavoritesStore
from .cumulative_diagnostics import CumulativeDiagnostics
from .debounced_store import DebouncedJsonStore
from .device_config_store import DeviceConfigStore
from .entity import gateway_device_info, gateway_entity_platforms, room_entity_platforms
from .filter_maintenance import FilterMaintenanceStore
from .flow_helpers import async_normalize_serial_port
from .frontend import (
    async_notify_frontend_update,
    async_setup_frontend,
    async_sync_sidebar_dashboard,
)
from .gateway_connection import (
    SerialGatewayConnection,
    gateway_connection_from_data,
)
from .identifiers import (
    gateway_entity_unique_id,
    gateway_identifiers,
    is_app_setup_code_identifier,
    room_entity_unique_id,
    room_identifier,
    room_identifiers,
)
from .issue_report import async_cache_installation_type, get_cached_installation_type
from .migration import async_migrate_entry
from .modbus_client import MeltemModbusClient
from .modbus_helpers import MeltemModbusError
from .models import (
    CoordinatorClient,
    GatewayIdentityInfo,
    MeltemIntegrationConfigEntry,
    MeltemRuntimeData,
    RoomConfig,
)
from .platforms import PLATFORMS
from .services import async_register_services
from .units import coordinator_stopping, room_config, unit_subentries

__all__ = [
    "CONFIG_SCHEMA",
    "async_migrate_entry",
    "async_remove_entry",
    "async_setup",
    "async_setup_entry",
    "async_unload_entry",
]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

_LOGGER = logging.getLogger(__name__)
_PERSISTED_STORE_CLASSES: tuple[type[DebouncedJsonStore], ...] = (
    CumulativeDiagnostics,
    FilterMaintenanceStore,
    DeviceConfigStore,
    CrossVentFavoritesStore,
)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register integration-level service actions and frontend assets."""

    async_register_services(hass)
    await async_setup_frontend(hass)
    await async_cache_installation_type(hass)
    return True


def _room_configs(entry: MeltemIntegrationConfigEntry) -> list[RoomConfig]:
    """Build the configured units; a code stored for several units identifies none of them."""

    rooms = [room_config(subentry) for subentry in unit_subentries(entry)]
    code_counts = Counter(room.app_setup_code for room in rooms if room.app_setup_code)
    ambiguous_codes = {code for code, count in code_counts.items() if count > 1}
    if not ambiguous_codes:
        return rooms
    ambiguous_keys = [room.key for room in rooms if room.app_setup_code in ambiguous_codes]
    _LOGGER.warning(
        "Units %s share one stored app setup code; ignoring it until the next rescan",
        ", ".join(ambiguous_keys),
    )
    return [
        replace(room, app_setup_code=None) if room.app_setup_code in ambiguous_codes else room
        for room in rooms
    ]


def _max_requests_per_second(entry: MeltemIntegrationConfigEntry) -> float:
    """Return the configured positive finite read rate, falling back to the default."""

    if CONF_MAX_REQUESTS_PER_SECOND not in entry.options:
        return DEFAULT_MAX_REQUESTS_PER_SECOND
    raw = entry.options[CONF_MAX_REQUESTS_PER_SECOND]
    if not isinstance(raw, bool) and isinstance(raw, (int, float, str)):
        try:
            rate = float(raw)
        except ValueError, OverflowError:
            pass
        else:
            if math.isfinite(rate) and rate > 0:
                return rate
    _LOGGER.warning(
        "Invalid Meltem max request rate %r; using default %.1f req/s",
        raw,
        DEFAULT_MAX_REQUESTS_PER_SECOND,
    )
    return DEFAULT_MAX_REQUESTS_PER_SECOND


def _async_remove_unsupported_entities(
    hass: HomeAssistant, entry: MeltemIntegrationConfigEntry, rooms: Sequence[RoomConfig]
) -> None:
    """Drop registry entries that no configured room/profile creates anymore."""

    expected: dict[str, str] = {
        room_entity_unique_id(entry.entry_id, room.key, object_key): platform.value
        for room in rooms
        for object_key, platform in room_entity_platforms(room).items()
    }
    expected.update(
        (gateway_entity_unique_id(entry.entry_id, key), platform.value)
        for key, platform in gateway_entity_platforms(rooms).items()
    )

    domain_prefix = f"{DOMAIN}_"
    registry = er.async_get(hass)
    for existing in er.async_entries_for_config_entry(registry, entry.entry_id):
        if (
            not existing.unique_id.startswith(domain_prefix)
            or expected.get(existing.unique_id) == existing.domain
        ):
            continue
        _LOGGER.info("Removing unsupported Meltem entity %s", existing.entity_id)
        registry.async_remove(existing.entity_id)


def _async_register_gateway_device(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    gateway_mac: str | None = None,
    *,
    identity: GatewayIdentityInfo | None = None,
) -> None:
    """Register the gateway, including any optional network and firmware identity."""

    registry = dr.async_get(hass)
    gateway = gateway_device_info(entry.entry_id, gateway_mac)
    registry.async_get_or_create_from_info(config_entry_id=entry.entry_id, device_info=gateway)
    if not isinstance(identity, GatewayIdentityInfo):
        return
    model_id = identity.product_name if identity.product_name else Undefined
    sw_version = (
        str(identity.software_version) if identity.software_version is not None else Undefined
    )
    hw_version = str(identity.product_id) if identity.product_id is not None else Undefined
    if model_id is Undefined and sw_version is Undefined and hw_version is Undefined:
        return
    registry.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers=gateway_identifiers(entry.entry_id),
        model_id=model_id,
        sw_version=sw_version,
        hw_version=hw_version,
    )


def _async_sync_devices(
    hass: HomeAssistant, entry: MeltemIntegrationConfigEntry, rooms: Sequence[RoomConfig]
) -> None:
    """Register the gateway device and align the unit devices with the configured units.

    Devices of units no longer configured are removed. A unit device loses app
    setup codes its unit no longer reports, so the code can move to the device
    of the address that has it now without a device identifier collision.
    """

    registry = dr.async_get(hass)
    # Unit devices reference the gateway via ``via_device_id``, so it must exist first.
    _async_register_gateway_device(hass, entry)
    expected = {room.key: room_identifiers(room) for room in rooms}
    configured = {room_identifier(room_key) for room_key in expected} | gateway_identifiers(
        entry.entry_id
    )
    for device in dr.async_entries_for_config_entry(registry, entry.entry_id):
        if not device.identifiers & configured:
            _LOGGER.info("Removing device of unconfigured Meltem unit %s", device.name)
            registry.async_remove_device(device.id)
            continue
        room_key = next(
            (key for domain, key in device.identifiers if domain == DOMAIN and key in expected),
            None,
        )
        if room_key is None:
            continue
        stale = {
            identifier
            for identifier in device.identifiers
            if is_app_setup_code_identifier(identifier) and identifier not in expected[room_key]
        }
        if stale:
            registry.async_update_device(device.id, new_identifiers=device.identifiers - stale)

    pending_resets = hass.data.get(PENDING_DEVICE_NAME_RESET_KEY)
    if isinstance(pending_resets, set):
        for room in rooms:
            token = (entry.entry_id, room.key)
            if token not in pending_resets:
                continue
            pending_resets.discard(token)
            restored = registry.async_get_or_create(
                config_entry_id=entry.entry_id,
                config_subentry_id=room.subentry_id,
                identifiers=room_identifiers(room),
                manufacturer="Meltem",
                model=profile_label(room.profile),
                name=room.name,
            )
            if restored.name_by_user is not None:
                registry.async_update_device(restored.id, name_by_user=None)


async def _async_initial_refresh_and_gateway_mac(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    coordinator: MeltemDataUpdateCoordinator,
) -> None:
    """Run the first poll tick, which starts polling, then enrich gateway metadata."""

    await coordinator.async_poll()
    if coordinator_stopping(coordinator) or hass.is_stopping:
        return
    gateway_mac: str | None = None
    try:
        raw_mac = await coordinator.async_read_gateway_mac()
    except MeltemModbusError as err:
        _LOGGER.debug("Unable to read optional gateway MAC address: %s", err)
    else:
        if isinstance(raw_mac, str) and raw_mac:
            gateway_mac = raw_mac

    identity: GatewayIdentityInfo | None = None
    if not coordinator_stopping(coordinator) and not hass.is_stopping:
        try:
            raw_identity = await coordinator.async_read_gateway_identity()
        except MeltemModbusError as err:
            _LOGGER.debug("Unable to read optional gateway identity: %s", err)
        else:
            if isinstance(raw_identity, GatewayIdentityInfo):
                identity = raw_identity

    if not coordinator_stopping(coordinator) and not hass.is_stopping:
        try:
            await coordinator.async_read_gateway_clock_status()
        except MeltemModbusError as err:
            _LOGGER.debug("Unable to read optional gateway clock status: %s", err)

    if (
        (gateway_mac or identity is not None)
        and not coordinator_stopping(coordinator)
        and not hass.is_stopping
        and hass.config_entries.async_get_entry(entry.entry_id) is not None
    ):
        _async_register_gateway_device(hass, entry, gateway_mac, identity=identity)


async def _async_validate_gateway(client: MeltemModbusClient, port: str) -> None:
    """Verify the gateway answers and translate setup-time transport errors."""

    try:
        await client.async_validate_gateway()
    except MeltemModbusError as err:
        _LOGGER.warning("Unable to connect to the Meltem gateway via %s: %s", port, err)
        raise ConfigEntryNotReady(
            translation_domain=DOMAIN,
            translation_key="gateway_unavailable",
            translation_placeholders={"port": port},
        ) from err
    except HomeAssistantError as err:
        # Another integration already uses this port with other link settings.
        _LOGGER.warning("Connection %s cannot be used by the Meltem gateway: %s", port, err)
        raise ConfigEntryError(
            translation_domain=DOMAIN,
            translation_key="port_in_use",
        ) from err


async def _async_unload_failed_setup_platforms(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    *,
    forwarded: bool,
) -> None:
    """Unload forwarded platforms, or any partially loaded ones after an aborted forward."""

    if forwarded:
        platforms: tuple[Platform | str, ...] = PLATFORMS
    else:
        platforms = tuple(
            dict.fromkeys(
                platform.domain
                for platform in entity_platform.async_get_platforms(hass, DOMAIN)
                if getattr(platform.config_entry, "entry_id", None) == entry.entry_id
            )
        )
    if not platforms:
        return
    try:
        await hass.config_entries.async_unload_platforms(entry, platforms)
    except Exception:
        _LOGGER.debug(
            "Failed unloading platforms %s for %s during setup rollback",
            platforms,
            entry.entry_id,
            exc_info=True,
        )


async def _async_close_and_flush_stores(stores: Sequence[DebouncedJsonStore]) -> None:
    """Close and flush every store in ``stores`` without letting one failure skip the rest."""

    for store in stores:
        close_fn = getattr(store, "close", None)
        if callable(close_fn):
            close_fn()
    async with contextlib.AsyncExitStack() as stack:
        for store in reversed(stores):
            stack.push_async_callback(store.async_flush)


async def _async_cleanup_failed_setup(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    *,
    stores: Sequence[DebouncedJsonStore],
    client: MeltemModbusClient | None,
    coordinator: MeltemDataUpdateCoordinator | None,
    forwarded: bool,
    sync_sidebar: bool,
) -> None:
    """Release resources allocated before a failed or cancelled config-entry setup."""

    try:
        await _async_unload_failed_setup_platforms(hass, entry, forwarded=forwarded)
    finally:
        try:
            if coordinator is not None:
                await coordinator.async_shutdown()
            else:
                await _async_close_and_flush_stores(stores)
        finally:
            if client is not None:
                client.shutdown()
            if hasattr(entry, "runtime_data"):
                # Home Assistant only drops runtime_data on unload, not after a failed setup.
                del entry.runtime_data
            if sync_sidebar:
                await async_sync_sidebar_dashboard(hass)


async def _async_shutdown_coordinator_and_client(
    coordinator: MeltemDataUpdateCoordinator,
    client: CoordinatorClient,
) -> None:
    """Shut down the coordinator, undo uncommitted pairing nodes, and close the client."""

    try:
        try:
            await coordinator.async_shutdown()
        finally:
            pairing = getattr(coordinator, "pairing", None)
            snapshot = getattr(pairing, "snapshot", None)
            if getattr(snapshot, "status", None) == "awaiting_completion" and pairing is not None:
                with contextlib.suppress(Exception):
                    await pairing.cancel()
    finally:
        client.shutdown()


async def async_setup_entry(hass: HomeAssistant, entry: MeltemIntegrationConfigEntry) -> bool:
    """Set up Meltem Modbus from a config entry."""

    try:
        connection = gateway_connection_from_data(entry.data)
    except ValueError as err:
        raise ConfigEntryError(f"Invalid Meltem gateway connection configuration: {err}") from err
    if (normalized_port := await async_normalize_serial_port(hass, entry)) is not None:
        connection = SerialGatewayConnection(normalized_port)
    port = connection.unique_id
    rooms = _room_configs(entry)
    max_requests_per_second = _max_requests_per_second(entry)
    _LOGGER.info(
        "Using Meltem max request rate of %.1f req/s for %s configured unit(s)",
        max_requests_per_second,
        len(rooms),
    )

    _async_remove_unsupported_entities(hass, entry, rooms)
    _async_sync_devices(hass, entry, rooms)
    async_register_services(hass)
    await async_setup_frontend(hass)
    if get_cached_installation_type(hass) is None:
        await async_cache_installation_type(hass)
    cumulative_diagnostics = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
    created_stores: list[DebouncedJsonStore] = [cumulative_diagnostics]
    filter_maintenance: FilterMaintenanceStore | None = None
    device_config_store: DeviceConfigStore | None = None
    cross_vent_favorites_store: CrossVentFavoritesStore | None = None

    client: MeltemModbusClient | None = None
    coordinator: MeltemDataUpdateCoordinator | None = None
    forwarded = False
    syncing_sidebar = False
    setup_completed = False
    try:
        filter_maintenance = await FilterMaintenanceStore.async_create(hass, entry.entry_id)
        created_stores.append(filter_maintenance)
        filter_maintenance.prune_unknown_rooms(room.key for room in rooms)
        device_config_store = await DeviceConfigStore.async_create(hass, entry.entry_id)
        created_stores.append(device_config_store)
        device_config_store.prune_for_rooms(rooms)
        cross_vent_favorites_store = await CrossVentFavoritesStore.async_create(
            hass, entry.entry_id
        )
        created_stores.append(cross_vent_favorites_store)
        cross_vent_favorites_store.prune_unknown_rooms(room.key for room in rooms)
        # All rooms share one client, and the client asks Home Assistant's modbus
        # integration for its units, so the gateway only ever sees one connection.
        client = MeltemModbusClient(
            partial(async_get_unit, hass, entry, connection.modbus_params()),
            port=port,
            timeout=connection.timeout,
            max_requests_per_second=max_requests_per_second,
            on_request=cumulative_diagnostics.record_request,
            on_link_recycle=cumulative_diagnostics.record_link_recycle,
        )
        await _async_validate_gateway(client, port)

        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=rooms,
            max_requests_per_second=max_requests_per_second,
            cumulative_diagnostics=cumulative_diagnostics,
            filter_maintenance=filter_maintenance,
            device_config_store=device_config_store,
            cross_vent_favorites_store=cross_vent_favorites_store,
        )
        coordinator.refresh_building_physics_options()
        entry.runtime_data = MeltemRuntimeData(
            coordinator=coordinator, setup_snapshot=_setup_snapshot(entry)
        )
        await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
        forwarded = True

        syncing_sidebar = True
        await async_sync_sidebar_dashboard(hass)
        syncing_sidebar = False

        initial_refresh = _async_initial_refresh_and_gateway_mac(hass, entry, coordinator)
        try:
            _ = entry.async_create_background_task(hass, initial_refresh, "meltem_first_refresh")
        except BaseException:
            initial_refresh.close()
            raise
        entry.async_on_unload(entry.add_update_listener(_async_reload_on_change))

        stop_shutdown_started = False
        unsub_stop: Callable[[], None] | None = None

        async def _async_shutdown_on_stop(_event: Event) -> None:
            nonlocal stop_shutdown_started, unsub_stop
            unsub_stop = None
            if stop_shutdown_started or coordinator_stopping(coordinator):
                return
            stop_shutdown_started = True
            await _async_shutdown_coordinator_and_client(coordinator, client)

        unsub_stop = hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, _async_shutdown_on_stop)

        def _unsubscribe_stop_listener() -> None:
            nonlocal unsub_stop
            if unsub_stop is not None:
                callback = unsub_stop
                unsub_stop = None
                callback()

        entry.async_on_unload(_unsubscribe_stop_listener)
        setup_completed = True
    finally:
        if not setup_completed:
            await _async_cleanup_failed_setup(
                hass,
                entry,
                stores=created_stores,
                client=client,
                coordinator=coordinator,
                forwarded=forwarded,
                sync_sidebar=not syncing_sidebar,
            )

    # Broadcast globally so all open cards pick up gateway/sidebar changes immediately.
    async_notify_frontend_update(hass, topic="config")
    return True


def _setup_snapshot(entry: MeltemIntegrationConfigEntry) -> dict[str, object]:
    """Return the connection and unit config setup reads (excluding live options)."""

    return {
        **gateway_connection_from_data(entry.data).as_data(),
        "units": {
            subentry.subentry_id: (subentry.title, dict(subentry.data))
            for subentry in unit_subentries(entry)
        },
    }


async def _async_reload_on_change(hass: HomeAssistant, entry: MeltemIntegrationConfigEntry) -> None:
    """Reload once the gateway connection or the units changed.

    Runtime options (request rate, sidebar dashboard) apply without a reload,
    and a rescan changes several units at once, so a reload is scheduled only
    once per change.
    """

    runtime_data: MeltemRuntimeData | None = getattr(entry, "runtime_data", None)
    # A listener call queued before an unload can run after it.
    if (
        runtime_data is None
        or runtime_data.reload_scheduled
        or coordinator_stopping(runtime_data.coordinator)
    ):
        return
    if _setup_snapshot(entry) == runtime_data.setup_snapshot:
        runtime_data.coordinator.refresh_building_physics_options()
        runtime_data.coordinator.refresh_filter_maintenance_options()
        await async_sync_sidebar_dashboard(hass)
        async_notify_frontend_update(hass, topic="config")
        return
    runtime_data.reload_scheduled = True
    hass.config_entries.async_schedule_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: MeltemIntegrationConfigEntry) -> bool:
    """Unload a config entry."""

    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unload_ok:
        runtime_data: MeltemRuntimeData = entry.runtime_data
        # A pending write readback must not reach the link after unloading;
        # the modbus integration closes the link once the entry releases it.
        await _async_shutdown_coordinator_and_client(
            runtime_data.coordinator, runtime_data.coordinator.client
        )
        await async_sync_sidebar_dashboard(hass, unloading_entry_id=entry.entry_id)
        if not runtime_data.reload_scheduled:
            async_notify_frontend_update(hass, topic="config")

    return unload_ok


async def async_remove_entry(hass: HomeAssistant, entry: MeltemIntegrationConfigEntry) -> None:
    """Remove data that belongs to a permanently deleted config entry."""

    pending_resets = hass.data.get(PENDING_DEVICE_NAME_RESET_KEY)
    if isinstance(pending_resets, set):
        pending_resets.difference_update(
            {
                token
                for token in pending_resets
                if isinstance(token, tuple) and len(token) == 2 and token[0] == entry.entry_id
            }
        )

    try:
        async with contextlib.AsyncExitStack() as stack:
            for store_cls in reversed(_PERSISTED_STORE_CLASSES):
                stack.push_async_callback(store_cls.async_remove, hass, entry.entry_id)
    finally:
        await async_sync_sidebar_dashboard(hass, removing_entry_id=entry.entry_id)
        async_notify_frontend_update(hass, topic="config")
