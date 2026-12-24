"""Repair flows for fixable Meltem integration issues."""

from __future__ import annotations

from typing import Any

import probatio as vol
from homeassistant.components.repairs import ConfirmRepairFlow, RepairsFlow, RepairsFlowResult
from homeassistant.config_entries import ConfigEntry, ConfigSubentry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import issue_registry as ir

from .const import CONF_PROFILE, CONF_SLAVE, CONF_UNIT_KEY, DOMAIN, profile_label
from .flow_helpers import (
    PROFILE_MISMATCH_SCHEMA,
    PROFILE_SELECTOR,
    async_probe_units,
    new_unit,
    profile_field_key,
    profile_mismatches,
    profiles_form,
    selected_profiles_by_slave,
    stored_unit_probe,
)
from .missing_sensors import (
    LEGACY_MISSING_SENSOR_ISSUE_PREFIX,
    MISSING_SENSORS_ISSUE_PREFIX,
)
from .modbus_client import PROFILE_SENSORS
from .modbus_helpers import MeltemModbusError
from .models import UnitProbeResult
from .new_units import NEW_UNITS_ISSUE_PREFIX
from .units import loaded_coordinator, unit_rooms, unit_subentries, unit_subentry


def _issue_entry_id(
    hass: HomeAssistant,
    issue_id: str,
    data: dict[str, str | int | float | None] | None,
) -> str | None:
    """Resolve the config entry ID attached to a repair issue."""

    if data and isinstance(entry_id := data.get("entry_id"), str):
        return entry_id
    issue = ir.async_get(hass).async_get_issue(DOMAIN, issue_id)
    return issue.config_entry_id if issue is not None else None


def _match_missing_sensor_subentry(
    candidate: ConfigEntry[Any],
    issue_id: str,
    room_key: str | None,
) -> ConfigSubentry | None:
    """Match a grouped or legacy missing-sensor issue ID against one entry's units."""

    grouped_prefix = f"{MISSING_SENSORS_ISSUE_PREFIX}{candidate.entry_id}_"
    legacy_prefix = f"{LEGACY_MISSING_SENSOR_ISSUE_PREFIX}{candidate.entry_id}_"
    if issue_id.startswith(grouped_prefix):
        remainder = issue_id.removeprefix(grouped_prefix)
        legacy = False
    elif issue_id.startswith(legacy_prefix):
        remainder = issue_id.removeprefix(legacy_prefix)
        legacy = True
    else:
        return None

    for subentry in unit_subentries(candidate):
        unit_key = str(subentry.data[CONF_UNIT_KEY])
        if room_key is not None and room_key != unit_key:
            continue
        if not legacy and remainder == unit_key:
            return subentry
        if legacy and any(remainder == f"{unit_key}_{sensor}" for sensor in PROFILE_SENSORS):
            return subentry
    return None


def _resolve_missing_sensor_target(
    hass: HomeAssistant,
    issue_id: str,
    data: dict[str, str | int | float | None] | None,
) -> tuple[ConfigEntry[Any], ConfigSubentry] | None:
    """Locate the config entry and unit subentry of a missing-sensor issue."""

    entry_id = _issue_entry_id(hass, issue_id, data)
    if entry_id is not None:
        entry = hass.config_entries.async_get_entry(entry_id)
        if entry is None:
            return None
        entries = [entry]
    else:
        entries = hass.config_entries.async_entries(DOMAIN)
    room_key = str(data["room_key"]) if data and isinstance(data.get("room_key"), str) else None
    for candidate in entries:
        if (subentry := _match_missing_sensor_subentry(candidate, issue_id, room_key)) is not None:
            return candidate, subentry
    return None


def _resolve_new_units_entry(
    hass: HomeAssistant,
    issue_id: str,
    data: dict[str, str | int | float | None] | None,
) -> ConfigEntry[Any] | None:
    """Locate the config entry for a new-units repair issue."""

    entry_id = _issue_entry_id(hass, issue_id, data)
    if entry_id is None and issue_id.startswith(NEW_UNITS_ISSUE_PREFIX):
        entry_id = issue_id.removeprefix(NEW_UNITS_ISSUE_PREFIX)
    return hass.config_entries.async_get_entry(entry_id) if entry_id else None


