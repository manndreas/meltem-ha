"""Repair flows for fixable Meltem integration issues."""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any

import probatio as vol
from homeassistant.components.repairs import ConfirmRepairFlow, RepairsFlow, RepairsFlowResult
from homeassistant.config_entries import ConfigEntry, ConfigSubentry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from .const import CONF_PROFILE, CONF_SLAVE, CONF_UNIT_KEY, DOMAIN, profile_label
from .flow_helpers import (
    PROFILE_SELECTOR,
    async_confirm_profile_mismatch_step,
    async_probe_units,
    filter_real_units,
    new_unit,
    profile_field_key,
    profile_mismatches,
    profiles_form,
    schedule_reload_if_unmanaged,
    selected_profiles_by_slave,
    stored_unit_probe,
)
from .missing_sensors import (
    LEGACY_MISSING_SENSOR_ISSUE_PREFIX,
    MISSING_SENSORS_ISSUE_PREFIX,
    missing_sensors_issue_id,
)
from .modbus_client import PROFILE_SENSORS
from .modbus_helpers import MeltemModbusError
from .models import UnitProbeResult
from .new_units import NEW_UNITS_ISSUE_PREFIX, NewUnitIssue, new_units_issue_id
from .units import (
    loaded_coordinator,
    resolve_unit_display_name,
    room_config,
    unit_rooms,
    unit_subentries,
    unit_subentry,
)

if TYPE_CHECKING:
    from .coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "MissingSensorRepairFlow",
    "NewUnitsRepairFlow",
    "async_create_fix_flow",
]

type _IssueData = dict[str, str | int | float | None]


def _domain_entry(hass: HomeAssistant, entry_id: str) -> ConfigEntry[Any] | None:
    """Return the Meltem config entry with ``entry_id``, if present."""

    entry = hass.config_entries.async_get_entry(entry_id)
    return entry if entry is not None and entry.domain == DOMAIN else None


def _issue_entry_id(
    hass: HomeAssistant,
    issue_id: str,
    data: _IssueData | None,
) -> str | None:
    """Resolve the config entry ID attached to a repair issue."""

    if data and isinstance(entry_id := data.get("entry_id"), str) and entry_id:
        return entry_id
    issue = ir.async_get(hass).async_get_issue(DOMAIN, issue_id)
    return issue.config_entry_id if issue is not None else None


def _abort_and_delete_issue(flow: RepairsFlow, reason: str) -> RepairsFlowResult:
    """Delete a stale repair issue and abort its fix flow."""

    ir.async_delete_issue(flow.hass, DOMAIN, flow.issue_id)
    return flow.async_abort(reason=reason)


def _missing_sensor_room_key(entry_id: str, issue_id: str) -> str | None:
    """Extract the unit key from a grouped or legacy missing-sensor issue ID."""

    grouped_prefix = missing_sensors_issue_id(entry_id, "")
    if issue_id.startswith(grouped_prefix):
        return issue_id.removeprefix(grouped_prefix) or None
    legacy_prefix = f"{LEGACY_MISSING_SENSOR_ISSUE_PREFIX}{entry_id}_"
    if issue_id.startswith(legacy_prefix):
        remainder = issue_id.removeprefix(legacy_prefix)
        for sensor in PROFILE_SENSORS:
            suffix = f"_{sensor}"
            if remainder.endswith(suffix):
                return remainder.removesuffix(suffix) or None
    return None


def _resolve_missing_sensor_target(
    hass: HomeAssistant,
    issue_id: str,
    data: _IssueData | None,
) -> tuple[ConfigEntry[Any], ConfigSubentry] | None:
    """Locate the config entry and unit subentry of a missing-sensor issue."""

    entry_id = _issue_entry_id(hass, issue_id, data)
    if entry_id is not None:
        entry = _domain_entry(hass, entry_id)
        if entry is None:
            return None
        entries = [entry]
    else:
        # Prefer longer entry IDs first so prefix-colliding entries (such as
        # ``entry`` and ``entry_2``) resolve consistently with ``MissingSensorIssues``.
        entries = sorted(
            hass.config_entries.async_entries(DOMAIN),
            key=lambda candidate: len(candidate.entry_id),
            reverse=True,
        )

    raw_room_key = data.get("room_key") if data else None
    data_room_key = raw_room_key if isinstance(raw_room_key, str) else None
    for candidate in entries:
        target_room_key = _missing_sensor_room_key(candidate.entry_id, issue_id)
        if target_room_key is None:
            continue
        if data_room_key is not None and data_room_key != target_room_key:
            return None
        for subentry in unit_subentries(candidate):
            if str(subentry.data[CONF_UNIT_KEY]) == target_room_key:
                return candidate, subentry
        return None
    return None


def _update_new_unit_issue(
    coordinator: MeltemDataUpdateCoordinator,
    reported: list[int],
    configured: Mapping[int, dict[str, Any]],
) -> tuple[int, ...]:
    update_fn = getattr(coordinator, "update_new_unit_issue", None)
    if callable(update_fn):
        result = update_fn(reported, configured)
        if isinstance(result, tuple):
            return result
    return coordinator.new_unit_issue.update(reported, configured)


def _resolve_new_units_entry(
    hass: HomeAssistant,
    issue_id: str,
    data: _IssueData | None,
) -> ConfigEntry[Any] | None:
    """Locate the config entry for a new-units repair issue."""

    entry_id = _issue_entry_id(hass, issue_id, data)
    if entry_id is None:
        entry_id = issue_id.removeprefix(NEW_UNITS_ISSUE_PREFIX)
    if not entry_id or issue_id != new_units_issue_id(entry_id):
        return None
    return _domain_entry(hass, entry_id)


