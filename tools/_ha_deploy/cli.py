"""CLI argument parsing, plan rendering, and end-to-end deployment orchestration."""

from __future__ import annotations

import argparse
import math
import re
import sys
import tempfile
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

from .archives import build_clean_tar_gz, compute_diff, read_min_ha_version
from .config import build_deploy_config, compare_versions, load_env_values
from .ha_api import HaApiClient, filter_domain_log_lines, wait_for_ha_restart
from .models import (
    DEFAULT_RESTART_TIMEOUT_SECONDS,
    SSH_TIMEOUT_SECONDS,
    DeployConfig,
    DeployConfigError,
    DeployPlan,
    DeployRuntimeError,
    DeploySpec,
    FileDiff,
    HaInstanceInfo,
    RemoteState,
    SourcePayload,
    Transport,
)
from .sources import (
    prepare_git_release_payload,
    prepare_github_release_payload,
    prepare_local_payload,
    prepare_rollback_payload,
)
from .transports import LocalTransport, SshTransport


def classify_action(payload: SourcePayload, remote: RemoteState, diff: FileDiff) -> str:
    """Return a clear deployment action label (INSTALL / UPDATE / DOWNGRADE / UP-TO-DATE)."""
    if not remote.installed:
        return "INSTALL"
    if not diff.has_changes:
        return "UP-TO-DATE"
    if remote.version is None:
        return "UPDATE"
    cmp_val = compare_versions(payload.version, remote.version)
    if cmp_val > 0:
        return "UPDATE"
    if cmp_val < 0:
        return "DOWNGRADE"
    return "SYNC" if payload.source_kind == "release" else "UPDATE (same version)"


def _print_diff_sample(prefix: str, paths: Sequence[str], limit: int = 10) -> None:
    for path in paths[:limit]:
        print(f"  {prefix} {path}")
    if len(paths) > limit:
        print(f"  {prefix} ... and {len(paths) - limit} more")


def _print_plan_summary(plan: DeployPlan) -> None:
    spec, payload, remote, diff = plan.spec, plan.payload, plan.remote, plan.diff
    print(f"Integration : {spec.display_name} ({spec.domain})")
    print(f"Source      : {payload.source_label} — v{payload.version} ({len(payload.files)} files)")
    print(f"Target      : {plan.target_desc}")
    if remote.installed:
        print(f"Installed   : v{remote.version or 'unknown'} ({len(remote.files)} files)")
    else:
        print("Installed   : not installed")
    print(f"Action      : {plan.action}")
    if plan.ha_info is not None:
        loaded = "loaded" if spec.domain in plan.ha_info.components else "not loaded"
        print(
            f"HA Instance : {plan.ha_info.location_name or 'Home Assistant'} "
            f"v{plan.ha_info.version} ({plan.ha_info.state}, integration {loaded})"
        )
        if (
            plan.min_ha_version
            and plan.ha_info.version
            and compare_versions(plan.ha_info.version, plan.min_ha_version) < 0
        ):
            print(
                f"WARNING: HA v{plan.ha_info.version} is older than minimum supported v{plan.min_ha_version}."
            )
    if plan.action == "DOWNGRADE":
        print(
            "WARNING: Downgrading to an older version. If a newer dev build migrated "
            "ConfigEntry or .storage schemas, check HA logs carefully after restart."
        )
    print(
        f"File diff   : +{len(diff.added)} added, ~{len(diff.modified)} modified, -{len(diff.removed)} removed"
    )
    _print_diff_sample("+", diff.added)
    _print_diff_sample("~", diff.modified)
    _print_diff_sample("-", diff.removed)


def confirm_apply(action: str, domain: str, version: str, *, restart: bool, yes: bool) -> bool:
    """Ask for interactive confirmation before writing to HA unless ``--yes`` was given."""
    if yes:
        return True
    if not sys.stdin.isatty():
        raise DeployConfigError(
            "Live --apply requires an interactive terminal (or pass --yes explicitly)."
        )
    restart_note = " + HA Core restart" if restart else " (no HA restart)"
    prompt = f"Proceed with {action} of {domain} v{version}{restart_note}? [y/N]: "
    try:
        answer = input(prompt).strip().lower()
    except EOFError:
        return False
    return answer in {"y", "yes"}


