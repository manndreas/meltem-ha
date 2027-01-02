"""Options flow for Meltem gateways: request rate, dashboard settings, and unit rescans."""

from __future__ import annotations

import logging
from collections import Counter
from collections.abc import Mapping, Sequence
from typing import Any

import probatio as vol
from homeassistant import config_entries, data_entry_flow
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlowResult,
    ConfigSubentry,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.selector import (
    BooleanSelector,
    EntitySelector,
    EntitySelectorConfig,
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
)

from .const import (
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_NAME_IS_DEVICE_NAME,
    CONF_PROFILE,
    CONF_ROOM_ORDER,
    CONF_ROOM_SORT_MODE,
    CONF_SHOW_SIDEBAR_DASHBOARD,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    DEFAULT_SHOW_SIDEBAR_DASHBOARD,
    HUMIDITY_PROFILES,
    RoomSortMode,
)
from .coordinator import MeltemDataUpdateCoordinator
from .filter_maintenance import (
    CONF_FILTER_CHECK_DAYS,
    CONF_FILTER_CHECK_MODE,
    CONF_FILTER_HEATING_SEASON_HINT,
    MAX_FILTER_CHECK_DAYS,
    MIN_FILTER_CHECK_DAYS,
    FilterCheckConfig,
)
from .flow_helpers import (
    CONFIRM_REMOVE_SCHEMA,
    DIN_INSULATION_LEVEL_SELECTOR,
    FILTER_CHECK_MODE_SELECTOR,
    MAX_REQUEST_RATE_SELECTOR,
    ROOM_SORT_MODE_SELECTOR,
    async_confirm_profile_mismatch_step,
    async_normalize_serial_port,
    async_probe_units,
    build_rooms_from_profiles,
    device_names_by_slave,
    filter_real_units,
    match_existing_rooms,
    profile_mismatches,
    profiles_form,
    schedule_reload_if_unmanaged,
    selected_profiles_by_slave,
    stored_unit_probe,
    unit_detail,
    unit_details,
    update_new_unit_issue,
)
from .frontend.panel import async_sync_sidebar_dashboard
from .gateway_connection import gateway_connection_from_data
from .integration_settings import apply_integration_settings_patch
from .modbus_helpers import MeltemModbusError
from .models import RoomConfig, UnitProbeResult
from .units import (
    loaded_coordinator,
    parse_room_order,
    parse_room_sort_mode,
    resolve_unit_display_name,
    sort_rooms,
    unit_data,
    unit_rooms,
    unit_subentries,
    unit_subentry,
)
from .ventilation_concept import (
    CONF_DIN_INSULATION_LEVEL,
    CONF_LIVING_AREA_M2,
    CONF_OUTDOOR_TEMPERATURE_ENTITY,
    CONF_PLANNER_INTENSIVE,
    CONF_PLANNER_MOISTURE_PROTECTION,
    CONF_PLANNER_NOMINAL,
    CONF_PLANNER_REDUCED,
    CONF_ROOM_VOLUMES,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
    MAX_LIVING_AREA_M2,
    MAX_PLANNER_AIRFLOW_M3H,
    MAX_ROOM_VOLUME_M3,
    MIN_LIVING_AREA_M2,
    MIN_PLANNER_AIRFLOW_M3H,
    MIN_ROOM_VOLUME_M3,
    DinInsulationLevel,
    VentilationConceptConfig,
)

__all__ = [
    "MeltemVentilationOptionsFlow",
]

_LOGGER = logging.getLogger(__name__)

