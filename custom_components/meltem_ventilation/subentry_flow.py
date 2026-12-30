"""Subentry flow that adds one unit to a gateway or changes its profile."""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, Literal

import probatio as vol
from homeassistant import data_entry_flow
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigSubentry,
    ConfigSubentryFlow,
    SubentryFlowResult,
)
from homeassistant.helpers import selector

from .const import (
    CONF_PROFILE,
    CONF_SLAVE,
)
from .flow_helpers import (
    PROFILE_SELECTOR,
    async_confirm_profile_mismatch_step,
    async_probe_units,
    detected_profile_default,
    device_names_by_slave,
    finish_reconfigure_update,
    new_unit,
    profile_field_key,
    profile_mismatches,
    stored_unit_probe,
    unit_detail,
    unit_detail_placeholders,
    unit_details,
    unit_detected_sensors,
)
from .modbus_helpers import MeltemModbusError
from .models import UnitProbeResult
from .new_units import NewUnitIssue
from .units import loaded_coordinator, unit_data, unit_rooms

if TYPE_CHECKING:
    from .coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "MeltemUnitSubentryFlow",
]

type _ProfileSource = Literal["user", "profile", "reconfigure"]


def _single_profile_schema(default: str) -> vol.Schema:
    """Build the profile selection form schema for one unit."""

    return vol.Schema({vol.Required(CONF_PROFILE, default=default): PROFILE_SELECTOR})


