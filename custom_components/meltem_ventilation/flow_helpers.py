"""Shared steps of the Meltem flows: unit discovery, probing, and the profile form."""

from __future__ import annotations

import logging
from collections import Counter
from collections.abc import (
    AsyncGenerator,
    Awaitable,
    Callable,
    Iterable,
    Mapping,
    Sequence,
)
from collections.abc import (
    Set as AbstractSet,
)
from contextlib import AsyncExitStack, asynccontextmanager
from types import MappingProxyType
from typing import TYPE_CHECKING, Any, Final, Protocol

import probatio as vol
from homeassistant import data_entry_flow
from homeassistant.components.modbus import async_get_temporary_unit
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import selector
from homeassistant.helpers.field_visibility import ConditionOperator, FieldCondition
from modbus_connection import ModbusUnit

from .coercion import coerce_optional_int, opt_int_or_none, opt_str
from .const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MODBUS_TCP_PORT,
    CONF_NAME_IS_DEVICE_NAME,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONF_PROFILE,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    DEFAULT_GATEWAY_DEVICE_ID,
    DEFAULT_MODBUS_TCP_PORT,
    DEFAULT_NETWORK_PORT,
    DEFAULT_PORT,
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    DOMAIN,
    II_PROFILES,
    MAX_MAX_REQUESTS_PER_SECOND,
    MIN_MAX_REQUESTS_PER_SECOND,
    MODEL_PROFILE_LABELS,
    PRODUCT_ID_M_WRG,
    PRODUCT_ID_M_WRG_II,
    PRODUCT_METADATA,
    ROOM_SORT_MODES,
    S_PROFILES,
    product_metadata,
    profile_label,
)
from .filter_maintenance import FILTER_CHECK_MODES
from .gateway_connection import (
    GatewayConnection,
    ModbusTcpGatewayConnection,
    RtuTcpGatewayConnection,
    SerialGatewayConnection,
    gateway_connection_from_data,
)
from .gateway_pairing import DetectedUnitSeries
from .identifiers import room_identifier
from .modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    detect_slave_details,
    discover_gateway_nodes,
    discover_serial_ports,
    new_transport_policy,
    prepare_unit,
    read_gateway_node_count,
    resolve_preferred_port_path,
)
from .models import UnitProbeResult
from .units import device_area_name
from .ventilation_concept import DIN_INSULATION_LEVELS

if TYPE_CHECKING:
    from .coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "CONFIRM_REMOVE_SCHEMA",
    "CONFIRM_REMOVE_SELECTOR",
    "DIN_INSULATION_LEVEL_SELECTOR",
    "FILTER_CHECK_MODE_SELECTOR",
    "MAX_REQUEST_RATE_SELECTOR",
    "PAIRING_SERIES_SELECTOR",
    "PROFILE_MISMATCH_SCHEMA",
    "PROFILE_MISMATCH_SELECTOR",
    "PROFILE_SELECTOR",
    "ROOM_SORT_MODE_SELECTOR",
    "PortInUseError",
    "async_confirm_profile_mismatch_step",
    "async_discover_units",
    "async_normalize_serial_port",
    "async_probe_units",
    "async_resolve_port",
    "async_serial_port_options",
    "async_validate_port",
    "build_rooms_from_profiles",
    "connection_error",
    "connection_schema",
    "default_room_name",
    "detected_profile_default",
    "device_names_by_slave",
    "filter_real_units",
    "finish_reconfigure_update",
    "match_existing_rooms",
    "new_unit",
    "profile_defaults",
    "profile_field_key",
    "profile_mismatches",
    "profile_selector_for_series",
    "profiles_form",
    "schedule_reload_if_unmanaged",
    "selected_profiles_by_slave",
    "stored_unit_probe",
    "temporary_units",
    "unit_detail",
    "unit_detail_placeholders",
    "unit_details",
    "unit_detected_sensors",
    "update_new_unit_issue",
]

_LOGGER = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
#  Selectors, schemas, and profile metadata
# ---------------------------------------------------------------------------