_SECTION_PLANNER_OVERRIDES = "planner_overrides"
_LIVING_AREA_SELECTOR = NumberSelector(
    NumberSelectorConfig(
        min=MIN_LIVING_AREA_M2,
        max=MAX_LIVING_AREA_M2,
        step=0.5,
        unit_of_measurement="m²",
        mode=NumberSelectorMode.BOX,
    )
)
_DIN_INSULATION_LEVEL_SELECTOR = DIN_INSULATION_LEVEL_SELECTOR
_PLANNER_AIRFLOW_SELECTOR = NumberSelector(
    NumberSelectorConfig(
        min=MIN_PLANNER_AIRFLOW_M3H,
        max=MAX_PLANNER_AIRFLOW_M3H,
        step=1,
        unit_of_measurement="m³/h",
        mode=NumberSelectorMode.BOX,
    )
)
_ROOM_VOLUME_SELECTOR = NumberSelector(
    NumberSelectorConfig(
        min=MIN_ROOM_VOLUME_M3,
        max=MAX_ROOM_VOLUME_M3,
        step=0.5,
        unit_of_measurement="m³",
        mode=NumberSelectorMode.BOX,
    )
)
_SURFACE_TEMPERATURE_SELECTOR = EntitySelector(
    EntitySelectorConfig(domain="sensor", device_class="temperature")
)
_FILTER_CHECK_DAYS_SELECTOR = NumberSelector(
    NumberSelectorConfig(
        min=MIN_FILTER_CHECK_DAYS,
        max=MAX_FILTER_CHECK_DAYS,
        step=1,
        unit_of_measurement="d",
        mode=NumberSelectorMode.BOX,
    )
)
_PLANNER_OPTION_KEYS: tuple[str, ...] = (
    CONF_PLANNER_MOISTURE_PROTECTION,
    CONF_PLANNER_REDUCED,
    CONF_PLANNER_NOMINAL,
    CONF_PLANNER_INTENSIVE,
)


def _optional_suggested(key: str, suggested_value: object | None) -> vol.Optional:
    """Return an optional schema key carrying ``suggested_value`` when set."""

    if suggested_value is None:
        return vol.Optional(key)
    return vol.Optional(key, description={"suggested_value": suggested_value})


