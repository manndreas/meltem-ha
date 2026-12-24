"""Tests for purpose-specific automation triggers and conditions."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock, patch

import pytest
import yaml
from homeassistant.components.binary_sensor.const import BinarySensorDeviceClass
from homeassistant.const import STATE_OFF, STATE_ON, EntityCategory
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.condition import ConditionConfig
from homeassistant.helpers.trigger import TriggerConfig
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.automation import filter_change_due_entities
from custom_components.meltem_ventilation.condition import (
    FilterChangeDueCondition,
    async_get_conditions,
)
from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.trigger import (
    FilterChangeDueTrigger,
    async_get_triggers,
)

_COMPONENT_DIR = Path(__file__).resolve().parents[3] / "custom_components" / "meltem_ventilation"


class TestPurposeSpecificAutomation:
    async def test_filter_change_platforms_register_the_expected_key(
        self, hass: HomeAssistant
    ) -> None:
        assert set(await async_get_triggers(hass)) == {"filter_change_due"}
        assert set(await async_get_conditions(hass)) == {"filter_change_due"}

    @pytest.mark.parametrize("filename", ["conditions.yaml", "triggers.yaml"])
    def test_filter_change_targets_only_integration_devices(self, filename: str) -> None:
        config = yaml.safe_load((_COMPONENT_DIR / filename).read_text(encoding="utf-8"))

        assert config["filter_change_due"]["target"] == {
            "entity": [
                {
                    "integration": DOMAIN,
                    "domain": "binary_sensor",
                    "device_class": "problem",
                }
            ],
            "primary_entities_only": False,
        }

    def test_trigger_and_condition_match_filter_due_state(self) -> None:
        hass = MagicMock()
        entity_id = "binary_sensor.living_room_filter_change_due"
        target = {"entity_id": [entity_id]}
        trigger = FilterChangeDueTrigger(
            hass, TriggerConfig(key=f"{DOMAIN}.filter_change_due", target=target, options={})
        )
        condition = FilterChangeDueCondition(
            hass, ConditionConfig(target=target, options={"behavior": "any"})
        )
        state_on = State(entity_id, STATE_ON, {"device_class": "problem"})
        state_off = State(entity_id, STATE_OFF, {"device_class": "problem"})

        def ignore_reason(_reason: str, /, **_data: Any) -> None:
            return None

        assert trigger.is_valid_state(state_on, ignore_reason)
        assert not trigger.is_valid_state(state_off, ignore_reason)
        assert trigger.is_valid_transition(state_off, state_on)
        assert not trigger.is_valid_transition(state_on, state_on)
        assert condition.is_valid_state(state_on)
        assert not condition.is_valid_state(state_off)

    async def test_trigger_and_condition_target_only_the_filter_sensor(
        self, hass: HomeAssistant
    ) -> None:
        registry = er.async_get(hass)
        filter_due, error = (
            registry.async_get_or_create(
                "binary_sensor",
                DOMAIN,
                f"{DOMAIN}_unit_1_{key}",
                original_device_class=BinarySensorDeviceClass.PROBLEM,
            ).entity_id
            for key in ("filter_change_due", "error_status")
        )
        entities = {filter_due, error, "sensor.living_room_humidity"}
        target = {"entity_id": sorted(entities)}
        trigger = FilterChangeDueTrigger(
            hass, TriggerConfig(key=f"{DOMAIN}.filter_change_due", target=target, options={})
        )
        condition = FilterChangeDueCondition(
            hass, ConditionConfig(target=target, options={"behavior": "any"})
        )

        assert trigger.entity_filter(entities) == {filter_due}
        assert condition.entity_filter(entities) == {filter_due}

    def test_filter_target_excludes_other_problem_sensors(self, hass: HomeAssistant) -> None:
        entries = {
            "binary_sensor.filter_due": SimpleNamespace(
                platform=DOMAIN, unique_id=f"{DOMAIN}_unit_1_filter_change_due"
            ),
            "binary_sensor.error": SimpleNamespace(
                platform=DOMAIN, unique_id=f"{DOMAIN}_unit_1_error_status"
            ),
            "binary_sensor.foreign": SimpleNamespace(
                platform="other_integration", unique_id="device_filter_change_due"
            ),
        }
        registry = MagicMock()
        registry.async_get.side_effect = entries.get

        with patch(
            "custom_components.meltem_ventilation.automation.er.async_get",
            return_value=registry,
        ):
            entities = filter_change_due_entities(hass, set(entries))

        assert entities == {"binary_sensor.filter_due"}

    async def test_trigger_and_condition_keep_matching_with_customized_device_class(
        self, hass: HomeAssistant
    ) -> None:
        registry = er.async_get(hass)
        filter_entry = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}_unit_1_filter_change_due",
            original_device_class=BinarySensorDeviceClass.PROBLEM,
        )
        registry.async_update_entity(
            filter_entry.entity_id, device_class=BinarySensorDeviceClass.SAFETY
        )
        gateway_connectivity = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}_entry_gateway_connectivity",
            original_device_class=BinarySensorDeviceClass.CONNECTIVITY,
        ).entity_id
        entities = {filter_entry.entity_id, gateway_connectivity, "sensor.living_room_humidity"}
        target = {"entity_id": sorted(entities)}
        trigger = FilterChangeDueTrigger(
            hass, TriggerConfig(key=f"{DOMAIN}.filter_change_due", target=target, options={})
        )
        condition = FilterChangeDueCondition(
            hass, ConditionConfig(target=target, options={"behavior": "any"})
        )

        assert trigger.entity_filter(entities) == {filter_entry.entity_id}
        assert condition.entity_filter(entities) == {filter_entry.entity_id}
        assert trigger.entity_filter({gateway_connectivity}) == set()
        assert condition.entity_filter({gateway_connectivity}) == set()

    async def test_trigger_and_condition_validate_device_target_and_options(
        self, hass: HomeAssistant
    ) -> None:
        trigger_cfg = await FilterChangeDueTrigger.async_validate_config(
            hass,
            {
                "target": {"device_id": "unit_device_1"},
                "options": {"behavior": "each", "for": "00:05:00"},
            },
        )
        condition_cfg = await FilterChangeDueCondition.async_validate_config(
            hass,
            {
                "target": {"device_id": "unit_device_1"},
                "options": {"behavior": "all", "for": {"minutes": 10}},
            },
        )

        assert trigger_cfg["target"] == {"device_id": ["unit_device_1"]}
        assert trigger_cfg["options"] == {"behavior": "each", "for": timedelta(minutes=5)}
        assert condition_cfg["target"] == {"device_id": ["unit_device_1"]}
        assert condition_cfg["options"] == {"behavior": "all", "for": timedelta(minutes=10)}

    async def test_filter_condition_matches_diagnostic_entity_via_device_target(
        self, hass: HomeAssistant
    ) -> None:
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        device = dr.async_get(hass).async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_1")},
            name="Living Room",
        )
        filter_entry = er.async_get(hass).async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_unit_1_filter_change_due",
            config_entry=entry,
            device_id=device.id,
            entity_category=EntityCategory.DIAGNOSTIC,
            original_device_class=BinarySensorDeviceClass.PROBLEM,
        )
        hass.states.async_set(filter_entry.entity_id, STATE_ON)

        condition = FilterChangeDueCondition(
            hass,
            ConditionConfig(
                target={"device_id": [device.id]},
                options={"behavior": "any"},
            ),
        )
        assert condition._async_check() is True
        hass.states.async_set(filter_entry.entity_id, STATE_OFF)
        assert condition._async_check() is False
