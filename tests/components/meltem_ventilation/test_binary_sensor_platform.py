"""Tests for binary sensor entity creation, is_on property, and metadata."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import replace
from types import SimpleNamespace
from typing import cast
from unittest.mock import MagicMock, patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.components.binary_sensor import BinarySensorDeviceClass
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    DATA_HEALTH_DESCRIPTION,
    FILTER_CHECK_RECOMMENDED_DESCRIPTION,
    GATEWAY_CONNECTIVITY_DESCRIPTION,
    PARALLEL_UPDATES,
    ROOM_CONNECTIVITY_DESCRIPTION,
    MeltemBinarySensorEntity,
    MeltemDataHealthBinarySensor,
    MeltemFilterCheckRecommendedBinarySensor,
    MeltemGatewayConnectivitySensor,
    MeltemRoomConnectivitySensor,
    _data_health_signature,
    async_setup_entry,
)
from custom_components.meltem_ventilation.const import (
    CONF_PORT,
    DOMAIN,
    GATEWAY_NAME,
    GATEWAY_SILENT_AFTER_SECONDS,
    READ_GROUP_ENTITY_KEYS,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.filter_maintenance import (
    CONF_FILTER_CHECK_DAYS,
    CONF_FILTER_CHECK_MODE,
    CONF_FILTER_HEATING_SEASON_HINT,
    FilterMaintenanceStore,
)
from custom_components.meltem_ventilation.models import (
    MeltemIntegrationConfigEntry,
    RoomConfig,
    RoomState,
)

from .common import TEST_ENTRY_ID, FakeCoordinatorClient, mock_coordinator, with_fresh_read_groups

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
_ROOM_AVAILABLE_KEYS = (
    "error_status",
    "frost_protection_active",
    "filter_change_due",
    "dehumidification_possible",
)
_BRIDGE_LOCAL_KEYS = ("rf_comm_status", "device_fault", "value_error_status")


def _entity(coordinator: MagicMock, key: str) -> MeltemBinarySensorEntity:
    return MeltemBinarySensorEntity(coordinator, _ROOM, _DESCRIPTIONS[key])


def _state_for_sensor(key: str, value: bool | None) -> RoomState:
    match key:
        case "error_status":
            return RoomState(error_status=value)
        case "frost_protection_active":
            return RoomState(frost_protection_active=value)
        case "filter_change_due":
            return RoomState(filter_change_due=value)
        case "dehumidification_possible":
            if value is None:
                return RoomState()
            return RoomState(
                absolute_humidity_extract_air=10.0,
                absolute_humidity_supply_air=6.0 if value else 10.0,
            )
        case "rf_comm_status":
            return RoomState(rf_comm_status=value)
        case "device_fault":
            return RoomState(device_fault=value)
        case "value_error_status":
            return RoomState(value_error_status=value)
        case _:
            raise AssertionError(f"Unexpected binary sensor key: {key}")


# ---------------------------------------------------------------------------
#  Entity creation and metadata
# ---------------------------------------------------------------------------


class TestBinarySensorEntityCreation:
    def test_binary_sensor_description_metadata(self) -> None:
        expected: dict[
            str,
            tuple[
                BinarySensorDeviceClass | None,
                EntityCategory | None,
                bool,
                bool,
                tuple[str, ...],
            ],
        ] = {
            "error_status": (BinarySensorDeviceClass.PROBLEM, None, True, True, ()),
            "frost_protection_active": (None, None, True, True, ()),
            "filter_change_due": (
                BinarySensorDeviceClass.PROBLEM,
                EntityCategory.DIAGNOSTIC,
                True,
                True,
                (),
            ),
            "dehumidification_possible": (None, None, False, True, ("temperature",)),
            "rf_comm_status": (
                BinarySensorDeviceClass.PROBLEM,
                EntityCategory.DIAGNOSTIC,
                False,
                False,
                (),
            ),
            "device_fault": (
                BinarySensorDeviceClass.PROBLEM,
                EntityCategory.DIAGNOSTIC,
                False,
                False,
                (),
            ),
            "value_error_status": (
                BinarySensorDeviceClass.PROBLEM,
                EntityCategory.DIAGNOSTIC,
                False,
                False,
                (),
            ),
        }

        assert set(_DESCRIPTIONS) == set(expected)
        assert set(_ROOM_AVAILABLE_KEYS) | set(_BRIDGE_LOCAL_KEYS) == set(_DESCRIPTIONS)
        assert set(_ROOM_AVAILABLE_KEYS).isdisjoint(_BRIDGE_LOCAL_KEYS)

        coordinator = mock_coordinator()
        for key, (
            device_class,
            category,
            enabled_default,
            requires_room,
            extra_groups,
        ) in expected.items():
            entity = _entity(coordinator, key)
            description = _DESCRIPTIONS[key]
            assert entity.entity_description is description
            assert entity.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_{key}"
            assert entity.translation_key == key
            assert entity.has_entity_name is True
            assert entity.device_class is device_class
            assert entity.entity_category is category
            assert entity.entity_registry_enabled_default is enabled_default
            assert description.requires_room_available is requires_room
            assert description.extra_read_groups == extra_groups

    def test_device_info(self) -> None:
        coordinator = mock_coordinator(data={"unit_1": RoomState(software_version=7)})
        info = _entity(coordinator, "error_status").device_info
        assert isinstance(info, DeviceInfo)
        assert info.identifiers == {(DOMAIN, "unit_1")}
        assert info.manufacturer == "Meltem"
        assert info.model == "M-WRG-II"
        assert info.model_id == "VMD-22RPS44"
        assert info.sw_version == "7"
        assert info.hw_version == "116852"

    @pytest.mark.parametrize("stale", [None, False, True])
    def test_data_health_entity_reports_group_details(self, stale: bool | None) -> None:
        coordinator = mock_coordinator()
        expected_attrs: dict[str, dict[str, object]] = {
            "flow": {
                "last_successful_read": "2026-09-30T12:00:00+00:00",
                "consecutive_failures": 3,
                "last_error": "airflow block read failed",
            },
            "writes": {},
        }
        coordinator.data_health_stale.return_value = stale
        coordinator.data_health_attributes.return_value = expected_attrs

        entity = MeltemDataHealthBinarySensor(coordinator, _ROOM)

        assert entity.entity_description is DATA_HEALTH_DESCRIPTION
        assert entity.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_data_health"
        assert entity.translation_key == "data_health"
        assert entity.has_entity_name is True
        assert entity.is_on is stale
        assert entity.available is True
        assert entity.extra_state_attributes == expected_attrs
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.device_class is BinarySensorDeviceClass.PROBLEM
        assert entity.entity_registry_enabled_default is False
        coordinator.data_health_stale.assert_called_once_with("unit_1")
        coordinator.data_health_attributes.assert_called_once_with("unit_1")

    def test_data_health_details_stay_out_of_the_recorder(self) -> None:
        """The timestamps change on every poll."""
        entity = MeltemDataHealthBinarySensor(mock_coordinator(), _ROOM)

        assert entity._unrecorded_attributes == frozenset({*READ_GROUP_ENTITY_KEYS, "writes"})

    async def test_async_setup_entry_filters_room_entities_and_attaches_subentries(self) -> None:
        plain_room = replace(_ROOM, key="unit_1", subentry_id="sub_1")
        humidity_room = replace(
            _ROOM, key="unit_2", name="Unit 2", profile="ii_f", slave=3, subentry_id="sub_2"
        )
        minimal_room = replace(
            _ROOM,
            key="unit_3",
            name="Unit 3",
            slave=4,
            subentry_id="sub_3",
            supported_entity_keys=frozenset({"error_status"}),
        )
        empty_room = replace(
            _ROOM,
            key="unit_4",
            name="Unit 4",
            slave=5,
            subentry_id="sub_4",
            supported_entity_keys=frozenset({"exhaust_temperature"}),
        )
        coordinator = mock_coordinator()
        coordinator.rooms = [plain_room, humidity_room, minimal_room, empty_room]
        entry = cast(
            MeltemIntegrationConfigEntry,
            SimpleNamespace(
                entry_id=TEST_ENTRY_ID,
                runtime_data=SimpleNamespace(coordinator=coordinator),
            ),
        )
        added: list[tuple[list[Entity], str | None]] = []

        def _add_entities(
            new_entities: Iterable[Entity],
            update_before_add: bool = False,
            *,
            config_subentry_id: str | None = None,
        ) -> None:
            assert update_before_add is False
            added.append((list(new_entities), config_subentry_id))

        await async_setup_entry(cast(HomeAssistant, None), entry, _add_entities)

        assert PARALLEL_UPDATES == 0
        assert len(added) == 4
        gateway_entities, gateway_subentry = added[0]
        assert gateway_subentry is None
        assert [(type(e), e.unique_id) for e in gateway_entities] == [
            (MeltemGatewayConnectivitySensor, f"{DOMAIN}_{TEST_ENTRY_ID}_gateway_connectivity")
        ]

        plain_entities, plain_subentry = added[1]
        assert plain_subentry == "sub_1"
        assert [(type(e), e.unique_id) for e in plain_entities] == [
            *(
                (MeltemBinarySensorEntity, f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_{key}")
                for key in (
                    "error_status",
                    "frost_protection_active",
                    "filter_change_due",
                    "rf_comm_status",
                    "device_fault",
                    "value_error_status",
                )
            ),
            (MeltemDataHealthBinarySensor, f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_data_health"),
            (
                MeltemFilterCheckRecommendedBinarySensor,
                f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_filter_check_recommended",
            ),
            (MeltemRoomConnectivitySensor, f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_connectivity"),
        ]

        humidity_entities, humidity_subentry = added[2]
        assert humidity_subentry == "sub_2"
        assert [(type(e), e.unique_id) for e in humidity_entities] == [
            *(
                (MeltemBinarySensorEntity, f"{DOMAIN}_{TEST_ENTRY_ID}_unit_2_{key}")
                for key in (
                    "error_status",
                    "frost_protection_active",
                    "filter_change_due",
                    "dehumidification_possible",
                    "rf_comm_status",
                    "device_fault",
                    "value_error_status",
                )
            ),
            (MeltemDataHealthBinarySensor, f"{DOMAIN}_{TEST_ENTRY_ID}_unit_2_data_health"),
            (
                MeltemFilterCheckRecommendedBinarySensor,
                f"{DOMAIN}_{TEST_ENTRY_ID}_unit_2_filter_check_recommended",
            ),
            (MeltemRoomConnectivitySensor, f"{DOMAIN}_{TEST_ENTRY_ID}_unit_2_connectivity"),
        ]

        minimal_entities, minimal_subentry = added[3]
        assert minimal_subentry == "sub_3"
        assert [(type(e), e.unique_id) for e in minimal_entities] == [
            (MeltemBinarySensorEntity, f"{DOMAIN}_{TEST_ENTRY_ID}_unit_3_error_status")
        ]

    @pytest.mark.parametrize("has_data", [False, True])
    @pytest.mark.parametrize("update_success", [False, True])
    def test_data_health_stays_available_without_successful_updates(
        self, has_data: bool, update_success: bool
    ) -> None:
        coordinator = mock_coordinator(
            data={"unit_1": RoomState()} if has_data else {},
            available=False,
        )
        coordinator.last_update_success = update_success

        assert MeltemDataHealthBinarySensor(coordinator, _ROOM).available is True

    @pytest.mark.parametrize(
        ("build", "expected_callback_name"),
        [
            pytest.param(
                lambda c: MeltemGatewayConnectivitySensor(c, TEST_ENTRY_ID),
                "async_write_ha_state",
                id="gateway-connectivity",
            ),
            pytest.param(
                lambda c: MeltemRoomConnectivitySensor(c, _ROOM),
                "async_write_ha_state",
                id="room-connectivity",
            ),
            pytest.param(
                lambda c: MeltemDataHealthBinarySensor(c, _ROOM),
                "_async_refresh_if_changed",
                id="data-health",
            ),
        ],
    )
    async def test_local_diagnostic_binary_sensors_subscribe_to_diagnostic_timer(
        self,
        build: Callable[[MagicMock], Entity],
        expected_callback_name: str,
    ) -> None:
        coordinator = mock_coordinator()
        entity = build(coordinator)

        await entity.async_added_to_hass()

        coordinator.async_add_diagnostic_listener.assert_called_once_with(
            getattr(entity, expected_callback_name)
        )
        coordinator.async_add_listener.assert_called_once()

    def test_data_health_suppresses_steady_state_timestamp_only_writes(self) -> None:
        """Healthy polls that only advance timestamps must not emit state changes."""
        coordinator = mock_coordinator()
        coordinator.data_health_stale.return_value = False
        coordinator.data_health_attributes.return_value = {
            "flow": {
                "last_attempt": "2026-11-02T12:00:00+00:00",
                "last_successful_read": "2026-11-02T12:00:00+00:00",
                "consecutive_failures": 0,
                "last_error": None,
                "stale": False,
            },
            "writes": {},
        }
        entity = MeltemDataHealthBinarySensor(coordinator, _ROOM)

        with patch.object(Entity, "_async_write_ha_state", autospec=True):
            entity._async_write_ha_state()

        with patch.object(entity, "async_write_ha_state") as write_state:
            # Routine healthy poll advances timestamps only -> no state write.
            coordinator.data_health_attributes.return_value = {
                "flow": {
                    "last_attempt": "2026-11-02T12:00:10+00:00",
                    "last_successful_read": "2026-11-02T12:00:10+00:00",
                    "consecutive_failures": 0,
                    "last_error": None,
                    "stale": False,
                },
                "writes": {},
            }
            entity._handle_coordinator_update()
            entity._async_refresh_if_changed()
            write_state.assert_not_called()

            # A read failure increments consecutive_failures -> writes immediately.
            coordinator.data_health_attributes.return_value = {
                "flow": {
                    "last_attempt": "2026-11-02T12:00:20+00:00",
                    "last_successful_read": "2026-11-02T12:00:10+00:00",
                    "consecutive_failures": 1,
                    "last_error": "timeout",
                    "stale": False,
                },
                "writes": {},
            }
            entity._handle_coordinator_update()
            assert write_state.call_count == 1

            # Staleness transition -> writes immediately.
            coordinator.data_health_stale.return_value = True
            coordinator.data_health_attributes.return_value = {
                "flow": {
                    "last_attempt": "2026-11-02T12:00:40+00:00",
                    "last_successful_read": "2026-11-02T12:00:10+00:00",
                    "consecutive_failures": 3,
                    "last_error": "timeout",
                    "stale": True,
                },
                "writes": {},
            }
            entity._async_refresh_if_changed()
            assert write_state.call_count == 2

            # Write confirmation change -> writes immediately.
            coordinator.data_health_attributes.return_value = {
                "flow": {
                    "last_attempt": "2026-11-02T12:00:40+00:00",
                    "last_successful_read": "2026-11-02T12:00:10+00:00",
                    "consecutive_failures": 3,
                    "last_error": "timeout",
                    "stale": True,
                },
                "writes": {"airflow_levels": {"status": "failed", "error": "timeout"}},
            }
            entity._async_refresh_if_changed()
            assert write_state.call_count == 3

            # Another room updating is still ignored.
            coordinator.room_updated.return_value = False
            coordinator.data_health_stale.return_value = False
            entity._handle_coordinator_update()
            assert write_state.call_count == 3


# ---------------------------------------------------------------------------
#  State
# ---------------------------------------------------------------------------


class TestConnectivitySensors:
    @pytest.mark.parametrize("connected", [None, False, True])
    def test_room_connectivity_stays_visible_when_room_unavailable(
        self, connected: bool | None
    ) -> None:
        coordinator = mock_coordinator(available=False)
        coordinator.last_update_success = False
        coordinator.room_connectivity.return_value = connected
        entity = MeltemRoomConnectivitySensor(coordinator, _ROOM)

        assert entity.entity_description is ROOM_CONNECTIVITY_DESCRIPTION
        assert entity.available is True
        assert entity.is_on is connected
        assert entity.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_connectivity"
        assert entity.translation_key == "connectivity"
        assert entity.has_entity_name is True
        assert entity.device_class is BinarySensorDeviceClass.CONNECTIVITY
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.entity_registry_enabled_default is True
        coordinator.room_connectivity.assert_called_once_with("unit_1")

    @pytest.mark.parametrize(
        ("age", "expected"),
        [
            (None, None),
            (0.0, True),
            (GATEWAY_SILENT_AFTER_SECONDS, True),
            (GATEWAY_SILENT_AFTER_SECONDS + 0.1, False),
        ],
    )
    def test_recent_answer_controls_gateway_connectivity(
        self, age: float | None, expected: bool | None
    ) -> None:
        coordinator = mock_coordinator(available=False)
        coordinator.last_update_success = False
        client = FakeCoordinatorClient()
        client.transport_diagnostics_data = {"seconds_since_any_answer": age}
        coordinator.client = client

        entity = MeltemGatewayConnectivitySensor(coordinator, TEST_ENTRY_ID)

        assert entity.entity_description is GATEWAY_CONNECTIVITY_DESCRIPTION
        assert entity.is_on is expected
        assert entity.available is True
        assert entity.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_gateway_connectivity"
        assert entity.translation_key == "gateway_connectivity"
        assert entity.has_entity_name is True
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.entity_registry_enabled_default is True
        assert entity.device_class is BinarySensorDeviceClass.CONNECTIVITY
        assert isinstance(entity.device_info, DeviceInfo)
        assert entity.device_info.identifiers == {(DOMAIN, TEST_ENTRY_ID)}
        assert entity.device_info.manufacturer == "Meltem"
        assert entity.device_info.model == "M-WRG-GW"
        assert entity.device_info.name == GATEWAY_NAME

    def test_gateway_connectivity_recovers_on_new_answer(self) -> None:
        coordinator = mock_coordinator()
        client = FakeCoordinatorClient()
        client.transport_diagnostics_data = {
            "seconds_since_any_answer": GATEWAY_SILENT_AFTER_SECONDS + 1.0
        }
        coordinator.client = client
        entity = MeltemGatewayConnectivitySensor(coordinator, TEST_ENTRY_ID)

        assert entity.is_on is False
        client.transport_diagnostics_data["seconds_since_any_answer"] = 0.0
        assert entity.is_on is True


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
        with patch.object(entity, "async_write_ha_state") as write_state:
            entity._handle_coordinator_update()
        write_state.assert_called_once_with()
        assert entity.is_on is True

    def test_coordinator_update_for_another_room_is_ignored(self) -> None:
        coordinator = mock_coordinator(data={"unit_1": RoomState(error_status=False)})
        coordinator.room_updated.return_value = False
        entity = _entity(coordinator, "error_status")

        with patch.object(entity, "async_write_ha_state") as write_state:
            entity._handle_coordinator_update()
        write_state.assert_not_called()
        coordinator.room_updated.assert_called_once_with("unit_1")

    @pytest.mark.parametrize("key", list(_DESCRIPTIONS))
    def test_missing_room_returns_none(self, key: str) -> None:
        assert _entity(mock_coordinator(data={}), key).is_on is None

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
            ("rf_comm_status", "rf_last_seen", False),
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

        def _group_available(room_key: str, group: str) -> bool:
            assert room_key == _ROOM.key
            return group != stale_group

        coordinator.read_group_available.side_effect = _group_available
        entity = _entity(coordinator, key)

        assert entity.available is available
        assert entity.is_on is True
        coordinator.read_group_available.assert_called()

    @pytest.mark.parametrize("key", _ROOM_AVAILABLE_KEYS)
    def test_room_binary_sensors_become_unavailable_when_room_is_unavailable(
        self, key: str
    ) -> None:
        coordinator = mock_coordinator(
            data={"unit_1": _state_for_sensor(key, True)},
            available=False,
        )
        entity = _entity(coordinator, key)

        assert entity.available is False
        assert entity.is_on is True
        coordinator.room_available.assert_called_once_with("unit_1")

        coordinator.room_available.return_value = True
        assert entity.available is True

        coordinator.last_update_success = False
        assert entity.available is False

    @pytest.mark.parametrize("key", _BRIDGE_LOCAL_KEYS)
    def test_bridge_local_rf_binary_sensors_stay_available_during_unit_rf_outage(
        self, key: str
    ) -> None:
        coordinator = mock_coordinator(
            data={"unit_1": _state_for_sensor(key, True)},
            available=False,
        )
        entity = _entity(coordinator, key)

        assert entity.available is True
        assert entity.is_on is True
        coordinator.room_available.assert_not_called()

        coordinator.read_group_available.return_value = False
        assert entity.available is False

        coordinator.read_group_available.return_value = True
        coordinator.last_update_success = False
        assert entity.available is False


class TestFilterCheckRecommendedBinarySensor:
    async def test_filter_check_recommended_lifecycle_options_and_reset(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        freezer.move_to("2026-10-10T10:00:00+00:00")
        entry = MockConfigEntry(domain=DOMAIN, data={CONF_PORT: "/dev/ttyACM0"})
        entry.add_to_hass(hass)
        store = await FilterMaintenanceStore.async_create(hass, entry.entry_id)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=FakeCoordinatorClient(),
            rooms=[_ROOM],
            max_requests_per_second=4.0,
            filter_maintenance=store,
        )
        entity = MeltemFilterCheckRecommendedBinarySensor(coordinator, _ROOM)
        entity.hass = hass

        assert entity.entity_description is FILTER_CHECK_RECOMMENDED_DESCRIPTION
        assert entity.unique_id == f"{DOMAIN}_{entry.entry_id}_unit_1_filter_check_recommended"
        assert entity.translation_key == "filter_check_recommended"
        assert entity.device_class is None
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.entity_registry_enabled_default is True
        assert entity._unrecorded_attributes == frozenset(
            {"acknowledged", "threshold_days", "heating_season_hint"}
        )

        try:
            with patch.object(entity, "async_write_ha_state") as write_state:
                await entity.async_added_to_hass()

                # Before filter data arrives, entity is unavailable and is_on is None.
                assert entity.available is False
                assert entity.is_on is None

                # Remaining 120 days in October (due in February) -> recommended & winter hint on.
                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(days_until_filter_change=120, filter_change_due=False),
                            "filter",
                        )
                    }
                )
                assert entity.available is True
                assert entity.is_on is True
                assert entity.extra_state_attributes == {
                    "acknowledged": False,
                    "threshold_days": 182,
                    "heating_season_hint": True,
                }

                # Acknowledging clears recommendation and triggers immediate state write.
                write_state.reset_mock()
                await coordinator.async_acknowledge_filter_check("unit_1")
                assert write_state.call_count == 1
                assert entity.is_on is False
                assert entity.extra_state_attributes == {
                    "acknowledged": True,
                    "threshold_days": 182,
                    "heating_season_hint": True,
                }

                # Physical filter reset (120 -> 360) requires two consecutive samples
                # before logging a change and clearing acknowledgement.
                write_state.reset_mock()
                reset_state = with_fresh_read_groups(
                    RoomState(days_until_filter_change=360, filter_change_due=False),
                    "filter",
                )
                coordinator.async_set_updated_data({"unit_1": reset_state})
                assert store.history("unit_1") == ()
                coordinator.async_set_updated_data({"unit_1": reset_state})
                assert write_state.call_count >= 1
                assert entity.is_on is False
                assert entity.extra_state_attributes == {
                    "acknowledged": False,
                    "threshold_days": 182,
                    "heating_season_hint": False,
                }
                assert len(store.history("unit_1")) == 1
                assert store.history("unit_1")[0].new_remaining_days == 360

                # Live options change (custom 250 days, hint off) updates without reload.
                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(days_until_filter_change=240, filter_change_due=False),
                            "filter",
                        )
                    }
                )
                assert entity.is_on is False
                write_state.reset_mock()
                hass.config_entries.async_update_entry(
                    entry,
                    options={
                        CONF_FILTER_CHECK_MODE: "custom",
                        CONF_FILTER_CHECK_DAYS: 250,
                        CONF_FILTER_HEATING_SEASON_HINT: False,
                    },
                )
                coordinator.refresh_filter_maintenance_options()
                assert write_state.call_count == 1
                assert entity.is_on is True
                assert entity.extra_state_attributes == {
                    "acknowledged": False,
                    "threshold_days": 250,
                    "heating_season_hint": False,
                }

                # Mode "off" disables recommendation completely.
                hass.config_entries.async_update_entry(
                    entry,
                    options={
                        CONF_FILTER_CHECK_MODE: "off",
                        CONF_FILTER_CHECK_DAYS: 250,
                        CONF_FILTER_HEATING_SEASON_HINT: False,
                    },
                )
                coordinator.refresh_filter_maintenance_options()
                assert entity.is_on is False
                assert entity.extra_state_attributes["threshold_days"] is None
        finally:
            while entity._on_remove:
                entity._on_remove.pop()()
            await coordinator.async_shutdown()

    async def test_filter_check_recommended_never_reports_on_and_acknowledged_simultaneously(
        self, hass: HomeAssistant
    ) -> None:
        """Lowering threshold below ack days must clear both is_on suppression and attribute."""
        entry = MockConfigEntry(domain=DOMAIN, data={CONF_PORT: "/dev/ttyACM0"})
        entry.add_to_hass(hass)
        store = await FilterMaintenanceStore.async_create(hass, entry.entry_id)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=FakeCoordinatorClient(),
            rooms=[_ROOM],
            max_requests_per_second=4.0,
            filter_maintenance=store,
        )
        entity = MeltemFilterCheckRecommendedBinarySensor(coordinator, _ROOM)
        entity.hass = hass
        try:
            coordinator.async_set_updated_data(
                {
                    "unit_1": with_fresh_read_groups(
                        RoomState(days_until_filter_change=180, filter_change_due=False),
                        "filter",
                    )
                }
            )
            await coordinator.async_acknowledge_filter_check("unit_1")
            assert entity.is_on is False
            assert entity.extra_state_attributes["acknowledged"] is True

            # Lower custom threshold to 90 days while remaining days fall to 85:
            # ack at 180 > 90 is no longer valid, so is_on is True and acknowledged is False.
            hass.config_entries.async_update_entry(
                entry,
                options={
                    CONF_FILTER_CHECK_MODE: "custom",
                    CONF_FILTER_CHECK_DAYS: 90,
                    CONF_FILTER_HEATING_SEASON_HINT: False,
                },
            )
            coordinator.async_set_updated_data(
                {
                    "unit_1": with_fresh_read_groups(
                        RoomState(days_until_filter_change=85, filter_change_due=False),
                        "filter",
                    )
                }
            )
            assert entity.is_on is True
            assert entity.extra_state_attributes["acknowledged"] is False
            assert entity.extra_state_attributes["threshold_days"] == 90
        finally:
            await coordinator.async_shutdown()


def test_data_health_signature_freezes_non_mapping_entries() -> None:
    sig_a = _data_health_signature(
        False,
        {
            "flow": {"last_attempt": "2026-11-02T12:00:00+00:00", "stale": False},
            "extra_note": ["a", "b"],
            "writes": {},
        },
    )
    sig_b = _data_health_signature(
        False,
        {
            "flow": {"last_attempt": "2026-11-02T12:05:00+00:00", "stale": False},
            "extra_note": ["a", "b"],
            "writes": {},
        },
    )
    sig_c = _data_health_signature(
        False,
        {
            "flow": {"last_attempt": "2026-11-02T12:05:00+00:00", "stale": False},
            "extra_note": ["a", "c"],
            "writes": {},
        },
    )
    assert sig_a == sig_b
    assert sig_a != sig_c
