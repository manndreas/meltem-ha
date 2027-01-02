"""Focused offline unit and integration tests for tools/deploy_ha.py."""

from __future__ import annotations

import http.client
import io
import json
import os
import re
import stat
import subprocess
import tarfile
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from tools import deploy_ha

_ENV_EXAMPLE_KEY_RE = re.compile(r"^(?:#\s*)?([A-Z][A-Z0-9_]+)=")


def _make_repo(root: Path, *, version: str = "7.0.0") -> Path:
    comp = root / deploy_ha.INTEGRATION_RELPATH
    comp.mkdir(parents=True)
    (comp / "manifest.json").write_text(
        json.dumps({"domain": deploy_ha.DOMAIN, "version": version}), encoding="utf-8"
    )
    (comp / "__init__.py").write_text('"""Meltem."""\n', encoding="utf-8")
    (comp / "__pycache__").mkdir()
    (comp / "__pycache__" / "x.pyc").write_bytes(b"pyc")
    bp = root / deploy_ha.BLUEPRINTS_RELPATH
    bp.mkdir(parents=True)
    (bp / "away.yaml").write_text("blueprint:\n  domain: automation\n", encoding="utf-8")
    return root


def _make_release_zip(entries: dict[str, bytes], *, modes: dict[str, int] | None = None) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, data in entries.items():
            info = zipfile.ZipInfo(name)
            info.external_attr = (modes or {}).get(name, stat.S_IFREG | 0o644) << 16
            zf.writestr(info, data)
    return buf.getvalue()


def test_env_parsing_precedence_security_and_example_coverage(tmp_path: Path) -> None:
    parsed = deploy_ha.parse_env_text(
        "\ufeff# comment\n"
        "export SSH_HOST=ha.local # inline comment\n"
        'SSH_PASSWORD="p@ss # \\"1\\"\\n"\n'
        "HA_TOKEN='tok # literal'\n"
        "EMPTY_KEY=   # clears shell\n"
    )
    assert parsed == {
        "SSH_HOST": "ha.local",
        "SSH_PASSWORD": 'p@ss # "1"\n',
        "HA_TOKEN": "tok # literal",
        "EMPTY_KEY": "",
    }
    for bad in ("NO_EQUALS", "1BAD=x", 'A="unterminated', "A='unterminated"):
        with pytest.raises(deploy_ha.DeployConfigError):
            deploy_ha.parse_env_text(bad)

    env_file = tmp_path / ".env"
    env_file.write_text("HA_HOST=\nSSH_USER=pi\n", encoding="utf-8")
    merged = deploy_ha.load_env_values(
        env_file, explicit=True, base_env={"HA_HOST": "stale.local", "GITHUB_TOKEN": "ghp_shell"}
    )
    assert merged["HA_HOST"] == ""
    assert merged["SSH_USER"] == "pi"
    assert merged["GITHUB_TOKEN"] == "ghp_shell"

    with pytest.raises(deploy_ha.DeployConfigError, match="does not exist"):
        deploy_ha.load_env_values(tmp_path / "missing.env", explicit=True, base_env={})

    if os.name == "posix":
        link = tmp_path / "link.env"
        link.symlink_to(env_file)
        with pytest.raises(deploy_ha.DeployConfigError, match="symlink"):
            deploy_ha.load_env_values(link, explicit=True, base_env={})
        env_file.chmod(0o666)
        with pytest.raises(deploy_ha.DeployConfigError, match="world-writable"):
            deploy_ha.load_env_values(env_file, explicit=True, base_env={})
        env_file.chmod(0o600)

    # Validate the real .env.example parses cleanly and matches deploy_ha.ENV_KEYS.
    example_text = (deploy_ha.REPO_ROOT / ".env.example").read_text(encoding="utf-8")
    deploy_ha.parse_env_text(example_text)
    documented_keys = {
        m.group(1)
        for line in example_text.splitlines()
        if (m := _ENV_EXAMPLE_KEY_RE.match(line)) is not None
    }
    assert documented_keys == deploy_ha.ENV_KEYS


