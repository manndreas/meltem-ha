"""Tests for purpose-specific automation triggers and conditions."""

from __future__ import annotations

import logging
from contextlib import ExitStack
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from types import MappingProxyType
from typing import Any, Final

import probatio as vol
import pytest
import yaml
from freezegun.api import FrozenDateTimeFactory
from homeassistant.components.binary_sensor.const import (
    DOMAIN as BINARY_SENSOR_DOMAIN,
)
from homeassistant.components.binary_sensor.const import (
    BinarySensorDeviceClass,
)
from homeassistant.config_entries import ConfigSubentryData
from homeassistant.const import (
    STATE_OFF,
    STATE_ON,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
    EntityCategory,
)
from homeassistant.core import CALLBACK_TYPE, Context, HomeAssistant, State, is_callback
from homeassistant.helpers import condition as ha_condition
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import trigger as ha_trigger
from homeassistant.helpers.automation import DomainSpec
from homeassistant.helpers.condition import ConditionConfig
from homeassistant.helpers.trigger import TriggerConfig
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.meltem_ventilation.automation import (
    FILTER_CHANGE_DUE_DOMAIN_SPECS,
    FILTER_CHANGE_DUE_ENTITY_KEY,
    FILTER_CHECK_RECOMMENDED_ENTITY_KEY,
    filter_change_due_entities,
    filter_check_recommended_entities,
)
from custom_components.meltem_ventilation.condition import (
    CONDITIONS,
    FilterChangeDueCondition,
    FilterCheckRecommendedCondition,
    async_get_conditions,
)
from custom_components.meltem_ventilation.const import (
    CONF_UNIT_KEY,
    DOMAIN,
    SUBENTRY_TYPE_UNIT,
)
from custom_components.meltem_ventilation.identifiers import (
    entry_entity_unique_id_prefix,
    gateway_entity_unique_id,
    legacy_room_entity_unique_id,
    room_entity_unique_id,
)
from custom_components.meltem_ventilation.trigger import (
    TRIGGERS,
    FilterChangeDueTrigger,
    FilterCheckRecommendedTrigger,
    async_get_triggers,
)
from custom_components.meltem_ventilation.units import unit_subentry_data
from tests._paths import REPO_ROOT

_COMPONENT_DIR: Final = REPO_ROOT / "custom_components" / "meltem_ventilation"
_FILTER_CHANGE_DUE_KEY: Final = f"{DOMAIN}.{FILTER_CHANGE_DUE_ENTITY_KEY}"
_FILTER_CHECK_RECOMMENDED_KEY: Final = f"{DOMAIN}.{FILTER_CHECK_RECOMMENDED_ENTITY_KEY}"


@dataclass(frozen=True, slots=True)
class _TwoUnitFilterSetup:
    """Two configured Meltem units with diagnostic filter sensors and a sibling problem sensor."""

    living_device_id: str
    bedroom_device_id: str
    living_filter_entity_id: str
    living_error_entity_id: str
    bedroom_filter_entity_id: str


@dataclass(slots=True)
class _AttachedTrigger:
    """Recorded trigger payloads and an idempotent unsubscribe handle."""

    calls: list[dict[str, Any]]
    _unsub: CALLBACK_TYPE | None

    def unsubscribe(self) -> None:
        """Detach the trigger listener once."""
        if self._unsub is not None:
            unsub = self._unsub
            self._unsub = None
            unsub()


def _create_two_unit_filter_setup(hass: HomeAssistant) -> _TwoUnitFilterSetup:
    """Create two Meltem units in the device/entity registries for automation tests."""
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
            ),
            unit_subentry_data(
                {
                    CONF_UNIT_KEY: "unit_2",
                    "name": "Bedroom",
                    "slave": 3,
                    "profile": "ii_plain",
                }
            ),
        ],
    )
    entry.add_to_hass(hass)
    subentries_by_title = {
        subentry.title: subentry.subentry_id for subentry in entry.subentries.values()
    }
    dev_reg = dr.async_get(hass)
    ent_reg = er.async_get(hass)

    living_device = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        config_subentry_id=subentries_by_title["Living Room"],
        identifiers={(DOMAIN, "unit_1")},
        name="Living Room",
    )
    bedroom_device = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        config_subentry_id=subentries_by_title["Bedroom"],
        identifiers={(DOMAIN, "unit_2")},
        name="Bedroom",
    )
    living_filter = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
        config_entry=entry,
        config_subentry_id=subentries_by_title["Living Room"],
        device_id=living_device.id,
        entity_category=EntityCategory.DIAGNOSTIC,
        original_device_class=BinarySensorDeviceClass.PROBLEM,
        translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
    )
    living_error = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "error_status"),
        config_entry=entry,
        config_subentry_id=subentries_by_title["Living Room"],
        device_id=living_device.id,
        original_device_class=BinarySensorDeviceClass.PROBLEM,
        translation_key="error_status",
    )
    bedroom_filter = ent_reg.async_get_or_create(
        BINARY_SENSOR_DOMAIN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_2", FILTER_CHANGE_DUE_ENTITY_KEY),
        config_entry=entry,
        config_subentry_id=subentries_by_title["Bedroom"],
        device_id=bedroom_device.id,
        entity_category=EntityCategory.DIAGNOSTIC,
        original_device_class=BinarySensorDeviceClass.PROBLEM,
        translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
    )
    return _TwoUnitFilterSetup(
        living_device_id=living_device.id,
        bedroom_device_id=bedroom_device.id,
        living_filter_entity_id=living_filter.entity_id,
        living_error_entity_id=living_error.entity_id,
        bedroom_filter_entity_id=bedroom_filter.entity_id,
    )


