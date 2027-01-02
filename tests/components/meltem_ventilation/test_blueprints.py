"""Schema, documentation parity, and runtime tests for Meltem automation blueprints."""

from __future__ import annotations

import asyncio
import shutil
from datetime import timedelta
from pathlib import Path
from typing import Any, Final
from urllib.parse import quote

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.components import automation
from homeassistant.components.automation.config import AUTOMATION_BLUEPRINT_SCHEMA
from homeassistant.components.binary_sensor.const import (
    DOMAIN as BINARY_SENSOR_DOMAIN,
)
from homeassistant.components.binary_sensor.const import (
    BinarySensorDeviceClass,
)
from homeassistant.components.blueprint import models as blueprint_models
from homeassistant.components.persistent_notification import (
    DOMAIN as PERSISTENT_NOTIFICATION_DOMAIN,
)
from homeassistant.const import STATE_OFF, STATE_ON, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from homeassistant.util import yaml as yaml_util
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.meltem_ventilation.const import (
    CONF_UNIT_KEY,
    DOMAIN,
)
from custom_components.meltem_ventilation.identifiers import (
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.units import unit_subentry_data
from tests._paths import REPO_ROOT

_BLUEPRINT_DIR: Final = REPO_ROOT / "blueprints" / "automation" / DOMAIN
_GITHUB_BLOB_PREFIX: Final = (
    "https://github.com/manndreas/meltem-ha/blob/main/blueprints/automation/meltem_ventilation/"
)
_MY_HA_IMPORT_PREFIX: Final = (
    "https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url="
)
_EXPECTED_BLUEPRINTS: Final[tuple[str, ...]] = (
    "away_mode.yaml",
    "bathroom_humidity_boost.yaml",
    "maintenance_and_fault_notifications.yaml",
    "window_open_pause.yaml",
)


def _blueprint_paths() -> list[Path]:
    return sorted(_BLUEPRINT_DIR.glob("*.yaml"))


def _install_blueprints(hass: HomeAssistant, tmp_path: Path) -> None:
    """Copy repository blueprints into an isolated per-test HA config directory."""
    hass.config.config_dir = str(tmp_path)
    dest_dir = Path(hass.config.path("blueprints", "automation", DOMAIN))
    dest_dir.mkdir(parents=True, exist_ok=True)
    for src in _blueprint_paths():
        shutil.copyfile(src, dest_dir / src.name)


def _record_service(hass: HomeAssistant, domain: str, service: str) -> list[ServiceCall]:
    calls: list[ServiceCall] = []

    async def _handler(call: ServiceCall) -> None:
        calls.append(call)

    hass.services.async_register(domain, service, _handler)
    return calls


async def _flush_loop(steps: int = 8) -> None:
    """Yield to the event loop while an automation is parked in wait_for_trigger."""
    for _ in range(steps):
        await asyncio.sleep(0)


async def _setup_blueprint_automation(
    hass: HomeAssistant,
    tmp_path: Path,
    filename: str,
    inputs: dict[str, Any],
    *,
    alias: str = "Test Meltem Blueprint",
) -> None:
    _install_blueprints(hass, tmp_path)
    assert await async_setup_component(
        hass,
        automation.DOMAIN,
        {
            automation.DOMAIN: [
                {
                    "alias": alias,
                    "use_blueprint": {
                        "path": f"{DOMAIN}/{filename}",
                        "input": inputs,
                    },
                }
            ]
        },
    )
    await hass.async_block_till_done()


def test_all_blueprints_pass_ha_schema_and_metadata_rules() -> None:
    """Verify every shipped blueprint passes Home Assistant's real Blueprint schema."""
    paths = _blueprint_paths()
    assert tuple(path.name for path in paths) == _EXPECTED_BLUEPRINTS

    for path in paths:
        raw = yaml_util.load_yaml(str(path))
        assert isinstance(raw, dict), f"{path.name} did not load as a YAML mapping"
        blueprint = blueprint_models.Blueprint(
            raw,
            path=f"{DOMAIN}/{path.name}",
            expected_domain=automation.DOMAIN,
            schema=AUTOMATION_BLUEPRINT_SCHEMA,
        )
        assert blueprint.validate() is None, f"{path.name} failed HA version validation"
        metadata = blueprint.metadata
        assert metadata["domain"] == automation.DOMAIN
        assert metadata["author"] == "Meltem Modbus"
        assert metadata["homeassistant"]["min_version"] == "2026.12.3"
        assert metadata["source_url"] == f"{_GITHUB_BLOB_PREFIX}{path.name}"
        assert metadata["name"].startswith("Meltem: ")
        assert metadata.get("description", "").strip()

        assert blueprint.inputs, f"{path.name} must define at least one input"
        for input_key, input_spec in blueprint.inputs.items():
            assert isinstance(input_spec, dict), f"{path.name}:{input_key} missing mapping"
            assert input_spec.get("name", "").strip(), f"{path.name}:{input_key} missing name"
            assert input_spec.get("description", "").strip(), (
                f"{path.name}:{input_key} missing description"
            )


def test_all_blueprints_are_linked_in_readme_and_automation_docs() -> None:
    """Keep README and docs/AUTOMATION_EXAMPLES.md import links aligned with shipped blueprints."""
    readme_text = (REPO_ROOT / "README.md").read_text(encoding="utf-8")
    examples_text = (REPO_ROOT / "docs" / "AUTOMATION_EXAMPLES.md").read_text(encoding="utf-8")

    for filename in _EXPECTED_BLUEPRINTS:
        blob_url = f"{_GITHUB_BLOB_PREFIX}{filename}"
        import_url = f"{_MY_HA_IMPORT_PREFIX}{quote(blob_url, safe='')}"
        rel_path = f"blueprints/automation/{DOMAIN}/{filename}"
        assert import_url in readme_text, f"Missing My HA import link for {filename} in README.md"
        assert import_url in examples_text, (
            f"Missing My HA import link for {filename} in docs/AUTOMATION_EXAMPLES.md"
        )
        assert rel_path in examples_text, (
            f"Missing local link for {filename} in docs/AUTOMATION_EXAMPLES.md"
        )


async def test_bathroom_humidity_boost_airflow_cycle_and_timeout(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """Humidity boost writes boost airflow on spike and restores after drop or timeout."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")
    hass.states.async_set("sensor.bathroom_humidity", "50")

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "bathroom_humidity_boost.yaml",
        {
            "humidity_sensor": "sensor.bathroom_humidity",
            "target_units": {"entity_id": "fan.meltem_bathroom_supply_air"},
            "humidity_high_threshold": 65,
            "humidity_low_threshold": 55,
            "above_duration": {"seconds": 30},
            "below_duration": {"seconds": 60},
            "max_boost_duration": {"minutes": 10},
            "boost_airflow": 80,
            "restore_airflow": 25,
        },
    )

    # Humidity spikes above 65%: must wait above_duration before boosting.
    hass.states.async_set("sensor.bathroom_humidity", "72")
    await hass.async_block_till_done()
    assert airflow_calls == []

    freezer.tick(timedelta(seconds=31))
    async_fire_time_changed(hass)
    await _flush_loop()
    assert len(airflow_calls) == 1
    assert airflow_calls[0].data == {
        "entity_id": ["fan.meltem_bathroom_supply_air"],
        "supply_airflow": 80,
        "extract_airflow": 80,
    }

    # Fluctuations above reset threshold do not trigger duplicate Modbus writes.
    hass.states.async_set("sensor.bathroom_humidity", "78")
    await _flush_loop()
    assert len(airflow_calls) == 1

    # Dropping below reset threshold restores airflow after below_duration.
    hass.states.async_set("sensor.bathroom_humidity", "52")
    await _flush_loop()
    assert len(airflow_calls) == 1

    freezer.tick(timedelta(seconds=61))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 2
    assert airflow_calls[1].data == {
        "entity_id": ["fan.meltem_bathroom_supply_air"],
        "supply_airflow": 25,
        "extract_airflow": 25,
    }

    # Second cycle: humidity never drops, so max_boost_duration restores safely.
    hass.states.async_set("sensor.bathroom_humidity", "75")
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=31))
    async_fire_time_changed(hass)
    await _flush_loop()
    assert len(airflow_calls) == 3

    freezer.tick(timedelta(minutes=10, seconds=1))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 4
    assert airflow_calls[3].data["supply_airflow"] == 25


async def test_bathroom_humidity_boost_with_intensive_switch_and_custom_restore(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """When intensive_switch is configured, toggle the switch instead of set_airflow."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")
    turn_on_calls = _record_service(hass, "switch", "turn_on")
    turn_off_calls = _record_service(hass, "switch", "turn_off")
    custom_calls = _record_service(hass, "test", "custom_restore")
    hass.states.async_set("sensor.bathroom_humidity", "50")

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "bathroom_humidity_boost.yaml",
        {
            "humidity_sensor": "sensor.bathroom_humidity",
            "target_units": {"entity_id": "fan.meltem_bathroom_supply_air"},
            "above_duration": {"seconds": 0},
            "below_duration": {"seconds": 0},
            "intensive_switch": "switch.meltem_bathroom_intensive_ventilation",
            "custom_restore_actions": [{"action": "test.custom_restore"}],
        },
    )

    hass.states.async_set("sensor.bathroom_humidity", "70")
    await _flush_loop()
    assert airflow_calls == []
    assert [call.data for call in turn_on_calls] == [
        {"entity_id": ["switch.meltem_bathroom_intensive_ventilation"]}
    ]

    hass.states.async_set("sensor.bathroom_humidity", "50")
    await hass.async_block_till_done()
    assert airflow_calls == []
    assert [call.data for call in turn_off_calls] == [
        {"entity_id": ["switch.meltem_bathroom_intensive_ventilation"]}
    ]
    assert len(custom_calls) == 1