def _fetch_post_restart_domain_logs(
    domain: str, api: HaApiClient, transport: Transport
) -> tuple[list[str] | None, str]:
    """Fetch filtered domain log lines via HA API, falling back to ``ha core logs``."""
    log_lines = api.get_domain_error_lines(domain)
    if log_lines is not None:
        return log_lines, "/api/error_log"
    try:
        cli_res = transport.run_ha_cli(["core", "logs"], timeout=SSH_TIMEOUT_SECONDS)
    except DeployRuntimeError:
        cli_res = None
    if cli_res is not None and cli_res[0] == 0:
        return filter_domain_log_lines(cli_res[1], domain), "ha core logs"
    return None, ""


def _restart_via_api(
    spec: DeploySpec,
    api: HaApiClient,
    transport: Transport,
    *,
    was_installed: bool,
    timeout_seconds: float,
) -> int:
    print("==> Checking Home Assistant configuration via API...", flush=True)
    valid, errors = api.check_config()
    if not valid:
        print(
            f"ERROR: Home Assistant config check failed; aborting restart:\n{errors}",
            file=sys.stderr,
        )
        return 1
    print("==> Triggering Home Assistant Core restart...", flush=True)
    already_down = api.trigger_restart()
    print(
        f"==> Waiting for Home Assistant to return (timeout {int(timeout_seconds)}s)...",
        flush=True,
    )
    info = wait_for_ha_restart(api, timeout_seconds=timeout_seconds, saw_down=already_down)
    loaded = spec.domain in info.components
    print(f"==> Home Assistant v{info.version} is back online (state={info.state}).")
    if was_installed and not loaded:
        print(
            f"WARNING: Integration '{spec.domain}' is not listed among loaded components after restart."
        )
    elif not was_installed:
        print(
            f"Next step: Add '{spec.display_name}' under Settings -> Devices & services -> Add integration."
        )
    log_lines, log_source = _fetch_post_restart_domain_logs(spec.domain, api, transport)
    if log_lines is None:
        print(
            "NOTE: Post-restart log check skipped (/api/error_log is unavailable on this Home "
            "Assistant version and 'ha core logs' could not be read). "
            "Check Settings -> System -> Logs manually."
        )
    elif log_lines:
        print(
            f"WARNING: Found {len(log_lines)} warning/error log line(s) for {spec.domain} "
            f"(via {log_source}):"
        )
        for line in log_lines[-15:]:
            print(f"  {line}")
    else:
        print(
            f"==> Error log check clean: no warnings/errors for {spec.domain} (via {log_source})."
        )
    return 0


def _restart_via_ha_cli(transport: Transport, *, timeout_seconds: float) -> int:
    print("==> No HA_TOKEN configured; attempting HAOS CLI check & restart via SSH...", flush=True)
    cli_timeout = max(SSH_TIMEOUT_SECONDS, timeout_seconds)
    check_res = transport.run_ha_cli(["core", "check"], timeout=cli_timeout)
    if check_res is None:
        print(
            "NOTE: Neither HA_TOKEN nor the 'ha' CLI is available. Restart Home Assistant manually."
        )
        return 0
    rc, stdout_text, stderr_text = check_res
    if rc != 0:
        print(
            f"ERROR: 'ha core check' failed; aborting restart:\n{stderr_text or stdout_text}",
            file=sys.stderr,
        )
        return 1
    restart_res = transport.run_ha_cli(["core", "restart"], timeout=cli_timeout)
    if restart_res is None or restart_res[0] != 0:
        detail = "" if restart_res is None else (restart_res[2] or restart_res[1])
        print(f"ERROR: 'ha core restart' failed: {detail}", file=sys.stderr)
        return 1
    print(
        "==> Triggered 'ha core restart'. Configure HA_TOKEN in .env for post-restart log checks."
    )
    return 0


def perform_restart_and_verify(
    spec: DeploySpec,
    api: HaApiClient | None,
    transport: Transport,
    *,
    was_installed: bool,
    timeout_seconds: float,
) -> int:
    """Validate HA configuration, restart HA Core, and verify post-restart health."""
    if api is not None:
        return _restart_via_api(
            spec,
            api,
            transport,
            was_installed=was_installed,
            timeout_seconds=timeout_seconds,
        )
    return _restart_via_ha_cli(transport, timeout_seconds=timeout_seconds)


