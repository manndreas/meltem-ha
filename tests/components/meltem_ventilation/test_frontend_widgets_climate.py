"""Tests for frontend climate chart, matrix, ventilation concept, and mold risk widgets."""

from __future__ import annotations

from dataclasses import replace
from unittest.mock import patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    DOMAIN,
)
from custom_components.meltem_ventilation.coordinator import (
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.frontend import (
    build_climate_history_meta_response,
    build_climate_matrix_response,
    build_house_overview_response,
    build_room_overview_response,
)
from custom_components.meltem_ventilation.frontend._widget_common import (
    coordinator_room_surface_temp,
    coordinator_room_volume,
    coordinator_ventilation_concept_config,
    coordinator_ventilation_concept_evaluation,
)
from custom_components.meltem_ventilation.frontend.widgets import (
    resolve_unit_entity_ids,
)
from custom_components.meltem_ventilation.identifiers import (
    room_entity_unique_id,
)
from custom_components.meltem_ventilation.models import (
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.ventilation_concept import (
    VentilationConceptConfig,
    evaluate_ventilation_concept,
)

from ._frontend_helpers import (
    attach_loaded_entry,
    register_gateway_entities,
    register_unit_entities,
    set_coordinator_rooms,
)
from ._frontend_widget_helpers import (
    _assert_positive_zero,
    _by_key,
    _optimistic_levels,
)
from .common import (
    with_fresh_read_groups,
)


class TestClimateChartAndMatrixWidgets:
    async def test_climate_history_meta_scopes_thresholds_and_voc_opt_in(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        office = RoomConfig(key="slave_5", name="Office", profile="ii_fc_voc", slave=5)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=35,
                outdoor_air_temperature=4.5,
                extract_air_temperature=21.5,
                supply_air_temperature=19.5,
                exhaust_temperature=6.7,
                humidity_extract_air=54,
                humidity_supply_air=40,
                co2_extract_air=860,
                humidity_starting_point=60,
                co2_starting_point=800,
            ),
            "flow",
            "temperature",
            "air_quality",
            "control_settings",
        )
        office_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                operation_mode="co2_control",
                voc_supply_air=420,
                voc_extract_air=390,
            ),
            "flow",
            "flow_control",
            "air_quality",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30), "flow"
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath, office],
            states={"slave_2": living_state, "slave_3": bath_state, "slave_5": office_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("sensor", "supply_air_flow"),
                ("sensor", "extract_air_flow"),
                ("sensor", "supply_air_temperature"),
                ("sensor", "outdoor_air_temperature"),
                ("sensor", "co2_extract_air"),
                ("sensor", "humidity_extract_air"),
                ("sensor", "heat_recovery_efficiency"),
            ],
        )
        register_unit_entities(hass, entry, "slave_5", [("sensor", "voc_supply_air")])

        # Multi-unit default scope resolves to house with complete live airflow totals.
        house_meta = build_climate_history_meta_response(hass, language="de")
        assert house_meta["found"] is True
        assert house_meta["scope"] == "house"
        assert house_meta["live"]["supply_air_flow"] == 105.0
        assert house_meta["live"]["extract_air_flow"] == 100.0
        assert house_meta["live"]["airflow_balance"] == 5.0
        assert "supply_air_flow" in house_meta["entities"]
        assert len(house_meta["available_units"]) == 3

        # Room scope exposes thresholds, live readings, and opt-in voc_extract_air gating.
        room_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_2", language="en"
        )
        assert room_meta["found"] is True
        assert room_meta["scope"] == "room"
        assert room_meta["humidity_starting_point"] == 60
        assert room_meta["co2_starting_point"] == 800
        assert room_meta["live"]["co2_extract_air"] == 860.0
        assert room_meta["live"]["heat_recovery_efficiency"] == 87.5
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="missing")["found"]
            is False
        )

        voc_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_5", language="en"
        )
        assert voc_meta["operation_mode"] == "co2_control"
        assert voc_meta["live"]["voc_supply_air"] == 420.0
        assert "voc_extract_air" not in voc_meta["live"]
        assert "voc_supply_air" in voc_meta["entities"]

        register_unit_entities(hass, entry, "slave_5", [("sensor", "voc_extract_air")])
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="slave_5")["live"][
                "voc_extract_air"
            ]
            == 390.0
        )

        # Missing flow marks house totals incomplete (None); single-unit default resolves to room.
        coord.data["slave_3"] = RoomState()
        assert (
            build_climate_history_meta_response(hass, scope="house")["live"]["supply_air_flow"]
            is None
        )
        set_coordinator_rooms(coord, [bath], {"slave_3": bath_state})
        assert build_climate_history_meta_response(hass)["scope"] == "room"

    @staticmethod
    def _setup_multi_room_climate_entry(
        hass: HomeAssistant,
    ) -> tuple[MockConfigEntry, MeltemDataUpdateCoordinator]:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bedroom = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        office = RoomConfig(key="slave_4", name="Office", profile="ii_fc_voc", slave=4)
        kids = RoomConfig(key="slave_5", name="Kids", profile="ii_f", slave=5)
        bath = RoomConfig(key="slave_6", name="Bath", profile="s_plain", slave=6)

        all_groups = ("flow", "flow_control", "status", "temperature", "air_quality", "intensive")
        states = {
            "slave_2": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=40,
                    extract_air_flow=40,
                    operation_mode="automatic",
                    outdoor_air_temperature=4.0,
                    extract_air_temperature=21.6,
                    supply_air_temperature=19.4,
                    exhaust_temperature=6.5,
                    humidity_extract_air=55,
                    humidity_supply_air=38,
                    absolute_humidity_extract_air=10.4,
                    absolute_humidity_supply_air=6.4,
                    co2_extract_air=840,
                    frost_protection_active=False,
                ),
                *all_groups,
            ),
            "slave_3": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=35,
                    extract_air_flow=25,
                    operation_mode="unbalanced",
                    outdoor_air_temperature=4.4,
                    extract_air_temperature=19.8,
                    supply_air_temperature=17.9,
                    humidity_extract_air=50,
                    humidity_supply_air=39,
                    absolute_humidity_extract_air=8.5,
                    absolute_humidity_supply_air=6.0,
                    frost_protection_active=True,
                ),
                *all_groups,
            ),
            "slave_4": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=50,
                    extract_air_flow=50,
                    operation_mode="co2_control",
                    intensive_active=True,
                    outdoor_air_temperature=4.0,
                    extract_air_temperature=22.4,
                    supply_air_temperature=20.1,
                    humidity_extract_air=48,
                    humidity_supply_air=37,
                    co2_extract_air=1280,
                    voc_supply_air=420,
                    voc_extract_air=390,
                ),
                *all_groups,
            ),
            "slave_5": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    operation_mode="humidity_control",
                    outdoor_air_temperature=4.0,
                    extract_air_temperature=20.5,
                    supply_air_temperature=18.6,
                    humidity_extract_air=52,
                    humidity_supply_air=40,
                ),
                *all_groups,
            ),
            "slave_6": with_fresh_read_groups(
                RoomState(supply_air_flow=30, extract_air_flow=30, operation_mode="manual"),
                "flow",
                "flow_control",
            ),
        }
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bedroom, office, kids, bath],
            states=states,
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("sensor", "supply_air_flow"),
                ("sensor", "extract_air_flow"),
                ("sensor", "outdoor_air_temperature"),
                ("sensor", "supply_air_temperature"),
                ("sensor", "humidity_extract_air"),
                ("sensor", "humidity_supply_air"),
                ("sensor", "absolute_humidity_extract_air"),
                ("sensor", "absolute_humidity_supply_air"),
                ("binary_sensor", "dehumidification_possible"),
                ("sensor", "co2_extract_air"),
                ("sensor", "heat_recovery_efficiency"),
            ],
        )
        register_unit_entities(
            hass,
            entry,
            "slave_3",
            [
                ("sensor", "humidity_extract_air"),
                ("sensor", "absolute_humidity_extract_air"),
                ("sensor", "heat_recovery_efficiency"),
            ],
        )
        register_unit_entities(
            hass,
            entry,
            "slave_4",
            [
                ("sensor", "humidity_extract_air"),
                ("sensor", "co2_extract_air"),
                ("sensor", "voc_supply_air"),
                ("sensor", "voc_extract_air"),
                ("sensor", "heat_recovery_efficiency"),
            ],
        )
        register_unit_entities(hass, entry, "slave_5", [("sensor", "humidity_extract_air")])
        return entry, coord

    async def test_house_compare_units_skips_plain_rooms_and_disabled_entities(
        self, hass: HomeAssistant
    ) -> None:
        entry, _ = self._setup_multi_room_climate_entry(hass)

        # House compare_units includes only climate rooms (skips s_plain) in default alphabetical order.
        house_meta = build_climate_history_meta_response(hass, scope="house", language="en")
        assert [u["key"] for u in house_meta["compare_units"]] == [
            "slave_3",
            "slave_5",
            "slave_2",
            "slave_4",
        ]
        compare_by_key = {u["key"]: u for u in house_meta["compare_units"]}
        compare_keys = {key for u in house_meta["compare_units"] for key in u["entities"]}
        assert {
            "extract_air_temperature",
            "supply_air_temperature",
            "outdoor_air_temperature",
            "humidity_extract_air",
            "co2_extract_air",
            "voc_supply_air",
            "heat_recovery_efficiency",
        } <= compare_keys
        assert "heat_recovery_power" not in house_meta["entities"]
        assert "heat_loss_power" not in house_meta["entities"]
        assert compare_by_key["slave_2"]["live"]["extract_air_temperature"] == 21.6
        assert compare_by_key["slave_2"]["live"]["supply_air_temperature"] == 19.4
        assert compare_by_key["slave_2"]["live"]["outdoor_air_temperature"] == 4.0
        assert compare_by_key["slave_2"]["live"]["co2_extract_air"] == 840.0
        assert compare_by_key["slave_4"]["live"]["voc_extract_air"] == 390.0

        # Disabling all compare entities on kids omits kids from compare_units.
        ent_reg = er.async_get(hass)
        for key in ("extract_air_temperature", "humidity_extract_air"):
            eid = ent_reg.async_get_entity_id(
                "sensor", DOMAIN, room_entity_unique_id(entry.entry_id, "slave_5", key)
            )
            assert eid is not None
            ent_reg.async_update_entity(eid, disabled_by=er.RegistryEntryDisabler.USER)
        assert [
            u["key"]
            for u in build_climate_history_meta_response(hass, scope="house")["compare_units"]
        ] == ["slave_3", "slave_2", "slave_4"]

    async def test_room_and_house_history_meta_surface_opt_in_thermal_power(
        self, hass: HomeAssistant
    ) -> None:
        entry, _ = self._setup_multi_room_climate_entry(hass)

        # Room scope exposes enabled absolute_humidity_* and keeps thermal power opt-in.
        room_meta = build_climate_history_meta_response(hass, scope="room", unit="slave_2")
        assert room_meta["compare_units"] == []
        assert "absolute_humidity_extract_air" in room_meta["entities"]
        assert "absolute_humidity_supply_air" in room_meta["entities"]
        assert "heat_recovery_power" not in room_meta["entities"]

        # Enabling room & gateway thermal power entities surfaces them in room & house meta.
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "heat_recovery_power"), ("sensor", "heat_loss_power")],
        )
        gw_thermal = register_gateway_entities(
            hass,
            entry,
            [("sensor", "gateway_heat_recovery_power"), ("sensor", "gateway_heat_loss_power")],
        )
        hass.states.async_set(gw_thermal["gateway_heat_recovery_power"].entity_id, "480.0")
        hass.states.async_set(gw_thermal["gateway_heat_loss_power"].entity_id, "62.0")

        room_thermal = build_climate_history_meta_response(hass, scope="room", unit="slave_2")
        assert room_thermal["live"]["heat_recovery_power"] == 209.4
        assert room_thermal["live"]["heat_loss_power"] == 29.9
        house_thermal = build_climate_history_meta_response(hass, scope="house")
        assert house_thermal["live"]["heat_recovery_power"] == 480.0
        assert house_thermal["live"]["heat_loss_power"] == 62.0

    async def test_climate_matrix_live_metrics_pending_overlay_and_offline_isolation(
        self, hass: HomeAssistant
    ) -> None:
        entry, coord = self._setup_multi_room_climate_entry(hass)
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "heat_recovery_power"), ("sensor", "heat_loss_power")],
        )

        # Climate matrix surfaces averages, opt-in HRV power, VOC, watch keys, and handles offline/stale/pending.
        living_outdoor = resolve_unit_entity_ids(hass, entry.entry_id, "slave_2")[
            "outdoor_air_temperature"
        ]
        matrix = build_climate_matrix_response(hass, language="de")
        assert matrix["found"] is True
        assert matrix["outdoor_air_temperature"] == 4.1
        assert matrix["outdoor_temperature_entity_id"] == living_outdoor
        assert [u["key"] for u in matrix["units"]] == [
            "slave_6",
            "slave_3",
            "slave_5",
            "slave_2",
            "slave_4",
        ]
        m_bath, _, _, m_living, m_office = matrix["units"]
        assert m_living["extract_air_temperature"] == 21.6
        assert m_living["humidity_extract_air"] == 55
        assert m_living["dehumidification_possible"] is True
        assert m_living["co2_extract_air"] == 840
        assert m_living["heat_recovery_efficiency"] == 87.5
        assert m_living["heat_recovery_power_w"] == 209.4
        assert {
            "operation_mode",
            "intensive",
            "frost_protection_active",
            "supply_level",
            "extract_level",
            "supply_air_temperature",
            "humidity_supply_air",
            "outdoor_air_temperature",
        } <= set(m_living["entities"])
        assert m_office["intensive_active"] is True
        assert m_office["voc_supply_air"] == 420
        assert m_office["voc_extract_air"] == 390
        assert m_office["heat_recovery_power_w"] is None
        assert m_bath["extract_air_temperature"] is None
        assert m_bath["dehumidification_possible"] is None

        # Offline unit exposes all live metrics as None; pending unbalanced overlay derives mode
        # while stale temperature/air_quality stay None.
        coord.room_runtime("slave_4").read_failures = 3
        coord.data["slave_2"] = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                extract_air_temperature=21.6,
                humidity_extract_air=55,
                co2_extract_air=840,
            ),
            "flow",
        )
        with _optimistic_levels(coord, {"slave_2": (60, 0)}):
            matrix_edge = build_climate_matrix_response(hass)
            edge_living = _by_key(matrix_edge["units"], "slave_2")
            edge_office = _by_key(matrix_edge["units"], "slave_4")
            assert edge_living["supply_air_flow"] == 60
            assert edge_living["extract_air_flow"] == 0
            assert edge_living["operation_mode"] == "unbalanced"
            assert edge_living["extract_air_temperature"] is None
            assert edge_living["humidity_extract_air"] is None
            assert edge_living["co2_extract_air"] is None
            assert edge_office["available"] is False
            assert edge_office["supply_air_flow"] is None
            assert edge_office["extract_air_temperature"] is None
            assert edge_office["heat_recovery_efficiency"] is None

    async def test_climate_history_meta_whitespace_partial_flow_plain_filter_and_all_offline(
        self, hass: HomeAssistant
    ) -> None:
        entry, coord = self._setup_multi_room_climate_entry(hass)
        # Register stale unsupported thermal power entity on s_plain room and gateway thermal entities.
        register_unit_entities(hass, entry, "slave_6", [("sensor", "heat_recovery_power")])
        gw_thermal = register_gateway_entities(
            hass,
            entry,
            [("sensor", "gateway_heat_recovery_power"), ("sensor", "gateway_heat_loss_power")],
        )
        hass.states.async_set(gw_thermal["gateway_heat_recovery_power"].entity_id, "480.0")
        hass.states.async_set(gw_thermal["gateway_heat_loss_power"].entity_id, "62.0")

        # Whitespace inputs normalize cleanly and unit_display_name is computed once per room.
        with patch.object(coord, "unit_display_name", wraps=coord.unit_display_name) as display_spy:
            ws_house = build_climate_history_meta_response(
                hass, scope="  ", unit="   ", entity_id="   "
            )
            assert ws_house["found"] is True
            assert ws_house["scope"] == "house"
            assert display_spy.call_count == len(coord.rooms)

            display_spy.reset_mock()
            ws_room = build_climate_history_meta_response(hass, scope="room", unit="slave_6")
            assert ws_room["found"] is True
            assert ws_room["scope"] == "room"
            assert display_spy.call_count == len(coord.rooms)

        # Unsupported stale ER entities never leak into plain room chart entities or live thermal power.
        assert "extract_air_temperature" not in ws_room["entities"]
        assert "operation_mode" in ws_room["entities"]
        assert "heat_recovery_power" not in ws_room["entities"]
        assert "heat_recovery_power" not in ws_room["live"]

        # Partial airflow on one room keeps house supply total while marking extract/balance None.
        coord.data["slave_6"] = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=None, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        partial = build_climate_history_meta_response(hass, scope="  house  ")
        assert partial["live"]["supply_air_flow"] == 185.0
        assert partial["live"]["extract_air_flow"] is None
        assert partial["live"]["airflow_balance"] is None

        # When every room is offline, stale HA gateway thermal states must not surface as live.
        for room in coord.rooms:
            coord.room_runtime(room.key).read_failures = 3
        all_offline = build_climate_history_meta_response(hass, scope="house")
        assert all_offline["available"] is False
        assert all_offline["live"]["supply_air_flow"] is None
        assert all_offline["live"]["heat_recovery_power"] is None
        assert all_offline["live"]["heat_loss_power"] is None

    async def test_climate_matrix_non_finite_outdoor_neg_zero_and_plain_entity_filter(
        self, hass: HomeAssistant
    ) -> None:
        entry, coord = self._setup_multi_room_climate_entry(hass)
        bedroom_outdoor = register_unit_entities(
            hass, entry, "slave_3", [("sensor", "outdoor_air_temperature")]
        )["outdoor_air_temperature"].entity_id
        plain_hrv_power = register_unit_entities(
            hass, entry, "slave_6", [("sensor", "heat_recovery_power")]
        )["heat_recovery_power"].entity_id
        hass.states.async_set(plain_hrv_power, "120.0", {"unit_of_measurement": "W"})

        # Non-finite outdoor temperature on slave_2 must not poison average or steal outdoor entity ID.
        coord.data["slave_2"] = replace(coord.data["slave_2"], outdoor_air_temperature=float("nan"))
        coord.data["slave_3"] = replace(coord.data["slave_3"], outdoor_air_temperature=5.4)
        coord.data["slave_4"] = replace(coord.data["slave_4"], outdoor_air_temperature=float("inf"))
        coord.data["slave_5"] = replace(coord.data["slave_5"], outdoor_air_temperature=None)

        matrix = build_climate_matrix_response(hass)
        assert matrix["outdoor_air_temperature"] == 5.4
        assert matrix["outdoor_temperature_entity_id"] == bedroom_outdoor
        m_bath = _by_key(matrix["units"], "slave_6")
        assert "extract_air_temperature" not in m_bath["entities"]
        assert "operation_mode" in m_bath["entities"]
        assert "heat_recovery_power" not in m_bath["entities"]
        assert m_bath["heat_recovery_power_w"] is None

        # Tiny negative outdoor temps canonicalize -0.0 to +0.0.
        coord.data["slave_2"] = replace(coord.data["slave_2"], outdoor_air_temperature=-0.04)
        coord.data["slave_3"] = replace(coord.data["slave_3"], outdoor_air_temperature=-0.02)
        neg_zero_matrix = build_climate_matrix_response(hass)
        _assert_positive_zero(neg_zero_matrix["outdoor_air_temperature"])

        # All non-finite outdoor temps clear both outdoor value and entity ID.
        coord.data["slave_2"] = replace(coord.data["slave_2"], outdoor_air_temperature=float("nan"))
        coord.data["slave_3"] = replace(
            coord.data["slave_3"], outdoor_air_temperature=float("-inf")
        )
        no_outdoor = build_climate_matrix_response(hass)
        assert no_outdoor["outdoor_air_temperature"] is None
        assert no_outdoor["outdoor_temperature_entity_id"] is None