async def test_window_open_pause_multi_window_debounce_and_restore(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """Pause only after open_delay, ignore extra opens, and restore once all windows close."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")
    hass.states.async_set("binary_sensor.bedroom_window_left", STATE_OFF)
    hass.states.async_set("binary_sensor.bedroom_window_right", STATE_OFF)

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "window_open_pause.yaml",
        {
            "window_sensors": [
                "binary_sensor.bedroom_window_left",
                "binary_sensor.bedroom_window_right",
            ],
            "target_units": {"entity_id": "fan.meltem_bedroom_supply_air"},
            "open_delay": {"seconds": 30},
            "close_delay": {"seconds": 20},
            "open_airflow": 0,
            "restore_airflow": 35,
        },
    )

    # Brief opening shorter than open_delay sends zero Modbus writes.
    hass.states.async_set("binary_sensor.bedroom_window_left", STATE_ON)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=15))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    hass.states.async_set("binary_sensor.bedroom_window_left", STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=30))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert airflow_calls == []

    # Opening past open_delay pauses the room unit once.
    hass.states.async_set("binary_sensor.bedroom_window_left", STATE_ON)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=31))
    async_fire_time_changed(hass)
    await _flush_loop()
    assert len(airflow_calls) == 1
    assert airflow_calls[0].data == {
        "entity_id": ["fan.meltem_bedroom_supply_air"],
        "supply_airflow": 0,
        "extract_airflow": 0,
    }

    # Opening a second window while paused must not send a duplicate write.
    hass.states.async_set("binary_sensor.bedroom_window_right", STATE_ON)
    await _flush_loop()
    freezer.tick(timedelta(seconds=31))
    async_fire_time_changed(hass)
    await _flush_loop()
    assert len(airflow_calls) == 1

    # Closing only the first window keeps ventilation paused.
    hass.states.async_set("binary_sensor.bedroom_window_left", STATE_OFF)
    await _flush_loop()
    freezer.tick(timedelta(seconds=30))
    async_fire_time_changed(hass)
    await _flush_loop()
    assert len(airflow_calls) == 1

    # Closing the second window restores airflow after close_delay.
    hass.states.async_set("binary_sensor.bedroom_window_right", STATE_OFF)
    await _flush_loop()
    assert len(airflow_calls) == 1
    freezer.tick(timedelta(seconds=21))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 2
    assert airflow_calls[1].data == {
        "entity_id": ["fan.meltem_bedroom_supply_air"],
        "supply_airflow": 35,
        "extract_airflow": 35,
    }


async def test_window_open_pause_custom_restore_actions(
    hass: HomeAssistant,
    tmp_path: Path,
) -> None:
    """Custom restore actions replace the default set_airflow restore write."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")
    select_calls = _record_service(hass, "select", "select_option")
    hass.states.async_set("binary_sensor.living_window", STATE_OFF)

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "window_open_pause.yaml",
        {
            "window_sensors": ["binary_sensor.living_window"],
            "target_units": {"entity_id": "fan.meltem_living_supply_air"},
            "open_delay": {"seconds": 0},
            "close_delay": {"seconds": 0},
            "custom_restore_actions": [
                {
                    "action": "select.select_option",
                    "target": {"entity_id": "select.meltem_living_quick_mode"},
                    "data": {"option": "medium"},
                }
            ],
        },
    )

    hass.states.async_set("binary_sensor.living_window", STATE_ON)
    await _flush_loop()
    assert len(airflow_calls) == 1

    hass.states.async_set("binary_sensor.living_window", STATE_OFF)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 1
    assert [call.data for call in select_calls] == [
        {"entity_id": ["select.meltem_living_quick_mode"], "option": "medium"}
    ]