# Probed sensor suffix to the preselected profile per detected model family.
_SUFFIX_DEFAULT_PROFILES: Final[Mapping[str, str]] = MappingProxyType(
    {
        "plain": "ii_plain",
        "f": "ii_f",
        "fc": "ii_fc",
        "fc_voc": "ii_fc_voc",
    }
)
_M_WRG_SUFFIX_DEFAULT_PROFILES: Final[Mapping[str, str]] = MappingProxyType(
    {
        "plain": "s_plain",
        "f": "s_f",
        "fc": "s_fc",
        "fc_voc": "s_fc",
    }
)
_DETECTED_SENSORS_BY_SUFFIX: Final[Mapping[str, str]] = MappingProxyType(
    {
        "plain": "–",
        "f": "rH",
        "fc": "rH, CO2",
        "fc_voc": "rH, CO2, VOC",
    }
)
_EXPECTED_PROFILE_PREFIXES: Final[Mapping[int, str]] = MappingProxyType(
    {
        PRODUCT_ID_M_WRG: "s_",
        PRODUCT_ID_M_WRG_II: "ii_",
    }
)
_CONNECTION_TYPES: Final[tuple[str, ...]] = (
    CONNECTION_SERIAL,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_MODBUS_TCP,
)
_CONNECTION_TYPE_SELECTOR: Final = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=list(_CONNECTION_TYPES),
        translation_key="connection_type",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)
_TCP_PORT_VALIDATOR: Final = vol.All(vol.Coerce(int), vol.Range(min=1, max=65535))

PROFILE_SELECTOR: Final = selector.SelectSelector(
    selector.SelectSelectorConfig(
        mode=selector.SelectSelectorMode.DROPDOWN,
        options=[
            selector.SelectOptionDict(value=key, label=label)
            for key, label in MODEL_PROFILE_LABELS.items()
        ],
    )
)

PROFILE_MISMATCH_SELECTOR: Final = selector.SelectSelector(
    selector.SelectSelectorConfig(
        mode=selector.SelectSelectorMode.DROPDOWN,
        translation_key="profile_mismatch_action",
        options=["correct", "confirm"],
    )
)
PROFILE_MISMATCH_SCHEMA: Final = vol.Schema(
    {vol.Required("action", default="correct"): PROFILE_MISMATCH_SELECTOR}
)

CONFIRM_REMOVE_SELECTOR: Final = selector.SelectSelector(
    selector.SelectSelectorConfig(
        mode=selector.SelectSelectorMode.DROPDOWN,
        translation_key="confirm_remove_action",
        options=["keep", "remove"],
    )
)
CONFIRM_REMOVE_SCHEMA: Final = vol.Schema(
    {vol.Required("action", default="keep"): CONFIRM_REMOVE_SELECTOR}
)

MAX_REQUEST_RATE_SELECTOR: Final = selector.NumberSelector(
    selector.NumberSelectorConfig(
        min=MIN_MAX_REQUESTS_PER_SECOND,
        max=MAX_MAX_REQUESTS_PER_SECOND,
        step=0.5,
        unit_of_measurement="1/s",
        mode=selector.NumberSelectorMode.BOX,
    )
)

DIN_INSULATION_LEVEL_SELECTOR: Final = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=list(DIN_INSULATION_LEVELS),
        translation_key="din_insulation_level",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)

FILTER_CHECK_MODE_SELECTOR: Final = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=list(FILTER_CHECK_MODES),
        translation_key="filter_check_mode",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)

ROOM_SORT_MODE_SELECTOR: Final = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=list(ROOM_SORT_MODES),
        translation_key="room_sort_mode",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)

PAIRING_SERIES_SELECTOR: Final = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=["auto", "m_wrg_ii", "m_wrg_s"],
        translation_key="pairing_series",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)


def profile_selector_for_series(series: DetectedUnitSeries | None) -> selector.SelectSelector:
    """Return a profile dropdown filtered to ``series`` when the unit family is known."""

    if series == "m_wrg_ii":
        allowed = II_PROFILES
    elif series == "m_wrg_s":
        allowed = S_PROFILES
    else:
        return PROFILE_SELECTOR
    return selector.SelectSelector(
        selector.SelectSelectorConfig(
            mode=selector.SelectSelectorMode.DROPDOWN,
            options=[
                selector.SelectOptionDict(value=key, label=label)
                for key, label in MODEL_PROFILE_LABELS.items()
                if key in allowed
            ],
        )
    )


def filter_real_units(
    slaves: Sequence[int],
    probes_by_slave: Mapping[int, UnitProbeResult],
) -> tuple[list[int], dict[int, UnitProbeResult]]:
    """Filter out unbound virtual ghost nodes (``40000..40001 == 0``) from discovered units."""

    real_slaves = [
        slave
        for slave in slaves
        if not ((probe := probes_by_slave.get(slave)) is not None and probe.is_ghost_node)
    ]
    real_probes = {
        slave: probes_by_slave[slave] for slave in real_slaves if slave in probes_by_slave
    }
    return real_slaves, real_probes


type _Probe = Callable[[int], Awaitable[UnitProbeResult]]


# ---------------------------------------------------------------------------
#  Connection form
# ---------------------------------------------------------------------------