async def _setup_condition(
    stack: ExitStack,
    hass: HomeAssistant,
    *,
    target: dict[str, Any],
    options: dict[str, Any],
) -> FilterChangeDueCondition:
    """Create, set up, and register teardown for a ``FilterChangeDueCondition``."""
    condition = FilterChangeDueCondition(
        hass,
        ConditionConfig(target=target, options=options),
    )
    await condition.async_setup()
    stack.callback(condition.async_unload)
    return condition


async def _attach_trigger_recorder(
    stack: ExitStack,
    hass: HomeAssistant,
    target: dict[str, Any],
    options: dict[str, Any] | None = None,
) -> _AttachedTrigger:
    """Attach a ``FilterChangeDueTrigger``, record every payload, and register cleanup."""
    calls: list[dict[str, Any]] = []

    async def _action(run_variables: dict[str, Any], context: Context | None = None) -> None:
        calls.append(run_variables)

    def _build_payload(extra_trigger_payload: dict[str, Any], description: str) -> dict[str, Any]:
        return {**extra_trigger_payload, "description": description}

    trigger = FilterChangeDueTrigger(
        hass,
        TriggerConfig(
            key=_FILTER_CHANGE_DUE_KEY,
            target=target,
            options=options or {},
        ),
    )
    attached = _AttachedTrigger(
        calls=calls,
        _unsub=await trigger.async_attach_action(_action, _build_payload),
    )
    stack.callback(attached.unsubscribe)
    return attached