@pytest.mark.parametrize(
    ("entity_id", "initial_state", "away_state", "return_state"),
    [
        ("zone.home", "2", "0", "1"),
        ("person.andreas", "home", "not_home", "home"),
        ("input_boolean.vacation_mode", STATE_OFF, STATE_ON, STATE_OFF),
    ],
)
async def test_away_mode_supports_zone_person_and_input_boolean(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
    entity_id: str,
    initial_state: str,
    away_state: str,
    return_state: str,
) -> None:
    """Away mode handles zone, person, and input_boolean transitions and ignores unavailable."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")
    hass.states.async_set(entity_id, initial_state)

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "away_mode.yaml",
        {
            "presence_entity": entity_id,
            "target_units": {"entity_id": "fan.meltem_living_supply_air"},
            "away_delay": {"minutes": 5},
            "return_delay": {"seconds": 30},
            "away_airflow": 15,
            "home_airflow": 40,
        },
    )

    # Unknown/unavailable states and recovering back to home must never trigger writes.
    hass.states.async_set(entity_id, STATE_UNAVAILABLE)
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=10))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    hass.states.async_set(entity_id, STATE_UNKNOWN)
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=10))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    hass.states.async_set(entity_id, initial_state)
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=10))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert airflow_calls == []

    # Entering away state from a known home state sets away_airflow after away_delay.
    hass.states.async_set(entity_id, away_state)
    await hass.async_block_till_done()
    assert airflow_calls == []
    freezer.tick(timedelta(minutes=5, seconds=1))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 1
    assert airflow_calls[0].data == {
        "entity_id": ["fan.meltem_living_supply_air"],
        "supply_airflow": 15,
        "extract_airflow": 15,
    }

    # Returning home restores home_airflow after return_delay.
    hass.states.async_set(entity_id, return_state)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 1
    freezer.tick(timedelta(seconds=31))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 2
    assert airflow_calls[1].data == {
        "entity_id": ["fan.meltem_living_supply_air"],
        "supply_airflow": 40,
        "extract_airflow": 40,
    }


async def test_away_mode_custom_actions(
    hass: HomeAssistant,
    tmp_path: Path,
) -> None:
    """Custom away and home actions override the default set_airflow calls."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")
    away_calls = _record_service(hass, "test", "away_hook")
    home_calls = _record_service(hass, "test", "home_hook")
    hass.states.async_set("input_boolean.away", STATE_OFF)

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "away_mode.yaml",
        {
            "presence_entity": "input_boolean.away",
            "target_units": {"entity_id": "fan.meltem_living_supply_air"},
            "away_delay": {"seconds": 0},
            "return_delay": {"seconds": 0},
            "custom_away_actions": [{"action": "test.away_hook"}],
            "custom_home_actions": [{"action": "test.home_hook"}],
        },
    )

    hass.states.async_set("input_boolean.away", STATE_ON)
    await hass.async_block_till_done()
    assert len(away_calls) == 1
    assert airflow_calls == []

    hass.states.async_set("input_boolean.away", STATE_OFF)
    await hass.async_block_till_done()
    assert len(home_calls) == 1
    assert airflow_calls == []