def _str_default(values: Mapping[str, Any], key: str, fallback: str) -> str:
    """Return a submitted string form value, or ``fallback`` when absent or non-string."""

    value = values.get(key)
    return value if isinstance(value, str) else fallback


def _tcp_port_default(values: Mapping[str, Any], key: str, fallback: int) -> int:
    """Return a submitted TCP port in ``1..65535``, or ``fallback`` when absent or invalid."""

    port = coerce_optional_int(values.get(key))
    return port if port is not None and 1 <= port <= 65535 else fallback


def connection_schema(
    connection: GatewayConnection,
    values: Mapping[str, Any] | None = None,
    serial_ports: Iterable[str] | None = None,
) -> vol.Schema:
    """Build the form for either a local serial device or a network bridge."""

    if isinstance(connection, SerialGatewayConnection):
        serial_port = connection.port
        host = ""
    else:
        serial_port = DEFAULT_PORT
        host = connection.host
    values = values or {}
    submitted_type = values.get(CONF_CONNECTION_TYPE)
    default_connection_type = (
        submitted_type
        if isinstance(submitted_type, str) and submitted_type in _CONNECTION_TYPES
        else connection.connection_type
    )
    port_default = _str_default(values, CONF_PORT, serial_port)
    port_options: list[str] = []
    for candidate in (*(serial_ports or ()), serial_port, port_default):
        if candidate.strip() and candidate not in port_options:
            port_options.append(candidate)
    rtu_port = _tcp_port_default(
        values,
        CONF_NETWORK_PORT,
        connection.port
        if isinstance(connection, RtuTcpGatewayConnection)
        else DEFAULT_NETWORK_PORT,
    )
    modbus_tcp_port = _tcp_port_default(
        values,
        CONF_MODBUS_TCP_PORT,
        connection.port
        if isinstance(connection, ModbusTcpGatewayConnection)
        else DEFAULT_MODBUS_TCP_PORT,
    )
    network_visibility: FieldCondition = {
        "field": CONF_CONNECTION_TYPE,
        "operator": ConditionOperator.IN,
        "value": [CONNECTION_RTU_OVER_TCP, CONNECTION_MODBUS_TCP],
    }
    return vol.Schema(
        {
            vol.Required(
                CONF_CONNECTION_TYPE, default=default_connection_type
            ): _CONNECTION_TYPE_SELECTOR,
            data_entry_flow.Required(
                CONF_PORT,
                default=port_default,
                visible={"field": CONF_CONNECTION_TYPE, "value": CONNECTION_SERIAL},
            ): selector.SelectSelector(
                selector.SelectSelectorConfig(
                    options=port_options,
                    custom_value=True,
                    mode=selector.SelectSelectorMode.DROPDOWN,
                )
            ),
            data_entry_flow.Required(
                CONF_HOST,
                default=_str_default(values, CONF_HOST, host),
                visible=network_visibility,
            ): str,
            data_entry_flow.Required(
                CONF_NETWORK_PORT,
                default=rtu_port,
                visible={
                    "field": CONF_CONNECTION_TYPE,
                    "value": CONNECTION_RTU_OVER_TCP,
                },
            ): _TCP_PORT_VALIDATOR,
            data_entry_flow.Required(
                CONF_MODBUS_TCP_PORT,
                default=modbus_tcp_port,
                visible={
                    "field": CONF_CONNECTION_TYPE,
                    "value": CONNECTION_MODBUS_TCP,
                },
            ): _TCP_PORT_VALIDATOR,
        }
    )


# ---------------------------------------------------------------------------
#  Profile forms, formatting, and mismatch handling
# ---------------------------------------------------------------------------


def profile_field_key(slave: int) -> str:
    """Build the stable schema key for one detected unit.

    The key is derived from the Modbus address so it survives rescans and can
    be translated in ``strings.json``.
    """

    return f"slave_{slave}"


def selected_profiles_by_slave(
    slaves: Iterable[int], user_input: Mapping[str, Any]
) -> dict[int, str]:
    """Extract ``{slave: profile}`` from a submitted multi-unit profiles form."""

    return {slave: str(user_input[profile_field_key(slave)]) for slave in slaves}


def detected_profile_default(probe: UnitProbeResult | None) -> str:
    """Return the default profile selection for a probed unit."""

    if probe is None:
        return "ii_plain"
    if probe.product_id == PRODUCT_ID_M_WRG:
        return _M_WRG_SUFFIX_DEFAULT_PROFILES.get(probe.profile, "s_plain")
    return _SUFFIX_DEFAULT_PROFILES.get(probe.profile, "ii_plain")


