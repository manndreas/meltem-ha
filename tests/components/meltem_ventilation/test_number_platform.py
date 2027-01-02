"""Tests for the number platform."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from types import SimpleNamespace
from typing import cast
from unittest.mock import MagicMock, call, patch

import pytest
from homeassistant.components.number import NumberDeviceClass, NumberMode
from homeassistant.const import (
    EntityCategory,
    UnitOfRatio,
    UnitOfTemperature,
    UnitOfTime,
    UnitOfVolumeFlowRate,
)
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers.entity import Entity

from custom_components.meltem_ventilation.device_settings import (
    DEVICE_SETTINGS_BY_KEY,
    device_settings_for_profile,
)
from custom_components.meltem_ventilation.models import (
    MeltemIntegrationConfigEntry,
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.number import (
    CONTROL_SETTING_DESCRIPTIONS,
    DEVICE_SETTING_NUMBER_DESCRIPTIONS,
    EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
    PARALLEL_UPDATES,
    MeltemControlSettingNumber,
    MeltemDeviceSettingNumber,
    MeltemExternalInputNumber,
    async_setup_entry,
)

from .common import mock_coordinator

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_f", slave=2)
_CONTROL_DESCRIPTIONS = {
    description.key: description for description in CONTROL_SETTING_DESCRIPTIONS
}
_EXTERNAL_DESCRIPTIONS = {
    description.key: description for description in EXTERNAL_INPUT_NUMBER_DESCRIPTIONS
}
_INVALID_NON_FINITE_VALUES: tuple[float, ...] = (
    float("nan"),
    float("inf"),
    float("-inf"),
    True,
    False,
    10**400,
    1e308,
)


def _control_number(
    state: RoomState | None = None,
    *,
    key: str = "humidity_min_level",
    coordinator: MagicMock | None = None,
) -> MeltemControlSettingNumber:
    if coordinator is None:
        coordinator = mock_coordinator(data={"unit_1": state or RoomState()})
    elif state is not None:
        raise ValueError("Pass either state or coordinator, not both")
    return MeltemControlSettingNumber(coordinator, _ROOM, _CONTROL_DESCRIPTIONS[key])


def _external_number(
    key: str = "external_input_level",
    *,
    value: int | None = None,
    hass: HomeAssistant | None = None,
) -> tuple[MeltemExternalInputNumber, MagicMock]:
    coordinator = mock_coordinator()
    coordinator.external_input_value.return_value = value
    entity = MeltemExternalInputNumber(coordinator, _ROOM, _EXTERNAL_DESCRIPTIONS[key])
    entity.entity_id = f"number.unit_1_{key}"
    if hass is not None:
        entity.hass = hass
    return entity, coordinator


def _capture_diagnostic_listeners(coordinator: MagicMock) -> list[Callable[[], None]]:
    callbacks: list[Callable[[], None]] = []

    def _register(callback_fn: Callable[[], None]) -> Callable[[], None]:
        callbacks.append(callback_fn)
        return lambda: None

    coordinator.async_add_diagnostic_listener.side_effect = _register
    return callbacks


class TestNumberDescriptions:
    def test_parallel_updates_is_serialized_by_coordinator(self) -> None:
        assert PARALLEL_UPDATES == 0

    def test_description_categories_defaults_and_device_classes(self) -> None:
        assert {desc.key: desc.device_class for desc in CONTROL_SETTING_DESCRIPTIONS} == {
            "humidity_starting_point": NumberDeviceClass.HUMIDITY,
            "humidity_min_level": None,
            "humidity_max_level": None,
            "co2_starting_point": NumberDeviceClass.CO2,
            "co2_min_level": None,
            "co2_max_level": None,
        }
        for description in CONTROL_SETTING_DESCRIPTIONS:
            assert description.entity_category is EntityCategory.CONFIG
            assert description.entity_registry_enabled_default is False

        assert {desc.key: desc.device_class for desc in EXTERNAL_INPUT_NUMBER_DESCRIPTIONS} == {
            "external_input_level": None,
            "external_input_on_delay": NumberDeviceClass.DURATION,
            "external_input_run_on": NumberDeviceClass.DURATION,
        }
        for description in EXTERNAL_INPUT_NUMBER_DESCRIPTIONS:
            assert description.entity_category is EntityCategory.CONFIG
            assert description.entity_registry_enabled_default is False

    def test_coarse_percent_levels_use_slider_and_exact_settings_use_box(self) -> None:
        coordinator = mock_coordinator()
        expected_modes = {
            "humidity_min_level": NumberMode.SLIDER,
            "humidity_max_level": NumberMode.SLIDER,
            "co2_min_level": NumberMode.SLIDER,
            "co2_max_level": NumberMode.SLIDER,
            "external_input_level": NumberMode.SLIDER,
            "humidity_starting_point": NumberMode.BOX,
            "co2_starting_point": NumberMode.BOX,
            "external_input_on_delay": NumberMode.BOX,
            "external_input_run_on": NumberMode.BOX,
        }
        description_modes = {
            desc.key: desc.mode
            for desc in (*CONTROL_SETTING_DESCRIPTIONS, *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS)
        }
        entity_modes = {
            desc.key: MeltemControlSettingNumber(coordinator, _ROOM, desc).mode
            for desc in CONTROL_SETTING_DESCRIPTIONS
        } | {
            desc.key: MeltemExternalInputNumber(coordinator, _ROOM, desc).mode
            for desc in EXTERNAL_INPUT_NUMBER_DESCRIPTIONS
        }

        assert description_modes == expected_modes
        assert entity_modes == expected_modes


class TestControlSettingNumber:
    def test_unavailable_when_control_settings_room_or_coordinator_unavailable(self) -> None:
        coordinator = mock_coordinator(data={"unit_1": RoomState(humidity_min_level=30)})
        number = _control_number(coordinator=coordinator)
        assert number.available is True
        coordinator.read_group_available.reset_mock()

        coordinator.read_group_available.return_value = False
        with patch.object(number, "async_write_ha_state") as write_state:
            number._handle_coordinator_update()

        write_state.assert_called_once_with()
        assert number.available is False
        coordinator.read_group_available.assert_called_once_with("unit_1", "control_settings")

        coordinator.read_group_available.return_value = True
        coordinator.room_available.return_value = False
        assert number.available is False

        coordinator.room_available.return_value = True
        coordinator.last_update_success = False
        assert number.available is False

    def test_reads_the_setting(self) -> None:
        populated = RoomState(
            humidity_starting_point=55,
            humidity_min_level=30,
            humidity_max_level=80,
            co2_starting_point=750,
            co2_min_level=20,
            co2_max_level=90,
        )
        expected = {
            "humidity_starting_point": 55.0,
            "humidity_min_level": 30.0,
            "humidity_max_level": 80.0,
            "co2_starting_point": 750.0,
            "co2_min_level": 20.0,
            "co2_max_level": 90.0,
        }
        assert set(expected) == set(_CONTROL_DESCRIPTIONS)
        coordinator = mock_coordinator(data={"unit_1": populated})
        for key, value in expected.items():
            native_value = _control_number(key=key, coordinator=coordinator).native_value
            assert type(native_value) is float
            assert native_value == value

        zero_value = _control_number(RoomState(humidity_min_level=0)).native_value
        assert type(zero_value) is float
        assert zero_value == 0.0
        assert _control_number(RoomState(humidity_min_level=None)).native_value is None
        assert _control_number(coordinator=mock_coordinator(data={})).native_value is None

    @pytest.mark.parametrize(("raw", "expected"), [(0.0, 0), (44.6, 45), (100.0, 100)])
    async def test_writes_the_rounded_setting(self, raw: float, expected: int) -> None:
        coordinator = mock_coordinator()
        number = _control_number(coordinator=coordinator)

        await number.async_set_native_value(raw)

        coordinator.async_set_control_setting.assert_awaited_once_with(
            "unit_1", "humidity_min_level", expected
        )

    @pytest.mark.parametrize("value", (*_INVALID_NON_FINITE_VALUES, -0.1, 100.1))
    async def test_rejects_non_finite_and_out_of_range_values(self, value: float) -> None:
        coordinator = mock_coordinator()
        number = _control_number(coordinator=coordinator)

        with pytest.raises(ServiceValidationError) as exc_info:
            await number.async_set_native_value(value)

        assert exc_info.value.translation_domain == "number"
        assert exc_info.value.translation_key == "out_of_range"
        assert exc_info.value.translation_placeholders == {
            "value": str(value),
            "entity_id": "humidity_min_level",
            "min_value": "0",
            "max_value": "100",
        }
        coordinator.async_set_control_setting.assert_not_awaited()


class TestExternalInputNumber:
    def test_availability_tracks_room_and_coordinator_but_ignores_read_groups(self) -> None:
        entity, coordinator = _external_number(value=60)
        coordinator.read_group_available.return_value = False
        assert entity.available is True
        coordinator.read_group_available.assert_not_called()

        coordinator.room_available.return_value = False
        assert entity.available is False

        coordinator.room_available.return_value = True
        coordinator.last_update_success = False
        assert entity.available is False

    async def test_enables_read_while_added_and_writes_rounded_value(
        self, hass: HomeAssistant
    ) -> None:
        entity, coordinator = _external_number(hass=hass)
        remove_diagnostic = MagicMock()
        coordinator.async_add_diagnostic_listener.return_value = remove_diagnostic

        assert entity.available is False
        assert entity.native_value is None

        await entity.async_added_to_hass()
        coordinator.set_external_input_enabled.assert_called_once_with(
            "unit_1", "external_input_level", True
        )
        coordinator.async_add_diagnostic_listener.assert_called_once_with(
            entity._async_refresh_if_changed
        )

        coordinator.external_input_value.return_value = 60
        assert entity.available is True
        assert type(entity.native_value) is float
        assert entity.native_value == 60.0

        await entity.async_set_native_value(46.2)
        coordinator.async_set_external_input_setting.assert_awaited_once_with(
            "unit_1", "external_input_level", 46
        )

        await entity.async_remove(force_remove=True)
        assert coordinator.set_external_input_enabled.call_args_list == [
            call("unit_1", "external_input_level", True),
            call("unit_1", "external_input_level", False),
        ]
        remove_diagnostic.assert_called_once_with()

    async def test_added_to_hass_seeds_initial_reported_value_to_avoid_redundant_tick(
        self, hass: HomeAssistant
    ) -> None:
        entity, coordinator = _external_number("external_input_on_delay", value=15, hass=hass)
        diagnostic_callbacks = _capture_diagnostic_listeners(coordinator)

        await entity.async_added_to_hass()
        assert len(diagnostic_callbacks) == 1
        tick = diagnostic_callbacks[0]

        with patch.object(entity, "async_write_ha_state") as write_state:
            tick()
            write_state.assert_not_called()

            coordinator.external_input_value.return_value = 20
            tick()
            write_state.assert_called_once_with()

    async def test_diagnostic_timer_refreshes_only_when_reported_state_changes(
        self, hass: HomeAssistant
    ) -> None:
        entity, coordinator = _external_number("external_input_on_delay", hass=hass)
        diagnostic_callbacks = _capture_diagnostic_listeners(coordinator)

        await entity.async_added_to_hass()
        assert len(diagnostic_callbacks) == 1
        tick = diagnostic_callbacks[0]

        with patch.object(entity, "async_write_ha_state") as write_state:
            # Unchanged unavailable state does not spam state writes.
            tick()
            write_state.assert_not_called()

            # Zero is a valid available reading and triggers one state write.
            coordinator.external_input_value.return_value = 0
            assert entity.available is True
            assert type(entity.native_value) is float
            assert entity.native_value == 0.0
            tick()
            write_state.assert_called_once_with()

            # Steady state does not rewrite on subsequent ticks.
            write_state.reset_mock()
            tick()
            write_state.assert_not_called()

            # Coordinator update keeps _last_reported_value in sync without rewriting on tick.
            coordinator.external_input_value.return_value = 5
            entity._handle_coordinator_update()
            write_state.assert_called_once_with()
            write_state.reset_mock()
            tick()
            write_state.assert_not_called()

            # Room becoming unavailable triggers one transition to unavailable.
            coordinator.room_available.return_value = False
            assert entity.available is False
            tick()
            write_state.assert_called_once_with()
            write_state.reset_mock()
            tick()
            write_state.assert_not_called()

            # Recovery followed by stale expiry (None) triggers transitions cleanly.
            coordinator.room_available.return_value = True
            tick()
            write_state.assert_called_once_with()
            write_state.reset_mock()
            coordinator.external_input_value.return_value = None
            assert entity.available is False
            tick()
            write_state.assert_called_once_with()

    @pytest.mark.parametrize("value", (*_INVALID_NON_FINITE_VALUES, 9.9, 100.1, -1.0))
    async def test_rejects_non_finite_and_out_of_range_values(self, value: float) -> None:
        entity, coordinator = _external_number()

        with pytest.raises(ServiceValidationError) as exc_info:
            await entity.async_set_native_value(value)

        assert exc_info.value.translation_domain == "number"
        assert exc_info.value.translation_key == "out_of_range"
        assert exc_info.value.translation_placeholders == {
            "value": str(value),
            "entity_id": "number.unit_1_external_input_level",
            "min_value": "10",
            "max_value": "100",
        }
        coordinator.async_set_external_input_setting.assert_not_awaited()


async def test_async_setup_entry_creates_entities_per_room_profile() -> None:
    plain_room = RoomConfig(
        key="plain", name="Plain", profile="ii_plain", slave=2, subentry_id="sub-1"
    )
    humidity_room = RoomConfig(key="f", name="F", profile="ii_f", slave=3, subentry_id="sub-2")
    fc_room = RoomConfig(key="fc", name="FC", profile="ii_fc", slave=4, subentry_id="sub-3")
    stripped_room = RoomConfig(
        key="stripped",
        name="Stripped",
        profile="ii_fc",
        slave=5,
        supported_entity_keys=frozenset({"supply_level"}),
        subentry_id="sub-4",
    )
    coordinator = mock_coordinator()
    coordinator.rooms = [plain_room, humidity_room, fc_room, stripped_room]
    entry = cast(
        MeltemIntegrationConfigEntry,
        SimpleNamespace(runtime_data=SimpleNamespace(coordinator=coordinator)),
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

    external_expected = [
        (MeltemExternalInputNumber, desc.key) for desc in EXTERNAL_INPUT_NUMBER_DESCRIPTIONS
    ]

    def _device_expected(profile: str) -> list[tuple[type[Entity], str]]:
        return [
            (MeltemDeviceSettingNumber, spec.key)
            for spec in device_settings_for_profile(profile)
            if spec.domain == "number"
        ]

    assert [
        (subentry_id, [(type(entity), entity.entity_description.key) for entity in entities])
        for entities, subentry_id in added
    ] == [
        ("sub-1", [*external_expected, *_device_expected("ii_plain")]),
        (
            "sub-2",
            [
                (MeltemControlSettingNumber, "humidity_starting_point"),
                (MeltemControlSettingNumber, "humidity_min_level"),
                (MeltemControlSettingNumber, "humidity_max_level"),
                *external_expected,
                *_device_expected("ii_f"),
            ],
        ),
        (
            "sub-3",
            [
                *[(MeltemControlSettingNumber, desc.key) for desc in CONTROL_SETTING_DESCRIPTIONS],
                *external_expected,
                *_device_expected("ii_fc"),
            ],
        ),
    ]


class TestDeviceSettingNumber:
    def test_descriptions_units_device_classes_and_zero_extra_attributes(self) -> None:
        coordinator = mock_coordinator()
        coordinator.device_setting_unsupported.return_value = False
        coordinator.device_setting_value.return_value = None
        voc_room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc_voc", slave=2)
        s_room = RoomConfig(key="unit_2", name="Unit 2", profile="s_f", slave=3)

        assert len(DEVICE_SETTING_NUMBER_DESCRIPTIONS) == 29
        for spec in device_settings_for_profile("ii_fc_voc"):
            if spec.domain != "number":
                continue
            entity = MeltemDeviceSettingNumber(coordinator, voc_room, spec)
            assert entity.entity_category is EntityCategory.CONFIG
            assert entity.entity_registry_enabled_default is False
            assert entity.mode is NumberMode.BOX
            assert entity.extra_state_attributes is None

            if spec.unit == "m³/h":
                assert entity.device_class is None
                assert entity.native_unit_of_measurement == (
                    UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR
                )
            elif spec.unit == "°C":
                assert entity.device_class is None
                assert entity.native_unit_of_measurement == UnitOfTemperature.CELSIUS
                assert type(entity.native_min_value) is float
                assert type(entity.native_max_value) is float
                assert type(entity.native_step) is float
                assert entity.native_min_value == 0.0
                assert entity.native_max_value == 50.0
                assert entity.native_step == 0.5
            elif spec.unit == "min":
                assert entity.device_class is NumberDeviceClass.DURATION
                assert entity.native_unit_of_measurement == UnitOfTime.MINUTES
            elif spec.unit == "s":
                assert entity.device_class is NumberDeviceClass.DURATION
                assert entity.native_unit_of_measurement == UnitOfTime.SECONDS
            elif spec.unit == "ppm":
                assert entity.device_class is NumberDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS
                assert entity.native_unit_of_measurement == UnitOfRatio.PARTS_PER_MILLION

        # S-series airflow tags expose step=10 on nominal 0..100 scale.
        s_intensive = MeltemDeviceSettingNumber(
            coordinator, s_room, DEVICE_SETTINGS_BY_KEY["intensive_airflow"]
        )
        assert s_intensive.native_min_value == 0
        assert s_intensive.native_max_value == 100
        assert s_intensive.native_step == 10

    def test_availability_and_native_value_coercion(self) -> None:
        coordinator = mock_coordinator()
        coordinator.device_setting_unsupported.return_value = False
        coordinator.device_setting_value.return_value = 65
        voc_room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc_voc", slave=2)
        airflow = MeltemDeviceSettingNumber(
            coordinator, voc_room, DEVICE_SETTINGS_BY_KEY["intensive_airflow"]
        )
        temp = MeltemDeviceSettingNumber(
            coordinator, voc_room, DEVICE_SETTINGS_BY_KEY["temperature_program_min_supply_temp"]
        )

        assert airflow.available is True
        assert airflow.native_value == 65
        assert type(airflow.native_value) is int

        coordinator.device_setting_value.return_value = 18.5
        assert temp.native_value == 18.5
        assert type(temp.native_value) is float

        # Non-numeric / bool / None values safely return None.
        for bad in (None, True, False, float("nan")):
            coordinator.device_setting_value.return_value = bad
            assert airflow.native_value is None

        # Unsupported tag marks only this entity unavailable.
        coordinator.device_setting_unsupported.return_value = True
        assert airflow.available is False

        coordinator.device_setting_unsupported.return_value = False
        coordinator.room_available.return_value = False
        assert airflow.available is False

    @pytest.mark.parametrize(
        ("raw", "expected"), [(0.0, 0.0), (12.25, 12.5), (12.75, 13.0), (50.0, 50.0)]
    )
    async def test_half_step_coercion_and_admin_guard(self, raw: float, expected: float) -> None:
        coordinator = mock_coordinator()
        voc_room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc_voc", slave=2)
        temp = MeltemDeviceSettingNumber(
            coordinator, voc_room, DEVICE_SETTINGS_BY_KEY["temperature_program_min_supply_temp"]
        )
        await temp.async_set_native_value(raw)
        coordinator.async_set_device_setting.assert_awaited_once_with(
            "unit_1", "temperature_program_min_supply_temp", expected
        )

        # Integer setting rounds cleanly.
        coordinator.async_set_device_setting.reset_mock()
        airflow = MeltemDeviceSettingNumber(
            coordinator, voc_room, DEVICE_SETTINGS_BY_KEY["intensive_airflow"]
        )
        await airflow.async_set_native_value(44.6)
        coordinator.async_set_device_setting.assert_awaited_once_with(
            "unit_1", "intensive_airflow", 45
        )

        # Out-of-range value raises ServiceValidationError before coordinator call.
        coordinator.async_set_device_setting.reset_mock()
        with pytest.raises(ServiceValidationError):
            await temp.async_set_native_value(50.5)
        coordinator.async_set_device_setting.assert_not_awaited()

        # Non-admin user context fails closed with Unauthorized.
        temp.async_set_context(Context(user_id="non-admin-user"))
        with pytest.raises(Unauthorized):
            await temp.async_set_native_value(20.0)
        coordinator.async_set_device_setting.assert_not_awaited()