async def test_maintenance_and_fault_notifications_all_categories(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """Notifications blueprint fires on filter due, filter check, fault, and offline events."""
    # Register a real Meltem unit device and filter_change_due entity for the native trigger.
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        version=2,
        subentries_data=[
            unit_subentry_data(
                {
                    CONF_UNIT_KEY: "unit_1",
                    "name": "Living Room",
                    "slave": 2,
                    "profile": "ii_plain",
                }
            )
        ],
    )
    entry.add_to_hass(hass)
    subentry_id = next(iter(entry.subentries))

    dev_reg = dr.async_get(hass)
    device = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        config_subentry_id=subentry_id,
        identifiers={room_identifier("unit_1")},
        name="Living Room",
        manufacturer="Meltem",
        model="M-WRG-II",
    )
    ent_reg = er.async_get(hass)
    filter_entity = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "filter_change_due"),
        config_entry=entry,
        config_subentry_id=subentry_id,
        device_id=device.id,
        original_device_class=BinarySensorDeviceClass.PROBLEM,
    )
    error_entity = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "error_status"),
        config_entry=entry,
        config_subentry_id=subentry_id,
        device_id=device.id,
        original_device_class=BinarySensorDeviceClass.PROBLEM,
    )
    connectivity_entity = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "connectivity"),
        config_entry=entry,
        config_subentry_id=subentry_id,
        device_id=device.id,
        original_device_class=BinarySensorDeviceClass.CONNECTIVITY,
    )
    filter_check_entity = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "filter_check_recommended"),
        config_entry=entry,
        config_subentry_id=subentry_id,
        device_id=device.id,
    )

    hass.states.async_set(filter_entity.entity_id, STATE_OFF)
    hass.states.async_set(error_entity.entity_id, STATE_OFF)
    hass.states.async_set(connectivity_entity.entity_id, STATE_ON)
    hass.states.async_set(filter_check_entity.entity_id, STATE_OFF)

    pn_calls = _record_service(hass, PERSISTENT_NOTIFICATION_DOMAIN, "create")
    custom_notify_calls = _record_service(hass, "test", "notify_sink")

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "maintenance_and_fault_notifications.yaml",
        {
            "filter_due_target": {"device_id": device.id},
            "problem_sensors": [error_entity.entity_id],
            "connectivity_sensors": [connectivity_entity.entity_id],
            "filter_check_sensors": [filter_check_entity.entity_id],
            "problem_delay": {"minutes": 2},
            "offline_delay": {"minutes": 5},
            "enable_persistent_notification": True,
            "notify_actions": [
                {
                    "action": "test.notify_sink",
                    "data": {
                        "title": "{{ alert_title }}",
                        "message": "{{ alert_message }}",
                        "category": "{{ alert_category }}",
                        "unit": "{{ unit_name }}",
                        "entity": "{{ trigger_entity_id }}",
                    },
                }
            ],
        },
    )

    # 1. Native Meltem filter_change_due trigger fires immediately.
    hass.states.async_set(filter_entity.entity_id, STATE_ON)
    await hass.async_block_till_done()
    assert len(pn_calls) == 1
    assert "Living Room" in pn_calls[0].data["title"]
    assert custom_notify_calls[-1].data["category"] == "filter_due"
    assert custom_notify_calls[-1].data["unit"] == "Living Room"
    assert custom_notify_calls[-1].data["entity"] == filter_entity.entity_id

    # 2. Half-year filter check recommended fires immediately.
    hass.states.async_set(filter_check_entity.entity_id, STATE_ON)
    await hass.async_block_till_done()
    assert len(pn_calls) == 2
    assert custom_notify_calls[-1].data["category"] == "filter_check"

    # 3. Problem sensor waits problem_delay before firing.
    hass.states.async_set(error_entity.entity_id, STATE_ON)
    await hass.async_block_till_done()
    assert len(pn_calls) == 2
    freezer.tick(timedelta(minutes=2, seconds=1))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(pn_calls) == 3
    assert custom_notify_calls[-1].data["category"] == "problem"

    # 4. Connectivity sensor waits offline_delay before firing.
    hass.states.async_set(connectivity_entity.entity_id, STATE_OFF)
    await hass.async_block_till_done()
    assert len(pn_calls) == 3
    freezer.tick(timedelta(minutes=5, seconds=1))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(pn_calls) == 4
    assert custom_notify_calls[-1].data["category"] == "offline"