class TestVentilationConceptAndMoldRiskWidgets:
    async def test_ventilation_concept_populated_unconfigured_and_under_ventilation_alert(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(supply_air_flow=15, extract_air_flow=15, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=10, extract_air_flow=10, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        # Unconfigured concept returns None cleanly and emits no DIN alert.
        monkeypatch.setattr(
            coord, "ventilation_concept_config", VentilationConceptConfig, raising=False
        )
        monkeypatch.setattr(coord, "ventilation_concept_evaluation", lambda: None, raising=False)
        unconfigured = build_house_overview_response(hass, language="en")
        assert unconfigured["ventilation_concept"] is None
        assert not any(a["code"] == "din_under_ventilation" for a in unconfigured["alerts"])

        # Configured DIN concept with sustained under-ventilation populates payload and warning alert.
        cfg = VentilationConceptConfig(living_area_m2=100.46)
        evaluation = evaluate_ventilation_concept(
            cfg,
            total_supply_air_flow=25,
            total_extract_air_flow=25,
            totals_complete=True,
            below_moisture_protection_hours=6.36,
            total_room_volume_m3=100.0,
        )
        assert evaluation is not None
        monkeypatch.setattr(coord, "ventilation_concept_config", lambda: cfg, raising=False)
        monkeypatch.setattr(
            coord, "ventilation_concept_evaluation", lambda: evaluation, raising=False
        )
        house_en = build_house_overview_response(hass, language="en")
        vc = house_en["ventilation_concept"]
        assert vc is not None
        assert vc["source"] == "din_formula"
        assert vc["living_area_m2"] == 100.5
        assert vc["area_outside_standard_range"] is False
        assert vc["current_airflow_m3h"] == 25
        assert vc["level_reached"] == "below_moisture_protection"
        assert vc["below_moisture_protection_hours"] == 6.4
        assert vc["under_ventilation_hint"] is True
        assert vc["total_room_volume_m3"] == 100.0
        assert vc["house_air_change_rate"] == 0.25

        din_alerts = [a for a in house_en["alerts"] if a["code"] == "din_under_ventilation"]
        assert len(din_alerts) == 1
        assert din_alerts[0]["severity"] == "warning"
        assert din_alerts[0]["unit_key"] is None
        assert din_alerts[0]["navigation_path"] is None
        assert "DIN 1946-6" in din_alerts[0]["title"]

        house_de = build_house_overview_response(hass, language="de")
        din_alerts_de = [a for a in house_de["alerts"] if a["code"] == "din_under_ventilation"]
        assert len(din_alerts_de) == 1
        assert "DIN-1946-6" in din_alerts_de[0]["title"]

        # Above moisture protection clears the alert and reports reached level.
        ok_eval = evaluate_ventilation_concept(
            cfg,
            total_supply_air_flow=110,
            total_extract_air_flow=110,
            totals_complete=True,
            below_moisture_protection_hours=None,
        )
        monkeypatch.setattr(coord, "ventilation_concept_evaluation", lambda: ok_eval, raising=False)
        house_ok = build_house_overview_response(hass, language="en")
        assert house_ok["ventilation_concept"] is not None
        assert house_ok["ventilation_concept"]["level_reached"] == "nominal"
        assert house_ok["ventilation_concept"]["under_ventilation_hint"] is False
        assert not any(a["code"] == "din_under_ventilation" for a in house_ok["alerts"])

    async def test_room_dew_point_mold_risk_bases_stopped_fan_and_ach(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=45,
                extract_air_flow=45,
                extract_air_temperature=21.0,
                humidity_extract_air=78,
                humidity_supply_air=45,
                absolute_humidity_extract_air=14.3,
                absolute_humidity_supply_air=7.5,
                operation_mode="manual",
            ),
            "flow",
            "flow_control",
            "temperature",
            "air_quality",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        hum_ents = register_unit_entities(
            hass, entry, "slave_2", [("sensor", "humidity_extract_air")]
        )

        volumes: dict[str, float] = {"slave_2": 40.0, "slave_3": 15.0}
        surface_temps: dict[str, float] = {}
        monkeypatch.setattr(coord, "room_volume_m3", volumes.get, raising=False)
        monkeypatch.setattr(coord, "room_surface_temperature", surface_temps.get, raising=False)

        # 1. Extract-air high mold risk with moving extract fan emits calm warning alert
        #    and falls back to humidity_extract_air when mold_risk entity is not enabled.
        room_high = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_high["dew_point_extract_air"] == 17.0
        assert room_high["mold_risk"] == "high"
        assert room_high["mold_risk_basis"] == "extract_air"
        assert room_high["mold_risk_surface_rh"] is None
        assert room_high["mold_risk_dew_point_margin_k"] is None
        assert room_high["mold_risk_extract_air_moving"] is True
        assert room_high["room_volume_m3"] == 40.0
        assert room_high["air_change_rate"] == 1.12

        mold_alerts = [a for a in room_high["alerts"] if a["code"] == "unit_mold_risk"]
        assert len(mold_alerts) == 1
        assert mold_alerts[0]["severity"] == "warning"
        assert mold_alerts[0]["entity_id"] == hum_ents["humidity_extract_air"].entity_id

        # When the dedicated mold_risk entity is enabled, the alert targets it directly.
        mold_ents = register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "mold_risk"), ("sensor", "air_change_rate")],
        )
        room_high_with_entity = build_room_overview_response(hass, unit="slave_2", language="en")
        mold_alerts_direct = [
            a for a in room_high_with_entity["alerts"] if a["code"] == "unit_mold_risk"
        ]
        assert len(mold_alerts_direct) == 1
        assert mold_alerts_direct[0]["entity_id"] == mold_ents["mold_risk"].entity_id

        # House overview and climate matrix expose ACH, entity ID, dew point, and mold risk consistently.
        house = build_house_overview_response(hass, language="en")
        assert _by_key(house["units"], "slave_2")["air_change_rate"] == 1.12
        assert (
            _by_key(house["units"], "slave_2")["air_change_rate_entity_id"]
            == mold_ents["air_change_rate"].entity_id
        )
        assert _by_key(house["units"], "slave_3")["air_change_rate"] == 2.0
        assert _by_key(house["units"], "slave_3")["air_change_rate_entity_id"] is None

        matrix = build_climate_matrix_response(hass, language="en")
        matrix_living = _by_key(matrix["units"], "slave_2")
        matrix_bath = _by_key(matrix["units"], "slave_3")
        assert matrix_living["dew_point_extract_air"] == 17.0
        assert matrix_living["mold_risk"] == "high"
        assert matrix_bath["dew_point_extract_air"] is None
        assert matrix_bath["mold_risk"] is None

        # 2. Extract fan stopped suppresses unit_mold_risk alert even at high mold risk.
        coord.data["slave_2"] = replace(living_state, supply_air_flow=0, extract_air_flow=0)
        room_stopped = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_stopped["mold_risk"] == "high"
        assert room_stopped["mold_risk_extract_air_moving"] is False
        assert room_stopped["air_change_rate"] == 0.0
        assert not any(a["code"] == "unit_mold_risk" for a in room_stopped["alerts"])

        # 3. Moderate RH (55%) alone is low risk (no alert), but cold wall surface triggers
        #    surface_temperature basis with surface RH, dew point margin, and high-risk info alert.
        coord.data["slave_2"] = replace(living_state, humidity_extract_air=55)
        room_low = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_low["mold_risk"] == "low"
        assert room_low["mold_risk_basis"] == "extract_air"
        assert not any(a["code"] == "unit_mold_risk" for a in room_low["alerts"])

        surface_temps["slave_2"] = 13.0
        room_surface = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_surface["mold_risk"] == "high"
        assert room_surface["mold_risk_basis"] == "surface_temperature"
        assert room_surface["mold_risk_surface_rh"] is not None
        assert room_surface["mold_risk_surface_rh"] > 80.0
        assert room_surface["mold_risk_dew_point_margin_k"] is not None
        assert room_surface["mold_risk_dew_point_margin_k"] <= 2.0
        assert any(
            a["code"] == "unit_mold_risk" and a["severity"] == "warning"
            for a in room_surface["alerts"]
        )

        # Elevated risk (68% RH, no cold surface) does NOT emit an alert.
        surface_temps.clear()
        coord.data["slave_2"] = replace(living_state, humidity_extract_air=68)
        room_elevated = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_elevated["mold_risk"] == "elevated"
        assert not any(a["code"] == "unit_mold_risk" for a in room_elevated["alerts"])

        # Plain unit never reports dew point or mold risk.
        room_plain = build_room_overview_response(hass, unit="slave_3", language="en")
        assert room_plain["dew_point_extract_air"] is None
        assert room_plain["mold_risk"] is None
        assert room_plain["room_volume_m3"] == 15.0
        assert room_plain["air_change_rate"] == 2.0

    def test_defensive_coordinator_helpers_handle_missing_and_invalid_values(self) -> None:
        class _MinimalCoordinator:
            pass

        class _BadCoordinator:
            def room_volume_m3(self, _room_key: str) -> object:
                return float("nan")

            def room_surface_temperature(self, _room_key: str) -> object:
                return float("inf")

            def ventilation_concept_config(self) -> object:
                return "not-a-config"

            def ventilation_concept_evaluation(self) -> object:
                return 123

        class _ZeroVolumeCoordinator:
            def room_volume_m3(self, _room_key: str) -> object:
                return 0.0

        minimal = _MinimalCoordinator()
        bad = _BadCoordinator()
        zero = _ZeroVolumeCoordinator()

        assert coordinator_room_volume(minimal, "slave_2") is None  # type: ignore[arg-type]
        assert coordinator_room_surface_temp(minimal, "slave_2") is None  # type: ignore[arg-type]
        assert coordinator_ventilation_concept_config(minimal) is None  # type: ignore[arg-type]
        assert coordinator_ventilation_concept_evaluation(minimal) is None  # type: ignore[arg-type]

        assert coordinator_room_volume(bad, "slave_2") is None  # type: ignore[arg-type]
        assert coordinator_room_surface_temp(bad, "slave_2") is None  # type: ignore[arg-type]
        assert coordinator_ventilation_concept_config(bad) is None  # type: ignore[arg-type]
        assert coordinator_ventilation_concept_evaluation(bad) is None  # type: ignore[arg-type]

        assert coordinator_room_volume(zero, "slave_2") is None  # type: ignore[arg-type]

    async def test_plain_house_compare_exhaust_airflow_din_status_and_external_outdoor(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.frontend._widget_common import (
            coordinator_external_outdoor_temperature,
        )
        from custom_components.meltem_ventilation.frontend.widgets_overview import (
            build_cross_ventilation_response,
        )
        from custom_components.meltem_ventilation.ventilation_concept import (
            CONF_LIVING_AREA_M2,
            CONF_OUTDOOR_TEMPERATURE_ENTITY,
        )

        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2),
            RoomConfig(key="slave_3", name="Bedroom", profile="ii_plain", slave=3),
        ]
        state_by_key = {
            "slave_2": with_fresh_read_groups(
                RoomState(supply_air_flow=30, extract_air_flow=30, exhaust_temperature=14.2),
                "flow",
                "temperature",
            ),
            "slave_3": with_fresh_read_groups(
                RoomState(supply_air_flow=20, extract_air_flow=20, exhaust_temperature=13.6),
                "flow",
                "temperature",
            ),
        }
        entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states=state_by_key,
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        for room in rooms:
            register_unit_entities(
                hass,
                entry,
                room.key,
                [
                    ("sensor", "supply_air_flow"),
                    ("sensor", "extract_air_flow"),
                    ("sensor", "exhaust_temperature"),
                ],
            )
        hass.config_entries.async_update_entry(
            entry,
            options={
                CONF_LIVING_AREA_M2: 120.0,
                CONF_OUTDOOR_TEMPERATURE_ENTITY: "sensor.outdoor_station",
            },
        )
        hass.states.async_set(
            "sensor.outdoor_station",
            "6.44",
            {"unit_of_measurement": "°C", "device_class": "temperature"},
        )
        coord.refresh_building_physics_options()

        assert coordinator_external_outdoor_temperature(coord) == (6.4, "sensor.outdoor_station")

        # Non-temperature external outdoor sensor is never injected into plain-only house chart.
        hass.states.async_set(
            "sensor.outdoor_station",
            "55",
            {"unit_of_measurement": "%", "device_class": "humidity"},
        )
        invalid_house_meta = build_climate_history_meta_response(
            hass, scope="house", entry_id=entry.entry_id
        )
        assert "outdoor_air_temperature" not in invalid_house_meta["entities"]
        hass.states.async_set(
            "sensor.outdoor_station",
            "6.44",
            {"unit_of_measurement": "°C", "device_class": "temperature"},
        )

        house_overview = build_house_overview_response(hass, entry_id=entry.entry_id)
        assert house_overview["outdoor_air_temperature"] == 6.4
        assert house_overview["outdoor_temperature_entity_id"] == "sensor.outdoor_station"

        cv = build_cross_ventilation_response(hass, entry_id=entry.entry_id)
        assert cv["outdoor_air_temperature"] == 6.4

        matrix = build_climate_matrix_response(hass, entry_id=entry.entry_id)
        assert matrix["outdoor_air_temperature"] == 6.4
        assert matrix["outdoor_temperature_entity_id"] == "sensor.outdoor_station"

        house_meta = build_climate_history_meta_response(
            hass, scope="house", entry_id=entry.entry_id
        )
        assert house_meta["entities"]["outdoor_air_temperature"] == "sensor.outdoor_station"
        assert house_meta["live"]["outdoor_air_temperature"] == 6.4
        assert house_meta["din_moisture_protection_m3h"] is not None
        assert house_meta["din_nominal_m3h"] is not None
        assert len(house_meta["status_entities"]["intensive"]) == 2
        assert len(house_meta["status_entities"]["frost_protection_active"]) == 2
        assert len(house_meta["compare_units"]) == 2
        by_key = {u["key"]: u for u in house_meta["compare_units"]}
        assert "exhaust_temperature" in by_key["slave_2"]["entities"]
        assert "supply_air_flow" in by_key["slave_2"]["entities"]
        assert by_key["slave_2"]["live"]["exhaust_temperature"] == 14.2
        assert by_key["slave_2"]["live"]["supply_air_flow"] == 30.0

        room_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_2", entry_id=entry.entry_id
        )
        assert room_meta["entities"]["outdoor_air_temperature"] == "sensor.outdoor_station"
        assert room_meta["live"]["outdoor_air_temperature"] == 6.4
        assert room_meta["din_moisture_protection_m3h"] is None
        assert len(room_meta["status_entities"]["intensive"]) == 1
        assert len(room_meta["status_entities"]["frost_protection_active"]) == 1

        # Updating external outdoor temperature triggers frontend update without errors.
        hass.states.async_set(
            "sensor.outdoor_station",
            "5.8",
            {"unit_of_measurement": "°C", "device_class": "temperature"},
        )
        await hass.async_block_till_done()
        assert coord.external_outdoor_temperature() == 5.8
        coord._unloading = True
        coord.refresh_building_physics_options()

    async def test_external_outdoor_validation_precedence_notifications_and_gating(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.frontend._widget_common import (
            coordinator_external_outdoor_temperature,
        )
        from custom_components.meltem_ventilation.frontend.subscriptions import (
            FRONTEND_TOPIC_ALL,
            FRONTEND_TOPIC_ROOM,
        )
        from custom_components.meltem_ventilation.ventilation_concept import (
            CONF_OUTDOOR_TEMPERATURE_ENTITY,
            CONF_SURFACE_TEMPERATURE_ENTITIES,
        )

        # Room 1 has humidity/outdoor sensor; Room 2 is plain with restricted supported_entity_keys.
        room_fc = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        room_limited = RoomConfig(
            key="slave_3",
            name="Utility",
            profile="ii_plain",
            slave=3,
            supported_entity_keys=frozenset({"supply_air_flow", "extract_air_flow"}),
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[room_fc, room_limited],
            states={
                "slave_2": with_fresh_read_groups(
                    RoomState(
                        supply_air_flow=35,
                        extract_air_flow=35,
                        outdoor_air_temperature=7.2,
                        extract_air_temperature=21.0,
                        humidity_extract_air=50,
                    ),
                    "flow",
                    "temperature",
                    "air_quality",
                ),
                # Stale flow group on room_limited tests compare_units flow_ok=False branch.
                "slave_3": RoomState(supply_air_flow=25, extract_air_flow=25),
            },
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "supply_air_flow"), ("sensor", "outdoor_air_temperature")],
        )
        register_unit_entities(
            hass,
            entry,
            "slave_3",
            [("sensor", "supply_air_flow"), ("sensor", "extract_air_flow")],
        )

        # 1) Non-temperature unit and non-temperature device_class return (None, None)
        #    and are never injected into chart_entities["outdoor_air_temperature"].
        hass.config_entries.async_update_entry(
            entry,
            options={CONF_OUTDOOR_TEMPERATURE_ENTITY: "sensor.wrong_sensor"},
        )
        hass.states.async_set(
            "sensor.wrong_sensor",
            "55",
            {"unit_of_measurement": "%", "device_class": "humidity"},
        )
        assert coordinator_external_outdoor_temperature(coord) == (None, None)

        hass.states.async_set(
            "sensor.wrong_sensor",
            "55",
            {"device_class": "humidity"},
        )
        assert coordinator_external_outdoor_temperature(coord) == (None, None)

        # Temporarily unavailable valid temperature sensor still returns (None, entity_id).
        hass.states.async_set(
            "sensor.wrong_sensor",
            "unavailable",
            {"unit_of_measurement": "°C", "device_class": "temperature"},
        )
        assert coordinator_external_outdoor_temperature(coord) == (None, "sensor.wrong_sensor")

        # Valid temperature sensor on room_limited (which has no Meltem outdoor sensor):
        # house chart keeps Meltem sensor precedence while room_limited uses external fallback.
        hass.states.async_set(
            "sensor.wrong_sensor",
            "3.5",
            {"unit_of_measurement": "°C", "device_class": "temperature"},
        )
        house_meta = build_climate_history_meta_response(
            hass, scope="house", entry_id=entry.entry_id
        )
        assert "outdoor_air_temperature" not in house_meta["entities"]
        # room_limited has intensive/frost_protection_active excluded by supported_entity_keys!
        assert len(house_meta["status_entities"]["intensive"]) == 1
        assert len(house_meta["status_entities"]["frost_protection_active"]) == 1
        # Stale flow group on room_limited produces None live airflow in compare_units.
        compare_by_key = {u["key"]: u for u in house_meta["compare_units"]}
        assert compare_by_key["slave_3"]["live"]["supply_air_flow"] is None
        assert compare_by_key["slave_3"]["live"]["extract_air_flow"] is None

        # Room meta for room_limited omits unsupported status_entities and injects external outdoor.
        limited_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_3", entry_id=entry.entry_id
        )
        assert limited_meta["status_entities"] == {}
        assert limited_meta["entities"]["outdoor_air_temperature"] == "sensor.wrong_sensor"
        assert limited_meta["live"]["outdoor_air_temperature"] == 3.5

        # Meltem outdoor sensor takes precedence in house overview & matrix when online,
        # and falls back to external sensor when Meltem temperature group is stale/offline.
        house_online = build_house_overview_response(hass, entry_id=entry.entry_id)
        assert house_online["outdoor_air_temperature"] == 7.2
        matrix_online = build_climate_matrix_response(hass, entry_id=entry.entry_id)
        assert matrix_online["outdoor_air_temperature"] == 7.2

        coord.data["slave_2"] = with_fresh_read_groups(
            RoomState(supply_air_flow=35, extract_air_flow=35, outdoor_air_temperature=7.2),
            "flow",
        )
        house_fallback = build_house_overview_response(hass, entry_id=entry.entry_id)
        assert house_fallback["outdoor_air_temperature"] == 3.5
        assert house_fallback["outdoor_temperature_entity_id"] == "sensor.wrong_sensor"
        matrix_fallback = build_climate_matrix_response(hass, entry_id=entry.entry_id)
        assert matrix_fallback["outdoor_air_temperature"] == 3.5
        assert matrix_fallback["outdoor_temperature_entity_id"] == "sensor.wrong_sensor"

        # Disabled status entities on room_fc are excluded from status_entities too.
        ent_reg = er.async_get(hass)
        for status_domain, status_key in (
            ("switch", "intensive"),
            ("binary_sensor", "frost_protection_active"),
        ):
            eid = ent_reg.async_get_entity_id(
                status_domain, DOMAIN, room_entity_unique_id(entry.entry_id, "slave_2", status_key)
            )
            assert eid is not None
            ent_reg.async_update_entity(eid, disabled_by=er.RegistryEntryDisabler.USER)
        fc_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_2", entry_id=entry.entry_id
        )
        assert fc_meta["status_entities"] == {}

        # 2) Notification gating in coordinator/building_physics.py:
        #    - Outdoor-only sensor change notifies FRONTEND_TOPIC_ALL and skips building_physics listeners.
        #    - Same entity as BOTH surface & outdoor notifies building_physics listeners AND
        #      dispatches FRONTEND_TOPIC_ALL once without redundant FRONTEND_TOPIC_ROOM.
        bp_listener_calls = 0

        def _on_bp() -> None:
            nonlocal bp_listener_calls
            bp_listener_calls += 1

        unsub_bp = coord.async_add_building_physics_listener(_on_bp)
        try:
            hass.config_entries.async_update_entry(
                entry,
                options={
                    CONF_OUTDOOR_TEMPERATURE_ENTITY: "sensor.outdoor_only",
                    CONF_SURFACE_TEMPERATURE_ENTITIES: {"slave_2": "sensor.wall_only"},
                },
            )
            hass.states.async_set("sensor.outdoor_only", "4.0", {"unit_of_measurement": "°C"})
            hass.states.async_set("sensor.wall_only", "15.0", {"unit_of_measurement": "°C"})
            coord.refresh_building_physics_options()
            bp_listener_calls = 0

            with patch(
                "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
            ) as notify_mock:
                hass.states.async_set("sensor.outdoor_only", "4.5", {"unit_of_measurement": "°C"})
                await hass.async_block_till_done()
                assert bp_listener_calls == 0
                assert [c.kwargs["topic"] for c in notify_mock.call_args_list] == [
                    FRONTEND_TOPIC_ALL
                ]

                notify_mock.reset_mock()
                hass.states.async_set("sensor.wall_only", "14.2", {"unit_of_measurement": "°C"})
                await hass.async_block_till_done()
                assert bp_listener_calls == 1
                assert [
                    (c.kwargs["topic"], c.kwargs.get("room_key"))
                    for c in notify_mock.call_args_list
                ] == [(FRONTEND_TOPIC_ROOM, "slave_2")]

            # Now configure the SAME entity as both surface and outdoor sensor.
            hass.config_entries.async_update_entry(
                entry,
                options={
                    CONF_OUTDOOR_TEMPERATURE_ENTITY: "sensor.shared_temp",
                    CONF_SURFACE_TEMPERATURE_ENTITIES: {"slave_2": "sensor.shared_temp"},
                },
            )
            hass.states.async_set("sensor.shared_temp", "10.0", {"unit_of_measurement": "°C"})
            coord.refresh_building_physics_options()
            bp_listener_calls = 0

            with patch(
                "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
            ) as notify_mock:
                hass.states.async_set("sensor.shared_temp", "9.5", {"unit_of_measurement": "°C"})
                await hass.async_block_till_done()
                assert bp_listener_calls == 1
                assert [c.kwargs["topic"] for c in notify_mock.call_args_list] == [
                    FRONTEND_TOPIC_ALL
                ]
        finally:
            unsub_bp()
            coord._unloading = True
            coord.refresh_building_physics_options()
