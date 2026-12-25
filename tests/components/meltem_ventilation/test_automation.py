"""Tests for purpose-specific automation triggers and conditions."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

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
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.automation import DomainSpec
from homeassistant.helpers.condition import ConditionConfig
from homeassistant.helpers.trigger import TriggerConfig
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.meltem_ventilation.automation import (
    FILTER_CHANGE_DUE_DOMAIN_SPECS,
    FILTER_CHANGE_DUE_ENTITY_KEY,
    filter_change_due_entities,
)
from custom_components.meltem_ventilation.condition import (
    CONDITIONS,
    FilterChangeDueCondition,
    async_get_conditions,
)
from custom_components.meltem_ventilation.const import (
    CONF_UNIT_KEY,
    DOMAIN,
    SUBENTRY_TYPE_UNIT,
)
from custom_components.meltem_ventilation.identifiers import (
    gateway_entity_unique_id,
    legacy_room_entity_unique_id,
    room_entity_unique_id,
)
from custom_components.meltem_ventilation.trigger import (
    TRIGGERS,
    FilterChangeDueTrigger,
    async_get_triggers,
)
from custom_components.meltem_ventilation.units import unit_subentry_data

_COMPONENT_DIR = Path(__file__).resolve().parents[3] / "custom_components" / "meltem_ventilation"


@dataclass(frozen=True, slots=True)
class _TwoUnitFilterSetup:
    """Two configured Meltem units with diagnostic filter sensors and a sibling problem sensor."""

    living_device_id: str
    bedroom_device_id: str
    living_filter_entity_id: str
    living_error_entity_id: str
    bedroom_filter_entity_id: str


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
        "binary_sensor",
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
        "binary_sensor",
        DOMAIN,
        room_entity_unique_id(entry.entry_id, "unit_1", "error_status"),
        config_entry=entry,
        config_subentry_id=subentries_by_title["Living Room"],
        device_id=living_device.id,
        original_device_class=BinarySensorDeviceClass.PROBLEM,
        translation_key="error_status",
    )
    bedroom_filter = ent_reg.async_get_or_create(
        "binary_sensor",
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


async def _attach_trigger_recorder(
    hass: HomeAssistant,
    target: dict[str, Any],
    options: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], CALLBACK_TYPE]:
    """Attach a ``FilterChangeDueTrigger`` and record every fired payload."""
    calls: list[dict[str, Any]] = []

    async def _action(run_variables: dict[str, Any], context: Context | None = None) -> None:
        calls.append(run_variables)

    def _build_payload(extra_trigger_payload: dict[str, Any], description: str) -> dict[str, Any]:
        return {**extra_trigger_payload, "description": description}

    trigger = FilterChangeDueTrigger(
        hass,
        TriggerConfig(
            key=f"{DOMAIN}.{FILTER_CHANGE_DUE_ENTITY_KEY}",
            target=target,
            options=options or {},
        ),
    )
    unsub = await trigger.async_attach_action(_action, _build_payload)
    return calls, unsub


class TestPurposeSpecificAutomation:
    def test_domain_specs_is_immutable_and_allows_customized_device_class(self) -> None:
        assert dict(FILTER_CHANGE_DUE_DOMAIN_SPECS) == {BINARY_SENSOR_DOMAIN: DomainSpec()}
        with pytest.raises(TypeError):
            FILTER_CHANGE_DUE_DOMAIN_SPECS["sensor"] = DomainSpec()  # type: ignore[index]

    async def test_filter_change_platforms_register_the_expected_key(
        self, hass: HomeAssistant
    ) -> None:
        assert set(await async_get_triggers(hass)) == {FILTER_CHANGE_DUE_ENTITY_KEY}
        assert set(await async_get_conditions(hass)) == {FILTER_CHANGE_DUE_ENTITY_KEY}

    async def test_conditions_registry_is_immutable_and_returns_defensive_copy(
        self, hass: HomeAssistant
    ) -> None:
        conditions_yaml = yaml.safe_load(
            (_COMPONENT_DIR / "conditions.yaml").read_text(encoding="utf-8")
        )
        assert dict(CONDITIONS) == {FILTER_CHANGE_DUE_ENTITY_KEY: FilterChangeDueCondition}
        assert set(CONDITIONS) == set(conditions_yaml)
        assert is_callback(FilterChangeDueCondition.entity_filter)

        with pytest.raises(TypeError):
            CONDITIONS["extra"] = FilterChangeDueCondition  # type: ignore[index]

        first = await async_get_conditions(hass)
        assert first == {FILTER_CHANGE_DUE_ENTITY_KEY: FilterChangeDueCondition}
        first.clear()

        second = await async_get_conditions(hass)
        assert second == {FILTER_CHANGE_DUE_ENTITY_KEY: FilterChangeDueCondition}

    async def test_triggers_registry_is_immutable_and_returns_defensive_copy(
        self, hass: HomeAssistant
    ) -> None:
        triggers_yaml = yaml.safe_load(
            (_COMPONENT_DIR / "triggers.yaml").read_text(encoding="utf-8")
        )
        assert dict(TRIGGERS) == {FILTER_CHANGE_DUE_ENTITY_KEY: FilterChangeDueTrigger}
        assert set(TRIGGERS) == set(triggers_yaml)
        assert triggers_yaml[FILTER_CHANGE_DUE_ENTITY_KEY]["fields"] == {
            "behavior": {
                "required": True,
                "default": "each",
                "selector": {"automation_behavior": {"mode": "trigger"}},
            },
            "for": {
                "required": True,
                "default": "00:00:00",
                "selector": {"duration": None},
            },
        }
        assert is_callback(FilterChangeDueTrigger.entity_filter)

        with pytest.raises(TypeError):
            TRIGGERS["extra"] = FilterChangeDueTrigger  # type: ignore[index]

        first = await async_get_triggers(hass)
        assert first == {FILTER_CHANGE_DUE_ENTITY_KEY: FilterChangeDueTrigger}
        first.clear()

        second = await async_get_triggers(hass)
        assert second == {FILTER_CHANGE_DUE_ENTITY_KEY: FilterChangeDueTrigger}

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
                legacy_room_entity_unique_id("unit_1", key),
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

    def test_filter_target_excludes_foreign_non_binary_sensor_disabled_and_unregistered(
        self, hass: HomeAssistant
    ) -> None:
        registry = er.async_get(hass)
        filter_due = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
        )
        error = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", "error_status"),
            translation_key="error_status",
        )
        foreign = registry.async_get_or_create(
            "binary_sensor",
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
            "binary_sensor",
            DOMAIN,
            legacy_room_entity_unique_id("unit_2", FILTER_CHANGE_DUE_ENTITY_KEY),
            disabled_by=er.RegistryEntryDisabler.USER,
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
        )
        wrong_translation = registry.async_get_or_create(
            "binary_sensor",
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
            "binary_sensor",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_2_2", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Living Room"],
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
        )
        suffix_collision = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_2_2", "custom_filter_change_due"),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Living Room"],
        )
        missing_key = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_3", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Missing Key"],
        )
        blank_key = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_4", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Blank Key"],
        )
        non_unit = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_5", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentries_by_title["Other Subentry"],
        )

        candidates = {
            valid.entity_id,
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
            "binary_sensor",
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
        )
        v2_without_subentry = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_2", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
        )
        gateway_shaped = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            gateway_entity_unique_id(entry.entry_id, FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
        )
        no_room_key = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}_{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )
        empty_room_key = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}__{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )
        blank_room_key = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}_   _{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )
        missing_domain_prefix = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"other_unit_{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )
        bare_suffix = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"_{FILTER_CHANGE_DUE_ENTITY_KEY}",
        )

        candidates = {
            legacy_with_entry.entity_id,
            v2_without_subentry.entity_id,
            gateway_shaped.entity_id,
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
            "binary_sensor",
            DOMAIN,
            legacy_room_entity_unique_id("unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
            original_device_class=BinarySensorDeviceClass.PROBLEM,
        )
        registry.async_update_entity(
            filter_entry.entity_id, device_class=BinarySensorDeviceClass.SAFETY
        )
        gateway_connectivity = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            gateway_entity_unique_id("entry", "gateway_connectivity"),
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
        device = dr.async_get(hass).async_get_or_create(
            config_entry_id=entry.entry_id,
            config_subentry_id=subentry_id,
            identifiers={(DOMAIN, "unit_1")},
            name="Living Room",
        )
        filter_entry = er.async_get(hass).async_get_or_create(
            "binary_sensor",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_1", FILTER_CHANGE_DUE_ENTITY_KEY),
            config_entry=entry,
            config_subentry_id=subentry_id,
            device_id=device.id,
            entity_category=EntityCategory.DIAGNOSTIC,
            original_device_class=BinarySensorDeviceClass.PROBLEM,
            translation_key=FILTER_CHANGE_DUE_ENTITY_KEY,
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

        # Even with a direct entity target and a lingering state, a disabled sensor does not match.
        hass.states.async_set(filter_entry.entity_id, STATE_ON)
        er.async_get(hass).async_update_entity(
            filter_entry.entity_id, disabled_by=er.RegistryEntryDisabler.USER
        )
        direct_condition = FilterChangeDueCondition(
            hass,
            ConditionConfig(
                target={"entity_id": [filter_entry.entity_id]},
                options={"behavior": "any"},
            ),
        )
        direct_trigger = FilterChangeDueTrigger(
            hass,
            TriggerConfig(
                key=f"{DOMAIN}.filter_change_due",
                target={"entity_id": [filter_entry.entity_id]},
                options={},
            ),
        )
        assert direct_condition._async_check() is False
        assert direct_trigger.entity_filter({filter_entry.entity_id}) == set()

    async def test_filter_condition_behavior_duration_and_same_device_isolation(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        freezer.move_to(datetime(2026, 10, 29, 10, 0, tzinfo=UTC))
        setup = _create_two_unit_filter_setup(hass)

        # Sibling problem sensor on the same device must not satisfy the filter condition.
        hass.states.async_set(setup.living_error_entity_id, STATE_ON)
        hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
        hass.states.async_set(setup.bedroom_filter_entity_id, STATE_OFF)

        single_any = FilterChangeDueCondition(
            hass,
            ConditionConfig(
                target={"device_id": [setup.living_device_id]},
                options={"behavior": "any"},
            ),
        )
        both_any = FilterChangeDueCondition(
            hass,
            ConditionConfig(
                target={"device_id": [setup.living_device_id, setup.bedroom_device_id]},
                options={"behavior": "any"},
            ),
        )
        both_all = FilterChangeDueCondition(
            hass,
            ConditionConfig(
                target={"device_id": [setup.living_device_id, setup.bedroom_device_id]},
                options={"behavior": "all"},
            ),
        )
        duration_any = FilterChangeDueCondition(
            hass,
            ConditionConfig(
                target={"device_id": [setup.living_device_id]},
                options={"behavior": "any", "for": timedelta(minutes=5)},
            ),
        )
        for cond in (single_any, both_any, both_all, duration_any):
            await cond.async_setup()

        try:
            assert single_any.async_check() is False

            for excluded_state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                hass.states.async_set(setup.living_filter_entity_id, excluded_state)
                assert single_any.async_check() is False

            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            assert single_any.async_check() is True
            assert both_any.async_check() is True
            assert both_all.async_check() is False
            assert duration_any._needs_duration_tracking is False
            assert duration_any.async_check() is False

            freezer.tick(timedelta(minutes=5))
            assert duration_any.async_check() is True

            hass.states.async_set(setup.bedroom_filter_entity_id, STATE_ON)
            assert both_all.async_check() is True
        finally:
            for cond in (single_any, both_any, both_all, duration_any):
                cond.async_unload()

    async def test_filter_trigger_lifecycle_sibling_isolation_excluded_states_and_unload(
        self, hass: HomeAssistant
    ) -> None:
        setup = _create_two_unit_filter_setup(hass)
        hass.states.async_set(setup.living_error_entity_id, STATE_OFF)
        hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
        hass.states.async_set(setup.bedroom_filter_entity_id, STATE_ON)

        living_calls, unsub_living = await _attach_trigger_recorder(
            hass,
            target={"device_id": [setup.living_device_id]},
        )
        bedroom_calls, unsub_bedroom = await _attach_trigger_recorder(
            hass,
            target={"device_id": [setup.bedroom_device_id]},
        )

        try:
            await hass.async_block_till_done()
            # Already-on sensor does not fire on attach.
            assert bedroom_calls == []

            # Sibling problem sensor on the same device must not fire the filter trigger.
            hass.states.async_set(setup.living_error_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert living_calls == []

            # Diagnostic filter_change_due sensor fires on off -> on via device target.
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert len(living_calls) == 1
            assert living_calls[0]["entity_id"] == setup.living_filter_entity_id
            assert living_calls[0]["from_state"].state == STATE_OFF
            assert living_calls[0]["to_state"].state == STATE_ON
            assert living_calls[0]["for"] is None

            # Attribute-only update while already on does not re-fire.
            hass.states.async_set(
                setup.living_filter_entity_id, STATE_ON, {"friendly_name": "Living Filter"}
            )
            await hass.async_block_till_done()
            assert len(living_calls) == 1

            # Recovery from unavailable/unknown to on must not spuriously fire.
            for excluded_state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                hass.states.async_set(setup.living_filter_entity_id, excluded_state)
                await hass.async_block_till_done()
                hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
                await hass.async_block_till_done()
            assert len(living_calls) == 1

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
            assert len(living_calls) == 1

            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            ent_reg.async_update_entity(setup.living_filter_entity_id, disabled_by=None)
            await hass.async_block_till_done()

            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert len(living_calls) == 2

            # Unsubscribing cleanly detaches state listeners.
            unsub_living()
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert len(living_calls) == 2
        finally:
            unsub_living()
            unsub_bedroom()

    async def test_filter_trigger_behaviors_each_first_and_all(self, hass: HomeAssistant) -> None:
        setup = _create_two_unit_filter_setup(hass)
        # Sibling problem sensor stays on and must never count toward any trigger behavior.
        hass.states.async_set(setup.living_error_entity_id, STATE_ON)
        hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
        hass.states.async_set(setup.bedroom_filter_entity_id, STATE_OFF)

        both_devices = {"device_id": [setup.living_device_id, setup.bedroom_device_id]}
        each_calls, unsub_each = await _attach_trigger_recorder(
            hass, target=both_devices, options={"behavior": "each"}
        )
        first_calls, unsub_first = await _attach_trigger_recorder(
            hass, target=both_devices, options={"behavior": "first"}
        )
        all_calls, unsub_all = await _attach_trigger_recorder(
            hass, target=both_devices, options={"behavior": "all"}
        )

        try:
            # First unit becomes due: each and first fire, all waits for the second unit.
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert [c["entity_id"] for c in each_calls] == [setup.living_filter_entity_id]
            assert [c["entity_id"] for c in first_calls] == [setup.living_filter_entity_id]
            assert all_calls == []

            # Second unit becomes due: each and all fire, first does not re-fire.
            hass.states.async_set(setup.bedroom_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert [c["entity_id"] for c in each_calls] == [
                setup.living_filter_entity_id,
                setup.bedroom_filter_entity_id,
            ]
            assert [c["entity_id"] for c in first_calls] == [setup.living_filter_entity_id]
            assert [c["entity_id"] for c in all_calls] == [setup.bedroom_filter_entity_id]

            # Living room clears and becomes due again while bedroom stays due:
            # each and all fire again, first stays at 1.
            hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)
            await hass.async_block_till_done()
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()
            assert [c["entity_id"] for c in each_calls] == [
                setup.living_filter_entity_id,
                setup.bedroom_filter_entity_id,
                setup.living_filter_entity_id,
            ]
            assert [c["entity_id"] for c in first_calls] == [setup.living_filter_entity_id]
            assert [c["entity_id"] for c in all_calls] == [
                setup.bedroom_filter_entity_id,
                setup.living_filter_entity_id,
            ]
        finally:
            unsub_each()
            unsub_first()
            unsub_all()

    async def test_filter_trigger_for_duration_cancellation_and_unload(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        freezer.move_to(datetime(2026, 10, 29, 10, 0, tzinfo=UTC))
        setup = _create_two_unit_filter_setup(hass)
        hass.states.async_set(setup.living_filter_entity_id, STATE_OFF)

        duration = timedelta(minutes=5)
        calls, unsub = await _attach_trigger_recorder(
            hass,
            target={"device_id": [setup.living_device_id]},
            options={"behavior": "each", "for": duration},
        )

        try:
            # 1. Fires only after the full `for:` duration has elapsed.
            hass.states.async_set(setup.living_filter_entity_id, STATE_ON)
            await hass.async_block_till_done()

            freezer.tick(timedelta(minutes=4))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            assert calls == []

            freezer.tick(timedelta(minutes=1))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            assert len(calls) == 1
            assert calls[0]["entity_id"] == setup.living_filter_entity_id
            assert calls[0]["for"] == duration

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
            assert len(calls) == 1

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
            assert len(calls) == 1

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
            unsub()

            freezer.tick(timedelta(minutes=5))
            async_fire_time_changed(hass)
            await hass.async_block_till_done()
            assert len(calls) == 1
        finally:
            unsub()