async def test_maintenance_notifications_can_disable_persistent_notification(
    hass: HomeAssistant,
    tmp_path: Path,
) -> None:
    """Disabling persistent notifications still executes custom notify_actions."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        version=2,
        subentries_data=[
            unit_subentry_data(
                {
                    CONF_UNIT_KEY: "unit_1",
                    "name": "Bathroom",
                    "slave": 2,
                    "profile": "ii_plain",
                }
            )
        ],
    )
    entry.add_to_hass(hass)
    subentry_id = next(iter(entry.subentries))

    dev_reg = dr.async_get(hass)
    device = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        config_subentry_id=subentry_id,
        identifiers={room_identifier("unit_1")},
        name="Bathroom",
    )
    ent_reg = er.async_get(hass)
    filter_entity = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "filter_change_due"),
        config_entry=entry,
        config_subentry_id=subentry_id,
        device_id=device.id,
        original_device_class=BinarySensorDeviceClass.PROBLEM,
    )
    hass.states.async_set(filter_entity.entity_id, STATE_OFF)

    pn_calls = _record_service(hass, PERSISTENT_NOTIFICATION_DOMAIN, "create")
    custom_notify_calls = _record_service(hass, "test", "notify_sink")

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "maintenance_and_fault_notifications.yaml",
        {
            "filter_due_target": {"device_id": device.id},
            "enable_persistent_notification": False,
            "notify_actions": [
                {"action": "test.notify_sink", "data": {"msg": "{{ alert_title }}"}}
            ],
        },
    )

    hass.states.async_set(filter_entity.entity_id, STATE_ON)
    await hass.async_block_till_done()
    assert pn_calls == []
    assert len(custom_notify_calls) == 1
    assert "Bathroom" in custom_notify_calls[0].data["msg"]


@pytest.mark.parametrize(
    ("entity_id", "startup_state"),
    [
        ("zone.home", "2"),
        ("zone.home", "0"),
        ("person.andreas", "home"),
        ("person.andreas", "not_home"),
        ("input_boolean.vacation_mode", STATE_OFF),
        ("input_boolean.vacation_mode", STATE_ON),
    ],
)
async def test_away_mode_does_not_overwrite_units_after_ha_startup(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
    entity_id: str,
    startup_state: str,
) -> None:
    """Initial entity population during HA startup must never trigger away or home writes."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")

    # Automation loads before presence entity populates (mirrors real HA startup).
    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "away_mode.yaml",
        {
            "presence_entity": entity_id,
            "target_units": {"entity_id": "fan.meltem_living_supply_air"},
            "away_delay": {"minutes": 15},
            "return_delay": {"minutes": 1},
            "away_airflow": 15,
            "home_airflow": 30,
        },
    )

    hass.states.async_set(entity_id, startup_state)
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=20))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert airflow_calls == []