def test_build_config_validates_ssh_local_and_api_options(tmp_path: Path) -> None:
    key = tmp_path / "id_ed25519"
    key.write_text("KEY", encoding="utf-8")
    ca = tmp_path / "ca.pem"
    ca.write_text("CA", encoding="utf-8")

    cfg = deploy_ha.build_config(
        {
            "HA_HOST": "ha.local",
            "HA_PORT": "8124",
            "HA_SCHEME": "http",
            "HA_TOKEN": "secret-tok",
            "HA_VERIFY_TLS": "false",
            "HA_CA_BUNDLE": str(ca),
            "SSH_PORT": "2222",
            "SSH_USER": "hassio",
            "SSH_KEY_PATH": str(key),
            "SSH_STRICT_HOST_KEY_CHECKING": "accept-new",
            "HA_CONFIG_DIR": "/config/",
        }
    )
    assert cfg.transport == "ssh"
    assert cfg.ssh is not None
    assert (cfg.ssh.host, cfg.ssh.port, cfg.ssh.user) == ("ha.local", 2222, "hassio")
    assert cfg.ssh.strict_host_key_checking == "accept-new"
    assert cfg.ha_api is not None
    assert cfg.ha_api.origin == "http://ha.local:8124"
    assert cfg.ha_api.verify_tls is False
    assert cfg.ha_api.ca_bundle == str(ca)

    # HA_URL overrides HA_HOST/HA_PORT/HA_SCHEME; --no-api disables API even with HA_TOKEN.
    cfg_url = deploy_ha.build_config(
        {
            "DEPLOY_TRANSPORT": "local",
            "HA_CONFIG_DIR": str(tmp_path),
            "HA_TOKEN": "t",
            "HA_URL": "https://[fd00::1]:8443/",
        }
    )
    assert cfg_url.ha_api is not None and cfg_url.ha_api.origin == "https://[fd00::1]:8443"
    assert (
        deploy_ha.build_config(
            {
                "DEPLOY_TRANSPORT": "local",
                "HA_CONFIG_DIR": str(tmp_path),
                "HA_TOKEN": "t",
                "HA_HOST": "h",
            },
            no_api=True,
        ).ha_api
        is None
    )

    for bad_env in (
        {"DEPLOY_TRANSPORT": "ftp"},
        {"DEPLOY_TRANSPORT": "local"},
        {"DEPLOY_TRANSPORT": "ssh", "SSH_HOST": "h", "SSH_STRICT_HOST_KEY_CHECKING": "no"},
        {"DEPLOY_TRANSPORT": "ssh", "SSH_HOST": "h", "SSH_PORT": "70000"},
        {"DEPLOY_TRANSPORT": "ssh", "SSH_HOST": "h", "HA_CONFIG_DIR": "relative/dir"},
        {"DEPLOY_TRANSPORT": "ssh", "SSH_HOST": "h", "SSH_PASSWORD": "bad\nline"},
        {
            "DEPLOY_TRANSPORT": "local",
            "HA_CONFIG_DIR": str(tmp_path),
            "HA_TOKEN": "t",
            "HA_URL": "https://user:pw@ha.local",
        },
        {
            "DEPLOY_TRANSPORT": "local",
            "HA_CONFIG_DIR": str(tmp_path),
            "HA_TOKEN": "t",
            "HA_URL": "https://ha.local:abc",
        },
        {
            "DEPLOY_TRANSPORT": "local",
            "HA_CONFIG_DIR": str(tmp_path),
            "HA_TOKEN": "t",
            "HA_HOST": "h",
            "HA_VERIFY_TLS": "maybe",
        },
    ):
        with pytest.raises(deploy_ha.DeployConfigError):
            deploy_ha.build_config(bad_env)