def _valid_profile(value: object) -> str | None:
    """Return ``value`` if it is a supported model profile key, else ``None``."""

    return value if isinstance(value, str) and value in MODEL_PROFILE_LABELS else None


def profile_defaults(
    slaves: Sequence[int],
    probes_by_slave: Mapping[int, UnitProbeResult] | None = None,
    *,
    existing_rooms_by_slave: Mapping[int, Mapping[str, Any]] | None = None,
    selected_profiles: Mapping[str, Any] | None = None,
) -> dict[int, str]:
    """Return the default profile per unit: current submission, stored, then probed."""

    probes = probes_by_slave or {}
    existing = existing_rooms_by_slave or {}
    selected = selected_profiles or {}
    return {
        slave: (
            _valid_profile(selected.get(profile_field_key(slave)))
            or _valid_profile(existing.get(slave, {}).get(CONF_PROFILE))
            or detected_profile_default(probes.get(slave))
        )
        for slave in slaves
    }


def profiles_form(
    slaves: Sequence[int],
    probes_by_slave: Mapping[int, UnitProbeResult],
    *,
    existing_rooms_by_slave: Mapping[int, Mapping[str, Any]] | None = None,
    selected_profiles: Mapping[str, Any] | None = None,
    names_by_slave: Mapping[int, str] | None = None,
) -> tuple[vol.Schema, dict[str, str]]:
    """Build the schema and description placeholders for one profile step."""

    defaults_by_slave = profile_defaults(
        slaves,
        probes_by_slave,
        existing_rooms_by_slave=existing_rooms_by_slave,
        selected_profiles=selected_profiles,
    )
    data_schema = vol.Schema(
        {
            vol.Required(profile_field_key(slave), default=defaults_by_slave[slave]): (
                PROFILE_SELECTOR
            )
            for slave in slaves
        }
    )
    placeholders = {
        "device_count": str(len(slaves)),
        **unit_detail_placeholders(slaves, probes_by_slave, names_by_slave),
    }
    return data_schema, placeholders


def unit_detail(probe: UnitProbeResult | None, name: str | None = None) -> str:
    """Return a compact identity suffix for a translated unit label."""

    clean_name = opt_str(name)
    details: list[str] = [clean_name] if clean_name is not None else []
    if probe is not None:
        if product := product_metadata(probe.product_id):
            details.append(product.series)
        if (setup_code := opt_str(probe.app_setup_code)) is not None:
            if details:
                details[-1] = f"{details[-1]} ({setup_code})"
            else:
                details.append(setup_code)
    return f": {' · '.join(details)}" if details else ""


def unit_details(
    slaves: Iterable[int],
    probes_by_slave: Mapping[int, UnitProbeResult],
    names_by_slave: Mapping[int, str] | None = None,
) -> str:
    """Build the markdown list that identifies each unit in the step description."""

    names_by_slave = names_by_slave or {}
    lines: list[str] = []
    for slave in slaves:
        suffix = unit_detail(probes_by_slave.get(slave), names_by_slave.get(slave))
        lines.append(f"- **{slave}**{suffix}")
    return "\n".join(lines)


def unit_detected_sensors(probe: UnitProbeResult | None) -> str:
    """Return a language-neutral summary of sensors detected during probing."""

    if probe is None or probe.preview is None:
        return "?"
    return _DETECTED_SENSORS_BY_SUFFIX.get(probe.profile, "–")


def unit_detail_placeholders(
    slaves: Iterable[int],
    probes_by_slave: Mapping[int, UnitProbeResult],
    names_by_slave: Mapping[int, str] | None = None,
) -> dict[str, str]:
    """Supply each translated profile field with its unit's identity and probe summary."""

    names = names_by_slave or {}
    placeholders: dict[str, str] = {}
    for slave in slaves:
        probe = probes_by_slave.get(slave)
        field = profile_field_key(slave)
        placeholders[f"{field}_details"] = unit_detail(probe, names.get(slave))
        placeholders[f"{field}_sensors"] = unit_detected_sensors(probe)
    return placeholders


def stored_unit_probe(room: Mapping[str, Any]) -> UnitProbeResult:
    """Use a stored unit's identity in a flow without another gateway read."""

    return UnitProbeResult(
        profile="",
        preview=None,
        product_id=opt_int_or_none(room.get("product_id")),
        app_setup_code=opt_str(room.get("app_setup_code")),
    )