async def test_window_open_pause_survives_restart_and_ignores_unavailable(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """Window pause restores after restart and ignores unavailable or startup-closed transitions."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")

    # 1. Startup with window closed (None -> off) and off -> unavailable -> off send zero writes.
    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "window_open_pause.yaml",
        {
            "window_sensors": ["binary_sensor.bedroom_window"],
            "target_units": {"entity_id": "fan.meltem_bedroom_supply_air"},
            "open_delay": {"seconds": 30},
            "close_delay": {"seconds": 20},
            "open_airflow": 0,
            "restore_airflow": 35,
        },
    )
    hass.states.async_set("binary_sensor.bedroom_window", STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=30))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    hass.states.async_set("binary_sensor.bedroom_window", STATE_UNAVAILABLE)
    await hass.async_block_till_done()
    hass.states.async_set("binary_sensor.bedroom_window", STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=30))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert airflow_calls == []

    # 2. Opening pauses ventilation; dropping to unavailable while open must NOT restore.
    hass.states.async_set("binary_sensor.bedroom_window", STATE_ON)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=31))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 1
    assert airflow_calls[0].data["supply_airflow"] == 0

    hass.states.async_set("binary_sensor.bedroom_window", STATE_UNAVAILABLE)
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=5))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 1

    # 3. Sensor recovers open, then closes -> restores cleanly.
    hass.states.async_set("binary_sensor.bedroom_window", STATE_ON)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=35))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    hass.states.async_set("binary_sensor.bedroom_window", STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=21))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert airflow_calls[-1].data["supply_airflow"] == 35


async def test_window_open_pause_restores_when_window_was_already_open_across_restart(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """Closing a window that was already open across an HA restart restores ventilation."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")
    hass.states.async_set("binary_sensor.study_window", STATE_ON)
    # Time advances before the automation finishes loading during HA startup.
    freezer.tick(timedelta(seconds=2))

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "window_open_pause.yaml",
        {
            "window_sensors": ["binary_sensor.study_window"],
            "target_units": {"entity_id": "fan.meltem_study_supply_air"},
            "open_delay": {"seconds": 30},
            "close_delay": {"seconds": 15},
            "open_airflow": 0,
            "restore_airflow": 30,
        },
    )

    # Window closes even shortly after HA startup (< open_delay) -> ventilation still restores.
    freezer.tick(timedelta(seconds=10))
    hass.states.async_set("binary_sensor.study_window", STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=16))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 1
    assert airflow_calls[0].data == {
        "entity_id": ["fan.meltem_study_supply_air"],
        "supply_airflow": 30,
        "extract_airflow": 30,
    }