class MissingSensorRepairFlow(RepairsFlow):
    """Let the user select the matching model profile directly from Repairs."""

    def __init__(self, data: dict[str, str | int | float | None] | None) -> None:
        super().__init__()
        self._issue_data = data
        self._selected_profile: str | None = None
        self._profile_mismatches = ""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> RepairsFlowResult:
        """Start the profile repair flow."""

        return await self.async_step_profile()

    async def async_step_profile(
        self, user_input: dict[str, Any] | None = None
    ) -> RepairsFlowResult:
        """Select and store the corrected model profile for the affected unit."""

        target = _resolve_missing_sensor_target(self.hass, self.issue_id, self._issue_data)
        if target is None:
            ir.async_delete_issue(self.hass, DOMAIN, self.issue_id)
            return self.async_abort(reason="unknown_unit")
        entry, subentry = target
        current_profile = str(subentry.data[CONF_PROFILE])
        errors: dict[str, str] = {}

        if user_input is not None:
            selected_profile = str(user_input[CONF_PROFILE])
            self._selected_profile = selected_profile
            if selected_profile == current_profile:
                errors[CONF_PROFILE] = "profile_unchanged"
            else:
                slave = int(subentry.data[CONF_SLAVE])
                self._profile_mismatches = profile_mismatches(
                    {slave: selected_profile},
                    {slave: stored_unit_probe(subentry.data)},
                )
                if self._profile_mismatches:
                    return await self.async_step_confirm_profile_mismatch()
                return self._apply_profile(entry, subentry, selected_profile)

        unit_key = str(subentry.data[CONF_UNIT_KEY])
        device = dr.async_get(self.hass).async_get_device_by_identifier(
            (DOMAIN, unit_key), entry.entry_id
        )
        device_name = (device.name_by_user or device.name) if device is not None else None
        unit_name = device_name or subentry.title
        return self.async_show_form(
            step_id="profile",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_PROFILE,
                        default=self._selected_profile or current_profile,
                    ): PROFILE_SELECTOR
                }
            ),
            errors=errors,
            description_placeholders={
                "unit": unit_name,
                "profile": profile_label(current_profile),
            },
        )

    async def async_step_confirm_profile_mismatch(
        self, user_input: dict[str, Any] | None = None
    ) -> RepairsFlowResult:
        """Allow the user to correct or explicitly confirm a mismatched model family."""

        if user_input is not None:
            if user_input["action"] == "correct":
                return await self.async_step_profile()
            target = _resolve_missing_sensor_target(self.hass, self.issue_id, self._issue_data)
            if target is None or self._selected_profile is None:
                ir.async_delete_issue(self.hass, DOMAIN, self.issue_id)
                return self.async_abort(reason="unknown_unit")
            entry, subentry = target
            return self._apply_profile(entry, subentry, self._selected_profile)
        return self.async_show_form(
            step_id="confirm_profile_mismatch",
            data_schema=PROFILE_MISMATCH_SCHEMA,
            description_placeholders={"mismatches": self._profile_mismatches},
        )

    def _apply_profile(
        self,
        entry: ConfigEntry[Any],
        subentry: ConfigSubentry,
        selected_profile: str,
    ) -> RepairsFlowResult:
        self.hass.config_entries.async_update_subentry(
            entry,
            subentry,
            data={**subentry.data, CONF_PROFILE: selected_profile},
        )
        if not entry.update_listeners:
            self.hass.config_entries.async_schedule_reload(entry.entry_id)
        return self.async_create_entry(data={})