class MeltemUnitSubentryFlow(ConfigSubentryFlow):
    """Add a unit the gateway reports, or change the profile of one unit."""

    def __init__(self) -> None:
        self._slaves: list[int] = []
        self._slave = 0
        self._probe_results_by_slave: dict[int, UnitProbeResult] = {}
        self._selected_profile = ""
        self._profile_mismatches = ""
        self._profile_source: _ProfileSource = "user"

    def _entry(self) -> ConfigEntry[Any] | None:
        """Return the parent config entry, or ``None`` if it was removed mid-flow."""

        return self.hass.config_entries.async_get_entry(self._entry_id)

    def _loaded_entry(self) -> tuple[ConfigEntry[Any], MeltemDataUpdateCoordinator] | None:
        """Return the parent config entry and its running coordinator, or ``None``."""

        if (entry := self._entry()) is None:
            return None
        if (coordinator := loaded_coordinator(entry)) is None:
            return None
        return entry, coordinator

    def _reconfigure_target(self) -> tuple[ConfigEntry[Any], ConfigSubentry] | None:
        """Return the entry and unit subentry being reconfigured, or ``None`` if gone."""

        if (entry := self._entry()) is None:
            return None
        if (subentry := entry.subentries.get(self._reconfigure_subentry_id)) is None:
            return None
        return entry, subentry

    def _profile_default(self, slave: int) -> str:
        """Return the preselected profile for one unit (previous choice, then probed)."""

        if slave == self._slave and self._selected_profile:
            return self._selected_profile
        return detected_profile_default(self._probe_results_by_slave.get(slave))

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> SubentryFlowResult:
        """Choose an unconfigured unit and its profile."""

        if user_input is not None:
            slave = int(user_input[CONF_SLAVE])
            return await self._async_select_profile(
                slave,
                str(user_input[profile_field_key(slave)]),
                "user",
                self._probe_results_by_slave,
            )

        if (loaded := self._loaded_entry()) is None:
            return self.async_abort(reason="entry_not_loaded")
        _, coordinator = loaded
        try:
            slaves = await coordinator.async_discover_gateway_units()
        except MeltemModbusError:
            return self.async_abort(reason="cannot_connect")
        if (loaded := self._loaded_entry()) is None:
            return self.async_abort(reason="entry_not_loaded")
        entry, coordinator = loaded
        self._slaves = list(coordinator.new_unit_issue.update(slaves, unit_rooms(entry)))
        if not self._slaves:
            return self.async_abort(reason="no_new_units")
        self._probe_results_by_slave = await async_probe_units(
            self._slaves, coordinator.async_probe_slave_details
        )
        if (current_entry := self._entry()) is None:
            return self.async_abort(reason="entry_not_loaded")
        issue = (loaded_coordinator(current_entry) or coordinator).new_unit_issue
        self._slaves = list(issue.update(slaves, unit_rooms(current_entry)))
        if not self._slaves:
            return self.async_abort(reason="no_new_units")
        if len(self._slaves) == 1:
            self._slave = self._slaves[0]
            return await self.async_step_profile()
        return self._show_user_form()

    def _show_user_form(self) -> SubentryFlowResult:
        slave_field = (
            vol.Required(CONF_SLAVE, default=str(self._slave))
            if self._slave
            else vol.Required(CONF_SLAVE)
        )
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(
                {
                    slave_field: selector.SelectSelector(
                        selector.SelectSelectorConfig(
                            options=[
                                selector.SelectOptionDict(
                                    value=str(slave),
                                    label=f"{slave}{unit_detail(self._probe_results_by_slave.get(slave))}",
                                )
                                for slave in self._slaves
                            ],
                            mode=selector.SelectSelectorMode.LIST,
                        )
                    ),
                    **{
                        data_entry_flow.Required(
                            profile_field_key(slave),
                            default=self._profile_default(slave),
                            visible={"field": CONF_SLAVE, "value": str(slave)},
                        ): PROFILE_SELECTOR
                        for slave in self._slaves
                    },
                }
            ),
            description_placeholders={
                "device_count": str(len(self._slaves)),
                "unit_details": unit_details(self._slaves, self._probe_results_by_slave),
                **unit_detail_placeholders(self._slaves, self._probe_results_by_slave),
            },
        )

    async def async_step_profile(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Choose the profile of the unit to add."""

        slave = self._slave
        if user_input is not None:
            return await self._async_select_profile(
                slave,
                str(user_input[CONF_PROFILE]),
                "profile",
                self._probe_results_by_slave,
            )

        probe = self._probe_results_by_slave.get(slave)
        return self.async_show_form(
            step_id="profile",
            data_schema=_single_profile_schema(self._profile_default(slave)),
            description_placeholders={
                "slave": str(slave),
                "unit_details": unit_detail(probe),
                "detected_sensors": unit_detected_sensors(probe),
            },
        )

    async def _async_select_profile(
        self,
        slave: int,
        profile: str,
        source: _ProfileSource,
        probes: Mapping[int, UnitProbeResult],
    ) -> SubentryFlowResult:
        self._slave = slave
        self._selected_profile = profile
        self._profile_source = source
        self._profile_mismatches = profile_mismatches({slave: profile}, probes)
        if self._profile_mismatches:
            return await self.async_step_confirm_profile_mismatch()
        return self._finish_profile()

    def _finish_profile(self) -> SubentryFlowResult:
        if self._profile_source == "reconfigure":
            if (target := self._reconfigure_target()) is None:
                return self.async_abort(reason="unknown_unit")
            entry, subentry = target
            return finish_reconfigure_update(
                self,
                entry,
                subentry,
                data_updates={CONF_PROFILE: self._selected_profile},
            )
        return self._create_unit(self._slave, self._selected_profile)

    async def async_step_confirm_profile_mismatch(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Allow the user to correct or explicitly confirm a mismatched profile."""

        async def _correct() -> SubentryFlowResult:
            if self._profile_source == "user":
                return self._show_user_form()
            if self._profile_source == "profile":
                return await self.async_step_profile()
            return await self.async_step_reconfigure()

        return await async_confirm_profile_mismatch_step(
            self,
            user_input,
            mismatches=self._profile_mismatches,
            on_correct=_correct,
            on_confirm=self._finish_profile,
        )

    def _create_unit(self, slave: int, profile: str) -> SubentryFlowResult:
        """Create the selected unit using its probed details."""

        if (entry := self._entry()) is None:
            return self.async_abort(reason="entry_not_loaded")
        existing_rooms = unit_rooms(entry)
        if slave in existing_rooms:
            return self.async_abort(reason="already_configured")
        room = new_unit(
            slave,
            profile,
            self._probe_results_by_slave.get(slave),
            existing_rooms.values(),
        )
        (
            coordinator.new_unit_issue
            if (coordinator := loaded_coordinator(entry)) is not None
            else NewUnitIssue(self.hass, entry.entry_id)
        ).restore((*existing_rooms, slave))
        return self.async_create_entry(
            title=str(room["name"]), data=unit_data(room), unique_id=str(slave)
        )

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Change the profile of one unit."""

        if (target := self._reconfigure_target()) is None:
            return self.async_abort(reason="unknown_unit")
        entry, subentry = target
        slave = int(subentry.data[CONF_SLAVE])
        probe = stored_unit_probe(subentry.data)
        if user_input is not None:
            return await self._async_select_profile(
                slave, str(user_input[CONF_PROFILE]), "reconfigure", {slave: probe}
            )

        user_name = device_names_by_slave(self.hass, entry.entry_id, (subentry.data,)).get(slave)
        return self.async_show_form(
            step_id="reconfigure",
            data_schema=_single_profile_schema(
                self._selected_profile or str(subentry.data[CONF_PROFILE])
            ),
            description_placeholders={
                "unit": user_name or subentry.title,
                "slave": str(slave),
                "unit_details": unit_detail(probe, user_name),
            },
        )