@callback
def device_names_by_slave(
    hass: HomeAssistant, config_entry_id: str, rooms: Iterable[Mapping[str, Any]]
) -> dict[int, str]:
    """Map unit addresses to user-visible device/area names from Home Assistant registries.

    Naming belongs to the device and area registries, so auto-generated model
    names are omitted unless an area or custom user name is set.
    """

    registry = dr.async_get(hass)
    entries: list[tuple[int, str | None, str | None, str | None]] = []
    for room in rooms:
        device = registry.async_get_device_by_identifier(
            room_identifier(str(room[CONF_UNIT_KEY])), config_entry_id
        )
        if device is None:
            continue
        user_name = opt_str(device.name_by_user)
        area_name = device_area_name(hass, device)
        if user_name is not None or area_name is not None:
            entries.append((int(room[CONF_SLAVE]), user_name, area_name, device.area_id))

    user_name_counts = Counter(
        user_name.casefold() for _, user_name, _, _ in entries if user_name is not None
    )
    area_id_counts = Counter(area_id for _, _, _, area_id in entries if area_id is not None)

    names: dict[int, str] = {}
    for slave, user_name, area_name, area_id in entries:
        if user_name is None:
            assert area_name is not None
            names[slave] = area_name
        elif area_name is None or area_name.casefold() in user_name.casefold():
            names[slave] = user_name
        elif (
            user_name_counts[user_name.casefold()] > 1
            and area_id is not None
            and area_id_counts[area_id] == 1
        ):
            names[slave] = area_name
        else:
            names[slave] = f"{area_name} · {user_name}"
    return names


def profile_mismatches(
    profiles_by_slave: Mapping[int, str], probes_by_slave: Mapping[int, UnitProbeResult]
) -> str:
    """List selections that contradict a known product family's catalog entry."""

    lines: list[str] = []
    for slave, profile in profiles_by_slave.items():
        probe = probes_by_slave.get(slave)
        if (
            probe is None
            or probe.product_id is None
            or (expected_prefix := _EXPECTED_PROFILE_PREFIXES.get(probe.product_id)) is None
            or profile.startswith(expected_prefix)
        ):
            continue
        product = PRODUCT_METADATA[probe.product_id]
        label = MODEL_PROFILE_LABELS.get(profile, profile)
        lines.append(f"- **{slave}**: {product.series} → {label}")
    return "\n".join(lines)


class _FormFlow[TResult](Protocol):
    """Protocol shared by flows that can render a confirmation form."""

    def async_show_form(
        self,
        *,
        step_id: str | None = None,
        data_schema: vol.Schema | None = None,
        description_placeholders: Mapping[str, str] | None = None,
    ) -> TResult: ...


async def async_confirm_profile_mismatch_step[TResult](
    flow: _FormFlow[TResult],
    user_input: Mapping[str, Any] | None,
    *,
    mismatches: str,
    on_correct: Callable[[], Awaitable[TResult] | TResult],
    on_confirm: Callable[[], Awaitable[TResult] | TResult],
) -> TResult:
    """Handle the shared confirm_profile_mismatch step across all Meltem flows."""

    if user_input is not None:
        outcome = on_correct() if user_input["action"] == "correct" else on_confirm()
        if isinstance(outcome, Awaitable):
            return await outcome
        return outcome
    return flow.async_show_form(
        step_id="confirm_profile_mismatch",
        data_schema=PROFILE_MISMATCH_SCHEMA,
        description_placeholders={"mismatches": mismatches},
    )


def schedule_reload_if_unmanaged(hass: HomeAssistant, entry: ConfigEntry[Any]) -> None:
    """Schedule a reload only when the entry has no update listener that already reloads it."""

    if not entry.update_listeners:
        hass.config_entries.async_schedule_reload(entry.entry_id)


class _ReconfigureFlow[TResult](Protocol):
    """Protocol shared by ConfigFlow and ConfigSubentryFlow reconfigure updates."""

    def async_update_and_abort(self, *args: Any, **kwargs: Any) -> TResult: ...
    def async_update_reload_and_abort(self, *args: Any, **kwargs: Any) -> TResult: ...


def finish_reconfigure_update[TResult](
    flow: _ReconfigureFlow[TResult],
    entry: ConfigEntry[Any],
    *args: Any,
    reason: str = "reconfigure_successful",
    **kwargs: Any,
) -> TResult:
    """Update a config entry or subentry without triggering a duplicate reload."""

    if entry.update_listeners:
        return flow.async_update_and_abort(entry, *args, reason=reason, **kwargs)
    return flow.async_update_reload_and_abort(
        entry,
        *args,
        reason=reason,
        reload_even_if_entry_is_unchanged=False,
        **kwargs,
    )


# ---------------------------------------------------------------------------
#  Unit matching and room configuration builders
# ---------------------------------------------------------------------------


