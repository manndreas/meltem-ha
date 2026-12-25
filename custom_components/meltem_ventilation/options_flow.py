"""Options flow for Meltem gateways: request rate, dashboard settings, and unit rescans."""

from __future__ import annotations

import logging
from typing import Any

import probatio as vol
from homeassistant import config_entries
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlowResult,
    ConfigSubentry,
)
from homeassistant.helpers.selector import BooleanSelector

from .const import (
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_NAME_IS_DEVICE_NAME,
    CONF_SHOW_SIDEBAR_DASHBOARD,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DEFAULT_SHOW_SIDEBAR_DASHBOARD,
)
from .coordinator import MeltemDataUpdateCoordinator
from .flow_helpers import (
    CONFIRM_REMOVE_SCHEMA,
    MAX_REQUEST_RATE_SELECTOR,
    async_confirm_profile_mismatch_step,
    async_normalize_serial_port,
    async_probe_units,
    build_rooms_from_profiles,
    device_names_by_slave,
    match_existing_rooms,
    profile_mismatches,
    profiles_form,
    schedule_reload_if_unmanaged,
    selected_profiles_by_slave,
    stored_unit_probe,
    unit_detail,
    unit_details,
)
from .frontend.panel import async_sync_sidebar_dashboard
from .gateway_connection import gateway_connection_from_data
from .modbus_helpers import MeltemModbusError
from .models import UnitProbeResult
from .units import loaded_coordinator, unit_data, unit_rooms, unit_subentries, unit_subentry

_LOGGER = logging.getLogger(__name__)


