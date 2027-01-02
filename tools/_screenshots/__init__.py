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
    "apply_fixture_device_config": "fixtures",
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
    "_sync_demo_device_settings": "seeding",
    "_wait_for_ha": "seeding",
    "_wait_for_populated_entities": "seeding",
    "build_fixture_history_curves": "seeding",
    "find_available_port": "seeding",
    "seed_fixture_recorder_history": "seeding",
}

__all__ = [
    "BASE_URL",
    "CLIENT_ID",
    "CLIMATE_MATRIX_THRESHOLD",
    "DEMO_FIXED_NOW",
    "DEMO_FIXED_NOW_UTC",
    "DEMO_TIMEZONE",
    "FIXTURE_PRESETS",
    "FIXTURE_PRESET_NAMES",
    "HA_PORT",
    "MOCK_GATEWAY_HOST",
    "MOCK_GATEWAY_PORT",
    "REPO_ROOT",
    "WEBP_LOSSLESS_METHOD",
    "WEBP_LOSSLESS_QUALITY",
    "WEBP_LOSSY_QUALITY",
    "FixturePreset",
    "FixtureUnitSpec",
    "_DarkAudit",
    "_DemoClient",
    "_DemoMetadata",
    "_EncodeResult",
    "_RgbImageLike",
    "_apply_post_setup_fixture_states",
    "_audit_dark_rgb",
    "_build_demo_history_curves",
    "_build_demo_register_map",
    "_complete_onboarding",
    "_configure_demo_devices_and_dashboard",
    "_create_image_executor",
    "_create_meltem_entry_via_rest",
    "_demo_outdoor_temp",
    "_encode_rgb_webp_and_audit",
    "_encode_webp_and_audit_worker",
    "_optimize_screenshots",
    "_prepare_demo_dir",
    "_reoptimize_webp_and_audit_worker",
    "_report_optimization_and_audit",
    "_required_initial_entity_counts",
    "_required_post_config_entity_counts",
    "_seed_recorder_history",
    "_sync_demo_device_settings",
    "_wait_for_ha",
    "_wait_for_populated_entities",
    "apply_fixture_device_config",
    "build_fixture_history_curves",
    "build_fixture_register_map",
    "find_available_port",
    "get_fixture_preset",
    "seed_fixture_recorder_history",
]


def __getattr__(name: str) -> object:
    submodule_name = _EXPORTS.get(name)
    if submodule_name is None:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    module = importlib.import_module(f"{__name__}.{submodule_name}")
    value: object = getattr(module, name)
    globals()[name] = value
    return value
