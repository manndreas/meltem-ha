"""Install, update, rollback, or restore the official Meltem Modbus release on Home Assistant."""

from __future__ import annotations

import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Final

_REPO_ROOT: Final[Path] = Path(__file__).resolve().parent.parent

# Allow direct script execution (`python tools/deploy_ha.py`) without duplicating sys.path entries.
if __package__ in {None, ""} and str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from tools._ha_deploy import DeploySpec  # noqa: E402
from tools._ha_deploy import main as _run_main  # noqa: E402

__all__ = ["SPEC", "main"]

SPEC: Final[DeploySpec] = DeploySpec(
    domain="meltem_ventilation",
    display_name="Meltem Modbus",
    github_repo="manndreas/meltem-ha",
    release_asset_prefix="meltem-ha",
    source_relpath="custom_components/meltem_ventilation",
    blueprints_relpath="blueprints/automation/meltem_ventilation",
    bundle_check_cmd=("npm", "run", "--silent", "build:check"),
    frontend_build_cmd=("npm", "run", "--silent", "build"),
    repo_root=_REPO_ROOT,
)


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for deploying Meltem Modbus to Home Assistant."""
    return _run_main(SPEC, argv)


if __name__ == "__main__":
    raise SystemExit(main())