class MeltemVentilationOptionsFlow(config_entries.OptionsFlow):
    """Handle runtime options and gateway rescans.

    Rescans use the already running coordinator instead of opening a second
    gateway connection. That keeps the gateway connection model identical during
    setup, runtime, and options changes.
    """

    def __init__(self) -> None:
        self._discovered_slaves: list[int] = []
        self._probe_results_by_slave: dict[int, UnitProbeResult] = {}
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
        """Return the running coordinator, or ``None`` if setup never completed."""

        return loaded_coordinator(self.config_entry)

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
                # its setup reads the rate, so store it before scheduling a reload.
                self.hass.config_entries.async_update_entry(self.config_entry, options=options)
                self.hass.config_entries.async_schedule_reload(self.config_entry.entry_id)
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

    def _reconcile_subentries(
        self,
        entry: ConfigEntry[Any],
        rooms: list[dict[str, Any]],
        *,
        remove_stale: bool,
    ) -> bool:
        """Apply rescanned unit rooms to ``entry`` and return whether any subentry changed."""

        subentries = {
            str(subentry.data[CONF_UNIT_KEY]): subentry for subentry in unit_subentries(entry)
        }
        kept = [(subentries.pop(str(room[CONF_UNIT_KEY]), None), room) for room in rooms]
        new_slaves = {int(room[CONF_SLAVE]) for _, room in kept}
        changed = False
        for stale in subentries.values():
            if remove_stale or int(stale.data[CONF_SLAVE]) in new_slaves:
                changed |= self.hass.config_entries.async_remove_subentry(entry, stale.subentry_id)
        for existing, room in kept:
            if existing is not None and existing.unique_id != str(room[CONF_SLAVE]):
                changed |= self.hass.config_entries.async_update_subentry(
                    entry, existing, unique_id=None
                )
        for existing, room in kept:
            if existing is None:
                changed |= self.hass.config_entries.async_add_subentry(entry, unit_subentry(room))
            else:
                changed |= self.hass.config_entries.async_update_subentry(
                    entry,
                    existing,
                    data=unit_data(room),
                    unique_id=str(room[CONF_SLAVE]),
                )
        return changed

    async def _async_save_profiles(self, *, remove_stale: bool = True) -> ConfigFlowResult:
        """Store the rescanned units as subentries; the update listener reloads the entry.

        When ``remove_stale`` is true, a unit the gateway no longer reports
        loses its subentry, and with it its device and entities.
        """

        entry = self.config_entry
        before_data = entry.data
        await async_normalize_serial_port(self.hass, entry)
        changed = entry.data != before_data
        rooms = build_rooms_from_profiles(
            self._discovered_slaves,
            self._selected_profiles,
            self._probe_results_by_slave,
            self._existing_rooms,
        )
        changed |= self._reconcile_subentries(entry, rooms, remove_stale=remove_stale)
        if (coordinator := self._coordinator) is not None:
            coordinator.new_unit_issue.update(self._discovered_slaves, self._existing_rooms)
        elif changed:
            schedule_reload_if_unmanaged(self.hass, entry)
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

        # Reuse the live client so a rescan does not race a second gateway connection.
        if (coordinator := self._coordinator) is None:
            return "cannot_connect"
        endpoint = gateway_connection_from_data(self.config_entry.data).unique_id
        try:
            slaves = await coordinator.async_discover_gateway_units()
        except MeltemModbusError:
            return "cannot_connect"

        coordinator.new_unit_issue.update(slaves, self._existing_rooms)
        _LOGGER.info("Rescanned Meltem gateway on %s and found slaves: %s", endpoint, slaves)
        if not slaves:
            _LOGGER.warning(
                "No supported Meltem M-WRG units found on gateway at %s during rescan",
                endpoint,
            )
            return "no_devices_found"

        self._probe_results_by_slave = await async_probe_units(
            slaves, coordinator.async_probe_slave_details
        )
        self._discovered_slaves = slaves
        self._selected_profiles = {}
        self._profile_mismatches = ""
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
                selected_profiles_by_slave(self._discovered_slaves, user_input),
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
        data_schema, placeholders = profiles_form(
            self._discovered_slaves,
            self._probe_results_by_slave,
            existing_rooms_by_slave=matched_rooms,
            selected_profiles=self._selected_profiles,
            names_by_slave=device_names_by_slave(
                self.hass,
                self.config_entry.entry_id,
                matched_rooms.values(),
            ),
        )
        return self.async_show_form(
            step_id="profiles",
            data_schema=data_schema,
            description_placeholders=placeholders,
        )

    async def _async_finish_profiles(self) -> ConfigFlowResult:
        if self._stale_subentries():
            return await self.async_step_confirm_remove()
        return await self._async_save_profiles()

    async def async_step_confirm_profile_mismatch(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Allow the user to correct or explicitly confirm mismatched profiles."""

        return await async_confirm_profile_mismatch_step(
            self,
            user_input,
            mismatches=self._profile_mismatches,
            on_correct=self.async_step_profiles,
            on_confirm=self._async_finish_profiles,
        )

    async def async_step_confirm_remove(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Name the units the rescan no longer found and ask whether to keep or remove them."""

        if user_input is not None:
            return await self._async_save_profiles(
                remove_stale=user_input["action"] == "remove",
            )

        stale = self._stale_subentries()
        names = device_names_by_slave(
            self.hass, self.config_entry.entry_id, (subentry.data for subentry in stale)
        )
        slaves: list[int] = []
        probes: dict[int, UnitProbeResult] = {}
        removed_names: dict[int, str] = {}
        for subentry in stale:
            slave = int(subentry.data[CONF_SLAVE])
            probe = stored_unit_probe(subentry.data)
            slaves.append(slave)
            probes[slave] = probe
            if slave in names:
                removed_names[slave] = names[slave]
            elif subentry.data.get(CONF_NAME_IS_DEVICE_NAME) is not True or not unit_detail(probe):
                removed_names[slave] = subentry.title
        return self.async_show_form(
            step_id="confirm_remove",
            data_schema=CONFIRM_REMOVE_SCHEMA,
            description_placeholders={
                "removed_count": str(len(stale)),
                "removed_units": unit_details(slaves, probes, removed_names),
            },
        )

    def _stale_subentries(self) -> list[ConfigSubentry]:
        """Return the unit subentries that saving the rescan would remove."""

        rooms = build_rooms_from_profiles(
            self._discovered_slaves,
            self._selected_profiles,
            self._probe_results_by_slave,
            self._existing_rooms,
        )
        kept_keys = {str(room[CONF_UNIT_KEY]) for room in rooms}
        return [
            subentry
            for subentry in unit_subentries(self.config_entry)
            if str(subentry.data[CONF_UNIT_KEY]) not in kept_keys
        ]