def _build_parser(spec: DeploySpec) -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            f"Install, update, rollback, or restore an official release of {spec.display_name} "
            f"({spec.domain}) on a Home Assistant instance. Defaults to a read-only dry run."
        )
    )
    parser.add_argument(
        "--env-file",
        type=Path,
        default=None,
        help="Path to .env file (default: .env in repo root).",
    )
    parser.add_argument(
        "--transport",
        choices=("ssh", "local"),
        default=None,
        help="Override DEPLOY_TRANSPORT from .env ('ssh' or 'local').",
    )
    parser.add_argument(
        "--config-dir",
        default=None,
        help="Override HA_CONFIG_DIR from .env (remote POSIX path or local mounted path).",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Apply changes to Home Assistant (without --apply, only a read-only dry run runs).",
    )
    parser.add_argument(
        "--yes",
        action="store_true",
        help="Skip interactive confirmation prompt (only valid with --apply).",
    )
    parser.add_argument(
        "--restart",
        action="store_true",
        help="Run HA config check, restart Home Assistant Core, and verify logs (requires --apply).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Redeploy even when remote files are already identical (requires --apply).",
    )
    parser.add_argument(
        "--build",
        action="store_true",
        help="Rebuild the frontend bundle before packaging local files.",
    )
    parser.add_argument(
        "--skip-build-check",
        action="store_true",
        help="Skip verifying that the committed frontend bundle matches frontend/src/.",
    )
    parser.add_argument(
        "--release",
        nargs="?",
        const="latest",
        default=None,
        metavar="TAG",
        help="Deploy the latest official release (or a specific tag such as v6.0.2).",
    )
    parser.add_argument(
        "--release-source",
        choices=("github", "git"),
        default=None,
        help="Where --release fetches files from: GitHub Releases ZIP (default) or local Git tag.",
    )
    parser.add_argument(
        "--rollback",
        type=Path,
        default=None,
        metavar="BACKUP_TAR_GZ",
        help="Restore a previously saved local backup archive from tmp/ha-backups/.",
    )
    parser.add_argument(
        "--no-backup",
        action="store_true",
        help="Skip downloading a pre-deploy backup archive when updating an existing install.",
    )
    parser.add_argument(
        "--no-api",
        action="store_true",
        help="Skip Home Assistant REST API calls even when HA_TOKEN is present in .env or shell.",
    )
    parser.add_argument(
        "--offline",
        action="store_true",
        help="Run local packaging and validation only without contacting SSH or HA API.",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=DEFAULT_RESTART_TIMEOUT_SECONDS,
        help=f"Seconds to wait for Home Assistant after --restart (default: {int(DEFAULT_RESTART_TIMEOUT_SECONDS)}).",
    )
    return parser


def _validate_args(args: argparse.Namespace) -> None:
    if args.yes and not args.apply:
        raise DeployConfigError("--yes requires --apply.")
    if args.restart and not args.apply:
        raise DeployConfigError("--restart requires --apply.")
    if args.force and not args.apply:
        raise DeployConfigError("--force requires --apply.")
    if args.offline and args.apply:
        raise DeployConfigError("--offline cannot be combined with --apply.")
    if args.release_source is not None and args.release is None:
        raise DeployConfigError("--release-source requires --release.")
    if args.release is not None and args.rollback is not None:
        raise DeployConfigError("--release and --rollback cannot be used together.")
    if args.build and (args.release is not None or args.rollback is not None):
        raise DeployConfigError("--build only applies when deploying from the local working tree.")
    if args.build and args.skip_build_check:
        raise DeployConfigError("--build cannot be combined with --skip-build-check.")
    if not math.isfinite(args.timeout) or args.timeout <= 0:
        raise DeployConfigError("--timeout must be a finite positive number of seconds.")


def _prepare_source_payload(
    spec: DeploySpec,
    args: argparse.Namespace,
    temp_dir: Path,
    *,
    env_values: dict[str, str] | None = None,
) -> SourcePayload:
    if args.rollback is not None:
        return prepare_rollback_payload(spec, args.rollback, temp_dir)
    if args.release is not None:
        if (args.release_source or "github") == "git":
            return prepare_git_release_payload(spec, args.release, temp_dir)
        return prepare_github_release_payload(spec, args.release, temp_dir, env_values=env_values)
    return prepare_local_payload(
        spec, run_build=bool(args.build), skip_build_check=bool(args.skip_build_check)
    )


def _create_transport(cfg: DeployConfig) -> Transport:
    if cfg.transport == "local":
        return LocalTransport(cfg.config_dir)
    if cfg.ssh is None:
        raise DeployConfigError("SSH configuration missing for SSH transport.")
    return SshTransport(cfg.ssh)


def _format_display_path(path: Path, repo_root: Path) -> str:
    return str(path.relative_to(repo_root)) if path.is_relative_to(repo_root) else str(path)


