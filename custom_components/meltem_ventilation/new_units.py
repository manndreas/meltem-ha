"""Repair issue for units the gateway reports but Home Assistant does not have yet."""

from __future__ import annotations

from collections.abc import Iterable
from typing import Final

from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from .const import DEFAULT_SCAN_SLAVE_END, DEFAULT_SCAN_SLAVE_START, DOMAIN

__all__ = [
    "NEW_UNITS_ISSUE_PREFIX",
    "NEW_UNITS_TRANSLATION_KEY",
    "NEW_UNIT_CHECK_FIRST_DELAY_SECONDS",
    "NEW_UNIT_CHECK_SECONDS",
    "NewUnitIssue",
    "new_units_issue_id",
]

# The gateway's unit list changes only when units are paired in the Meltem app,
# so an hourly check is enough; the first one waits until startup reads settle.
NEW_UNIT_CHECK_SECONDS: Final = 3600.0
NEW_UNIT_CHECK_FIRST_DELAY_SECONDS: Final = 300.0
NEW_UNITS_ISSUE_PREFIX: Final = "new_units_"
NEW_UNITS_TRANSLATION_KEY: Final = "new_units_found"


def new_units_issue_id(entry_id: str) -> str:
    """Return the repair issue ID for unconfigured units of one config entry."""

    return f"{NEW_UNITS_ISSUE_PREFIX}{entry_id}"


def _parse_issue_addresses(issue: ir.IssueEntry) -> tuple[int, ...]:
    """Extract ASCII integer unit addresses from an active issue's placeholders."""

    raw_addresses = (issue.translation_placeholders or {}).get("addresses")
    if not isinstance(raw_addresses, str):
        return ()
    return tuple(
        int(part)
        for item in raw_addresses.split(",")
        if (part := item.strip()).isascii() and part.isdigit()
    )


def _unconfigured_units(reported: Iterable[int], configured: Iterable[int]) -> tuple[int, ...]:
    """Return sorted valid unit addresses reported by the gateway but not configured."""

    configured_set = set(configured)
    return tuple(
        sorted(
            {
                address
                for address in reported
                if DEFAULT_SCAN_SLAVE_START <= address <= DEFAULT_SCAN_SLAVE_END
                and address not in configured_set
            }
        )
    )


def _issue_placeholders(new_units: tuple[int, ...]) -> dict[str, str]:
    """Build the translation placeholders for one non-empty set of new units."""

    return {
        "count": str(len(new_units)),
        "addresses": ", ".join(str(address) for address in new_units),
    }


def _issue_matches(
    issue: ir.IssueEntry,
    entry_id: str,
    placeholders: dict[str, str],
) -> bool:
    """Return whether ``issue`` already carries the exact active metadata we expect."""

    return (
        issue.active
        and not issue.is_persistent
        and issue.config_entry_id == entry_id
        and issue.data == {"entry_id": entry_id}
        and issue.is_fixable is True
        and issue.severity is ir.IssueSeverity.WARNING
        and issue.translation_key == NEW_UNITS_TRANSLATION_KEY
        and issue.translation_placeholders == placeholders
    )


class NewUnitIssue:
    """Raise one repair issue while the gateway reports units that are not set up.

    The units cannot be added without the user, since the profile on the type
    plate decides their entities. The issue outlives a reload, since deleting
    it would also forget that the user ignored it; the first check after a
    start updates or removes it, and Home Assistant removes it together with
    the config entry.
    """

    def __init__(self, hass: HomeAssistant, entry_id: str) -> None:
        self._hass = hass
        self._entry_id = entry_id
        self._issue_id = new_units_issue_id(entry_id)
        self._reported: tuple[int, ...] = ()

    @property
    def new_units(self) -> tuple[int, ...]:
        """Return the addresses the current active issue reports."""

        if not self._reported:
            return ()
        issue = ir.async_get(self._hass).async_get_issue(DOMAIN, self._issue_id)
        return self._reported if issue is not None and issue.active else ()

    def restore(self, configured: Iterable[int]) -> None:
        """Drop newly configured units from an active issue of an earlier run."""

        issue = ir.async_get(self._hass).async_get_issue(DOMAIN, self._issue_id)
        if issue is None or not issue.active:
            return
        self.update(_parse_issue_addresses(issue), configured)

    def update(self, reported: Iterable[int], configured: Iterable[int]) -> tuple[int, ...]:
        """Raise, update, or clear the issue for the latest unit list of the gateway."""

        new_units = _unconfigured_units(reported, configured)
        existing = ir.async_get(self._hass).async_get_issue(DOMAIN, self._issue_id)
        if not new_units:
            if existing is not None:
                ir.async_delete_issue(self._hass, DOMAIN, self._issue_id)
            self._reported = ()
            return ()

        placeholders = _issue_placeholders(new_units)
        if existing is None or not _issue_matches(existing, self._entry_id, placeholders):
            ir.async_create_issue(
                self._hass,
                DOMAIN,
                self._issue_id,
                config_entry_id=self._entry_id,
                data={"entry_id": self._entry_id},
                is_fixable=True,
                severity=ir.IssueSeverity.WARNING,
                translation_key=NEW_UNITS_TRANSLATION_KEY,
                translation_placeholders=placeholders,
            )
        self._reported = new_units
        return new_units