def test_local_dry_run_apply_blueprints_and_up_to_date(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = _make_repo(tmp_path / "repo", version="7.1.0")
    ha_cfg = tmp_path / "ha_config"
    ha_cfg.mkdir()
    env_file = tmp_path / "deploy.env"
    env_file.write_text(f"DEPLOY_TRANSPORT=local\nHA_CONFIG_DIR={ha_cfg}\n", encoding="utf-8")

    # Dry run shows added files without modifying target.
    rc = deploy_ha.main(
        ["--env-file", str(env_file), "--skip-build-check", "--blueprints"], repo_root=repo
    )
    assert rc == 0
    out = capsys.readouterr().out
    assert "+2 added" in out
    assert "Blueprints" in out
    assert not (ha_cfg / deploy_ha.INTEGRATION_RELPATH).exists()

    # Apply installs integration and blueprints, skipping __pycache__.
    rc = deploy_ha.main(
        ["--env-file", str(env_file), "--skip-build-check", "--blueprints", "--apply", "--yes"],
        repo_root=repo,
    )
    assert rc == 0
    deployed = ha_cfg / deploy_ha.INTEGRATION_RELPATH
    assert (deployed / "manifest.json").is_file()
    assert not (deployed / "__pycache__").exists()
    assert (ha_cfg / deploy_ha.BLUEPRINTS_RELPATH / "away.yaml").is_file()

    # Second apply is a no-op; removing stale file is picked up on update.
    (deployed / "stale.py").write_text("old", encoding="utf-8")
    rc = deploy_ha.main(
        ["--env-file", str(env_file), "--skip-build-check", "--apply", "--yes"], repo_root=repo
    )
    assert rc == 0
    assert not (deployed / "stale.py").exists()

    capsys.readouterr()
    rc = deploy_ha.main(
        ["--env-file", str(env_file), "--skip-build-check", "--apply", "--yes"], repo_root=repo
    )
    assert rc == 0
    assert "already up to date" in capsys.readouterr().out


def test_ssh_transport_inspect_deploy_and_askpass(tmp_path: Path) -> None:
    repo = _make_repo(tmp_path / "repo")
    cfg = deploy_ha.SshConfig(
        host="ha.local",
        port=2222,
        user="root",
        config_dir="/config",
        key_path=None,
        password="pw-secret",
        strict_host_key_checking="yes",
    )
    transport = deploy_ha.SshTransport(cfg)
    assert transport.describe() == "ssh://root@ha.local:2222/config"

    inspect_out = (
        b'STATUS=PRESENT\nMANIFEST_BEGIN\n{"version": "6.9.0"}\nMANIFEST_END\n'
        b"FILES_BEGIN\nabc123\tmanifest.json\nFILES_END\n"
    )
    captured: list[tuple[list[str], bytes | None, dict[str, str]]] = []

    def fake_run(
        cmd: list[str],
        *,
        input: bytes | None = None,
        env: dict[str, str] | None = None,
        **_kw: object,
    ) -> subprocess.CompletedProcess[bytes]:
        captured.append((cmd, input, dict(env or {})))
        return subprocess.CompletedProcess(cmd, 0, inspect_out if input is None else b"", b"")

    with patch.object(subprocess, "run", side_effect=fake_run):
        installed, ver, files = transport.inspect(deploy_ha.INTEGRATION_RELPATH)
        assert (installed, ver, files) == (True, "6.9.0", {"manifest.json": "abc123"})

        src_dir = repo / deploy_ha.INTEGRATION_RELPATH
        local_files = deploy_ha._hash_tree(src_dir)
        transport.deploy(deploy_ha.INTEGRATION_RELPATH, src_dir, local_files)

    # Verify SSH_ASKPASS was configured for password auth and tar.gz was streamed on stdin.
    deploy_cmd, tar_stdin, deploy_env = captured[1]
    assert "-p" in deploy_cmd and "2222" in deploy_cmd
    assert "StrictHostKeyChecking=yes" in deploy_cmd
    assert deploy_env["SSH_ASKPASS_REQUIRE"] == "force"
    assert deploy_env["_MELTEM_SSH_PW"] == "pw-secret"
    assert tar_stdin is not None
    with tarfile.open(fileobj=io.BytesIO(tar_stdin), mode="r:gz") as tf:
        assert sorted(tf.getnames()) == ["__init__.py", "manifest.json"]


def test_github_release_fetch_redirects_and_zip_guards(tmp_path: Path) -> None:
    rel_zip = _make_release_zip(
        {
            f"meltem-ha-v7.2.0/{deploy_ha.INTEGRATION_RELPATH}/manifest.json": b'{"version": "7.2.0"}',
            f"meltem-ha-v7.2.0/{deploy_ha.INTEGRATION_RELPATH}/__init__.py": b"",
            f"meltem-ha-v7.2.0/{deploy_ha.BLUEPRINTS_RELPATH}/away.yaml": b"blueprint: {}\n",
        }
    )
    meta = json.dumps(
        {
            "tag_name": "v7.2.0",
            "assets": [
                {
                    "name": "meltem-ha-v7.2.0.zip",
                    "browser_download_url": "https://github.com/manndreas/meltem-ha/releases/download/v7.2.0/meltem-ha-v7.2.0.zip",
                }
            ],
        }
    ).encode()
    seen_reqs: list[urllib.request.Request] = []

    def fake_fetch(req: urllib.request.Request, _timeout: float) -> bytes:
        seen_reqs.append(req)
        host = urllib.parse.urlsplit(req.full_url).hostname
        return meta if host == "api.github.com" else rel_zip

    label, version, src_dir, bp_dir = deploy_ha._prepare_release_source(
        "latest",
        tmp_path,
        {"GH_TOKEN": "ghp_tok"},
        include_blueprints=True,
        fetch_bytes=fake_fetch,
    )
    assert "v7.2.0" in label and version == "7.2.0"
    assert set(deploy_ha._hash_tree(src_dir)) == {"__init__.py", "manifest.json"}
    assert bp_dir is not None and "away.yaml" in deploy_ha._hash_tree(bp_dir)
    assert seen_reqs[0].get_header("Authorization") == "Bearer ghp_tok"

    # Redirect policy strips Authorization off-origin and rejects non-HTTPS redirects.
    policy = deploy_ha._RedirectPolicy(block_all=False)
    orig = urllib.request.Request(
        "https://api.github.com/releases/latest", headers={"Authorization": "Bearer secret"}
    )
    redirected = policy.redirect_request(
        orig,
        io.BytesIO(),
        302,
        "Found",
        http.client.HTTPMessage(),
        "https://objects.githubusercontent.com/x.zip",
    )
    assert redirected is not None and not redirected.has_header("Authorization")
    with pytest.raises(deploy_ha.DeployRuntimeError, match="non-HTTPS"):
        policy.redirect_request(
            orig, io.BytesIO(), 302, "Found", http.client.HTTPMessage(), "http://evil.example/x.zip"
        )

    # ZipSlip and symlink entries are rejected.
    bad_zip = _make_release_zip({"../escape.txt": b"bad"})
    with pytest.raises(deploy_ha.DeployRuntimeError, match="unsafe path"):
        deploy_ha._safe_extract_zip(bad_zip, tmp_path / "bad1")
    sym_zip = _make_release_zip({"link.py": b"target"}, modes={"link.py": stat.S_IFLNK | 0o777})
    with pytest.raises(deploy_ha.DeployRuntimeError, match="symlink"):
        deploy_ha._safe_extract_zip(sym_zip, tmp_path / "bad2")


def test_ha_api_check_restart_logs_and_error_handling(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    client = deploy_ha.HaApiClient(
        deploy_ha.HaApiConfig("https://ha.local:8123", "secret-token", True, None)
    )
    drop_err = deploy_ha.DeployRuntimeError("drop")
    drop_err.__cause__ = http.client.RemoteDisconnected("closed")
    responses: list[bytes | Exception] = [
        json.dumps({"result": "valid", "errors": None}).encode(),
        drop_err,
        json.dumps({"state": "STARTING", "version": "2026.12.3"}).encode(),
        json.dumps({"state": "RUNNING", "version": "2026.12.3"}).encode(),
        (
            b"2027-01-02 10:00:00 INFO [custom_components.meltem_ventilation] ok\n"
            b"2027-01-02 10:00:01 WARNING [custom_components.meltem_ventilation] slow read\n"
            b"2027-01-02 10:00:02 ERROR [other_domain] unrelated\n"
        ),
    ]

    def fake_req(_method: str, _path: str, *, timeout: float = 15.0) -> bytes:
        del timeout
        nxt = responses.pop(0)
        if isinstance(nxt, Exception):
            raise nxt
        return nxt

    ticks = iter([0.0, 1.0, 2.0, 3.0, 4.0])
    with patch.object(client, "_request", side_effect=fake_req):
        assert client.check_config() == (True, "")
        assert client.trigger_restart() is True
        info = client.wait_for_restart(
            timeout=10.0, saw_down=True, sleep=lambda _s: None, monotonic=lambda: next(ticks)
        )
        assert info["state"] == "RUNNING"
        lines = client.get_domain_error_lines(deploy_ha.DOMAIN)
        assert len(lines or []) == 1 and "slow read" in (lines or [""])[0]

    # HA API blocks redirects; 404 on /api/error_log returns None gracefully.
    ha_redirect = deploy_ha._RedirectPolicy(block_all=True)
    with pytest.raises(deploy_ha.DeployRuntimeError, match="unexpected redirect"):
        ha_redirect.redirect_request(
            urllib.request.Request("https://ha.local:8123/api/config"),
            io.BytesIO(),
            301,
            "Moved",
            http.client.HTTPMessage(),
            "https://other/x",
        )
    err404 = deploy_ha.DeployRuntimeError("404")
    err404.__cause__ = urllib.error.HTTPError(
        "u", 404, "Not Found", http.client.HTTPMessage(), None
    )
    with patch.object(client, "_request", side_effect=err404):
        assert client.get_domain_error_lines(deploy_ha.DOMAIN) is None

    # CLI flag validation & secret redaction in error output.
    repo = _make_repo(tmp_path / "repo")
    env_file = tmp_path / "bad.env"
    env_file.write_text("DEPLOY_TRANSPORT=ssh\nHA_TOKEN=super-secret-val\n", encoding="utf-8")
    assert deploy_ha.main(["--yes"], repo_root=repo) == 2
    assert "--yes, --restart, and --force require --apply" in capsys.readouterr().err

    with patch.object(
        deploy_ha, "_run", side_effect=deploy_ha.DeployRuntimeError("boom super-secret-val")
    ):
        assert deploy_ha.main(["--env-file", str(env_file)], repo_root=repo) == 1
    err = capsys.readouterr().err
    assert "super-secret-val" not in err and "***" in err

    with patch.object(deploy_ha, "_run", side_effect=KeyboardInterrupt):
        assert deploy_ha.main(["--env-file", str(env_file)], repo_root=repo) == 130
    with patch("tools.deploy_ha.sys.stdin", MagicMock(isatty=lambda: False)):
        env_ok = tmp_path / "ok.env"
        env_ok.write_text(f"DEPLOY_TRANSPORT=local\nHA_CONFIG_DIR={tmp_path}\n", encoding="utf-8")
        assert (
            deploy_ha.main(
                ["--env-file", str(env_ok), "--skip-build-check", "--apply"], repo_root=repo
            )
            == 2
        )


def test_restart_verify_build_check_confirm_and_symlink_guards(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = _make_repo(tmp_path / "repo")
    ha_cfg = tmp_path / "ha_cfg"
    ha_cfg.mkdir()
    local = deploy_ha.LocalTransport(str(ha_cfg))

    # _restart_and_verify with API: invalid config aborts; valid config restarts and logs warnings.
    api = deploy_ha.HaApiClient(deploy_ha.HaApiConfig("https://ha.local:8123", "tok", True, None))
    with patch.object(api, "check_config", return_value=(False, "bad yaml")):
        assert deploy_ha._restart_and_verify(api, local, timeout=10.0) == 1
    assert "Config check failed" in capsys.readouterr().err

    with (
        patch.object(api, "check_config", return_value=(True, "")),
        patch.object(api, "trigger_restart", return_value=True),
        patch.object(api, "wait_for_restart", return_value={"version": "2026.12.3"}),
        patch.object(api, "get_domain_error_lines", return_value=["WARNING meltem_ventilation x"]),
    ):
        assert deploy_ha._restart_and_verify(api, local, timeout=10.0) == 0
    out = capsys.readouterr().out
    assert "back online" in out and "WARNING meltem_ventilation x" in out

    # _restart_and_verify without API: local prints manual note; SSH uses `ha core` CLI.
    assert deploy_ha._restart_and_verify(None, local, timeout=10.0) == 0
    assert "restart Home Assistant manually" in capsys.readouterr().out

    ssh = deploy_ha.SshTransport(
        deploy_ha.SshConfig("ha.local", 22, "root", "/config", None, None, "yes")
    )
    with patch.object(
        ssh, "_run_ssh", return_value=subprocess.CompletedProcess(["ssh"], 0, b"", b"")
    ):
        assert deploy_ha._restart_and_verify(None, ssh, timeout=10.0) == 0
    with patch.object(
        ssh, "_run_ssh", return_value=subprocess.CompletedProcess(["ssh"], 1, b"", b"bad")
    ):
        assert deploy_ha._restart_and_verify(None, ssh, timeout=10.0) == 1

    # Bundle freshness failure and interactive abort.
    with patch.object(
        subprocess, "run", return_value=subprocess.CompletedProcess(["npm"], 1, "", "stale bundle")
    ):
        with pytest.raises(deploy_ha.DeployRuntimeError, match="build:check"):
            deploy_ha._prepare_local_source(
                repo, run_build=False, skip_build_check=False, include_blueprints=False
            )

    env_file = tmp_path / "local.env"
    env_file.write_text(f"DEPLOY_TRANSPORT=local\nHA_CONFIG_DIR={ha_cfg}\n", encoding="utf-8")
    with (
        patch("tools.deploy_ha.sys.stdin", MagicMock(isatty=lambda: True)),
        patch("builtins.input", return_value="n"),
    ):
        assert (
            deploy_ha.main(
                ["--env-file", str(env_file), "--skip-build-check", "--apply"], repo_root=repo
            )
            == 1
        )
    assert "Aborted." in capsys.readouterr().out

    # Local transport refuses symlinked target directory.
    if os.name == "posix":
        (ha_cfg / "custom_components").mkdir()
        (ha_cfg / deploy_ha.INTEGRATION_RELPATH).symlink_to(tmp_path)
        with pytest.raises(deploy_ha.DeployRuntimeError, match="symlink"):
            local.inspect(deploy_ha.INTEGRATION_RELPATH)
