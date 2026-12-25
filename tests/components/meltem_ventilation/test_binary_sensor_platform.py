"""Tests for binary sensor entity creation, is_on property, and metadata."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import replace
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock, patch

import pytest
from homeassistant.components.binary_sensor import BinarySensorDeviceClass
from homeassistant.const import EntityCategory
from homeassistant.helpers.entity import Entity

from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    DATA_HEALTH_DESCRIPTION,
    MeltemBinarySensorEntity,
    MeltemDataHealthBinarySensor,
    MeltemGatewayConnectivitySensor,
    MeltemRoomConnectivitySensor,
    async_setup_entry,
)
from custom_components.meltem_ventilation.const import DOMAIN, READ_GROUP_ENTITY_KEYS
from custom_components.meltem_ventilation.models import RoomConfig, RoomState

from .common import TEST_ENTRY_ID, mock_coordinator

# ---------------------------------------------------------------------------
#  Helpers
# ---------------------------------------------------------------------------

_ROOM = RoomConfig(
    key="unit_1",
    name="Unit 1",
    profile="ii_plain",
    slave=2,
    preview="basic",
    product_id=116852,
)
_DESCRIPTIONS = {description.key: description for description in BINARY_SENSOR_DESCRIPTIONS}


def _entity(coordinator: MagicMock, key: str) -> MeltemBinarySensorEntity:
    return MeltemBinarySensorEntity(coordinator, _ROOM, _DESCRIPTIONS[key])


# ---------------------------------------------------------------------------
#  Entity creation and metadata
# ---------------------------------------------------------------------------


class TestBinarySensorEntityCreation:
    def test_unique_id_format(self) -> None:
        entity = _entity(mock_coordinator(), "error_status")
        assert entity.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_error_status"

    def test_device_info(self) -> None:
        coordinator = mock_coordinator(data={"unit_1": RoomState(software_version=7)})
        info = _entity(coordinator, "error_status").device_info
        assert info.identifiers == {(DOMAIN, "unit_1")}
        assert info.manufacturer == "Meltem"
        assert info.sw_version == "7"
        assert info.hw_version == "116852"

    def test_data_health_entity_reports_group_details(self) -> None:
        coordinator = mock_coordinator(data={"unit_1": RoomState()})
        coordinator.data_health_stale.return_value = True
        coordinator.data_health_attributes.return_value = {
            "flow": {
                "last_successful_read": "2026-09-30T12:00:00+00:00",
                "consecutive_failures": 3,
                "last_error": "airflow block read failed",
            },
            "writes": {},
        }

        entity = MeltemDataHealthBinarySensor(coordinator, _ROOM)

        assert entity.entity_description is DATA_HEALTH_DESCRIPTION
        assert entity.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_data_health"
        assert entity.is_on is True
        assert entity.available is True
        flow = entity.extra_state_attributes["flow"]
        assert isinstance(flow, dict)
        assert flow["consecutive_failures"] == 3
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.device_class is BinarySensorDeviceClass.PROBLEM
        assert entity.entity_registry_enabled_default is True

    def test_data_health_details_stay_out_of_the_recorder(self) -> None:
        """The timestamps change on every poll."""
        entity = MeltemDataHealthBinarySensor(mock_coordinator(), _ROOM)

        assert entity._unrecorded_attributes == frozenset({*READ_GROUP_ENTITY_KEYS, "writes"})

    async def test_async_setup_entry_filters_room_entities_and_attaches_subentries(self) -> None:
        full_room = replace(_ROOM, key="unit_1", subentry_id="sub_1")
        minimal_room = replace(
            _ROOM,
            key="unit_2",
            name="Unit 2",
            slave=3,
            subentry_id="sub_2",
            supported_entity_keys=frozenset({"error_status"}),
        )
        coordinator = mock_coordinator()
        coordinator.rooms = [full_room, minimal_room]
        entry: Any = SimpleNamespace(
            entry_id=TEST_ENTRY_ID,
            runtime_data=SimpleNamespace(coordinator=coordinator),
        )
        added: list[tuple[list[Entity], str | None]] = []

        def _add_entities(
            new_entities: Iterable[Entity],
            update_before_add: bool = False,
            *,
            config_subentry_id: str | None = None,
        ) -> None:
            added.append((list(new_entities), config_subentry_id))

        await async_setup_entry(MagicMock(), entry, _add_entities)

        assert len(added) == 3
        gateway_entities, gateway_subentry = added[0]
        assert gateway_subentry is None
        assert [type(entity) for entity in gateway_entities] == [MeltemGatewayConnectivitySensor]

        full_entities, full_subentry = added[1]
        assert full_subentry == "sub_1"
        assert {entity.unique_id for entity in full_entities} == {
            f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_{key}"
            for key in (
                "error_status",
                "frost_protection_active",
                "filter_change_due",
                "rf_comm_status",
                "device_fault",
                "value_error_status",
                "data_health",
                "connectivity",
            )
        }

        minimal_entities, minimal_subentry = added[2]
        assert minimal_subentry == "sub_2"
        assert [entity.unique_id for entity in minimal_entities] == [
            f"{DOMAIN}_{TEST_ENTRY_ID}_unit_2_error_status"
        ]

    @pytest.mark.parametrize("has_data", [False, True])
    @pytest.mark.parametrize("update_success", [False, True])
    def test_data_health_stays_available_without_successful_updates(
        self, has_data: bool, update_success: bool
    ) -> None:
        coordinator = mock_coordinator(data={"unit_1": RoomState()} if has_data else {})
        coordinator.last_update_success = update_success
        coordinator.room_available.return_value = False

        assert MeltemDataHealthBinarySensor(coordinator, _ROOM).available is True


# ---------------------------------------------------------------------------
#  State
# ---------------------------------------------------------------------------


class TestGatewayConnectivity:
    @pytest.mark.parametrize("connected", [None, False, True])
    def test_room_connectivity_stays_visible_when_room_unavailable(
        self, connected: bool | None
    ) -> None:
        coordinator = mock_coordinator()
        coordinator.last_update_success = False
        coordinator.room_available.return_value = False
        coordinator.room_connectivity.return_value = connected
        entity = MeltemRoomConnectivitySensor(coordinator, _ROOM)
        assert entity.available is True
        assert entity.is_on is connected
        assert entity.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_connectivity"
        assert entity.device_class is BinarySensorDeviceClass.CONNECTIVITY
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.entity_registry_enabled_default is True

    @pytest.mark.parametrize(
        ("age", "expected"), [(None, None), (0.0, True), (30.0, True), (30.1, False)]
    )
    def test_recent_answer_controls_connectivity(
        self, age: float | None, expected: bool | None
    ) -> None:
        coordinator = mock_coordinator()
        coordinator.last_update_success = False
        coordinator.room_available.return_value = False
        coordinator.client = MagicMock()
        coordinator.client.transport_diagnostics.return_value = {"seconds_since_any_answer": age}

        entity = MeltemGatewayConnectivitySensor(coordinator, "entry")

        assert entity.is_on is expected
        assert entity.available is True
        assert entity.unique_id == f"{DOMAIN}_entry_gateway_connectivity"
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.entity_registry_enabled_default is True
        assert entity.device_class == "connectivity"

    def test_recovers_on_new_answer(self) -> None:
        coordinator = mock_coordinator()
        coordinator.client = MagicMock()
        transport = {"seconds_since_any_answer": 31.0}
        coordinator.client.transport_diagnostics.return_value = transport
        entity = MeltemGatewayConnectivitySensor(coordinator, "entry")

        assert entity.is_on is False
        transport["seconds_since_any_answer"] = 0.0
        assert entity.is_on is True


def _state_for_sensor(key: str, value: bool | None) -> RoomState:
    if key == "error_status":
        return RoomState(error_status=value)
    if key == "frost_protection_active":
        return RoomState(frost_protection_active=value)
    if key == "filter_change_due":
        return RoomState(filter_change_due=value)
    if key == "dehumidification_possible":
        if value is None:
            return RoomState()
        return RoomState(
            absolute_humidity_extract_air=10.0,
            absolute_humidity_supply_air=6.0 if value else 10.0,
        )
    if key == "rf_comm_status":
        return RoomState(rf_comm_status=value)
    if key == "device_fault":
        return RoomState(device_fault=value)
    if key == "value_error_status":
        return RoomState(value_error_status=value)
    raise AssertionError(f"Unexpected binary sensor key: {key}")


class TestBinarySensorIsOn:
    @pytest.mark.parametrize("key", list(_DESCRIPTIONS))
    @pytest.mark.parametrize("value", [True, False, None])
    def test_is_on_reflects_state(self, key: str, value: bool | None) -> None:
        coordinator = mock_coordinator(data={"unit_1": _state_for_sensor(key, value)})
        assert _entity(coordinator, key).is_on is value

    def test_value_changes_when_coordinator_data_changes(self) -> None:
        coordinator = mock_coordinator(data={"unit_1": RoomState(error_status=False)})
        entity = _entity(coordinator, "error_status")
        assert entity.is_on is False

        coordinator.data = {"unit_1": RoomState(error_status=True)}
        with patch.object(entity, "async_write_ha_state"):
            entity._handle_coordinator_update()
        assert entity.is_on is True

    def test_missing_room_returns_none(self) -> None:
        assert _entity(mock_coordinator(data={}), "error_status").is_on is None

    def test_status_binary_sensor_is_unavailable_when_its_group_is_stale(self) -> None:
        coordinator = mock_coordinator(data={"unit_1": RoomState(error_status=False)})
        coordinator.read_group_available.return_value = False

        assert _entity(coordinator, "error_status").available is False

    @pytest.mark.parametrize(
        ("key", "stale_group", "available"),
        [
            ("error_status", "status", False),
            ("error_status", "temperature", True),
            ("frost_protection_active", "status", False),
            ("frost_protection_active", "temperature", True),
            ("filter_change_due", "filter", False),
            ("filter_change_due", "status", True),
            ("dehumidification_possible", "air_quality", False),
            ("dehumidification_possible", "temperature", False),
            ("dehumidification_possible", "flow", True),
            ("rf_comm_status", "status", False),
            ("rf_comm_status", "device_fault", True),
            ("device_fault", "device_fault", False),
            ("device_fault", "status", True),
            ("value_error_status", "value_error", False),
            ("value_error_status", "status", True),
        ],
    )
    def test_binary_sensor_follows_the_freshness_of_its_required_read_groups(
        self, key: str, stale_group: str, available: bool
    ) -> None:
        coordinator = mock_coordinator(data={"unit_1": _state_for_sensor(key, True)})
        coordinator.read_group_available.side_effect = lambda _room_key, group: group != stale_group
        entity = _entity(coordinator, key)

        assert entity.available is available
        assert entity.is_on is True

    @pytest.mark.parametrize(
        "key",
        [
            "error_status",
            "frost_protection_active",
            "filter_change_due",
            "dehumidification_possible",
            "rf_comm_status",
        ],
    )
    def test_room_binary_sensors_become_unavailable_when_room_is_unavailable(
        self, key: str
    ) -> None:
        coordinator = mock_coordinator(data={"unit_1": _state_for_sensor(key, True)})
        coordinator.room_available.return_value = False
        entity = _entity(coordinator, key)

        assert entity.available is False
        assert entity.is_on is True

    @pytest.mark.parametrize("key", ["device_fault", "value_error_status"])
    def test_bridge_local_rf_binary_sensors_stay_available_during_unit_rf_outage(
        self, key: str
    ) -> None:
        coordinator = mock_coordinator(data={"unit_1": _state_for_sensor(key, True)})
        coordinator.room_available.return_value = False
        entity = _entity(coordinator, key)

        assert entity.available is True
        assert entity.is_on is True

        coordinator.read_group_available.return_value = False
        assert entity.available is False

        coordinator.read_group_available.return_value = True
        coordinator.last_update_success = False
        assert entity.available is False
