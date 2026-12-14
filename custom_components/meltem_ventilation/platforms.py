"""Home Assistant platform mappings for Meltem entities.

Kept separate from ``const.py`` so protocol and hardware modules can import
constants without pulling in Home Assistant at runtime.
"""

from __future__ import annotations

from homeassistant.const import Platform

from .const import ENTITY_DOMAIN_BY_KEY, GATEWAY_ENTITY_DOMAIN_BY_KEY, PLATFORM_DOMAINS

PLATFORMS: list[Platform] = [Platform(domain) for domain in PLATFORM_DOMAINS]

GATEWAY_ENTITY_PLATFORM_BY_KEY: dict[str, Platform] = {
    key: Platform(domain) for key, domain in GATEWAY_ENTITY_DOMAIN_BY_KEY.items()
}

ENTITY_PLATFORM_BY_KEY: dict[str, Platform] = {
    key: Platform(domain) for key, domain in ENTITY_DOMAIN_BY_KEY.items()
}