async def test_window_open_pause_restores_after_staggered_two_window_overlap(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """Restores even when the second overlapping window closes in less than open_delay."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")
    hass.states.async_set("binary_sensor.bedroom_window_left", STATE_OFF)
    hass.states.async_set("binary_sensor.bedroom_window_right", STATE_OFF)

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "window_open_pause.yaml",
        {
            "window_sensors": [
                "binary_sensor.bedroom_window_left",
                "binary_sensor.bedroom_window_right",
            ],
            "target_units": {"entity_id": "fan.meltem_bedroom_supply_air"},
            "open_delay": {"seconds": 30},
            "close_delay": {"seconds": 10},
            "open_airflow": 0,
            "restore_airflow": 35,
        },
    )

    # First window opens past open_delay -> pauses ventilation.
    hass.states.async_set("binary_sensor.bedroom_window_left", STATE_ON)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=31))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 1
    assert airflow_calls[0].data["supply_airflow"] == 0

    # Second window opens briefly while first closes, then second closes after only 10 s (< 30 s).
    freezer.tick(timedelta(seconds=5))
    hass.states.async_set("binary_sensor.bedroom_window_right", STATE_ON)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=5))
    hass.states.async_set("binary_sensor.bedroom_window_left", STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=5))
    hass.states.async_set("binary_sensor.bedroom_window_right", STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=11))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 2
    assert airflow_calls[1].data["supply_airflow"] == 35


async def test_bathroom_humidity_boost_survives_restart_and_handles_unavailable(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """Humidity boost ignores startup/unavailable idle transitions and recovers after restart."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")

    # 1. Startup at low humidity and unavailable blip while idle must not send writes.
    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "bathroom_humidity_boost.yaml",
        {
            "humidity_sensor": "sensor.bathroom_humidity",
            "target_units": {"entity_id": "fan.meltem_bathroom_supply_air"},
            "humidity_high_threshold": 65,
            "humidity_low_threshold": 55,
            "above_duration": {"seconds": 30},
            "below_duration": {"seconds": 60},
            "max_boost_duration": {"minutes": 10},
            "boost_airflow": 80,
            "restore_airflow": 25,
        },
    )
    hass.states.async_set("sensor.bathroom_humidity", "48")
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=2))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    hass.states.async_set("sensor.bathroom_humidity", STATE_UNAVAILABLE)
    await hass.async_block_till_done()
    hass.states.async_set("sensor.bathroom_humidity", "48")
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=2))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert airflow_calls == []

    # 2. Sensor drops unavailable mid-boost and returns low -> boost ends and restores.
    hass.states.async_set("sensor.bathroom_humidity", "74")
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=31))
    async_fire_time_changed(hass)
    await _flush_loop()
    assert len(airflow_calls) == 1
    assert airflow_calls[0].data["supply_airflow"] == 80

    hass.states.async_set("sensor.bathroom_humidity", STATE_UNAVAILABLE)
    await _flush_loop()
    hass.states.async_set("sensor.bathroom_humidity", "50")
    await _flush_loop()
    freezer.tick(timedelta(seconds=61))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 2
    assert airflow_calls[1].data["supply_airflow"] == 25


async def test_bathroom_humidity_boost_restores_when_humidity_was_high_across_restart(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """When humidity drops after an HA restart during boost, ventilation still restores."""
    airflow_calls = _record_service(hass, DOMAIN, "set_airflow")
    hass.states.async_set("sensor.bathroom_humidity", "74")

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "bathroom_humidity_boost.yaml",
        {
            "humidity_sensor": "sensor.bathroom_humidity",
            "target_units": {"entity_id": "fan.meltem_bathroom_supply_air"},
            "humidity_high_threshold": 65,
            "humidity_low_threshold": 55,
            "above_duration": {"seconds": 30},
            "below_duration": {"seconds": 60},
            "max_boost_duration": {"minutes": 10},
            "boost_airflow": 80,
            "restore_airflow": 25,
        },
    )

    hass.states.async_set("sensor.bathroom_humidity", "52")
    await hass.async_block_till_done()
    freezer.tick(timedelta(seconds=61))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(airflow_calls) == 1
    assert airflow_calls[0].data["supply_airflow"] == 25


