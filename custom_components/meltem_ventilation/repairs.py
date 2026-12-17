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
    profile_mismatches,
    stored_unit_probe,
)
from .modbus_client import PROFILE_SENSORS
from .units import unit_subentries

_MISSING_SENSOR_PREFIX = "missing_sensor_"


def _resolve_missing_sensor_target(
    hass: HomeAssistant,
    issue_id: str,
    data: dict[str, str | int | float | None] | None,
) -> tuple[ConfigEntry[Any], ConfigSubentry] | None:
    """Locate the config entry and unit subentry of a missing-sensor issue."""

    issue = ir.async_get(hass).async_get_issue(DOMAIN, issue_id)
    entry_id = str(data["entry_id"]) if data and isinstance(data.get("entry_id"), str) else None
    if entry_id is None and issue is not None:
        entry_id = issue.config_entry_id
    if entry_id is not None:
        entry = hass.config_entries.async_get_entry(entry_id)
        if entry is None:
            return None
        entries = [entry]
    else:
        entries = hass.config_entries.async_entries(DOMAIN)
    room_key = str(data["room_key"]) if data and isinstance(data.get("room_key"), str) else None
    for candidate in entries:
        prefix = f"{_MISSING_SENSOR_PREFIX}{candidate.entry_id}_"
        if not issue_id.startswith(prefix):
            continue
        remainder = issue_id.removeprefix(prefix)
        for subentry in unit_subentries(candidate):
            unit_key = str(subentry.data[CONF_UNIT_KEY])
            valid_remainders = {f"{unit_key}_{sensor}" for sensor in PROFILE_SENSORS}
            if remainder in valid_remainders and (room_key is None or room_key == unit_key):
                return candidate, subentry
    return None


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

        if user_input is not None:
            selected_profile = str(user_input[CONF_PROFILE])
            self._selected_profile = selected_profile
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
        current_profile = str(subentry.data[CONF_PROFILE])
        if selected_profile != current_profile:
            self.hass.config_entries.async_update_subentry(
                entry,
                subentry,
                data={**subentry.data, CONF_PROFILE: selected_profile},
            )
            if not entry.update_listeners:
                self.hass.config_entries.async_schedule_reload(entry.entry_id)
        return self.async_create_entry(data={})


async def async_create_fix_flow(
    hass: HomeAssistant,
    issue_id: str,
    data: dict[str, str | int | float | None] | None,
) -> RepairsFlow:
    """Create a repair flow for a fixable Meltem issue."""

    if issue_id.startswith(_MISSING_SENSOR_PREFIX):
        return MissingSensorRepairFlow(data)
    return ConfirmRepairFlow()