def default_room_name(
    profile: str, app_setup_code: str | None, used_names: AbstractSet[str]
) -> str:
    """Return a distinct initial device name based on the selected model family."""

    # Never embed app_setup_code (Rxxxxxx) in user-visible default names: setup codes are
    # pairing credentials and must not propagate into entity IDs or non-admin WS payloads.
    del app_setup_code
    family = profile_label(profile).split(" (", 1)[0]
    base = f"Meltem {family}"
    name = base
    number = 2
    while name in used_names:
        name = f"{base} ({number})"
        number += 1
    return name


def match_existing_rooms(
    slaves: Iterable[int],
    probe_results_by_slave: Mapping[int, UnitProbeResult] | None = None,
    existing_rooms_by_slave: Mapping[int, Mapping[str, Any]] | None = None,
) -> dict[int, dict[str, Any]]:
    """Match discovered unit addresses to existing rooms by setup code, then address."""

    slave_list = list(dict.fromkeys(slaves))
    probe_results = probe_results_by_slave or {}
    existing = existing_rooms_by_slave or {}

    stored_by_slave = {
        old_slave: code
        for old_slave, room in existing.items()
        if (code := opt_str(room.get("app_setup_code"))) is not None
    }
    stored_codes = Counter(stored_by_slave.values())
    by_code = {
        code: (old_slave, existing[old_slave])
        for old_slave, code in stored_by_slave.items()
        if stored_codes[code] == 1
    }

    probed_by_slave = {
        slave: code
        for slave in slave_list
        if (result := probe_results.get(slave)) is not None
        and (code := opt_str(result.app_setup_code)) is not None
    }
    probed_codes = Counter(probed_by_slave.values())

    matched: dict[int, dict[str, Any]] = {}
    claimed: set[int] = set()
    for slave in slave_list:
        code = probed_by_slave.get(slave)
        if code is not None and probed_codes[code] == 1 and code in by_code:
            old_slave, room = by_code[code]
            matched[slave] = {**room, CONF_SLAVE: slave}
            claimed.add(old_slave)
    for slave in slave_list:
        if slave not in matched and slave not in claimed:
            if (same_slave := existing.get(slave)) is not None:
                matched[slave] = {**same_slave, CONF_SLAVE: slave}
    return matched


def _unique_room_key(preferred_key: str, taken_keys: AbstractSet[str]) -> str:
    """Return ``preferred_key`` or a numbered suffix not in ``taken_keys``."""

    room_key = preferred_key
    suffix = 2
    while room_key in taken_keys:
        room_key = f"{preferred_key}_{suffix}"
        suffix += 1
    return room_key


def _build_room_dict(
    *,
    room_key: str,
    name: str,
    slave: int,
    profile: str,
    preview: str | None,
    product_id: int | None,
    app_setup_code: str | None,
    name_is_device_name: bool,
) -> dict[str, Any]:
    """Build a room config dictionary, omitting unset optional identity fields."""

    room: dict[str, Any] = {
        CONF_UNIT_KEY: room_key,
        # Only the initial device name; renaming happens in the device registry.
        "name": name,
        CONF_SLAVE: slave,
        CONF_PROFILE: profile,
        "preview": preview,
    }
    if name_is_device_name:
        room[CONF_NAME_IS_DEVICE_NAME] = True
    if product_id is not None:
        room["product_id"] = product_id
    if app_setup_code is not None:
        room["app_setup_code"] = app_setup_code
    return room


def _retained_app_setup_code(
    existing_room: Mapping[str, Any], probed_codes: AbstractSet[str]
) -> str | None:
    """Return the stored code of a unit that was not probed, unless another unit now has it."""

    code = opt_str(existing_room.get("app_setup_code"))
    if code is None or code in probed_codes:
        return None
    return code


def _build_room_for_slave(
    slave: int,
    selected_profile: str,
    probe_result: UnitProbeResult | None,
    existing_room: Mapping[str, Any],
    *,
    probed_codes: AbstractSet[str],
    used_room_keys: set[str],
    reserved_room_keys: AbstractSet[str],
    used_names: set[str],
) -> dict[str, Any]:
    """Build one room config dict during setup or rescan and update tracking sets."""

    existing_key = opt_str(existing_room.get(CONF_UNIT_KEY))
    taken = used_room_keys if existing_key is not None else used_room_keys | reserved_room_keys
    room_key = _unique_room_key(existing_key or f"slave_{slave}", taken)
    used_room_keys.add(room_key)

    probe_product_id = probe_result.product_id if probe_result is not None else None
    product_id = (
        probe_product_id
        if probe_product_id is not None
        else opt_int_or_none(existing_room.get("product_id"))
    )
    probe_code = opt_str(probe_result.app_setup_code) if probe_result is not None else None
    app_setup_code = (
        probe_code
        if probe_code is not None
        else _retained_app_setup_code(existing_room, probed_codes)
    )
    probe_preview = opt_str(probe_result.preview) if probe_result is not None else None
    preview = probe_preview if probe_preview is not None else opt_str(existing_room.get("preview"))
    existing_name = opt_str(existing_room.get("name"))
    name = existing_name or default_room_name(selected_profile, app_setup_code, used_names)
    used_names.add(name)
    return _build_room_dict(
        room_key=room_key,
        name=name,
        slave=slave,
        profile=selected_profile,
        preview=preview,
        product_id=product_id,
        app_setup_code=app_setup_code,
        name_is_device_name=(
            existing_name is None or existing_room.get(CONF_NAME_IS_DEVICE_NAME) is True
        ),
    )


