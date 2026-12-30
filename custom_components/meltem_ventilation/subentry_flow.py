"""Subentry flow that pairs a new unit, adds an existing unit, or changes its profile."""

from __future__ import annotations

import asyncio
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
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import selector

from .coercion import opt_str
from .const import (
    CONF_PROFILE,
    CONF_SLAVE,
    MAX_UNIT_SLAVE,
    MIN_UNIT_SLAVE,
)
from .flow_helpers import (
    PAIRING_SERIES_SELECTOR,
    PROFILE_SELECTOR,
    async_confirm_profile_mismatch_step,
    async_probe_units,
    default_room_name,
    detected_profile_default,
    device_names_by_slave,
    filter_real_units,
    finish_reconfigure_update,
    new_unit,
    profile_field_key,
    profile_mismatches,
    profile_selector_for_series,
    stored_unit_probe,
    unit_detail,
    unit_detail_placeholders,
    unit_details,
    unit_detected_sensors,
)
from .gateway_pairing import (
    PairingCodeError,
    PairingMode,
    PairingSeriesChoice,
    parse_pairing_code,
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

type _ProfileSource = Literal["add_existing_unit", "profile", "reconfigure"]

_CONF_PAIRING_CODE = "pairing_code"
_CONF_SERIES = "series"
_CONF_TARGET_SLAVE = "target_slave"
_CONF_NAME = "name"

_NO_FREE_SLOT_ERROR_CODES = frozenset(
    {"gateway_full", "node_list_full", "binding_error_102", "no_free_slot"}
)


def _single_profile_schema(default: str) -> vol.Schema:
    """Build the profile selection form schema for one unit."""

    return vol.Schema({vol.Required(CONF_PROFILE, default=default): PROFILE_SELECTOR})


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


class MeltemUnitSubentryFlow(ConfigSubentryFlow):
    """Pair a new RF unit, adopt an existing gateway unit, or change one unit's profile."""

    def __init__(self) -> None:
        self._slaves: list[int] = []
        self._slave = 0
        self._probe_results_by_slave: dict[int, UnitProbeResult] = {}
        self._selected_profile = ""
        self._profile_mismatches = ""
        self._profile_source: _ProfileSource = "add_existing_unit"
        self._free_slaves: list[int] = []
        self._default_series: PairingSeriesChoice = "auto"
        self._pair_wait_task: asyncio.Task[Any] | None = None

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

    @callback
    def async_remove(self) -> None:
        """Cancel an owned active or uncommitted RF pairing session if the dialog closes."""

        if (loaded := self._loaded_entry()) is None:
            return
        entry, coordinator = loaded
        pairing = getattr(coordinator, "pairing", None)
        if pairing is None or getattr(pairing, "owner_flow_id", None) != self.flow_id:
            return
        if getattr(pairing, "is_running", False) is True:
            pairing.request_cancel()
            return
        snapshot = getattr(pairing, "snapshot", None)
        if getattr(snapshot, "status", None) == "awaiting_completion":
            _ = entry.async_create_background_task(
                self.hass,
                coordinator.async_cancel_unit_pairing(),
                "meltem_subentry_pair_cancel",
            )

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> SubentryFlowResult:
        """Choose between pairing a new ventilation unit or adding an existing gateway unit."""

        if self._loaded_entry() is None:
            return self.async_abort(reason="entry_not_loaded")
        return self.async_show_menu(
            step_id="user",
            menu_options=["pair_new_unit", "add_existing_unit"],
        )

    # ------------------------------------------------------------------
    #  Pair new unit (offline RF binding)
    # ------------------------------------------------------------------

    def _parse_pair_input(
        self, user_input: Mapping[str, Any]
    ) -> tuple[PairingMode, PairingSeriesChoice, str | None, int | None, str, dict[str, str]]:
        errors: dict[str, str] = {}
        raw_code = opt_str(user_input.get(_CONF_PAIRING_CODE))
        raw_series = str(user_input.get(_CONF_SERIES, self._default_series))
        selected_series: PairingSeriesChoice
        if raw_series == "m_wrg_ii":
            selected_series = "m_wrg_ii"
        elif raw_series == "m_wrg_s":
            selected_series = "m_wrg_s"
        else:
            selected_series = "auto"
        selected_target = opt_str(user_input.get(_CONF_TARGET_SLAVE)) or "auto"

        mode: PairingMode = "broadcast"
        if raw_code is not None:
            try:
                parse_pairing_code(raw_code)
            except PairingCodeError as err:
                errors[_CONF_PAIRING_CODE] = err.code
            else:
                mode = "p2p"

        target_slave: int | None = None
        if not errors and selected_target != "auto":
            try:
                parsed_slave = int(selected_target)
            except ValueError:
                errors[_CONF_TARGET_SLAVE] = "invalid_target_slave"
            else:
                if parsed_slave not in self._free_slaves:
                    errors[_CONF_TARGET_SLAVE] = "invalid_target_slave"
                else:
                    target_slave = parsed_slave
        return mode, selected_series, raw_code, target_slave, selected_target, errors

    async def _async_refresh_free_slaves(
        self, coordinator: MeltemDataUpdateCoordinator
    ) -> str | None:
        try:
            gateway_slaves = await coordinator.async_discover_gateway_units()
        except MeltemModbusError:
            return "cannot_connect"
        if (loaded := self._loaded_entry()) is None:
            return "entry_not_loaded"
        entry, _ = loaded
        occupied = set(gateway_slaves) | set(unit_rooms(entry))
        self._free_slaves = [
            slave for slave in range(MIN_UNIT_SLAVE, MAX_UNIT_SLAVE + 1) if slave not in occupied
        ]
        return None if self._free_slaves else "no_free_slots"

    async def async_step_pair_new_unit(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Configure and launch an offline RF pairing session on the gateway."""

        if (loaded := self._loaded_entry()) is None:
            return self.async_abort(reason="entry_not_loaded")
        _, coordinator = loaded

        if coordinator.self_test.is_running:
            return self.async_abort(reason="self_test_already_running")
        if (
            coordinator.pairing.is_running
            or coordinator.pairing.snapshot.status == "awaiting_completion"
        ):
            return self.async_abort(reason="pairing_already_running")

        if (not self._free_slaves or user_input is None) and (
            abort_reason := await self._async_refresh_free_slaves(coordinator)
        ) is not None:
            return self.async_abort(reason=abort_reason)

        errors: dict[str, str] = {}
        selected_series: PairingSeriesChoice = self._default_series
        selected_target = "auto"

        if user_input is not None:
            mode, selected_series, raw_code, target_slave, selected_target, errors = (
                self._parse_pair_input(user_input)
            )
            if not errors:
                try:
                    await coordinator.async_start_unit_pairing(
                        mode=mode,
                        series=selected_series,
                        pairing_code=raw_code,
                        target_slave=target_slave,
                        owner_flow_id=self.flow_id,
                    )
                except ServiceValidationError:
                    errors[_CONF_PAIRING_CODE] = "invalid_format"
                except HomeAssistantError:
                    if coordinator.self_test.is_running:
                        return self.async_abort(reason="self_test_already_running")
                    return self.async_abort(reason="pairing_already_running")
                else:
                    self._default_series = "auto"
                    return await self.async_step_pair_progress()

        target_options = [
            selector.SelectOptionDict(value="auto", label="Auto"),
            *(selector.SelectOptionDict(value=str(s), label=str(s)) for s in self._free_slaves),
        ]
        return self.async_show_form(
            step_id="pair_new_unit",
            data_schema=vol.Schema(
                {
                    vol.Optional(_CONF_PAIRING_CODE): selector.TextSelector(),
                    vol.Required(_CONF_SERIES, default=selected_series): PAIRING_SERIES_SELECTOR,
                    vol.Optional(
                        _CONF_TARGET_SLAVE, default=selected_target
                    ): selector.SelectSelector(
                        selector.SelectSelectorConfig(
                            options=target_options,
                            mode=selector.SelectSelectorMode.DROPDOWN,
                        )
                    ),
                }
            ),
            errors=errors,
        )

    async def async_step_pair_progress(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Display binding progress and strictly hand off via ``async_show_progress_done``."""

        in_progress_step = (
            self.cur_step is not None
            and self.cur_step.get("type") is data_entry_flow.FlowResultType.SHOW_PROGRESS
        )
        if self._pair_wait_task is None:
            if (loaded := self._loaded_entry()) is None:
                if in_progress_step:
                    return self.async_show_progress_done(next_step_id="pair_failed")
                return await self.async_step_pair_failed()
            _, coordinator = loaded
            self._pair_wait_task = self.hass.async_create_task(
                coordinator.pairing.async_wait_finished(),
                "meltem_subentry_pair_wait",
            )

        if not self._pair_wait_task.done():
            return self.async_show_progress(
                step_id="pair_progress",
                progress_action="binding_unit",
                progress_task=self._pair_wait_task,
            )

        self._pair_wait_task = None
        next_step = "pair_failed"
        if (loaded := self._loaded_entry()) is not None:
            _, coordinator = loaded
            if coordinator.pairing.snapshot.status == "awaiting_completion":
                next_step = "pair_finish"

        if in_progress_step:
            return self.async_show_progress_done(next_step_id=next_step)
        if next_step == "pair_finish":
            return await self.async_step_pair_finish()
        return await self.async_step_pair_failed()

    async def async_step_pair_finish(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Confirm unit name and model profile after a successful RF bind."""

        if (loaded := self._loaded_entry()) is None:
            return self.async_abort(reason="entry_not_loaded")
        entry, coordinator = loaded
        if (
            coordinator.pairing.snapshot.status != "awaiting_completion"
            or (info := coordinator.pairing.pending_completion) is None
        ):
            return await self.async_step_pair_failed()

        if user_input is not None:
            profile = str(user_input[CONF_PROFILE])
            name = opt_str(user_input.get(_CONF_NAME))
            existing_rooms = unit_rooms(entry)
            if info.slave in existing_rooms:
                return self.async_abort(reason="already_configured")
            room = coordinator.prepare_unit_pairing_completion(name=name, profile=profile)
            return self.async_create_entry(
                title=str(room["name"]),
                data=unit_data(room),
                unique_id=str(info.slave),
            )

        default_profile = "s_plain" if info.detected_series == "m_wrg_s" else "ii_plain"
        used_names = {
            name
            for existing in unit_rooms(entry).values()
            if (name := opt_str(existing.get("name"))) is not None
        }
        suggested_name = default_room_name(default_profile, info.app_setup_code, used_names)
        return self.async_show_form(
            step_id="pair_finish",
            data_schema=vol.Schema(
                {
                    vol.Optional(_CONF_NAME, default=suggested_name): selector.TextSelector(),
                    vol.Required(
                        CONF_PROFILE, default=default_profile
                    ): profile_selector_for_series(info.detected_series),
                }
            ),
            description_placeholders={"slave": str(info.slave)},
        )

    async def async_step_pair_failed(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Map pairing failure states cleanly to translated abort or retry steps."""

        if user_input is not None:
            return await self.async_step_pair_new_unit()

        if (loaded := self._loaded_entry()) is None:
            return self.async_abort(reason="entry_not_loaded")
        _, coordinator = loaded
        snapshot = coordinator.pairing.snapshot
        error_code = snapshot.error_code

        if snapshot.status == "cancelled" or error_code == "cancelled":
            return self.async_abort(reason="pairing_cancelled")
        if error_code in _NO_FREE_SLOT_ERROR_CODES:
            return self.async_abort(reason="no_free_slots")

        if error_code == "power_cycle_retry_s":
            self._default_series = "m_wrg_s"
            error_key = "power_cycle_retry_s"
        elif error_code in {"no_answer", "timeout"}:
            error_key = "no_answer"
        elif error_code in {"invalid_serial", "binding_error_105", "binding_error_201"}:
            error_key = "invalid_serial"
        elif error_code in {"connection_lost", "modbus_error"}:
            error_key = "cannot_connect"
        else:
            error_key = "pairing_failed"

        return self.async_show_form(
            step_id="pair_failed",
            data_schema=vol.Schema({}),
            errors={"base": error_key},
        )

    # ------------------------------------------------------------------
    #  Adopt an existing unit already paired on the gateway
    # ------------------------------------------------------------------

    async def async_step_add_existing_unit(
        self, user_input: dict[str, Any] | None = None
    ) -> SubentryFlowResult:
        """Choose an unconfigured unit already paired on the gateway and its profile."""

        if user_input is not None:
            slave = int(user_input[CONF_SLAVE])
            return await self._async_select_profile(
                slave,
                str(user_input[profile_field_key(slave)]),
                "add_existing_unit",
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
        unconfigured = list(_update_new_unit_issue(coordinator, slaves, unit_rooms(entry)))
        if not unconfigured:
            return self.async_abort(reason="no_new_units")
        probed = await async_probe_units(unconfigured, coordinator.async_probe_slave_details)
        real_unconfigured, real_probes = filter_real_units(unconfigured, probed)
        self._probe_results_by_slave = real_probes
        if (current_entry := self._entry()) is None:
            return self.async_abort(reason="entry_not_loaded")
        active_coordinator = loaded_coordinator(current_entry) or coordinator
        existing_rooms = unit_rooms(current_entry)
        non_ghost_reported = [
            slave for slave in slaves if slave in existing_rooms or slave in real_unconfigured
        ]
        self._slaves = list(
            _update_new_unit_issue(active_coordinator, non_ghost_reported, existing_rooms)
        )
        if not self._slaves:
            return self.async_abort(reason="no_new_units")
        if len(self._slaves) == 1:
            self._slave = self._slaves[0]
            return await self.async_step_profile()
        return self._show_add_existing_unit_form()

    def _show_add_existing_unit_form(self) -> SubentryFlowResult:
        slave_field = (
            vol.Required(CONF_SLAVE, default=str(self._slave))
            if self._slave
            else vol.Required(CONF_SLAVE)
        )
        return self.async_show_form(
            step_id="add_existing_unit",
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
            if self._profile_source == "add_existing_unit":
                return self._show_add_existing_unit_form()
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