class NewUnitsRepairFlow(RepairsFlow):
    """Let the user add all newly detected gateway units directly from Repairs."""

    def __init__(self, data: dict[str, str | int | float | None] | None) -> None:
        super().__init__()
        self._issue_data = data
        self._slaves: list[int] = []
        self._probe_results_by_slave: dict[int, UnitProbeResult] = {}
        self._selected_profiles: dict[str, Any] = {}
        self._profile_mismatches = ""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> RepairsFlowResult:
        """Scan and probe unconfigured units on the gateway."""

        entry = _resolve_new_units_entry(self.hass, self.issue_id, self._issue_data)
        if entry is None:
            ir.async_delete_issue(self.hass, DOMAIN, self.issue_id)
            return self.async_abort(reason="entry_not_loaded")
        if (coordinator := loaded_coordinator(entry)) is None:
            return self.async_abort(reason="entry_not_loaded")

        try:
            slaves = await coordinator.async_discover_gateway_units()
        except MeltemModbusError:
            return self.async_abort(reason="cannot_connect")

        configured = set(unit_rooms(entry))
        coordinator.new_unit_issue.update(slaves, configured)
        self._slaves = [slave for slave in slaves if slave not in configured]
        if not self._slaves:
            ir.async_delete_issue(self.hass, DOMAIN, self.issue_id)
            return self.async_abort(reason="no_new_units")

        self._probe_results_by_slave = await async_probe_units(
            self._slaves, coordinator.async_probe_slave_details
        )
        return await self.async_step_profiles()

    async def async_step_profiles(
        self, user_input: dict[str, Any] | None = None
    ) -> RepairsFlowResult:
        """Select profiles for all newly discovered units."""

        if user_input is not None:
            self._selected_profiles = dict(user_input)
            self._profile_mismatches = profile_mismatches(
                selected_profiles_by_slave(self._slaves, user_input),
                self._probe_results_by_slave,
            )
            if self._profile_mismatches:
                return await self.async_step_confirm_profile_mismatch()
            return self._create_units()

        data_schema, placeholders = profiles_form(
            self._slaves,
            self._probe_results_by_slave,
            selected_profiles=self._selected_profiles,
        )
        return self.async_show_form(
            step_id="profiles",
            data_schema=data_schema,
            description_placeholders=placeholders,
        )

    async def async_step_confirm_profile_mismatch(
        self, user_input: dict[str, Any] | None = None
    ) -> RepairsFlowResult:
        """Allow correcting or confirming a model family mismatch before adding units."""

        if user_input is not None:
            if user_input["action"] == "correct":
                return await self.async_step_profiles()
            return self._create_units()
        return self.async_show_form(
            step_id="confirm_profile_mismatch",
            data_schema=PROFILE_MISMATCH_SCHEMA,
            description_placeholders={"mismatches": self._profile_mismatches},
        )

    def _create_units(self) -> RepairsFlowResult:
        entry = _resolve_new_units_entry(self.hass, self.issue_id, self._issue_data)
        if entry is None:
            ir.async_delete_issue(self.hass, DOMAIN, self.issue_id)
            return self.async_abort(reason="entry_not_loaded")

        existing = unit_rooms(entry)
        added = False
        for slave in self._slaves:
            if slave in existing:
                continue
            profile = str(self._selected_profiles[profile_field_key(slave)])
            room = new_unit(
                slave,
                profile,
                self._probe_results_by_slave.get(slave),
                existing.values(),
            )
            existing[slave] = room
            self.hass.config_entries.async_add_subentry(entry, unit_subentry(room))
            added = True
        if added and not entry.update_listeners:
            self.hass.config_entries.async_schedule_reload(entry.entry_id)
        return self.async_create_entry(data={})


async def async_create_fix_flow(
    hass: HomeAssistant,
    issue_id: str,
    data: dict[str, str | int | float | None] | None,
) -> RepairsFlow:
    """Create a repair flow for a fixable Meltem issue."""

    if issue_id.startswith((MISSING_SENSORS_ISSUE_PREFIX, LEGACY_MISSING_SENSOR_ISSUE_PREFIX)):
        return MissingSensorRepairFlow(data)
    if issue_id.startswith(NEW_UNITS_ISSUE_PREFIX):
        return NewUnitsRepairFlow(data)
    return ConfirmRepairFlow()