class MissingSensorRepairFlow(RepairsFlow):
    """Let the user select the matching model profile directly from Repairs."""

    def __init__(self, data: _IssueData | None) -> None:
        super().__init__()
        self._issue_data = data
        self._selected_profile = ""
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
            return _abort_and_delete_issue(self, "unknown_unit")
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

        rooms = [room_config(item) for item in unit_subentries(entry)]
        unit_name = resolve_unit_display_name(
            self.hass, entry.entry_id, rooms, room_config(subentry)
        )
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

        def _confirm() -> RepairsFlowResult:
            target = _resolve_missing_sensor_target(self.hass, self.issue_id, self._issue_data)
            if target is None or not self._selected_profile:
                return _abort_and_delete_issue(self, "unknown_unit")
            entry, subentry = target
            return self._apply_profile(entry, subentry, self._selected_profile)

        return await async_confirm_profile_mismatch_step(
            self,
            user_input,
            mismatches=self._profile_mismatches,
            on_correct=self.async_step_profile,
            on_confirm=_confirm,
        )

    def _apply_profile(
        self,
        entry: ConfigEntry[Any],
        subentry: ConfigSubentry,
        selected_profile: str,
    ) -> RepairsFlowResult:
        if self.hass.config_entries.async_update_subentry(
            entry,
            subentry,
            data={**subentry.data, CONF_PROFILE: selected_profile},
        ):
            schedule_reload_if_unmanaged(self.hass, entry)
        return self.async_create_entry(data={})


class NewUnitsRepairFlow(RepairsFlow):
    """Let the user add all newly detected gateway units directly from Repairs."""

    def __init__(self, data: _IssueData | None) -> None:
        super().__init__()
        self._issue_data = data
        self._slaves: list[int] = []
        self._probe_results_by_slave: dict[int, UnitProbeResult] = {}
        self._selected_profiles: dict[str, Any] = {}
        self._profile_mismatches = ""

    def _resolve_loaded_entry(
        self,
    ) -> tuple[ConfigEntry[Any], MeltemDataUpdateCoordinator] | RepairsFlowResult:
        """Resolve the entry and live coordinator, or return an abort result."""

        entry = _resolve_new_units_entry(self.hass, self.issue_id, self._issue_data)
        if entry is None:
            return _abort_and_delete_issue(self, "entry_not_loaded")
        if (coordinator := loaded_coordinator(entry)) is None:
            return self.async_abort(reason="entry_not_loaded")
        return entry, coordinator

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> RepairsFlowResult:
        """Scan and probe unconfigured units on the gateway."""

        resolved = self._resolve_loaded_entry()
        if not isinstance(resolved, tuple):
            return resolved
        _entry, coordinator = resolved

        try:
            slaves = await coordinator.async_discover_gateway_units()
        except MeltemModbusError:
            return self.async_abort(reason="cannot_connect")

        # Re-check after awaiting I/O so removing or unloading the entry during
        # discovery neither recreates a deleted issue nor probes a stopped client.
        resolved = self._resolve_loaded_entry()
        if not isinstance(resolved, tuple):
            return resolved
        entry, coordinator = resolved

        unconfigured = list(_update_new_unit_issue(coordinator, slaves, unit_rooms(entry)))
        if not unconfigured:
            return _abort_and_delete_issue(self, "no_new_units")

        probed = await async_probe_units(unconfigured, coordinator.async_probe_slave_details)
        real_unconfigured, real_probes = filter_real_units(unconfigured, probed)
        self._probe_results_by_slave = real_probes

        resolved = self._resolve_loaded_entry()
        if not isinstance(resolved, tuple):
            return resolved
        entry, coordinator = resolved

        existing_rooms = unit_rooms(entry)
        non_ghost_reported = [
            slave for slave in slaves if slave in existing_rooms or slave in real_unconfigured
        ]
        self._slaves = list(_update_new_unit_issue(coordinator, non_ghost_reported, existing_rooms))
        if not self._slaves:
            return _abort_and_delete_issue(self, "no_new_units")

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

        return await async_confirm_profile_mismatch_step(
            self,
            user_input,
            mismatches=self._profile_mismatches,
            on_correct=self.async_step_profiles,
            on_confirm=self._create_units,
        )

    def _create_units(self) -> RepairsFlowResult:
        entry = _resolve_new_units_entry(self.hass, self.issue_id, self._issue_data)
        if entry is None:
            return _abort_and_delete_issue(self, "entry_not_loaded")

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
        if added:
            schedule_reload_if_unmanaged(self.hass, entry)
        (
            coordinator.new_unit_issue
            if (coordinator := loaded_coordinator(entry)) is not None
            else NewUnitIssue(self.hass, entry.entry_id)
        ).restore(existing)
        return self.async_create_entry(data={})


async def async_create_fix_flow(
    hass: HomeAssistant,
    issue_id: str,
    data: _IssueData | None,
) -> RepairsFlow:
    """Create a repair flow for a fixable Meltem issue."""

    if issue_id.startswith((MISSING_SENSORS_ISSUE_PREFIX, LEGACY_MISSING_SENSOR_ISSUE_PREFIX)):
        return MissingSensorRepairFlow(data)
    if issue_id.startswith(NEW_UNITS_ISSUE_PREFIX):
        return NewUnitsRepairFlow(data)
    return ConfirmRepairFlow()
