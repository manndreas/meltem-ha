"""Tests for stable gateway, unit, and entity identifier contracts."""

from __future__ import annotations

import pytest

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.identifiers import (
    APP_SETUP_CODE_IDENTIFIER_PREFIX,
    entry_entity_unique_id_prefix,
    gateway_entity_unique_id,
    gateway_identifier,
    gateway_identifiers,
    is_app_setup_code_identifier,
    legacy_room_entity_unique_id,
    room_entity_unique_id,
    room_entity_unique_id_prefix,
    room_identifier,
    room_identifiers,
)
from custom_components.meltem_ventilation.models import RoomConfig


def _room(key: str = "slave_2", app_setup_code: str | None = None) -> RoomConfig:
    return RoomConfig(
        key=key,
        name="Living Room",
        profile="ii_fc",
        slave=2,
        app_setup_code=app_setup_code,
    )


class TestDeviceIdentifiers:
    def test_gateway_identifier_format_is_stable(self) -> None:
        assert gateway_identifier("entry-1") == (DOMAIN, "entry-1")
        assert gateway_identifiers("entry-1") == {(DOMAIN, "entry-1")}

    def test_room_identifier_format_is_stable(self) -> None:
        assert room_identifier("slave_2") == (DOMAIN, "slave_2")

    @pytest.mark.parametrize(
        ("app_setup_code", "expected"),
        [
            (None, {(DOMAIN, "slave_2")}),
            ("", {(DOMAIN, "slave_2")}),
            ("   \t ", {(DOMAIN, "slave_2")}),
            ("R000001", {(DOMAIN, "slave_2"), (DOMAIN, "app_setup_code:R000001")}),
            ("  R000001  ", {(DOMAIN, "slave_2"), (DOMAIN, "app_setup_code:R000001")}),
        ],
    )
    def test_room_identifiers_handles_optional_and_untrimmed_app_setup_code(
        self,
        app_setup_code: str | None,
        expected: set[tuple[str, str]],
    ) -> None:
        assert room_identifiers(_room(app_setup_code=app_setup_code)) == expected

    @pytest.mark.parametrize(
        ("identifier", "expected"),
        [
            ((DOMAIN, f"{APP_SETUP_CODE_IDENTIFIER_PREFIX}R000001"), True),
            ((DOMAIN, "slave_2"), False),
            ((DOMAIN, "entry-1"), False),
            (("other_domain", f"{APP_SETUP_CODE_IDENTIFIER_PREFIX}R000001"), False),
        ],
    )
    def test_is_app_setup_code_identifier(
        self, identifier: tuple[str, str], expected: bool
    ) -> None:
        assert is_app_setup_code_identifier(identifier) is expected


class TestEntityUniqueIds:
    def test_unique_id_formats_and_prefixes_are_stable(self) -> None:
        entry_prefix = entry_entity_unique_id_prefix("entry-1")
        room_prefix = room_entity_unique_id_prefix("entry-1", "slave_2")
        gateway_uid = gateway_entity_unique_id("entry-1", "gateway_uptime")
        room_uid = room_entity_unique_id("entry-1", "slave_2", "supply_level")
        legacy_uid = legacy_room_entity_unique_id("unit_1", "supply_level")

        assert entry_prefix == "meltem_ventilation_entry-1_"
        assert room_prefix == "meltem_ventilation_entry-1_slave_2_"
        assert gateway_uid == "meltem_ventilation_entry-1_gateway_uptime"
        assert room_uid == "meltem_ventilation_entry-1_slave_2_supply_level"
        assert legacy_uid == "meltem_ventilation_unit_1_supply_level"
        assert gateway_uid.startswith(entry_prefix)
        assert room_prefix.startswith(entry_prefix)
        assert room_uid.startswith(room_prefix)

    def test_room_and_gateway_unique_ids_isolate_multiple_entries(self) -> None:
        assert room_entity_unique_id("entry-1", "slave_2", "supply_level") != room_entity_unique_id(
            "entry-2", "slave_2", "supply_level"
        )
        assert gateway_entity_unique_id("entry-1", "gateway_uptime") != gateway_entity_unique_id(
            "entry-2", "gateway_uptime"
        )