def _execute_deploy(
    spec: DeploySpec,
    args: argparse.Namespace,
    payload: SourcePayload,
    cfg: DeployConfig,
) -> int:
    transport = _create_transport(cfg)
    api = HaApiClient(cfg.ha_api) if cfg.ha_api is not None else None
    if cfg.ha_api is not None and not cfg.ha_api.verify_tls:
        print("WARNING: HA_VERIFY_TLS=false disables TLS certificate verification.")

    ha_info: HaInstanceInfo | None = None
    if api is not None:
        api.check_api_root()
        ha_info = api.get_instance_info()

    remote = transport.inspect_remote(spec.domain)
    diff = compute_diff(payload.files, remote.files)
    action = classify_action(payload, remote, diff)
    _print_plan_summary(
        DeployPlan(
            spec=spec,
            target_desc=transport.describe_target(),
            payload=payload,
            remote=remote,
            diff=diff,
            action=action,
            ha_info=ha_info,
            min_ha_version=read_min_ha_version(spec.repo_root),
        )
    )

    if not args.apply:
        print(
            "\nDry run complete — no changes were made. Pass --apply to deploy (add --restart to restart HA)."
        )
        return 0
    if action == "UP-TO-DATE" and not args.force:
        print(
            "\nTarget is already up to date (0 file differences). "
            "Pass --force to redeploy (and --restart to restart HA)."
        )
        return 0

    effective_action = "REDEPLOY" if action == "UP-TO-DATE" else action
    if not confirm_apply(
        effective_action,
        spec.domain,
        payload.version,
        restart=bool(args.restart),
        yes=bool(args.yes),
    ):
        print("Aborted.")
        return 1

    if remote.installed and not args.no_backup:
        stamp = datetime.now(tz=UTC).strftime("%Y%m%dT%H%M%SZ")
        safe_ver = re.sub(r"[^A-Za-z0-9._-]", "_", remote.version or "unknown")
        backup_path = spec.backup_dir / f"{spec.domain}-v{safe_ver}-{stamp}.tar.gz"
        print(
            f"==> Backing up current remote integration to {_format_display_path(backup_path, spec.repo_root)}...",
            flush=True,
        )
        if not transport.backup_remote(spec.domain, backup_path):
            print("WARNING: Remote directory disappeared before backup could be created.")

    archive_bytes = build_clean_tar_gz(payload.root_dir, payload.files)
    print(
        f"==> Deploying {len(payload.files)} files ({len(archive_bytes) // 1024} KiB compressed)...",
        flush=True,
    )
    transport.deploy_archive(
        spec.domain, archive_bytes, len(payload.files), payload.files["manifest.json"]
    )
    print(f"==> Successfully deployed {spec.domain} v{payload.version} ({effective_action}).")

    if args.restart:
        return perform_restart_and_verify(
            spec,
            api,
            transport,
            was_installed=remote.installed,
            timeout_seconds=float(args.timeout),
        )
    print(
        "NOTE: Restart Home Assistant Core for changes to take effect "
        "(or re-run with --apply --force --restart)."
    )
    return 0


def main(spec: DeploySpec, argv: list[str] | None = None) -> int:
    """CLI entrypoint for deploying ``spec`` to a Home Assistant instance."""
    args = _build_parser(spec).parse_args(argv)
    try:
        _validate_args(args)
        env_values: dict[str, str] | None = None
        cfg: DeployConfig | None = None
        if not args.offline or args.env_file is not None:
            env_path = args.env_file if args.env_file is not None else (spec.repo_root / ".env")
            env_values = load_env_values(env_path, explicit_env_file=args.env_file is not None)
        if not args.offline:
            cfg = build_deploy_config(
                env_values or {},
                transport_override=args.transport,
                config_dir_override=args.config_dir,
                disable_api=bool(args.no_api),
            )
        with tempfile.TemporaryDirectory(prefix="ha-deploy-src-") as tmp_name:
            payload = _prepare_source_payload(spec, args, Path(tmp_name), env_values=env_values)
            if args.offline or cfg is None:
                archive_bytes = build_clean_tar_gz(payload.root_dir, payload.files)
                print(
                    f"Offline dry run OK: {spec.display_name} ({spec.domain}) v{payload.version} "
                    f"from {payload.source_label} — {len(payload.files)} files "
                    f"({len(archive_bytes) // 1024} KiB compressed)."
                )
                return 0
            return _execute_deploy(spec, args, payload, cfg)
    except KeyboardInterrupt:
        print("\nAborted.", file=sys.stderr)
        return 130
    except DeployConfigError as err:
        print(f"CONFIG ERROR: {err}", file=sys.stderr)
        return 2
    except DeployRuntimeError as err:
        print(f"ERROR: {err}", file=sys.stderr)
        return 1