async def test_bathroom_humidity_boost_skips_redundant_intensive_turn_off(
    hass: HomeAssistant,
    tmp_path: Path,
) -> None:
    """When the unit already ended intensive mode internally, skip switch.turn_off."""
    turn_on_calls = _record_service(hass, "switch", "turn_on")
    turn_off_calls = _record_service(hass, "switch", "turn_off")
    hass.states.async_set("sensor.bathroom_humidity", "50")
    hass.states.async_set("switch.meltem_bathroom_intensive_ventilation", STATE_OFF)

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "bathroom_humidity_boost.yaml",
        {
            "humidity_sensor": "sensor.bathroom_humidity",
            "target_units": {"entity_id": "fan.meltem_bathroom_supply_air"},
            "above_duration": {"seconds": 0},
            "below_duration": {"seconds": 0},
            "intensive_switch": "switch.meltem_bathroom_intensive_ventilation",
        },
    )

    hass.states.async_set("sensor.bathroom_humidity", "70")
    await _flush_loop()
    assert len(turn_on_calls) == 1

    # Switch is already off (built-in 15 min timer expired) before humidity drops.
    hass.states.async_set("switch.meltem_bathroom_intensive_ventilation", STATE_OFF)
    hass.states.async_set("sensor.bathroom_humidity", "50")
    await hass.async_block_till_done()
    assert turn_off_calls == []


async def test_maintenance_notifications_ignores_startup_and_unavailable_transitions(
    hass: HomeAssistant,
    freezer: FrozenDateTimeFactory,
    tmp_path: Path,
) -> None:
    """Startup or unavailable->on/off transitions must not fire duplicate maintenance alerts."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        version=2,
        subentries_data=[
            unit_subentry_data(
                {
                    CONF_UNIT_KEY: "unit_1",
                    "name": "Living Room",
                    "slave": 2,
                    "profile": "ii_plain",
                }
            )
        ],
    )
    entry.add_to_hass(hass)
    subentry_id = next(iter(entry.subentries))
    dev_reg = dr.async_get(hass)
    device = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        config_subentry_id=subentry_id,
        identifiers={room_identifier("unit_1")},
        name="Living Room",
    )
    ent_reg = er.async_get(hass)
    filter_entity = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "filter_change_due"),
        config_entry=entry,
        config_subentry_id=subentry_id,
        device_id=device.id,
        original_device_class=BinarySensorDeviceClass.PROBLEM,
    )
    error_entity = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "error_status"),
        config_entry=entry,
        config_subentry_id=subentry_id,
        device_id=device.id,
        original_device_class=BinarySensorDeviceClass.PROBLEM,
    )
    connectivity_entity = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "connectivity"),
        config_entry=entry,
        config_subentry_id=subentry_id,
        device_id=device.id,
        original_device_class=BinarySensorDeviceClass.CONNECTIVITY,
    )
    filter_check_entity = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "filter_check_recommended"),
        config_entry=entry,
        config_subentry_id=subentry_id,
        device_id=device.id,
    )

    pn_calls = _record_service(hass, PERSISTENT_NOTIFICATION_DOMAIN, "create")

    await _setup_blueprint_automation(
        hass,
        tmp_path,
        "maintenance_and_fault_notifications.yaml",
        {
            "filter_due_target": {"device_id": device.id},
            "problem_sensors": [error_entity.entity_id],
            "connectivity_sensors": [connectivity_entity.entity_id],
            "filter_check_sensors": [filter_check_entity.entity_id],
            "problem_delay": {"minutes": 1},
            "offline_delay": {"minutes": 1},
            "enable_persistent_notification": True,
        },
    )

    # Initial creation (None -> on/off) and unknown/unavailable -> on/off do not alert.
    hass.states.async_set(filter_entity.entity_id, STATE_OFF)
    hass.states.async_set(filter_check_entity.entity_id, STATE_ON)
    hass.states.async_set(error_entity.entity_id, STATE_ON)
    hass.states.async_set(connectivity_entity.entity_id, STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=5))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert pn_calls == []

    hass.states.async_set(filter_check_entity.entity_id, STATE_UNAVAILABLE)
    hass.states.async_set(error_entity.entity_id, STATE_UNKNOWN)
    hass.states.async_set(connectivity_entity.entity_id, STATE_UNAVAILABLE)
    await hass.async_block_till_done()
    hass.states.async_set(filter_check_entity.entity_id, STATE_ON)
    hass.states.async_set(error_entity.entity_id, STATE_ON)
    hass.states.async_set(connectivity_entity.entity_id, STATE_OFF)
    await hass.async_block_till_done()
    freezer.tick(timedelta(minutes=5))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert pn_calls == []
