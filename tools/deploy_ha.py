"""Install, update, rollback, or restore the official Meltem Modbus release on Home Assistant."""

from __future__ import annotations

import sys
from pathlib import Path

if __package__ in {None, ""}:
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from tools._ha_deploy import DeploySpec
from tools._ha_deploy import main as _run_main

SPEC = DeploySpec(
    domain="meltem_ventilation",
    display_name="Meltem Modbus",
    github_repo="manndreas/meltem-ha",
    release_asset_prefix="meltem-ha",
    source_relpath="custom_components/meltem_ventilation",
    bundle_check_cmd=("npm", "run", "--silent", "build:check"),
    frontend_build_cmd=("npm", "run", "--silent", "build"),
    repo_root=Path(__file__).resolve().parent.parent,
)


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for deploying Meltem Modbus to Home Assistant."""
    return _run_main(SPEC, argv)


if __name__ == "__main__":
    sys.exit(main())