class TestPurposeSpecificAutomation:
    def test_domain_specs_is_immutable_and_allows_customized_device_class(self) -> None:
        assert isinstance(FILTER_CHANGE_DUE_DOMAIN_SPECS, MappingProxyType)
        assert dict(FILTER_CHANGE_DUE_DOMAIN_SPECS) == {BINARY_SENSOR_DOMAIN: DomainSpec()}
        assert is_callback(filter_change_due_entities)

    async def test_ha_loads_and_validates_trigger_and_condition_descriptions(
        self, hass: HomeAssistant, caplog: pytest.LogCaptureFixture
    ) -> None:
        """Verify HA registers both platforms and validates their YAML descriptions."""
        with caplog.at_level(logging.WARNING, logger="homeassistant.helpers"):
            assert await async_setup_component(hass, DOMAIN, {})
            await hass.async_block_till_done()

            trigger_descriptions = await ha_trigger.async_get_all_descriptions(hass)
            condition_descriptions = await ha_condition.async_get_all_descriptions(hass)

        helper_warnings = [
            record.getMessage()
            for record in caplog.records
            if record.name.startswith(
                ("homeassistant.helpers.trigger", "homeassistant.helpers.condition")
            )
        ]
        assert helper_warnings == []

        expected_target = {
            "entity": [
                {
                    "integration": DOMAIN,
                    "domain": [BINARY_SENSOR_DOMAIN],
                    "device_class": [BinarySensorDeviceClass.PROBLEM],
                }
            ],
            "primary_entities_only": False,
        }
        expected_duration_field = {
            "required": True,
            "default": "00:00:00",
            "selector": {"duration": {"enable_second": True}},
        }

        domain_prefix = f"{DOMAIN}."
        assert {k for k in trigger_descriptions if k.startswith(domain_prefix)} == {
            _FILTER_CHANGE_DUE_KEY,
            _FILTER_CHECK_RECOMMENDED_KEY,
        }
        assert {k for k in condition_descriptions if k.startswith(domain_prefix)} == {
            _FILTER_CHANGE_DUE_KEY,
            _FILTER_CHECK_RECOMMENDED_KEY,
        }
        assert trigger_descriptions[_FILTER_CHANGE_DUE_KEY] == {
            "target": expected_target,
            "fields": {
                "behavior": {
                    "required": True,
                    "default": "each",
                    "selector": {"automation_behavior": {"mode": "trigger"}},
                },
                "for": expected_duration_field,
            },
        }
        assert condition_descriptions[_FILTER_CHANGE_DUE_KEY] == {
            "target": expected_target,
            "fields": {
                "behavior": {
                    "required": True,
                    "default": "any",
                    "selector": {"automation_behavior": {"mode": "condition"}},
                },
                "for": expected_duration_field,
            },
        }
        expected_check_target = {
            "entity": [
                {
                    "integration": DOMAIN,
                    "domain": [BINARY_SENSOR_DOMAIN],
                }
            ],
            "primary_entities_only": False,
        }
        assert trigger_descriptions[_FILTER_CHECK_RECOMMENDED_KEY] == {
            "target": expected_check_target,
            "fields": {
                "behavior": {
                    "required": True,
                    "default": "each",
                    "selector": {"automation_behavior": {"mode": "trigger"}},
                },
                "for": expected_duration_field,
            },
        }
        assert condition_descriptions[_FILTER_CHECK_RECOMMENDED_KEY] == {
            "target": expected_check_target,
            "fields": {
                "behavior": {
                    "required": True,
                    "default": "any",
                    "selector": {"automation_behavior": {"mode": "condition"}},
                },
                "for": expected_duration_field,
            },
        }

    async def test_conditions_registry_is_immutable_and_returns_defensive_copy(
        self, hass: HomeAssistant
    ) -> None:
        conditions_yaml = yaml.safe_load(
            (_COMPONENT_DIR / "conditions.yaml").read_text(encoding="utf-8")
        )
        expected_conditions = {
            FILTER_CHANGE_DUE_ENTITY_KEY: FilterChangeDueCondition,
            FILTER_CHECK_RECOMMENDED_ENTITY_KEY: FilterCheckRecommendedCondition,
        }
        assert isinstance(CONDITIONS, MappingProxyType)
        assert dict(CONDITIONS) == expected_conditions
        assert set(CONDITIONS) == set(conditions_yaml)
        assert is_callback(FilterChangeDueCondition.entity_filter)
        assert is_callback(FilterCheckRecommendedCondition.entity_filter)

        first = await async_get_conditions(hass)
        assert first == expected_conditions
        first.clear()

        second = await async_get_conditions(hass)
        assert second == expected_conditions

    async def test_triggers_registry_is_immutable_and_returns_defensive_copy(
        self, hass: HomeAssistant
    ) -> None:
        triggers_yaml = yaml.safe_load(
            (_COMPONENT_DIR / "triggers.yaml").read_text(encoding="utf-8")
        )
        expected_triggers = {
            FILTER_CHANGE_DUE_ENTITY_KEY: FilterChangeDueTrigger,
            FILTER_CHECK_RECOMMENDED_ENTITY_KEY: FilterCheckRecommendedTrigger,
        }
        assert isinstance(TRIGGERS, MappingProxyType)
        assert dict(TRIGGERS) == expected_triggers
        assert set(TRIGGERS) == set(triggers_yaml)
        assert is_callback(FilterChangeDueTrigger.entity_filter)
        assert is_callback(FilterCheckRecommendedTrigger.entity_filter)

        first = await async_get_triggers(hass)
        assert first == expected_triggers
        first.clear()

        second = await async_get_triggers(hass)
        assert second == expected_triggers

    def test_trigger_and_condition_match_filter_due_state(self, hass: HomeAssistant) -> None:
        entity_id = "binary_sensor.living_room_filter_change_due"
        target = {"entity_id": [entity_id]}
        trigger = FilterChangeDueTrigger(
            hass, TriggerConfig(key=_FILTER_CHANGE_DUE_KEY, target=target, options={})
        )
        condition = FilterChangeDueCondition(
            hass, ConditionConfig(target=target, options={"behavior": "any"})
        )
        state_on = State(entity_id, STATE_ON, {"device_class": BinarySensorDeviceClass.PROBLEM})
        state_off = State(entity_id, STATE_OFF, {"device_class": BinarySensorDeviceClass.PROBLEM})

        def ignore_reason(_reason: str, /, **_data: Any) -> None:
            return None

        assert trigger.is_valid_state(state_on, ignore_reason)
        assert not trigger.is_valid_state(state_off, ignore_reason)
        assert trigger.is_valid_transition(state_off, state_on)
        assert not trigger.is_valid_transition(state_on, state_on)
        assert not trigger.is_valid_transition(state_on, state_off)
        assert condition.is_valid_state(state_on)
        assert not condition.is_valid_state(state_off)

    async def test_trigger_and_condition_target_only_the_filter_sensor(
        self, hass: HomeAssistant
    ) -> None:
        registry = er.async_get(hass)
        filter_due, error = (
            registry.async_get_or_create(
                BINARY_SENSOR_DOMAIN,
                DOMAIN,
                legacy_room_entity_unique_id("unit_1", key),
                original_device_class=BinarySensorDeviceClass.PROBLEM,
            ).entity_id
            for key in (FILTER_CHANGE_DUE_ENTITY_KEY, "error_status")
        )
        entities = {filter_due, error, "sensor.living_room_humidity"}
        target = {"entity_id": sorted(entities)}
        trigger = FilterChangeDueTrigger(
            hass, TriggerConfig(key=_FILTER_CHANGE_DUE_KEY, target=target, options={})
        )
        condition = FilterChangeDueCondition(
            hass, ConditionConfig(target=target, options={"behavior": "any"})
        )

        assert trigger.entity_filter(entities) == {filter_due}
        assert condition.entity_filter(entities) == {filter_due}

    def test_filter_target_excludes_foreign_non_binary_sensor_disabled_and_unregistered(
        self, hass: HomeAssistant
    ) -> None:
        registry = er.async_get(hass)
        filter_due = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
        )
        error = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", "error_status"),
            translation_key="error_status",
        )
        foreign = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            "other_integration",
            legacy_room_entity_unique_id("unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
        )
        non_binary = registry.async_get_or_create(
            "sensor",
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
        )
        disabled = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            legacy_room_entity_unique_id("unit_2", FILTER_CHANGE_DUE_ENTITY_KEY),
            disabled_by=er.RegistryEntryDisabler.USER,
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
        )
        wrong_translation = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            legacy_room_entity_unique_id("unit_3", "custom_filter_change_due"),
            translation_key="custom_filter_change_due",
        )

        candidates = [
            filter_due.entity_id,
            error.entity_id,
            foreign.entity_id,
            non_binary.entity_id,
            disabled.entity_id,
            wrong_translation.entity_id,
            "binary_sensor.not_registered",
        ]

        assert filter_change_due_entities(hass, (entity_id for entity_id in candidates)) == {
            filter_due.entity_id
        }

        # Re-enabling a previously disabled filter sensor makes it eligible again.
        registry.async_update_entity(disabled.entity_id, disabled_by=None)
        assert filter_change_due_entities(hass, candidates) == {
            filter_due.entity_id,
            disabled.entity_id,
        }

    def test_filter_helpers_reject_registry_entry_uuids(self, hass: HomeAssistant) -> None:
        registry = er.async_get(hass)
        due_entry = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
        )
        check_entry = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", FILTER_CHECK_RECOMMENDED_ENTITY_KEY),
            translation_key=FILTER_CHECK_RECOMMENDED_ENTITY_KEY,
        )

        # EntityRegistry.async_get() resolves both canonical entity IDs and internal entry UUIDs.
        assert registry.async_get(due_entry.id) == due_entry
        assert registry.async_get(check_entry.id) == check_entry

        assert filter_change_due_entities(hass, {due_entry.id, due_entry.entity_id}) == {
            due_entry.entity_id
        }
        assert filter_change_due_entities(hass, {due_entry.id}) == set()
        assert filter_check_recommended_entities(hass, {check_entry.id, check_entry.entity_id}) == {
            check_entry.entity_id
        }
        assert filter_check_recommended_entities(hass, {check_entry.id}) == set()

    def test_filter_target_validates_subentry_exact_unique_id(self, hass: HomeAssistant) -> None:
        entry = MockConfigEntry(
            domain=DOMAIN,
            title="Meltem",
            source="user",
            version=2,
            subentries_data=[
                unit_subentry_data(
                    {
                        CONF_UNIT_KEY: "slave_2_2",
                        "name": "Living Room",
                        "slave": 2,
                        "profile": "ii_plain",
                    }
                ),
                ConfigSubentryData(
                    data={},
                    subentry_type=SUBENTRY_TYPE_UNIT,
                    title="Missing Key",
                    unique_id="3",
                ),
                ConfigSubentryData(
                    data={CONF_UNIT_KEY: "   "},
                    subentry_type=SUBENTRY_TYPE_UNIT,
                    title="Blank Key",
                    unique_id="4",
                ),
                ConfigSubentryData(
                    data={CONF_UNIT_KEY: "slave_5"},
                    subentry_type="other",
                    title="Other Subentry",
                    unique_id="5",
                ),
            ],
        )
        entry.add_to_hass(hass)
        subentries_by_title = {
            subentry.title: subentry.subentry_id for subentry in entry.subentries.values()
        }
        registry = er.async_get(hass)

        valid = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_2_2", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Living Room"],
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
        )
        wrong_unit_key = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "other_unit", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Living Room"],
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
        )
        suffix_collision = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_2_2", "custom_filter_change_due"),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Living Room"],
        )
        missing_key = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_3", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Missing Key"],
        )
        blank_key = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_4", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Blank Key"],
        )
        non_unit = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_5", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Other Subentry"],
        )

        candidates = {
            valid.entity_id,
            wrong_unit_key.entity_id,
            suffix_collision.entity_id,
            missing_key.entity_id,
            blank_key.entity_id,
            non_unit.entity_id,
        }
        assert filter_change_due_entities(hass, candidates) == {valid.entity_id}

    def test_filter_target_fallback_rejects_gateway_and_malformed_unique_ids(
        self, hass: HomeAssistant
    ) -> None:
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        registry = er.async_get(hass)

        legacy_with_entry = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
        )
        v2_without_subentry = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_2", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
        )
        gateway_shaped = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            gateway_entity_unique_id(entry.entry_id, FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
        )
        v2_empty_room_key = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            f"{entry_entity_unique_id_prefix(entry.entry_id)}_{FILTER_CHANGE_DUE_ENTITY_KEY}",
            config_entry=entry,
        )
        no_room_key = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            f"{DOMAIN}_{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )
        empty_room_key = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            f"{DOMAIN}__{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )
        blank_room_key = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            f"{DOMAIN}_   _{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )
        missing_domain_prefix = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            f"other_unit_{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )
        bare_suffix = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            f"_{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )

        candidates = {
            legacy_with_entry.entity_id,
            v2_without_subentry.entity_id,
            gateway_shaped.entity_id,
            v2_empty_room_key.entity_id,
            no_room_key.entity_id,
            empty_room_key.entity_id,
            blank_room_key.entity_id,
            missing_domain_prefix.entity_id,
            bare_suffix.entity_id,
        }
        assert filter_change_due_entities(hass, candidates) == {
            legacy_with_entry.entity_id,
            v2_without_subentry.entity_id,
        }

    async def test_trigger_and_condition_keep_matching_with_customized_device_class(
        self, hass: HomeAssistant
    ) -> None:
        registry = er.async_get(hass)
        filter_entry = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
            original_device_class=BinarySensorDeviceClass.PROBLEM,
        )
        registry.async_update_entity(
            filter_entry.entity_id, device_class=BinarySensorDeviceClass.SAFETY
        )
        gateway_connectivity = registry.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            gateway_entity_unique_id("entry", "gateway_connectivity"),
            original_device_class=BinarySensorDeviceClass.CONNECTIVITY,
        ).entity_id
        entities = {filter_entry.entity_id, gateway_connectivity, "sensor.living_room_humidity"}
        target = {"entity_id": sorted(entities)}
        trigger = FilterChangeDueTrigger(
            hass, TriggerConfig(key=_FILTER_CHANGE_DUE_KEY, target=target, options={})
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
        assert await async_setup_component(hass, DOMAIN, {})
        await hass.async_block_till_done()

        trigger_cfgs = await ha_trigger.async_validate_trigger_config(
            hass,
            cv.TRIGGER_SCHEMA(
                {
                    "trigger": _FILTER_CHANGE_DUE_KEY,
                    "target": {"device_id": "unit_device_1"},
                    "options": {"behavior": "each", "for": "00:05:00"},
                }
            ),
        )
        condition_cfg = await ha_condition.async_validate_condition_config(
            hass,
            {
                "condition": _FILTER_CHANGE_DUE_KEY,
                "target": {"device_id": "unit_device_1"},
                "options": {"behavior": "all", "for": {"minutes": 10}},
            },
        )

        assert trigger_cfgs == [
            {
                "platform": _FILTER_CHANGE_DUE_KEY,
                "target": {"device_id": ["unit_device_1"]},
                "options": {"behavior": "each", "for": timedelta(minutes=5)},
            }
        ]
        assert condition_cfg == {
            "condition": _FILTER_CHANGE_DUE_KEY,
            "target": {"device_id": ["unit_device_1"]},
            "options": {"behavior": "all", "for": timedelta(minutes=10)},
        }

        checker = await ha_condition.async_from_config(hass, condition_cfg)
        try:
            assert isinstance(checker, FilterChangeDueCondition)
        finally:
            checker.async_unload()

        with pytest.raises(vol.Invalid):
            await ha_trigger.async_validate_trigger_config(
                hass,
                cv.TRIGGER_SCHEMA(
                    {
                        "trigger": _FILTER_CHANGE_DUE_KEY,
                        "options": {"behavior": "each"},
                    }
                ),
            )
        with pytest.raises(vol.Invalid):
            await ha_condition.async_validate_condition_config(
                hass,
                {
                    "condition": _FILTER_CHANGE_DUE_KEY,
                    "target": {"device_id": "unit_device_1"},
                    "options": {"behavior": "each"},
                },
            )

    async def test_filter_condition_matches_diagnostic_entity_via_device_target(
        self, hass: HomeAssistant
    ) -> None:
        setup = _create_two_unit_filter_setup(hass)
        hass.states.async_set(setup.living_filter_entity_id, STATE_ON)

        with ExitStack() as stack:
            condition = await _setup_condition(
                stack,
                hass,
                target={"device_id": [setup.living_device_id]},
                options={"behavior": "any"},
            )
            assert condition.async_check() is True
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            assert condition.async_check() is False

            # Even with a direct entity target and a lingering state, a disabled sensor does not
            # match.
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            er.async_get(hass).async_update_entity(
                setup.living_filter_entity_id, disabled_by=er.RegistryEntryDisabler.USER
            )
            direct_condition = await _setup_condition(
                stack,
                hass,
                target={"entity_id": [setup.living_filter_entity_id]},
                options={"behavior": "any"},
            )
            direct_trigger = FilterChangeDueTrigger(
                hass,
                TriggerConfig(
                    key=_FILTER_CHANGE_DUE_KEY,
                    target={"entity_id": [setup.living_filter_entity_id]},
                    options={},
                ),
            )
            assert direct_condition.async_check() is False
            assert direct_trigger.entity_filter({setup.living_filter_entity_id}) == set()

    async def test_filter_condition_behavior_duration_and_same_device_isolation(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        freezer.move_to(datetime(2026, 10, 29, 10, 0, tzinfo=UTC))
        setup = _create_two_unit_filter_setup(hass)

        # Sibling problem sensor on the same device must not satisfy the filter condition.
        hass.states.async_set(setup.living_error_entity_id, STATE_ON)
        hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
        hass.states.async_set(setup.bedroom_filter_entity_id, STATE_OFF)

        with ExitStack() as stack:
            single_any = await _setup_condition(
                stack,
                hass,
                target={"device_id": [setup.living_device_id]},
                options={"behavior": "any"},
            )
            both_any = await _setup_condition(
                stack,
                hass,
                target={"device_id": [setup.living_device_id, setup.bedroom_device_id]},
                options={"behavior": "any"},
            )
            both_all = await _setup_condition(
                stack,
                hass,
                target={"device_id": [setup.living_device_id, setup.bedroom_device_id]},
                options={"behavior": "all"},
            )
            duration_any = await _setup_condition(
                stack,
                hass,
                target={"device_id": [setup.living_device_id]},
                options={"behavior": "any", "for": timedelta(minutes=5)},
            )

            assert single_any.needs_polling is False
            assert duration_any.needs_polling is True
            assert duration_any._needs_duration_tracking is False
            assert single_any.async_check() is False

            for excluded_state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                hass.states.async_set(setup.living_filter_entity_id, excluded_state)
                assert single_any.async_check() is False

            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            assert single_any.async_check() is True
            assert both_any.async_check() is True
            assert both_all.async_check() is False
            assert duration_any.async_check() is False

            # Attribute-only updates while on must not reset the `for:` duration anchor.
            freezer.tick(timedelta(minutes=4))
            hass.states.async_set(
                setup.living_filter_entity_id, STATE_ON, {"friendly_name": "Living Filter"}
            )
            assert duration_any.async_check() is False

            freezer.tick(timedelta(minutes=1))
            assert duration_any.async_check() is True

            hass.states.async_set(setup.bedroom_filter_entity_id, STATE_ON)
            assert both_all.async_check() is True

    async def test_filter_trigger_lifecycle_sibling_isolation_excluded_states_and_unload(
        self, hass: HomeAssistant
    ) -> None:
        setup = _create_two_unit_filter_setup(hass)
        hass.states.async_set(setup.living_error_entity_id, STATE_OFF)
        hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
        hass.states.async_set(setup.bedroom_filter_entity_id, STATE_ON)

        with ExitStack() as stack:
            living = await _attach_trigger_recorder(
                stack,
                hass,
                target={"device_id": [setup.living_device_id]},
            )
            bedroom = await _attach_trigger_recorder(
                stack,
                hass,
                target={"device_id": [setup.bedroom_device_id]},
            )

            await hass.async_block_till_done()
            # Already-on sensor does not fire on attach.
            assert bedroom.calls == []

            # Sibling problem sensor on the same device must not fire the filter trigger.
            hass.states.async_set(setup.living_error_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert living.calls == []

            # Diagnostic filter_change_due sensor fires on off -> on via device target.
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert len(living.calls) == 1
            assert living.calls[0]["entity_id"] == setup.living_filter_entity_id
            assert living.calls[0]["from_state"].state == STATE_OFF
            assert living.calls[0]["to_state"].state == STATE_ON
            assert living.calls[0]["for"] is None

            # Attribute-only update while already on does not re-fire.
            hass.states.async_set(
                setup.living_filter_entity_id, STATE_ON, {"friendly_name": "Living Filter"}
            )
            await hass.async_block_till_done()
            assert len(living.calls) == 1

            # Recovery from unavailable/unknown to on must not spuriously fire.
            for excluded_state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                hass.states.async_set(setup.living_filter_entity_id, excluded_state)
                await hass.async_block_till_done()
                hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
                await hass.async_block_till_done()
            assert len(living.calls) == 1

            # Disabling the entity in the registry stops tracking until re-enabled.
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            ent_reg = er.async_get(hass)
            ent_reg.async_update_entity(
                setup.living_filter_entity_id, disabled_by=er.RegistryEntryDisabler.USER
            )
            await hass.async_block_till_done()

            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert len(living.calls) == 1

            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            ent_reg.async_update_entity(setup.living_filter_entity_id, disabled_by=None)
            await hass.async_block_till_done()

            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert len(living.calls) == 2

            # Unsubscribing cleanly detaches state listeners.
            living.unsubscribe()
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert len(living.calls) == 2
            assert bedroom.calls == []

    async def test_filter_trigger_behaviors_each_first_and_all(self, hass: HomeAssistant) -> None:
        setup = _create_two_unit_filter_setup(hass)
        # Sibling problem sensor stays on and must never count toward any trigger behavior.
        hass.states.async_set(setup.living_error_entity_id, STATE_ON)
        hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
        hass.states.async_set(setup.bedroom_filter_entity_id, STATE_OFF)

        both_devices = {"device_id": [setup.living_device_id, setup.bedroom_device_id]}
        with ExitStack() as stack:
            each = await _attach_trigger_recorder(
                stack, hass, target=both_devices, options={"behavior": "each"}
            )
            first = await _attach_trigger_recorder(
                stack, hass, target=both_devices, options={"behavior": "first"}
            )
            all_units = await _attach_trigger_recorder(
                stack, hass, target=both_devices, options={"behavior": "all"}
            )

            # First unit becomes due: each and first fire, all waits for the second unit.
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert [c["entity_id"] for c in each.calls] == [setup.living_filter_entity_id]
            assert [c["entity_id"] for c in first.calls] == [setup.living_filter_entity_id]
            assert all_units.calls == []

            # Second unit becomes due: each and all fire, first does not re-fire.
            hass.states.async_set(setup.bedroom_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert [c["entity_id"] for c in each.calls] == [
                setup.living_filter_entity_id,
                setup.bedroom_filter_entity_id,
            ]
            assert [c["entity_id"] for c in first.calls] == [setup.living_filter_entity_id]
            assert [c["entity_id"] for c in all_units.calls] == [setup.bedroom_filter_entity_id]

            # Living room clears and becomes due again while bedroom stays due:
            # each and all fire again, first stays at 1.
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert [c["entity_id"] for c in each.calls] == [
                setup.living_filter_entity_id,
                setup.bedroom_filter_entity_id,
                setup.living_filter_entity_id,
            ]
            assert [c["entity_id"] for c in first.calls] == [setup.living_filter_entity_id]
            assert [c["entity_id"] for c in all_units.calls] == [
                setup.bedroom_filter_entity_id,
                setup.living_filter_entity_id,
            ]

            # Once all targeted units clear, the next unit to become due fires `first` again.
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            hass.states.async_set(setup.bedroom_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            hass.states.async_set(setup.bedroom_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert [c["entity_id"] for c in each.calls] == [
                setup.living_filter_entity_id,
                setup.bedroom_filter_entity_id,
                setup.living_filter_entity_id,
                setup.bedroom_filter_entity_id,
            ]
            assert [c["entity_id"] for c in first.calls] == [
                setup.living_filter_entity_id,
                setup.bedroom_filter_entity_id,
            ]
            assert [c["entity_id"] for c in all_units.calls] == [
                setup.bedroom_filter_entity_id,
                setup.living_filter_entity_id,
            ]

    async def test_filter_trigger_for_duration_cancellation_and_unload(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        freezer.move_to(datetime(2026, 10, 29, 10, 0, tzinfo=UTC))
        setup = _create_two_unit_filter_setup(hass)
        hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)

        duration = timedelta(minutes=5)
        with ExitStack() as stack:
            living = await _attach_trigger_recorder(
                stack,
                hass,
                target={"device_id": [setup.living_device_id]},
                options={"behavior": "each", "for": duration},
            )

            # 1. Fires only after the full `for:` duration has elapsed.
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()

            freezer.tick(timedelta(minutes=4))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            assert living.calls == []

            freezer.tick(timedelta(minutes=1))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            assert len(living.calls) == 1
            assert living.calls[0]["entity_id"] == setup.living_filter_entity_id
            assert living.calls[0]["for"] == duration

            # 2. Reverting to off before the duration elapses cancels the pending timer.
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()

            freezer.tick(timedelta(minutes=3))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()

            freezer.tick(timedelta(minutes=3))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            assert len(living.calls) == 1

            # 3. Disabling the entity while a duration timer is pending cancels it.
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            freezer.tick(timedelta(minutes=2))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()

            ent_reg = er.async_get(hass)
            ent_reg.async_update_entity(
                setup.living_filter_entity_id, disabled_by=er.RegistryEntryDisabler.USER
            )
            await hass.async_block_till_done()

            freezer.tick(timedelta(minutes=5))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            assert len(living.calls) == 1

            # 4. Unsubscribing while a duration timer is pending cancels it cleanly.
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            ent_reg.async_update_entity(setup.living_filter_entity_id, disabled_by=None)
            await hass.async_block_till_done()
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()

            freezer.tick(timedelta(minutes=2))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            living.unsubscribe()

            freezer.tick(timedelta(minutes=5))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            assert len(living.calls) == 1

    async def test_filter_check_recommended_trigger_and_condition_isolation(
        self, hass: HomeAssistant
    ) -> None:
        assert is_callback(filter_check_recommended_entities)
        setup = _create_two_unit_filter_setup(hass)
        ent_reg = er.async_get(hass)
        entry = hass.config_entries.async_entries(DOMAIN)[0]
        living_subentry = next(
            sub.subentry_id for sub in entry.subentries.values() if sub.title == "Living Room"
        )
        living_check = ent_reg.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_1", FILTER_CHECK_RECOMMENDED_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=living_subentry,
            device_id=setup.living_device_id,
            entity_category=EntityCategory.DIAGNOSTIC,
            translation_key=FILTER_CHECK_RECOMMENDED_ENTITY_KEY,
        )

        # Sibling filter_change_due and error_status must not match filter_check_recommended.
        candidates = {
            living_check.entity_id,
            setup.living_filter_entity_id,
            setup.living_error_entity_id,
        }
        assert filter_check_recommended_entities(hass, candidates) == {living_check.entity_id}
        assert filter_change_due_entities(hass, candidates) == {setup.living_filter_entity_id}

        hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
        hass.states.async_set(living_check.entity_id, STATE_OFF)

        condition = FilterCheckRecommendedCondition(
            hass,
            ConditionConfig(
                target={"device_id": [setup.living_device_id]},
                options={"behavior": "any"},
            ),
        )
        await condition.async_setup()
        calls: list[dict[str, Any]] = []

        async def _action(run_variables: dict[str, Any], context: Context | None = None) -> None:
            calls.append(run_variables)

        trigger = FilterCheckRecommendedTrigger(
            hass,
            TriggerConfig(
                key=_FILTER_CHECK_RECOMMENDED_KEY,
                target={"device_id": [setup.living_device_id]},
                options={"behavior": "each"},
            ),
        )
        unsub = await trigger.async_attach_action(
            _action, lambda payload, desc: {**payload, "description": desc}
        )
        try:
            assert condition.async_check() is False
            hass.states.async_set(living_check.entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert condition.async_check() is True
            assert [c["entity_id"] for c in calls] == [living_check.entity_id]

            # Disabling the entity excludes it from matching.
            ent_reg.async_update_entity(
                living_check.entity_id, disabled_by=er.RegistryEntryDisabler.USER
            )
            assert filter_check_recommended_entities(hass, candidates) == set()
        finally:
            unsub()
            condition.async_unload()

    async def test_filter_conditions_all_behavior_requires_non_empty_states(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        """Verify behavior='all' returns False on empty/disabled/unavailable entity sets."""
        freezer.move_to(datetime(2026, 10, 29, 10, 0, tzinfo=UTC))
        setup = _create_two_unit_filter_setup(hass)
        ent_reg = er.async_get(hass)
        entry = hass.config_entries.async_entries(DOMAIN)[0]
        subentries_by_title = {sub.title: sub.subentry_id for sub in entry.subentries.values()}

        # Register filter_check_recommended disabled by default (matching real setup).
        living_check = ent_reg.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_1", FILTER_CHECK_RECOMMENDED_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Living Room"],
            device_id=setup.living_device_id,
            entity_category=EntityCategory.DIAGNOSTIC,
            disabled_by=er.RegistryEntryDisabler.INTEGRATION,
            translation_key=FILTER_CHECK_RECOMMENDED_ENTITY_KEY,
        )
        bedroom_check = ent_reg.async_get_or_create(
            BINARY_SENSOR_DOMAIN,
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_2", FILTER_CHECK_RECOMMENDED_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Bedroom"],
            device_id=setup.bedroom_device_id,
            entity_category=EntityCategory.DIAGNOSTIC,
            disabled_by=er.RegistryEntryDisabler.INTEGRATION,
            translation_key=FILTER_CHECK_RECOMMENDED_ENTITY_KEY,
        )

        both_devices = {"device_id": [setup.living_device_id, setup.bedroom_device_id]}
        with ExitStack() as stack:
            due_all = await _setup_condition(
                stack, hass, target=both_devices, options={"behavior": "all"}
            )
            due_all_for = await _setup_condition(
                stack,
                hass,
                target=both_devices,
                options={"behavior": "all", "for": timedelta(minutes=5)},
            )
            check_all = FilterCheckRecommendedCondition(
                hass, ConditionConfig(target=both_devices, options={"behavior": "all"})
            )
            await check_all.async_setup()
            stack.callback(check_all.async_unload)

            check_all_for = FilterCheckRecommendedCondition(
                hass,
                ConditionConfig(
                    target=both_devices,
                    options={"behavior": "all", "for": timedelta(minutes=5)},
                ),
            )
            await check_all_for.async_setup()
            stack.callback(check_all_for.async_unload)

            # Empty / missing states and unavailable states must never evaluate vacuously True.
            assert due_all.async_check() is False
            assert due_all_for.async_check() is False
            assert check_all.async_check() is False
            assert check_all_for.async_check() is False

            hass.states.async_set(setup.living_filter_entity_id, STATE_UNAVAILABLE)
            hass.states.async_set(setup.bedroom_filter_entity_id, STATE_UNKNOWN)
            assert due_all.async_check() is False
            assert due_all_for.async_check() is False

            # Even with lingering states on disabled entities, disabled entities yield False.
            hass.states.async_set(living_check.entity_id, STATE_ON)
            hass.states.async_set(bedroom_check.entity_id, STATE_ON)
            assert check_all.async_check() is False
            assert check_all_for.async_check() is False

            # Enabling filter_check_recommended entities allows behavior='all' to succeed.
            ent_reg.async_update_entity(living_check.entity_id, disabled_by=None)
            ent_reg.async_update_entity(bedroom_check.entity_id, disabled_by=None)
            hass.states.async_set(living_check.entity_id, STATE_ON)
            hass.states.async_set(bedroom_check.entity_id, STATE_OFF)
            assert check_all.async_check() is False

            hass.states.async_set(bedroom_check.entity_id, STATE_ON)
            assert check_all.async_check() is True
            assert check_all_for.async_check() is False

            # FilterChangeDueCondition with all enabled matching entities on + duration.
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            hass.states.async_set(setup.bedroom_filter_entity_id, STATE_ON)
            assert due_all.async_check() is True
            assert due_all_for.async_check() is False

            freezer.tick(timedelta(minutes=5))
            assert due_all_for.async_check() is True
            assert check_all_for.async_check() is True