def build_rooms_from_profiles(
    slaves: Sequence[int],
    selected_profiles: Mapping[str, Any],
    probe_results_by_slave: Mapping[int, UnitProbeResult] | None = None,
    existing_rooms_by_slave: Mapping[int, Mapping[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Build room config entries from selected per-device profiles.

    The entities of a room follow from its profile on load, so they are not stored.
    """

    slave_list = list(dict.fromkeys(slaves))
    probe_results = probe_results_by_slave or {}
    matched_rooms = match_existing_rooms(slave_list, probe_results, existing_rooms_by_slave)
    # A code a fresh probe reports belongs to that unit, so a code still stored
    # for another address is stale, for example after units changed addresses.
    probed_codes = {
        code
        for slave in slave_list
        if (result := probe_results.get(slave)) is not None
        and (code := opt_str(result.app_setup_code)) is not None
    }
    used_room_keys: set[str] = set()
    # A unit matched to an existing room keeps that room's key, wherever its
    # address now sorts; a new unit must not take any existing room's key,
    # including unmatched subentries awaiting removal confirmation.
    reserved_room_keys = {
        key
        for room in (existing_rooms_by_slave or {}).values()
        if (key := opt_str(room.get(CONF_UNIT_KEY))) is not None
    }
    # Kept units keep their names, so a new unit must not reuse one.
    used_names = {
        name
        for slave in slave_list
        if (name := opt_str(matched_rooms.get(slave, {}).get("name"))) is not None
    }
    return [
        _build_room_for_slave(
            slave,
            str(selected_profiles[profile_field_key(slave)]),
            probe_results.get(slave),
            matched_rooms.get(slave, {}),
            probed_codes=probed_codes,
            used_room_keys=used_room_keys,
            reserved_room_keys=reserved_room_keys,
            used_names=used_names,
        )
        for slave in slave_list
    ]


def new_unit(
    slave: int,
    profile: str,
    probe_result: UnitProbeResult | None,
    existing_rooms: Iterable[Mapping[str, Any]],
) -> dict[str, Any]:
    """Build a unit added to an existing gateway, with a key and name no unit uses yet."""

    existing = list(existing_rooms)
    taken_keys = {key for room in existing if (key := opt_str(room.get(CONF_UNIT_KEY))) is not None}
    used_names = {name for room in existing if (name := opt_str(room.get("name"))) is not None}
    room_key = _unique_room_key(f"slave_{slave}", taken_keys)
    app_setup_code = opt_str(probe_result.app_setup_code) if probe_result is not None else None
    name = default_room_name(profile, app_setup_code, used_names)
    return _build_room_dict(
        room_key=room_key,
        name=name,
        slave=slave,
        profile=profile,
        preview=opt_str(probe_result.preview) if probe_result is not None else None,
        product_id=probe_result.product_id if probe_result is not None else None,
        app_setup_code=app_setup_code,
        name_is_device_name=True,
    )


# ---------------------------------------------------------------------------
#  Gateway temporary links, discovery, probing, and serial port helpers
# ---------------------------------------------------------------------------


class PortInUseError(MeltemConnectionError):
    """Another integration holds the gateway connection with different link settings."""


@asynccontextmanager
async def temporary_units(
    hass: HomeAssistant, connection: GatewayConnection
) -> AsyncGenerator[Callable[[int], Awaitable[ModbusUnit]]]:
    """Hold units on the gateway link for one flow step.

    The link closes again on exit unless a loaded entry also holds it.
    """

    params = connection.modbus_params()
    policy = new_transport_policy(timeout=connection.timeout)
    units: dict[int, ModbusUnit] = {}
    async with AsyncExitStack() as stack:
        stack.callback(policy.shutdown)

        async def unit_for(slave: int) -> ModbusUnit:
            if (cached := units.get(slave)) is not None:
                return cached
            try:
                unit = await stack.enter_async_context(
                    async_get_temporary_unit(hass, params, slave)
                )
            except HomeAssistantError as err:
                raise PortInUseError(str(err)) from err
            prepared = prepare_unit(unit, slave, policy, timeout=connection.timeout)
            units[slave] = prepared
            return prepared

        yield unit_for


def connection_error(err: Exception, action: str, port: str) -> str:
    """Return the form error for a failed gateway access."""

    if isinstance(err, PortInUseError):
        return "port_in_use"
    if isinstance(err, MeltemModbusError):
        return "cannot_connect"
    _LOGGER.error("Unexpected error while %s %s", action, port, exc_info=err)
    return "unknown"


async def async_probe_units(slaves: Iterable[int], probe: _Probe) -> dict[int, UnitProbeResult]:
    """Probe every unit and return its structured details by address.

    A failed probe leaves the unit plain and without preview.
    """

    results: dict[int, UnitProbeResult] = {}
    for slave in slaves:
        try:
            result = await probe(slave)
        except PortInUseError:
            raise
        except MeltemModbusError as err:
            _LOGGER.warning("Probe failed for Meltem unit at slave %s: %s", slave, err)
            result = UnitProbeResult(profile="plain", preview=None)
        results[slave] = result
    return results


async def async_discover_units(
    hass: HomeAssistant, connection: GatewayConnection
) -> tuple[list[int], dict[int, UnitProbeResult]]:
    """Read the unit list from the gateway and probe every unit on one link.

    Returns the unit addresses and structured probe details.
    """

    endpoint = connection.unique_id
    async with temporary_units(hass, connection) as unit_for:
        _LOGGER.info("Starting Meltem gateway-backed unit discovery on %s", endpoint)
        slaves = await discover_gateway_nodes(
            await unit_for(DEFAULT_GATEWAY_DEVICE_ID),
            endpoint,
            start=DEFAULT_SCAN_SLAVE_START,
            end=DEFAULT_SCAN_SLAVE_END,
            strict=True,
        )

        async def probe(slave: int) -> UnitProbeResult:
            return await detect_slave_details(await unit_for(slave))

        probe_results = await async_probe_units(slaves, probe)
    return slaves, probe_results


async def async_validate_port(hass: HomeAssistant, connection: GatewayConnection) -> None:
    """Check that a gateway answers on the given connection."""

    async with temporary_units(hass, connection) as unit_for:
        await read_gateway_node_count(await unit_for(DEFAULT_GATEWAY_DEVICE_ID))


async def async_resolve_port(hass: HomeAssistant, port: str) -> str:
    """Resolve the stable serial path off the event loop.

    Resolution walks ``/dev/serial/by-id``, which is blocking filesystem I/O.
    """

    return await hass.async_add_executor_job(resolve_preferred_port_path, port)


async def async_normalize_serial_port(hass: HomeAssistant, entry: ConfigEntry[Any]) -> str | None:
    """Store and return the stable ``/dev/serial/by-id`` path of a serial gateway entry.

    Returns ``None`` for network gateways. A by-id link can appear after setup,
    so this is a runtime fix-up, not a migration.
    """

    connection = gateway_connection_from_data(entry.data)
    if not isinstance(connection, SerialGatewayConnection):
        return None
    port = await async_resolve_port(hass, connection.port)
    existing_for_port = hass.config_entries.async_entry_for_domain_unique_id(DOMAIN, port)
    unique_id_taken = existing_for_port is not None and existing_for_port.entry_id != entry.entry_id
    target_unique_id = entry.unique_id if unique_id_taken else port
    if port != entry.data.get(CONF_PORT) or entry.unique_id != target_unique_id:
        hass.config_entries.async_update_entry(
            entry,
            data={**entry.data, CONF_PORT: port},
            unique_id=target_unique_id,
        )
    return port


async def async_serial_port_options(hass: HomeAssistant) -> list[str]:
    """Discover local serial device paths off the event loop."""

    return await hass.async_add_executor_job(discover_serial_ports)


def update_new_unit_issue(
    coordinator: MeltemDataUpdateCoordinator,
    reported: Sequence[int],
    configured: Mapping[int, dict[str, Any]],
) -> tuple[int, ...]:
    """Update the coordinator's new-unit repair issue while tolerating test doubles."""

    update_fn = getattr(coordinator, "update_new_unit_issue", None)
    if callable(update_fn):
        result = update_fn(reported, configured)
        if isinstance(result, tuple):
            return result
    return coordinator.new_unit_issue.update(reported, configured)
