"""Home Assistant platform mappings for Meltem entities.

Kept separate from ``const.py`` so protocol and hardware modules can import
constants without pulling in Home Assistant at runtime.
"""

from __future__ import annotations

from collections.abc import Mapping
from types import MappingProxyType
from typing import Final

from homeassistant.const import Platform

from . import const

__all__ = [
    "ENTITY_PLATFORM_BY_KEY",
    "GATEWAY_ENTITY_PLATFORM_BY_KEY",
    "PLATFORMS",
]

_PLATFORM_BY_DOMAIN: Final[Mapping[const.EntityDomain, Platform]] = MappingProxyType(
    {domain: Platform(domain) for domain in const.PLATFORM_DOMAINS}
)

PLATFORMS: Final[tuple[Platform, ...]] = tuple(
    _PLATFORM_BY_DOMAIN[domain] for domain in const.PLATFORM_DOMAINS
)

GATEWAY_ENTITY_PLATFORM_BY_KEY: Final[Mapping[str, Platform]] = MappingProxyType(
    {key: _PLATFORM_BY_DOMAIN[domain] for key, domain in const.GATEWAY_ENTITY_DOMAIN_BY_KEY.items()}
)

ENTITY_PLATFORM_BY_KEY: Final[Mapping[str, Platform]] = MappingProxyType(
    {key: _PLATFORM_BY_DOMAIN[domain] for key, domain in const.ENTITY_DOMAIN_BY_KEY.items()}
)
