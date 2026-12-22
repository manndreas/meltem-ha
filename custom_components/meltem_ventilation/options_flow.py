"""Options flow for Meltem gateways: request rate and unit rescans."""

from __future__ import annotations

import logging
from collections.abc import Mapping
from types import MappingProxyType
from typing import Any

import probatio as vol
from homeassistant import config_entries
from homeassistant.config_entries import (
    ConfigFlowResult,
    ConfigSubentry,
)
from homeassistant.helpers.selector import BooleanSelector

from .const import (
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_PORT,
    CONF_SHOW_SIDEBAR_DASHBOARD,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DEFAULT_SHOW_SIDEBAR_DASHBOARD,
    DOMAIN,
)
from .coordinator import MeltemDataUpdateCoordinator
from .flow_helpers import (
    CONFIRM_REMOVE_SCHEMA,
    MAX_REQUEST_RATE_SELECTOR,
    PROFILE_MISMATCH_SCHEMA,
    async_probe_units,
    async_resolve_port,
    build_rooms_from_profiles,
    device_names_by_slave,
    match_existing_rooms,
    probe_profiles,
    profile_defaults,
    profile_field_key,
    profile_mismatches,
    profiles_form,
    stored_unit_probe,
    unit_details,
)
from .frontend.panel import async_sync_sidebar_dashboard
from .gateway_connection import SerialGatewayConnection, gateway_connection_from_data
from .modbus_helpers import MeltemModbusError
from .models import MeltemRuntimeData, UnitProbeResult
from .units import unit_data, unit_rooms, unit_subentries, unit_subentry_data

_LOGGER = logging.getLogger(__name__)


