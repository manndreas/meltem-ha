"""Modular helpers for deterministic Home Assistant screenshot capture.

Package-level re-exports resolve lazily via PEP 562 so spawned
``ProcessPoolExecutor`` workers importing ``tools._screenshots.imaging`` do not
eagerly load ``aiohttp``, ``sqlite3``, or fixture/seeding dependencies.
"""

from __future__ import annotations

import importlib
from typing import Final

_EXPORTS: Final[dict[str, str]] = {
    # fixtures
    "CLIMATE_MATRIX_THRESHOLD": "fixtures",
    "FIXTURE_PRESETS": "fixtures",
    "FIXTURE_PRESET_NAMES": "fixtures",
    "FixturePreset": "fixtures",
    "FixtureUnitSpec": "fixtures",
    "_build_demo_register_map": "fixtures",
    "build_fixture_register_map": "fixtures",
    "get_fixture_preset": "fixtures",
    # imaging
    "WEBP_LOSSLESS_METHOD": "imaging",
    "WEBP_LOSSLESS_QUALITY": "imaging",
    "WEBP_LOSSY_QUALITY": "imaging",
    "_DarkAudit": "imaging",
    "_EncodeResult": "imaging",
    "_RgbImageLike": "imaging",
    "_audit_dark_rgb": "imaging",
    "_create_image_executor": "imaging",
    "_encode_rgb_webp_and_audit": "imaging",
    "_encode_webp_and_audit_worker": "imaging",
    "_optimize_screenshots": "imaging",
    "_reoptimize_webp_and_audit_worker": "imaging",
    "_report_optimization_and_audit": "imaging",
    # seeding
    "BASE_URL": "seeding",
    "CLIENT_ID": "seeding",
    "DEMO_FIXED_NOW": "seeding",
    "DEMO_FIXED_NOW_UTC": "seeding",
    "DEMO_TIMEZONE": "seeding",
    "HA_PORT": "seeding",
    "MOCK_GATEWAY_HOST": "seeding",
    "MOCK_GATEWAY_PORT": "seeding",
    "REPO_ROOT": "seeding",
    "_DemoClient": "seeding",
    "_DemoMetadata": "seeding",
    "_apply_post_setup_fixture_states": "seeding",
    "_build_demo_history_curves": "seeding",
    "_complete_onboarding": "seeding",
    "_configure_demo_devices_and_dashboard": "seeding",
    "_create_meltem_entry_via_rest": "seeding",
    "_demo_outdoor_temp": "seeding",
    "_prepare_demo_dir": "seeding",
    "_required_initial_entity_counts": "seeding",
    "_required_post_config_entity_counts": "seeding",
    "_seed_recorder_history": "seeding",
    "_wait_for_ha": "seeding",
    "_wait_for_populated_entities": "seeding",
    "build_fixture_history_curves": "seeding",
    "seed_fixture_recorder_history": "seeding",
}

__all__ = sorted(_EXPORTS)


def __getattr__(name: str) -> object:
    submodule_name = _EXPORTS.get(name)
    if submodule_name is None:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    module = importlib.import_module(f"{__name__}.{submodule_name}")
    value: object = getattr(module, name)
    globals()[name] = value
    return value