def _room_physics_display_names(
    hass: HomeAssistant,
    entry_id: str,
    rooms_sorted: Sequence[tuple[int, Mapping[str, Any]]],
) -> dict[int, str]:
    """Return unique, area-aware display labels for each unit in ``room_physics``."""

    room_configs = [
        RoomConfig(
            key=str(room[CONF_UNIT_KEY]),
            name=str(room.get("name") or f"Unit {slave}"),
            profile=str(room.get(CONF_PROFILE) or ""),
            slave=slave,
        )
        for slave, room in rooms_sorted
    ]
    raw_names = {
        cfg.slave: resolve_unit_display_name(hass, entry_id, room_configs, cfg)
        for cfg in room_configs
    }
    counts = Counter(label.casefold() for label in raw_names.values())
    return {
        slave: f"{label} (#{slave})" if counts[label.casefold()] > 1 else label
        for slave, label in raw_names.items()
    }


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

    @property
    def _room_sort_mode(self) -> RoomSortMode:
        """Return the currently configured room sort mode."""

        return parse_room_sort_mode(self.config_entry.options.get(CONF_ROOM_SORT_MODE))

    def _options_payload(
        self,
        request_rate: float | None = None,
        *,
        show_sidebar_dashboard: bool | None = None,
        room_sort_mode: RoomSortMode | None = None,
    ) -> dict[str, object]:
        """Return the persisted options payload for finishing an options flow."""

        payload: dict[str, object] = {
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
        if room_sort_mode is not None:
            payload[CONF_ROOM_SORT_MODE] = room_sort_mode
        return payload

    @property
    def _existing_rooms(self) -> dict[int, dict[str, Any]]:
        return unit_rooms(self.config_entry)

    def _configured_rooms(self) -> list[RoomConfig]:
        """Return configured rooms derived from subentries for shared option validation."""

        return [
            RoomConfig(
                key=str(room[CONF_UNIT_KEY]),
                name=str(room.get("name") or f"Unit {slave}"),
                profile=str(room.get(CONF_PROFILE) or ""),
                slave=slave,
            )
            for slave, room in sorted(self._existing_rooms.items())
        ]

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
                "building_physics",
                "maintenance_settings",
                "rescan_units",
            ],
        )

    async def async_step_maintenance_settings(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Configure filter inspection reminders and heating-season hints."""

        cfg = FilterCheckConfig.from_options(self.config_entry.options)
        if user_input is not None:
            result = apply_integration_settings_patch(
                self.config_entry.options,
                {
                    CONF_FILTER_CHECK_MODE: str(user_input[CONF_FILTER_CHECK_MODE]),
                    CONF_FILTER_CHECK_DAYS: int(user_input[CONF_FILTER_CHECK_DAYS]),
                    CONF_FILTER_HEATING_SEASON_HINT: bool(
                        user_input[CONF_FILTER_HEATING_SEASON_HINT]
                    ),
                },
                rooms=self._configured_rooms(),
            )
            return self.async_create_entry(title="", data=result.options)

        return self.async_show_form(
            step_id="maintenance_settings",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_FILTER_CHECK_MODE,
                        default=cfg.mode,
                    ): FILTER_CHECK_MODE_SELECTOR,
                    vol.Required(
                        CONF_FILTER_CHECK_DAYS,
                        default=cfg.threshold_days,
                    ): _FILTER_CHECK_DAYS_SELECTOR,
                    vol.Required(
                        CONF_FILTER_HEATING_SEASON_HINT,
                        default=cfg.heating_season_hint,
                    ): BooleanSelector(),
                }
            ),
        )

    async def async_step_building_physics(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Choose between dwelling ventilation concept and per-room physics settings."""

        return self.async_show_menu(
            step_id="building_physics",
            menu_options=[
                "dwelling_concept",
                "room_physics",
            ],
        )

    async def async_step_dwelling_concept(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Configure dwelling-level DIN 1946-6 ventilation concept parameters."""

        concept = VentilationConceptConfig.from_options(self.config_entry.options)
        errors: dict[str, str] = {}
        suggested_living_area: float | None = concept.living_area_m2
        selected_insulation: DinInsulationLevel = concept.insulation_level
        suggested_planner: dict[str, float | None] = {
            CONF_PLANNER_MOISTURE_PROTECTION: concept.planner_moisture_protection_m3h,
            CONF_PLANNER_REDUCED: concept.planner_reduced_m3h,
            CONF_PLANNER_NOMINAL: concept.planner_nominal_m3h,
            CONF_PLANNER_INTENSIVE: concept.planner_intensive_m3h,
        }

        if user_input is not None:
            raw_area = user_input.get(CONF_LIVING_AREA_M2)
            suggested_living_area = float(raw_area) if raw_area is not None else None
            selected_insulation = (
                "low" if str(user_input[CONF_DIN_INSULATION_LEVEL]) == "low" else "high"
            )
            raw_planner = user_input.get(_SECTION_PLANNER_OVERRIDES)
            planner_input = raw_planner if isinstance(raw_planner, dict) else {}
            for key in _PLANNER_OPTION_KEYS:
                raw_level = planner_input.get(key)
                suggested_planner[key] = float(raw_level) if raw_level is not None else None

            try:
                result = apply_integration_settings_patch(
                    self.config_entry.options,
                    {
                        CONF_LIVING_AREA_M2: suggested_living_area,
                        CONF_DIN_INSULATION_LEVEL: selected_insulation,
                        **suggested_planner,
                    },
                    rooms=self._configured_rooms(),
                )
            except ServiceValidationError as err:
                errors["base"] = err.translation_key or "invalid_integration_settings"
            else:
                return self.async_create_entry(title="", data=result.options)

        planner_schema = vol.Schema(
            {
                _optional_suggested(key, suggested_planner[key]): _PLANNER_AIRFLOW_SELECTOR
                for key in _PLANNER_OPTION_KEYS
            }
        )
        planner_collapsed = not errors and not any(
            v is not None for v in suggested_planner.values()
        )
        return self.async_show_form(
            step_id="dwelling_concept",
            data_schema=vol.Schema(
                {
                    _optional_suggested(
                        CONF_LIVING_AREA_M2, suggested_living_area
                    ): _LIVING_AREA_SELECTOR,
                    vol.Required(
                        CONF_DIN_INSULATION_LEVEL,
                        default=selected_insulation,
                    ): _DIN_INSULATION_LEVEL_SELECTOR,
                    vol.Required(_SECTION_PLANNER_OVERRIDES): data_entry_flow.section(
                        planner_schema,
                        {"collapsed": planner_collapsed},
                    ),
                }
            ),
            errors=errors,
        )

    async def async_step_room_physics(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Configure per-room volumes and optional cold-surface temperature sensors."""

        existing_by_slave = {
            slave: room
            for slave, room in self._existing_rooms.items()
            if DEFAULT_SCAN_SLAVE_START <= slave <= DEFAULT_SCAN_SLAVE_END
        }
        if not existing_by_slave:
            return self.async_abort(reason="no_units_configured")
        room_configs = [
            RoomConfig(
                key=str(room[CONF_UNIT_KEY]),
                name=str(room.get("name") or f"Unit {slave}"),
                profile=str(room.get(CONF_PROFILE) or ""),
                slave=slave,
            )
            for slave, room in sorted(existing_by_slave.items())
        ]
        ordered_configs = sort_rooms(
            self.hass,
            self.config_entry.entry_id,
            room_configs,
            sort_mode=self.config_entry.options.get(CONF_ROOM_SORT_MODE),
            custom_order=parse_room_order(self.config_entry.options.get(CONF_ROOM_ORDER)),
        )
        rooms_sorted = [(cfg.slave, existing_by_slave[cfg.slave]) for cfg in ordered_configs]
        if user_input is not None:
            raw_outdoor = user_input.get(CONF_OUTDOOR_TEMPERATURE_ENTITY)
            outdoor_entity = (
                raw_outdoor.strip()
                if isinstance(raw_outdoor, str) and raw_outdoor.strip()
                else None
            )
            room_volumes: dict[str, float | None] = {}
            surface_entities: dict[str, str | None] = {}
            for slave, room in rooms_sorted:
                room_key = str(room[CONF_UNIT_KEY])
                raw_section = user_input.get(f"room_slave_{slave}")
                section_input = raw_section if isinstance(raw_section, dict) else {}
                raw_volume = section_input.get("room_volume")
                room_volumes[room_key] = float(raw_volume) if raw_volume is not None else None
                if room.get(CONF_PROFILE) in HUMIDITY_PROFILES:
                    raw_entity = section_input.get("surface_temperature_entity")
                    surface_entities[room_key] = (
                        raw_entity.strip()
                        if isinstance(raw_entity, str) and raw_entity.strip()
                        else None
                    )
            result = apply_integration_settings_patch(
                self.config_entry.options,
                {
                    CONF_OUTDOOR_TEMPERATURE_ENTITY: outdoor_entity,
                    CONF_ROOM_VOLUMES: room_volumes,
                    CONF_SURFACE_TEMPERATURE_ENTITIES: surface_entities,
                },
                rooms=ordered_configs,
            )
            return self.async_create_entry(title="", data=result.options)

        concept = VentilationConceptConfig.from_options(self.config_entry.options)
        display_names = _room_physics_display_names(
            self.hass,
            self.config_entry.entry_id,
            rooms_sorted,
        )
        schema_fields: dict[Any, Any] = {
            _optional_suggested(
                CONF_OUTDOOR_TEMPERATURE_ENTITY,
                concept.outdoor_temperature_entity,
            ): _SURFACE_TEMPERATURE_SELECTOR,
        }
        placeholders: dict[str, str] = {}
        for slave, room in rooms_sorted:
            room_key = str(room[CONF_UNIT_KEY])
            placeholders[f"slave_{slave}_name"] = display_names[slave]
            room_fields: dict[Any, Any] = {
                _optional_suggested("room_volume", concept.room_volume(room_key)): (
                    _ROOM_VOLUME_SELECTOR
                ),
            }
            if room.get(CONF_PROFILE) in HUMIDITY_PROFILES:
                room_fields[
                    _optional_suggested(
                        "surface_temperature_entity",
                        concept.surface_temperature_entity(room_key),
                    )
                ] = _SURFACE_TEMPERATURE_SELECTOR
            schema_fields[vol.Required(f"room_slave_{slave}")] = data_entry_flow.section(
                vol.Schema(room_fields),
                {"collapsed": False},
            )

        return self.async_show_form(
            step_id="room_physics",
            data_schema=vol.Schema(schema_fields),
            description_placeholders=placeholders,
        )

    async def async_step_dashboard_settings(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Configure the built-in Meltem Lovelace sidebar dashboard."""

        if user_input is not None:
            result = apply_integration_settings_patch(
                self.config_entry.options,
                {
                    CONF_SHOW_SIDEBAR_DASHBOARD: bool(user_input[CONF_SHOW_SIDEBAR_DASHBOARD]),
                    CONF_ROOM_SORT_MODE: parse_room_sort_mode(
                        user_input.get(CONF_ROOM_SORT_MODE, self._room_sort_mode)
                    ),
                },
                rooms=self._configured_rooms(),
            )
            if self._coordinator is None:
                self.hass.config_entries.async_update_entry(
                    self.config_entry, options=result.options
                )
                await async_sync_sidebar_dashboard(self.hass)
            return self.async_create_entry(title="", data=result.options)

        return self.async_show_form(
            step_id="dashboard_settings",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_SHOW_SIDEBAR_DASHBOARD,
                        default=self._show_sidebar_dashboard,
                    ): BooleanSelector(),
                    vol.Required(
                        CONF_ROOM_SORT_MODE,
                        default=self._room_sort_mode,
                    ): ROOM_SORT_MODE_SELECTOR,
                }
            ),
        )

    async def async_step_edit_request_rate(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change the maximum poll-job start rate."""

        if user_input is not None:
            request_rate = float(user_input[CONF_MAX_REQUESTS_PER_SECOND])
            result = apply_integration_settings_patch(
                self.config_entry.options,
                {CONF_MAX_REQUESTS_PER_SECOND: request_rate},
                rooms=self._configured_rooms(),
            )
            if (coordinator := self._coordinator) is not None:
                coordinator.update_request_rate(request_rate)
            else:
                # An entry that never finished setup has no scheduler to retune;
                # its setup reads the rate, so store it before scheduling a reload.
                self.hass.config_entries.async_update_entry(
                    self.config_entry, options=result.options
                )
                self.hass.config_entries.async_schedule_reload(self.config_entry.entry_id)
            return self.async_create_entry(title="", data=result.options)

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
                if not self._discovered_slaves:
                    return await self.async_step_confirm_remove()
                return await self.async_step_profiles()
            if error == "no_units_on_gateway":
                return self.async_abort(reason="no_units_on_gateway")
            errors["base"] = error

        return self.async_show_form(
            step_id="rescan_units",
            data_schema=vol.Schema({}),
            errors=errors,
        )

    async def _async_rescan(self) -> str | None:
        """Rescan and keep the units; return the form error or abort key on failure."""

        # Reuse the live client so a rescan does not race a second gateway connection.
        if (coordinator := self._coordinator) is None:
            return "cannot_connect"
        endpoint = gateway_connection_from_data(self.config_entry.data).unique_id
        try:
            slaves = await coordinator.async_discover_gateway_units()
        except MeltemModbusError:
            return "cannot_connect"

        probes = (
            await async_probe_units(slaves, coordinator.async_probe_slave_details) if slaves else {}
        )
        real_slaves, real_probes = filter_real_units(slaves, probes)
        update_new_unit_issue(coordinator, real_slaves, self._existing_rooms)
        _LOGGER.info("Rescanned Meltem gateway on %s and found slaves: %s", endpoint, real_slaves)
        if not real_slaves:
            if self._existing_rooms:
                self._discovered_slaves = []
                self._probe_results_by_slave = {}
                self._selected_profiles = {}
                self._profile_mismatches = ""
                return None
            _LOGGER.info(
                "No paired Meltem M-WRG units found on gateway at %s during rescan",
                endpoint,
            )
            return "no_units_on_gateway"

        self._probe_results_by_slave = real_probes
        self._discovered_slaves = real_slaves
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