class MeltemVentilationOptionsFlow(config_entries.OptionsFlow):
    """Handle runtime options and gateway rescans.

    Rescans use the already running coordinator instead of opening a second
    serial connection. That keeps the gateway connection model identical during
    setup, runtime, and options changes.
    """

    def __init__(self) -> None:
        self._discovered_slaves: list[int] = []
        self._probe_results_by_slave: dict[int, UnitProbeResult] = {}
        self._detected_profile_by_slave: dict[int, str] = {}
        self._selected_profiles: dict[str, Any] = {}
        self._profile_mismatches = ""

    @property
    def _max_requests_per_second(self) -> float:
        """Return the currently stored scheduler request rate."""

        return float(
            self.config_entry.options.get(
                CONF_MAX_REQUESTS_PER_SECOND, DEFAULT_MAX_REQUESTS_PER_SECOND
            )
        )

    @property
    def _show_sidebar_dashboard(self) -> bool:
        """Return whether the built-in sidebar dashboard is enabled."""

        return bool(
            self.config_entry.options.get(
                CONF_SHOW_SIDEBAR_DASHBOARD, DEFAULT_SHOW_SIDEBAR_DASHBOARD
            )
        )

    def _options_payload(
        self,
        request_rate: float | None = None,
        *,
        show_sidebar_dashboard: bool | None = None,
    ) -> dict[str, object]:
        """Return the persisted options payload for finishing an options flow."""

        return {
            **self.config_entry.options,
            CONF_MAX_REQUESTS_PER_SECOND: (
                self._max_requests_per_second if request_rate is None else request_rate
            ),
            CONF_SHOW_SIDEBAR_DASHBOARD: (
                self._show_sidebar_dashboard
                if show_sidebar_dashboard is None
                else show_sidebar_dashboard
            ),
        }

    @property
    def _existing_rooms(self) -> dict[int, dict[str, Any]]:
        return unit_rooms(self.config_entry)

    @property
    def _coordinator(self) -> MeltemDataUpdateCoordinator | None:
        """Return the running coordinator, or ``None`` if setup never completed.

        Home Assistant offers the options flow regardless of entry state, and
        deletes ``runtime_data`` whenever the entry is not loaded.
        """

        runtime_data: MeltemRuntimeData | None = getattr(self.config_entry, "runtime_data", None)
        return runtime_data.coordinator if runtime_data is not None else None

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Choose which configuration action to perform."""

        return self.async_show_menu(
            step_id="init",
            menu_options=[
                "edit_request_rate",
                "dashboard_settings",
                "rescan_units",
            ],
        )

    async def async_step_dashboard_settings(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Configure the built-in Meltem Lovelace sidebar dashboard."""

        if user_input is not None:
            show_sidebar = bool(user_input[CONF_SHOW_SIDEBAR_DASHBOARD])
            options = self._options_payload(show_sidebar_dashboard=show_sidebar)
            if self._coordinator is None:
                self.hass.config_entries.async_update_entry(self.config_entry, options=options)
                await async_sync_sidebar_dashboard(self.hass)
            return self.async_create_entry(title="", data=options)

        return self.async_show_form(
            step_id="dashboard_settings",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_SHOW_SIDEBAR_DASHBOARD,
                        default=self._show_sidebar_dashboard,
                    ): BooleanSelector(),
                }
            ),
        )

    async def async_step_edit_request_rate(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change the maximum poll-job start rate."""

        if user_input is not None:
            request_rate = float(user_input[CONF_MAX_REQUESTS_PER_SECOND])
            options = self._options_payload(request_rate)
            if (coordinator := self._coordinator) is not None:
                coordinator.update_request_rate(request_rate)
            else:
                # An entry that never finished setup has no scheduler to retune;
                # its setup reads the rate, so store it before reloading.
                self.hass.config_entries.async_update_entry(self.config_entry, options=options)
                await self.hass.config_entries.async_reload(self.config_entry.entry_id)
            return self.async_create_entry(title="", data=options)

        return self.async_show_form(
            step_id="edit_request_rate",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_MAX_REQUESTS_PER_SECOND,
                        default=self._max_requests_per_second,
                    ): MAX_REQUEST_RATE_SELECTOR,
                }
            ),
        )

    def _show_profiles_form(
        self,
        step_id: str,
        slaves: list[int],
        defaults_by_slave: Mapping[int, str],
        existing_rooms: Mapping[int, Mapping[str, Any]],
    ) -> ConfigFlowResult:
        data_schema, placeholders = profiles_form(
            slaves,
            defaults_by_slave,
            self._probe_results_by_slave,
            device_names_by_slave(
                self.hass,
                self.config_entry.entry_id,
                existing_rooms.values(),
            ),
        )
        return self.async_show_form(
            step_id=step_id,
            data_schema=data_schema,
            description_placeholders=placeholders,
        )

    async def _async_save_profiles(
        self,
        slaves: list[int],
        user_input: Mapping[str, Any],
        *,
        resolve_port: bool = False,
        remove_stale: bool = True,
    ) -> ConfigFlowResult:
        """Store the rescanned units as subentries; the update listener reloads the entry.

        When ``remove_stale`` is true, a unit the gateway no longer reports
        loses its subentry, and with it its device and entities.
        """

        entry = self.config_entry
        resolved_port: str | None = None
        if resolve_port and isinstance(
            gateway_connection_from_data(entry.data), SerialGatewayConnection
        ):
            resolved_port = await async_resolve_port(self.hass, entry.data[CONF_PORT])

        rooms = build_rooms_from_profiles(
            slaves, user_input, self._probe_results_by_slave, self._existing_rooms
        )
        if resolved_port is not None and resolved_port != entry.data[CONF_PORT]:
            existing_for_port = self.hass.config_entries.async_entry_for_domain_unique_id(
                DOMAIN, resolved_port
            )
            if existing_for_port is None or existing_for_port.entry_id == entry.entry_id:
                self.hass.config_entries.async_update_entry(
                    entry,
                    data={**entry.data, CONF_PORT: resolved_port},
                    unique_id=resolved_port,
                )
            else:
                self.hass.config_entries.async_update_entry(
                    entry,
                    data={**entry.data, CONF_PORT: resolved_port},
                )
        subentries = {
            str(subentry.data[CONF_UNIT_KEY]): subentry for subentry in unit_subentries(entry)
        }
        kept = [(subentries.pop(str(room[CONF_UNIT_KEY]), None), room) for room in rooms]
        new_slaves = {int(room[CONF_SLAVE]) for _, room in kept}
        for stale in subentries.values():
            if remove_stale or int(stale.data[CONF_SLAVE]) in new_slaves:
                self.hass.config_entries.async_remove_subentry(entry, stale.subentry_id)
        for existing, room in kept:
            if existing is not None and existing.unique_id != str(room[CONF_SLAVE]):
                self.hass.config_entries.async_update_subentry(entry, existing, unique_id=None)
        for existing, room in kept:
            if existing is None:
                new = unit_subentry_data(room)
                self.hass.config_entries.async_add_subentry(
                    entry,
                    ConfigSubentry(
                        data=MappingProxyType(new["data"]),
                        subentry_type=new["subentry_type"],
                        title=new["title"],
                        unique_id=new["unique_id"],
                    ),
                )
            else:
                self.hass.config_entries.async_update_subentry(
                    entry,
                    existing,
                    data=unit_data(room),
                    unique_id=str(room[CONF_SLAVE]),
                )
        return self.async_create_entry(title="", data=self._options_payload())

    async def async_step_rescan_units(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Rescan the gateway for configured units and update the integration."""

        errors: dict[str, str] = {}
        if user_input is not None:
            if (error := await self._async_rescan()) is None:
                return await self.async_step_profiles()
            errors["base"] = error

        return self.async_show_form(
            step_id="rescan_units",
            data_schema=vol.Schema({}),
            errors=errors,
        )

    async def _async_rescan(self) -> str | None:
        """Rescan and keep the units; return the form error on failure."""

        # Reuse the live client so a rescan does not race a second serial connection.
        if (coordinator := self._coordinator) is None:
            return "cannot_connect"
        port = gateway_connection_from_data(self.config_entry.data).unique_id
        try:
            slaves = await coordinator.async_discover_gateway_units()
        except MeltemModbusError:
            return "cannot_connect"

        _LOGGER.info("Rescanned Meltem gateway on %s and found slaves: %s", port, slaves)
        if not slaves:
            _LOGGER.warning(
                "No supported Meltem M-WRG units found on gateway at %s during rescan",
                port,
            )
            return "no_devices_found"

        self._probe_results_by_slave = await async_probe_units(
            slaves, coordinator.async_probe_slave_details
        )
        self._detected_profile_by_slave = probe_profiles(self._probe_results_by_slave)
        self._discovered_slaves = slaves
        return None

    async def async_step_profiles(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Update profiles after a rescan."""

        if not self._discovered_slaves:
            return await self.async_step_init()

        if user_input is not None:
            self._selected_profiles = dict(user_input)
            self._profile_mismatches = profile_mismatches(
                {
                    slave: str(user_input[profile_field_key(slave)])
                    for slave in self._discovered_slaves
                },
                self._probe_results_by_slave,
            )
            if self._profile_mismatches:
                return await self.async_step_confirm_profile_mismatch()
            return await self._async_finish_profiles()

        matched_rooms = match_existing_rooms(
            self._discovered_slaves,
            self._probe_results_by_slave,
            self._existing_rooms,
        )
        defaults = profile_defaults(
            self._discovered_slaves,
            self._detected_profile_by_slave,
            matched_rooms,
            probes_by_slave=self._probe_results_by_slave,
        )
        defaults.update(
            {
                slave: str(self._selected_profiles[profile_field_key(slave)])
                for slave in self._discovered_slaves
                if profile_field_key(slave) in self._selected_profiles
            }
        )
        return self._show_profiles_form(
            "profiles",
            self._discovered_slaves,
            defaults,
            matched_rooms,
        )

    async def _async_finish_profiles(self) -> ConfigFlowResult:
        if self._stale_subentries(self._selected_profiles):
            return await self.async_step_confirm_remove()
        return await self._async_save_profiles(
            self._discovered_slaves, self._selected_profiles, resolve_port=True
        )

    async def async_step_confirm_profile_mismatch(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Allow the user to correct or explicitly confirm mismatched profiles."""

        if user_input is not None:
            if user_input["action"] == "correct":
                return await self.async_step_profiles()
            return await self._async_finish_profiles()
        return self.async_show_form(
            step_id="confirm_profile_mismatch",
            data_schema=PROFILE_MISMATCH_SCHEMA,
            description_placeholders={"mismatches": self._profile_mismatches},
        )

    async def async_step_confirm_remove(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Name the units the rescan no longer found and ask whether to keep or remove them."""

        if user_input is not None:
            return await self._async_save_profiles(
                self._discovered_slaves,
                self._selected_profiles,
                resolve_port=True,
                remove_stale=user_input["action"] == "remove",
            )

        stale = self._stale_subentries(self._selected_profiles)
        slaves = [int(subentry.data[CONF_SLAVE]) for subentry in stale]
        names = device_names_by_slave(
            self.hass, self.config_entry.entry_id, self._existing_rooms.values()
        )
        return self.async_show_form(
            step_id="confirm_remove",
            data_schema=CONFIRM_REMOVE_SCHEMA,
            description_placeholders={
                "removed_count": str(len(stale)),
                "removed_units": unit_details(
                    slaves,
                    {
                        int(subentry.data[CONF_SLAVE]): stored_unit_probe(subentry.data)
                        for subentry in stale
                    },
                    {
                        int(subentry.data[CONF_SLAVE]): names.get(
                            int(subentry.data[CONF_SLAVE]), subentry.title
                        )
                        for subentry in stale
                    },
                ),
            },
        )

    def _stale_subentries(
        self,
        selected_profiles: Mapping[str, Any],
    ) -> list[ConfigSubentry]:
        """Return the unit subentries that saving the rescan would remove."""

        rooms = build_rooms_from_profiles(
            self._discovered_slaves,
            selected_profiles,
            self._probe_results_by_slave,
            self._existing_rooms,
        )
        kept_keys = {str(room[CONF_UNIT_KEY]) for room in rooms}
        return [
            subentry
            for subentry in unit_subentries(self.config_entry)
            if str(subentry.data[CONF_UNIT_KEY]) not in kept_keys
        ]
