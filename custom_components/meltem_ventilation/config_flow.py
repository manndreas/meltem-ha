"""Config flow for Meltem gateways.

The flow uses the gateway bridge registers to discover configured units first,
then performs a small per-unit probe to preselect the most likely profile.
The heavier runtime reads happen only after the config entry is created.
"""

from __future__ import annotations

import logging
from collections.abc import Mapping
from functools import partial
from pathlib import Path
from typing import Any

import probatio as vol
from homeassistant import config_entries, data_entry_flow
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlowResult,
    ConfigSubentryFlow,
)
from homeassistant.core import callback
from homeassistant.helpers.service_info.usb import UsbServiceInfo

from .coercion import opt_str
from .const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_PORT,
    CONNECTION_SERIAL,
    DEFAULT_PORT,
    DOMAIN,
    GATEWAY_NAME,
    SUBENTRY_TYPE_UNIT,
)
from .flow_helpers import (
    async_confirm_profile_mismatch_step,
    async_discover_units,
    async_resolve_port,
    async_serial_port_options,
    async_validate_port,
    build_rooms_from_profiles,
    connection_error,
    connection_schema,
    filter_real_units,
    finish_reconfigure_update,
    profile_mismatches,
    profiles_form,
    selected_profiles_by_slave,
)
from .gateway_connection import (
    GatewayConnection,
    NetworkGatewayConnection,
    SerialGatewayConnection,
    gateway_connection_from_data,
    gateway_connection_from_user_input,
    replace_connection_data,
)
from .models import MeltemIntegrationConfigEntry, UnitProbeResult
from .options_flow import MeltemVentilationOptionsFlow
from .subentry_flow import MeltemUnitSubentryFlow
from .units import loaded_coordinator, unit_subentry_data

__all__ = [
    "MeltemVentilationConfigFlow",
]

_LOGGER = logging.getLogger(__name__)


def _connection_field_error(user_input: Mapping[str, Any]) -> tuple[str, str]:
    """Map an invalid connection submission to the field that needs correction."""

    if user_input.get(CONF_CONNECTION_TYPE, CONNECTION_SERIAL) == CONNECTION_SERIAL:
        return CONF_PORT, "invalid_serial_port"
    return CONF_HOST, "invalid_host"


def _same_serial_device(port_a: str, port_b: str) -> bool:
    """Return whether two existing serial paths resolve to the same device node."""

    try:
        return Path(port_a).resolve(strict=True) == Path(port_b).resolve(strict=True)
    except OSError:
        return False


class MeltemVentilationConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for Meltem Modbus."""

    VERSION = 2
    MINOR_VERSION = 2

    def __init__(self) -> None:
        self._connection: GatewayConnection = SerialGatewayConnection(DEFAULT_PORT)
        self._discovered_slaves: list[int] = []
        self._probe_results_by_slave: dict[int, UnitProbeResult] = {}
        self._selected_profiles: dict[str, Any] = {}
        self._profile_mismatches = ""
        self._usb_description_placeholders: dict[str, str] | None = None

    @property
    def _serial_port(self) -> str:
        return (
            self._connection.port
            if isinstance(self._connection, SerialGatewayConnection)
            else DEFAULT_PORT
        )

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: MeltemIntegrationConfigEntry,
    ) -> MeltemVentilationOptionsFlow:
        """Return the options flow handler."""

        return MeltemVentilationOptionsFlow()

    @classmethod
    @callback
    def async_get_supported_subentry_types(
        cls, config_entry: MeltemIntegrationConfigEntry
    ) -> dict[str, type[ConfigSubentryFlow]]:
        """Return the subentry types; every unit is one subentry."""

        return {SUBENTRY_TYPE_UNIT: MeltemUnitSubentryFlow}

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Collect the connection and scan for connected units."""

        errors: dict[str, str] = {}
        if user_input is not None:
            try:
                connection = await self._async_connection(user_input)
            except ValueError:
                field, error_key = _connection_field_error(user_input)
                errors[field] = error_key
            else:
                if (error := await self._async_claim_and_scan(connection)) is None:
                    if not self._discovered_slaves:
                        return await self.async_step_empty_gateway()
                    return await self.async_step_profiles()
                errors["base"] = error

        serial_ports = await async_serial_port_options(self.hass)
        default_connection = self._connection
        if (
            user_input is None
            and isinstance(default_connection, SerialGatewayConnection)
            and default_connection.port == DEFAULT_PORT
            and serial_ports
        ):
            default_connection = SerialGatewayConnection(serial_ports[0])
        return self.async_show_form(
            step_id="user",
            data_schema=connection_schema(
                default_connection,
                user_input if errors else None,
                serial_ports=serial_ports,
            ),
            errors=errors,
        )

    async def async_step_usb(self, discovery_info: UsbServiceInfo) -> ConfigFlowResult:
        """Handle USB discovery for a Meltem gateway."""

        connection = await self._async_resolve_serial(
            SerialGatewayConnection(discovery_info.device)
        )

        # Same unique ID scheme as the manual step so both paths deduplicate.
        existing = await self.async_set_unique_id(connection.unique_id)
        updates = (
            None
            if existing is None or existing.source == config_entries.SOURCE_IGNORE
            else {CONF_PORT: connection.port}
        )
        await self._async_abort_if_connection_configured(
            connection,
            updates=updates,
            reload_on_update=not (existing and existing.update_listeners),
        )

        self._connection = connection
        self._usb_description_placeholders = {
            "port": connection.port,
            "manufacturer": opt_str(discovery_info.manufacturer) or "–",
            "description": opt_str(discovery_info.description) or "–",
        }

        return await self.async_step_confirm_usb()

    async def async_step_confirm_usb(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Confirm a discovered USB device before scanning units."""

        if user_input is not None:
            raw_port = str(user_input[CONF_PORT])
            try:
                connection = await self._async_resolve_serial(SerialGatewayConnection(raw_port))
            except ValueError:
                return self._show_confirm_usb_form(
                    errors={CONF_PORT: "invalid_serial_port"},
                    port=raw_port,
                )
            # The port may have been edited after USB discovery set the unique ID.
            if (error := await self._async_claim_and_scan(connection)) is not None:
                return self._show_confirm_usb_form(errors={"base": error})
            if not self._discovered_slaves:
                return await self.async_step_empty_gateway()
            return await self.async_step_profiles()

        return self._show_confirm_usb_form()

    def _show_confirm_usb_form(
        self,
        *,
        errors: dict[str, str] | None = None,
        port: str | None = None,
    ) -> ConfigFlowResult:
        """Render the USB confirmation step."""

        shown_port = self._serial_port if port is None else port
        return self.async_show_form(
            step_id="confirm_usb",
            data_schema=vol.Schema({vol.Required(CONF_PORT, default=shown_port): str}),
            errors=errors,
            description_placeholders=self._usb_description_placeholders
            or {
                "port": shown_port,
                "manufacturer": "–",
                "description": "–",
            },
        )

    async def _async_resolve_serial(
        self, connection: SerialGatewayConnection
    ) -> SerialGatewayConnection:
        """Resolve a validated serial connection to its preferred stable path."""

        resolved = await async_resolve_port(self.hass, connection.port)
        return connection if resolved == connection.port else SerialGatewayConnection(resolved)

    async def _async_connection(self, data: Mapping[str, Any]) -> GatewayConnection:
        """Validate network input or resolve a stable serial device path."""

        connection = gateway_connection_from_user_input(data)
        if isinstance(connection, SerialGatewayConnection):
            return await self._async_resolve_serial(connection)
        return connection

    async def _async_same_connection(
        self, first: GatewayConnection, second: GatewayConnection
    ) -> bool:
        """Return whether two connections target the same gateway endpoint."""

        if first == second:
            return True
        if isinstance(first, SerialGatewayConnection) and isinstance(
            second, SerialGatewayConnection
        ):
            resolved_second = await self._async_resolve_serial(second)
            if first == resolved_second:
                return True
            return await self.hass.async_add_executor_job(
                _same_serial_device, first.port, resolved_second.port
            )
        return False

    async def _async_has_conflicting_entry(
        self,
        connection: GatewayConnection,
        *,
        exclude_entry_id: str | None = None,
        include_ignore: bool = True,
    ) -> bool:
        """Return whether another config entry already targets ``connection``."""

        existing = self.hass.config_entries.async_entry_for_domain_unique_id(
            DOMAIN, connection.unique_id
        )
        if (
            existing is not None
            and existing.entry_id != exclude_entry_id
            and (include_ignore or existing.source != config_entries.SOURCE_IGNORE)
        ):
            return True

        for other in self.hass.config_entries.async_entries(DOMAIN, include_ignore=include_ignore):
            if other.entry_id == exclude_entry_id:
                continue
            try:
                other_connection = gateway_connection_from_data(other.data)
            except ValueError:
                continue
            if await self._async_same_connection(connection, other_connection):
                return True
        return False

    async def _async_abort_if_connection_configured(
        self,
        connection: GatewayConnection,
        *,
        updates: dict[str, Any] | None = None,
        reload_on_update: bool = True,
    ) -> None:
        """Abort if an entry already configures this gateway by unique ID or resolved path."""

        self._abort_if_unique_id_configured(updates=updates, reload_on_update=reload_on_update)
        if await self._async_has_conflicting_entry(
            connection,
            include_ignore=self.source != config_entries.SOURCE_USER,
        ):
            raise data_entry_flow.AbortFlow("already_configured")

    async def _async_claim_and_scan(self, connection: GatewayConnection) -> str | None:
        """Claim ``connection``'s unique ID, guard against duplicates, and scan units."""

        self._connection = connection
        await self.async_set_unique_id(connection.unique_id)
        await self._async_abort_if_connection_configured(connection)
        return await self._async_scan(connection)

    async def _async_scan(self, connection: GatewayConnection) -> str | None:
        """Scan the gateway and keep its units; return the form error on failure."""

        endpoint = connection.unique_id
        try:
            slaves, probe_results = await async_discover_units(self.hass, connection)
        except Exception as err:  # noqa: BLE001 - mapped to HA form error key
            return connection_error(err, "scanning", endpoint)

        _LOGGER.info(
            "Read configured Meltem units from gateway on %s and found addresses: %s",
            endpoint,
            slaves,
        )
        real_slaves, real_probes = filter_real_units(slaves, probe_results)
        if not real_slaves:
            _LOGGER.info(
                "No paired Meltem M-WRG units found on gateway at %s; offering empty-gateway setup",
                endpoint,
            )

        self._connection = connection
        self._discovered_slaves = real_slaves
        self._probe_results_by_slave = real_probes
        self._selected_profiles = {}
        self._profile_mismatches = ""
        return None

    async def async_step_empty_gateway(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Confirm creating a gateway entry without paired units yet."""

        if user_input is not None:
            await self._async_abort_if_connection_configured(self._connection)
            return self.async_create_entry(
                title=GATEWAY_NAME,
                data=self._connection.as_data(),
                subentries=(),
            )
        return self.async_show_form(
            step_id="empty_gateway",
            data_schema=vol.Schema({}),
        )

    async def async_step_profiles(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Collect the profile for each detected unit."""

        if not self._discovered_slaves:
            return await self.async_step_user()

        if user_input is not None:
            self._selected_profiles = dict(user_input)
            self._profile_mismatches = profile_mismatches(
                selected_profiles_by_slave(self._discovered_slaves, user_input),
                self._probe_results_by_slave,
            )
            if self._profile_mismatches:
                return await self.async_step_confirm_profile_mismatch()
            return await self._async_create_profiles()

        data_schema, placeholders = profiles_form(
            self._discovered_slaves,
            self._probe_results_by_slave,
            selected_profiles=self._selected_profiles,
        )
        return self.async_show_form(
            step_id="profiles",
            data_schema=data_schema,
            description_placeholders=placeholders,
        )

    async def _async_create_profiles(self) -> ConfigFlowResult:
        await self._async_abort_if_connection_configured(self._connection)
        rooms = build_rooms_from_profiles(
            self._discovered_slaves, self._selected_profiles, self._probe_results_by_slave
        )
        return self.async_create_entry(
            title=GATEWAY_NAME,
            data=self._connection.as_data(),
            subentries=[unit_subentry_data(room) for room in rooms],
        )

    async def async_step_confirm_profile_mismatch(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Allow the user to correct or explicitly confirm mismatched profiles."""

        return await async_confirm_profile_mismatch_step(
            self,
            user_input,
            mismatches=self._profile_mismatches,
            on_correct=self.async_step_profiles,
            on_confirm=self._async_create_profiles,
        )

    async def _async_should_validate_through_coordinator(
        self,
        current: GatewayConnection | None,
        connection: GatewayConnection,
    ) -> bool:
        """Return whether validating ``connection`` should first disconnect ``current``."""

        if isinstance(current, NetworkGatewayConnection) and isinstance(
            connection, NetworkGatewayConnection
        ):
            return True
        if isinstance(current, SerialGatewayConnection) and isinstance(
            connection, SerialGatewayConnection
        ):
            return await self.hass.async_add_executor_job(
                _same_serial_device, current.port, connection.port
            )
        return False

    async def _async_validate_reconfigure_connection(
        self,
        entry: ConfigEntry[Any],
        current: GatewayConnection | None,
        connection: GatewayConnection,
    ) -> str | None:
        """Validate a replacement gateway connection, returning a form error key on failure."""

        coordinator = loaded_coordinator(entry)
        try:
            if coordinator is not None and await self._async_should_validate_through_coordinator(
                current, connection
            ):
                await coordinator.async_validate_replacement(
                    partial(async_validate_port, self.hass, connection)
                )
            else:
                await async_validate_port(self.hass, connection)
        except Exception as err:  # noqa: BLE001 - mapped to HA form error key
            return connection_error(err, "opening", connection.unique_id)
        return None

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change the gateway connection without replacing the entry."""

        entry = self._get_reconfigure_entry()
        errors: dict[str, str] = {}
        try:
            current: GatewayConnection | None = gateway_connection_from_data(entry.data)
        except ValueError:
            current = None

        if user_input is not None:
            try:
                connection = await self._async_connection(user_input)
            except ValueError:
                field, error_key = _connection_field_error(user_input)
                errors[field] = error_key
            else:
                if await self._async_has_conflicting_entry(
                    connection, exclude_entry_id=entry.entry_id
                ):
                    return self.async_abort(reason="already_configured")
                current_resolved = (
                    await self._async_resolve_serial(current)
                    if isinstance(current, SerialGatewayConnection)
                    and isinstance(connection, SerialGatewayConnection)
                    else current
                )
                if connection != current_resolved and (
                    error := await self._async_validate_reconfigure_connection(
                        entry, current_resolved, connection
                    )
                ):
                    errors["base"] = error
                if not errors:
                    return finish_reconfigure_update(
                        self,
                        entry,
                        unique_id=connection.unique_id,
                        data=replace_connection_data(entry.data, connection),
                    )

        serial_ports = await async_serial_port_options(self.hass)
        form_connection = current or SerialGatewayConnection(
            serial_ports[0] if serial_ports else DEFAULT_PORT
        )
        return self.async_show_form(
            step_id="reconfigure",
            data_schema=connection_schema(
                form_connection,
                user_input if errors else None,
                serial_ports=serial_ports,
            ),
            errors=errors,
        )
