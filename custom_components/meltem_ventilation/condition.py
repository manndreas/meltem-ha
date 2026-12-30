"""Purpose-specific automation conditions for Meltem units."""

from __future__ import annotations

from collections.abc import Mapping
from types import MappingProxyType
from typing import Final, override

from homeassistant.const import STATE_ON
from homeassistant.core import HomeAssistant, State, callback
from homeassistant.helpers.condition import Condition, EntityStateConditionBase

from .automation import (
    FILTER_CHANGE_DUE_DOMAIN_SPECS,
    FILTER_CHANGE_DUE_ENTITY_KEY,
    FILTER_CHECK_RECOMMENDED_ENTITY_KEY,
    filter_change_due_entities,
    filter_check_recommended_entities,
)

__all__ = [
    "CONDITIONS",
    "FilterChangeDueCondition",
    "FilterCheckRecommendedCondition",
    "async_get_conditions",
]


class _MeltemFilterEntityConditionBase(EntityStateConditionBase):
    """Shared base for Meltem filter binary-sensor conditions."""

    _domain_specs = FILTER_CHANGE_DUE_DOMAIN_SPECS
    _states = {STATE_ON}
    _primary_entities_only = False

    @override
    def _check_all_match_state(self, states: list[State]) -> bool:
        """Require at least one participating entity instead of vacuously matching empty sets."""

        if not states:
            return False
        return super()._check_all_match_state(states)


class FilterChangeDueCondition(_MeltemFilterEntityConditionBase):
    """Check whether a selected Meltem unit reports a filter change due."""

    @override
    @callback
    def entity_filter(self, entities: set[str]) -> set[str]:
        """Restrict targets to the Meltem filter status entity."""

        return filter_change_due_entities(self._hass, super().entity_filter(entities))


class FilterCheckRecommendedCondition(_MeltemFilterEntityConditionBase):
    """Check whether a selected Meltem unit recommends an intermediate filter check."""

    @override
    @callback
    def entity_filter(self, entities: set[str]) -> set[str]:
        """Restrict targets to the Meltem filter-check-recommended entity."""

        return filter_check_recommended_entities(self._hass, super().entity_filter(entities))


CONDITIONS: Final[Mapping[str, type[Condition]]] = MappingProxyType(
    {
        FILTER_CHANGE_DUE_ENTITY_KEY: FilterChangeDueCondition,
        FILTER_CHECK_RECOMMENDED_ENTITY_KEY: FilterCheckRecommendedCondition,
    }
)


async def async_get_conditions(hass: HomeAssistant) -> dict[str, type[Condition]]:
    """Return the conditions provided by the Meltem integration."""

    return dict(CONDITIONS)
