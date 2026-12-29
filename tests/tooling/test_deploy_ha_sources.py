"""Offline tests for release, Git tag, and local sources in tools/_ha_deploy/sources.py."""

from __future__ import annotations

import hashlib
import http.client
import io
import json
import stat
import subprocess
import sys
import tarfile
import urllib.error
import urllib.request
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock, patch

import pytest

from tools import deploy_ha
from tools._ha_deploy import models, sources

from ._deploy_helpers import (
    TarEntry,
    build_release_zip,
    build_tar_bytes,
    http_error,
    make_blueprints_tree,
    make_integration_tree,
    make_isolated_spec,
    scrub_deploy_env,
)


@pytest.fixture(autouse=True)
def _isolate_deploy_env(monkeypatch: pytest.MonkeyPatch) -> None:
    scrub_deploy_env(monkeypatch)


class TestOfficialReleaseAndLocalSources:
    """Tests for --release via GitHub Releases ZIP, offline Git tags, and local build checks."""

    def test_github_release_downloads_verifies_digest_caches_and_recovers_corrupt_cache(
        self, tmp_path: Path
    ) -> None:
        release_zip = build_release_zip(tmp_path / "source.zip", version="6.0.2")
        zip_bytes = release_zip.read_bytes()
        zip_sha = hashlib.sha256(zip_bytes).hexdigest()
        calls: list[str] = []

        def _fake_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            calls.append(req.full_url)
            if req.full_url.endswith("/releases/latest"):
                assert req.headers["Authorization"] == "Bearer env-gh-token"
                return json.dumps(
                    {
                        "tag_name": "v6.0.2",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.0.2.zip",
                                "size": len(zip_bytes),
                                "digest": f"sha256:{zip_sha}",
                                "browser_download_url": "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip",
                            }
                        ],
                    }
                ).encode("utf-8")
            if req.full_url.endswith("meltem-ha-v6.0.2.zip"):
                assert "Authorization" not in req.headers
                return zip_bytes
            raise AssertionError(f"Unexpected URL: {req.full_url}")

        cache_dir = tmp_path / "cache"
        env_values = {"GITHUB_TOKEN": "env-gh-token"}
        payload1 = sources.prepare_github_release_payload(
            deploy_ha.SPEC,
            "latest",
            tmp_path / "extract1",
            cache_dir=cache_dir,
            env_values=env_values,
            opener=_fake_opener,
        )
        assert payload1.version == "6.0.2"
        assert len(calls) == 2

        payload2 = sources.prepare_github_release_payload(
            deploy_ha.SPEC,
            "latest",
            tmp_path / "extract2",
            cache_dir=cache_dir,
            env_values=env_values,
            opener=_fake_opener,
        )
        assert payload2.version == "6.0.2"
        assert len(calls) == 3

        # Corrupting the cached ZIP triggers automatic eviction and clean re-download.
        (cache_dir / "meltem-ha-v6.0.2.zip").write_bytes(b"corrupt")
        payload3 = sources.prepare_github_release_payload(
            deploy_ha.SPEC,
            "latest",
            tmp_path / "extract3",
            cache_dir=cache_dir,
            env_values=env_values,
            opener=_fake_opener,
        )
        assert payload3.version == "6.0.2"
        assert len(calls) == 5

    def test_github_release_rejects_traversal_tag_untrusted_urls_and_redirects(
        self, tmp_path: Path
    ) -> None:
        with pytest.raises(models.DeployConfigError, match="Invalid release version"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "not-a-semver",
                tmp_path / "ext0",
                cache_dir=tmp_path / "c0",
                opener=lambda _r, _t: b"{}",
            )

        def _evil_tag_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            return json.dumps({"tag_name": "../../etc/evil", "assets": []}).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="invalid tag_name"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "latest",
                tmp_path / "ext",
                cache_dir=tmp_path / "c",
                opener=_evil_tag_opener,
            )

        def _literal_latest_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            return json.dumps({"tag_name": "latest", "assets": []}).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="unexpected literal tag_name"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "latest",
                tmp_path / "ext_lit",
                cache_dir=tmp_path / "c_lit",
                opener=_literal_latest_opener,
            )

        def _mismatched_tag_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            return json.dumps({"tag_name": "v6.0.1", "assets": []}).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="tag mismatch"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_mis",
                cache_dir=tmp_path / "c_mis",
                opener=_mismatched_tag_opener,
            )

        def _evil_url_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            return json.dumps(
                {
                    "tag_name": "v6.0.2",
                    "assets": [
                        {
                            "name": "meltem-ha-v6.0.2.zip",
                            "browser_download_url": "http://evil.invalid/meltem-ha-v6.0.2.zip",
                        }
                    ],
                }
            ).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "latest",
                tmp_path / "ext2",
                cache_dir=tmp_path / "c2",
                opener=_evil_url_opener,
            )

        handler = sources.SafeGitHubRedirectHandler()
        req = urllib.request.Request(
            "https://api.github.com/repos/manndreas/meltem-ha/zipball/v6.0.2",
            headers={"Authorization": "Bearer secret"},
        )
        # Same-origin api.github.com redirect retains Authorization; off-origin strips it.
        same_origin = handler.redirect_request(
            req, None, 302, "Found", {}, "https://api.github.com/repos/manndreas/meltem-ha/new"
        )
        assert same_origin is not None
        assert same_origin.get_header("Authorization") == "Bearer secret"

        for off_origin_url in (
            "https://codeload.github.com/manndreas/meltem-ha/legacy.zip/v6.0.2",
            "https://objects.githubusercontent.com/github-production-release-asset/foo.zip",
        ):
            redirected = handler.redirect_request(req, None, 302, "Found", {}, off_origin_url)
            assert redirected is not None
            assert not redirected.has_header("Authorization")

        for untrusted_url in (
            "http://github.com/downgrade",
            "https://evil.github.com/spoof",
            "https://api.github.com.evil.invalid/spoof",
        ):
            with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
                handler.redirect_request(req, None, 302, "Found", {}, untrusted_url)

        # GitHub opener must never include FileHandler or FTPHandler.
        opener = sources._build_github_opener()
        handler_names = {type(h).__name__ for h in getattr(opener, "handlers", ())}
        assert "FileHandler" not in handler_names
        assert "FTPHandler" not in handler_names

    def test_github_release_api_error_responses_and_size_cap(self, tmp_path: Path) -> None:
        def _not_found(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            raise http_error(req.full_url, 404, "Not Found")

        with pytest.raises(models.DeployRuntimeError, match="was not found"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v9.9.9", tmp_path / "ext404", opener=_not_found
            )

        def _rate_limited(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            raise http_error(req.full_url, 403, "Forbidden")

        with pytest.raises(models.DeployRuntimeError, match="HTTP 403"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v6.0.2", tmp_path / "ext403", opener=_rate_limited
            )

        def _offline_error(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            raise urllib.error.URLError("DNS lookup failed")

        with pytest.raises(models.DeployRuntimeError, match="Unable to reach GitHub"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v6.0.2", tmp_path / "ext_net", opener=_offline_error
            )

        with pytest.raises(models.DeployRuntimeError, match="invalid JSON"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v6.0.2", tmp_path / "ext_json", opener=lambda _r, _t: b"{bad"
            )

        with pytest.raises(models.DeployRuntimeError, match="Unexpected response payload"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v6.0.2", tmp_path / "ext_list", opener=lambda _r, _t: b"[]"
            )

        with pytest.raises(models.DeployRuntimeError, match="trusted HTTPS ZIP"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_noasset",
                opener=lambda _r, _t: json.dumps({"tag_name": "v6.0.2", "assets": []}).encode(
                    "utf-8"
                ),
            )

        # Oversized HTTP payload is rejected before extraction.
        with pytest.raises(models.DeployRuntimeError, match="exceeds maximum allowed size"):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/x"),
                10.0,
                opener=lambda _r, _t: b"x" * 1025,
                max_bytes=1024,
            )

    def test_github_release_zipball_fallback_and_asset_integrity_checks(
        self, tmp_path: Path
    ) -> None:
        zipball = build_release_zip(
            tmp_path / "zipball.zip", version="6.0.1", prefix="manndreas-meltem-ha-abc123/"
        )
        zipball_bytes = zipball.read_bytes()
        zipball_headers: dict[str, str] = {}

        def _fake_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            if "/releases/tags/v6.0.1" in req.full_url:
                return json.dumps(
                    {
                        "tag_name": "v6.0.1",
                        "assets": [],
                        "zipball_url": "https://api.github.com/repos/manndreas/meltem-ha/zipball/v6.0.1",
                    }
                ).encode("utf-8")
            zipball_headers.update(dict(req.header_items()))
            return zipball_bytes

        payload = sources.prepare_github_release_payload(
            deploy_ha.SPEC,
            "6.0.1",
            tmp_path / "extract",
            cache_dir=tmp_path / "cache",
            env_values={"GH_TOKEN": "gh-cli-token"},
            opener=_fake_opener,
        )
        assert payload.version == "6.0.1"
        assert zipball_headers.get("Authorization") == "Bearer gh-cli-token"

        # Size mismatch, SHA-256 mismatch, download URLError, and version mismatch (cleans .part).
        bad_zip = build_release_zip(tmp_path / "mismatch.zip", version="9.9.9")
        bad_bytes = bad_zip.read_bytes()
        asset_url = (
            "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip"
        )

        def _make_asset_opener(
            *, size: int | None = None, digest: str | None = None, dl_exc: Exception | None = None
        ) -> Callable[[urllib.request.Request, float], bytes]:
            def _open(req: urllib.request.Request, timeout: float) -> bytes:
                del timeout
                if "/releases/tags/v6.0.2" in req.full_url:
                    asset: dict[str, object] = {
                        "name": "meltem-ha-v6.0.2.zip",
                        "browser_download_url": asset_url,
                    }
                    if size is not None:
                        asset["size"] = size
                    if digest is not None:
                        asset["digest"] = digest
                    return json.dumps({"tag_name": "v6.0.2", "assets": [asset]}).encode("utf-8")
                if dl_exc is not None:
                    raise dl_exc
                return bad_bytes

            return _open

        with pytest.raises(models.DeployRuntimeError, match="size mismatch"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_size",
                cache_dir=tmp_path / "c_size",
                opener=_make_asset_opener(size=len(bad_bytes) + 10),
            )

        with pytest.raises(models.DeployRuntimeError, match="SHA-256 mismatch"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_sha",
                cache_dir=tmp_path / "c_sha",
                opener=_make_asset_opener(digest="sha256:" + ("0" * 64)),
            )

        with pytest.raises(models.DeployRuntimeError, match="Failed to download release archive"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_dl_err",
                cache_dir=tmp_path / "c_dl_err",
                opener=_make_asset_opener(dl_exc=urllib.error.URLError("reset")),
            )

        cache_bad = tmp_path / "cache_bad"
        with pytest.raises(models.DeployRuntimeError, match="integrity mismatch"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "extract_bad",
                cache_dir=cache_bad,
                opener=_make_asset_opener(),
            )
        assert not list(cache_bad.glob("*.part"))
        assert not (cache_bad / "meltem-ha-v6.0.2.zip").exists()

    def test_locate_extracted_integration_and_verified_payload_errors(self, tmp_path: Path) -> None:
        # Single nested directory with manifest.json directly inside it.
        nested_flat = tmp_path / "nested_flat"
        make_integration_tree(nested_flat / "backup-wrapper", version="6.0.2")
        assert (
            sources._locate_extracted_integration(nested_flat, "meltem_ventilation")
            == nested_flat / "backup-wrapper"
        )

        # Missing manifest.json anywhere raises DeployRuntimeError.
        empty = tmp_path / "empty_extract"
        empty.mkdir()
        with pytest.raises(models.DeployRuntimeError, match="does not contain"):
            sources._locate_extracted_integration(empty, "meltem_ventilation")

        # Domain mismatch and missing version in manifest.json raise DeployConfigError.
        wrong_domain = make_integration_tree(tmp_path / "wrong_domain", domain="other_domain")
        with pytest.raises(models.DeployConfigError, match="Manifest domain mismatch"):
            sources._build_verified_payload(
                deploy_ha.SPEC, wrong_domain, source_kind="local", source_label="test"
            )

        no_version = make_integration_tree(tmp_path / "no_version")
        (no_version / "manifest.json").write_text(
            json.dumps({"domain": "meltem_ventilation"}), encoding="utf-8"
        )
        with pytest.raises(models.DeployConfigError, match="missing a 'version' field"):
            sources._build_verified_payload(
                deploy_ha.SPEC, no_version, source_kind="local", source_label="test"
            )

        with pytest.raises(models.DeployConfigError, match="Rollback backup archive not found"):
            sources.prepare_rollback_payload(
                deploy_ha.SPEC, tmp_path / "missing.tar.gz", tmp_path / "rb"
            )

    def test_git_release_tag_resolution_and_errors(self, tmp_path: Path) -> None:
        src = make_integration_tree(
            tmp_path / "fake_git" / "custom_components" / "meltem_ventilation", version="6.10.0"
        )
        tar_buf = io.BytesIO()
        with tarfile.open(fileobj=tar_buf, mode="w") as tar:
            for file_path in sorted(src.rglob("*")):
                if file_path.is_file():
                    rel = file_path.relative_to(tmp_path / "fake_git")
                    tar.add(file_path, arcname=rel.as_posix())
        tar_bytes = tar_buf.getvalue()

        def _fake_run(
            cmd: Sequence[str], **kwargs: object
        ) -> subprocess.CompletedProcess[str] | subprocess.CompletedProcess[bytes]:
            del kwargs
            cmd_list = list(cmd)
            if cmd_list[:3] == ["git", "tag", "-l"]:
                return subprocess.CompletedProcess(
                    cmd_list, 0, "v6.2.0\nv6.10.0\nv6.11.0-rc.1\nv5.9.9\n", ""
                )
            if cmd_list[:3] == ["git", "rev-parse", "--verify"]:
                assert "refs/tags/v6.10.0^{commit}" in cmd_list
                return subprocess.CompletedProcess(cmd_list, 0, "deadbeef\n", "")
            if cmd_list[:3] == ["git", "archive", "--format=tar"]:
                assert "refs/tags/v6.10.0" in cmd_list
                return subprocess.CompletedProcess(cmd_list, 0, tar_bytes, b"")
            raise AssertionError(f"Unexpected git command: {cmd_list}")

        with patch("tools._ha_deploy.sources.subprocess.run", side_effect=_fake_run):
            payload = sources.prepare_git_release_payload(
                deploy_ha.SPEC, "latest", tmp_path / "git_extract", repo_root=tmp_path
            )
        assert payload.version == "6.10.0"
        assert payload.source_label == "Git tag v6.10.0"

        # Git release error paths: missing git, tag -l failure, no stable tags, missing tag, archive fail.
        with (
            patch("tools._ha_deploy.sources.subprocess.run", side_effect=FileNotFoundError),
            pytest.raises(models.DeployRuntimeError, match="'git' executable was not found"),
        ):
            sources.resolve_latest_stable_git_tag(tmp_path)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["git"], 128, "", "not a git repo"),
            ),
            pytest.raises(models.DeployRuntimeError, match="not a git repo"),
        ):
            sources.resolve_latest_stable_git_tag(tmp_path)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["git"], 0, "v6.11.0-rc.1\n", ""),
            ),
            pytest.raises(models.DeployRuntimeError, match="No stable vX.Y.Z"),
        ):
            sources.resolve_latest_stable_git_tag(tmp_path)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["git"], 1, "", "unknown revision"),
            ),
            pytest.raises(models.DeployRuntimeError, match="was not found locally"),
        ):
            sources.prepare_git_release_payload(
                deploy_ha.SPEC, "v9.9.9", tmp_path / "git_missing", repo_root=tmp_path
            )

        def _archive_fail(
            cmd: Sequence[str], **kwargs: object
        ) -> subprocess.CompletedProcess[str] | subprocess.CompletedProcess[bytes]:
            del kwargs
            cmd_list = list(cmd)
            if cmd_list[:3] == ["git", "rev-parse", "--verify"]:
                return subprocess.CompletedProcess(cmd_list, 0, "deadbeef\n", "")
            return subprocess.CompletedProcess(cmd_list, 1, b"", b"archive error")

        with (
            patch("tools._ha_deploy.sources.subprocess.run", side_effect=_archive_fail),
            pytest.raises(models.DeployRuntimeError, match="git archive failed"),
        ):
            sources.prepare_git_release_payload(
                deploy_ha.SPEC, "v6.10.0", tmp_path / "git_fail", repo_root=tmp_path
            )

    def test_local_payload_git_label_and_build_check_errors(self, tmp_path: Path) -> None:
        fake_repo = tmp_path / "fake_git"
        make_integration_tree(
            fake_repo / "custom_components" / "meltem_ventilation", version="6.10.0"
        )

        # Local source label describes git branch/sha/dirty state or falls back cleanly.
        with patch(
            "tools._ha_deploy.sources.subprocess.run",
            side_effect=[
                subprocess.CompletedProcess(["git"], 0, "main\n", ""),
                subprocess.CompletedProcess(["git"], 0, "abc1234\n", ""),
                subprocess.CompletedProcess(["git"], 0, " M foo.py\n", ""),
            ],
        ):
            assert sources._describe_local_git_source(fake_repo) == "Local (main @ abc1234, dirty)"
        with patch("tools._ha_deploy.sources.subprocess.run", side_effect=FileNotFoundError):
            assert sources._describe_local_git_source(fake_repo) == "Local working tree"

        # Missing npm during bundle check raises a helpful DeployConfigError.
        with (
            patch("tools._ha_deploy.sources.subprocess.run", side_effect=FileNotFoundError),
            pytest.raises(models.DeployConfigError, match="not found on PATH"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo)

        # Out-of-date frontend bundle check raises DeployConfigError with rebuild instructions.
        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["npm"], 1, "", "bundle differs"),
            ),
            pytest.raises(models.DeployConfigError, match="make frontend-build"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo)

        # Missing npm or failed --build raises DeployRuntimeError.
        with (
            patch("tools._ha_deploy.sources.subprocess.run", side_effect=FileNotFoundError),
            pytest.raises(models.DeployRuntimeError, match="not found on PATH"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo, run_build=True)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["npm"], 1),
            ),
            pytest.raises(models.DeployRuntimeError, match="Frontend build failed"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo, run_build=True)

    def test_select_release_asset_rejects_bool_size_and_malformed_sha256(
        self, tmp_path: Path
    ) -> None:
        asset_url = (
            "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip"
        )
        for bogus_size in (True, False, -1, "123"):
            release: dict[str, Any] = {
                "tag_name": "v6.0.2",
                "assets": [
                    {"name": "checksums.txt", "browser_download_url": "http://ignored.invalid/c"},
                    {
                        "name": "meltem-ha-v6.0.2.zip",
                        "browser_download_url": asset_url,
                        "size": bogus_size,
                    },
                ],
            }
            selected = sources._select_release_asset(deploy_ha.SPEC, release, "v6.0.2")
            assert selected.expected_size is None

        valid_digest = "A" * 64
        selected_valid = sources._select_release_asset(
            deploy_ha.SPEC,
            {
                "tag_name": "v6.0.2",
                "assets": [
                    {
                        "name": "meltem-ha-v6.0.2.zip",
                        "browser_download_url": asset_url,
                        "size": 0,
                        "digest": f"  SHA256: {valid_digest}  ",
                    }
                ],
            },
            "v6.0.2",
        )
        assert selected_valid.expected_size == 0
        assert selected_valid.expected_sha256 == valid_digest.lower()

        selected_other_alg = sources._select_release_asset(
            deploy_ha.SPEC,
            {
                "tag_name": "v6.0.2",
                "assets": [
                    {
                        "name": "meltem-ha-v6.0.2.zip",
                        "browser_download_url": asset_url,
                        "digest": "sha512:" + ("b" * 128),
                    }
                ],
            },
            "v6.0.2",
        )
        assert selected_other_alg.expected_sha256 is None

        for bad_digest in ("sha256:", "sha256:not-hex", "sha256:abcd", "SHA256:" + ("z" * 64)):
            with pytest.raises(models.DeployRuntimeError, match="invalid SHA-256 digest"):
                sources._select_release_asset(
                    deploy_ha.SPEC,
                    {
                        "tag_name": "v6.0.2",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.0.2.zip",
                                "browser_download_url": asset_url,
                                "digest": bad_digest,
                            }
                        ],
                    },
                    "v6.0.2",
                )

        # Asset whose metadata declares size > MAX_ARCHIVE_BYTES fails before opening a download.
        seen_urls: list[str] = []

        def _oversized_meta_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            seen_urls.append(req.full_url)
            return json.dumps(
                {
                    "tag_name": "v6.0.2",
                    "assets": [
                        {
                            "name": "meltem-ha-v6.0.2.zip",
                            "browser_download_url": asset_url,
                            "size": models.MAX_ARCHIVE_BYTES + 1,
                        }
                    ],
                }
            ).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="exceeds maximum allowed size"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_big_meta",
                cache_dir=tmp_path / "cache_big_meta",
                opener=_oversized_meta_opener,
            )
        assert len(seen_urls) == 1

    def test_github_url_allowlist_redirect_header_stripping_and_token_validation(self) -> None:
        for trusted in (
            "https://api.github.com:443/repos/manndreas/meltem-ha/releases/latest",
            "https://release-assets.githubusercontent.com/github-production-release-asset/a.zip",
            "https://objects.githubusercontent.com/path/file.zip",
            "https://codeload.github.com/manndreas/meltem-ha/legacy.zip/v6.0.2",
        ):
            assert sources._is_trusted_github_url(trusted) is True

        for untrusted in (
            "",
            "https://.githubusercontent.com/foo.zip",
            "https://a..githubusercontent.com/foo.zip",
            "https://-bad.githubusercontent.com/foo.zip",
            "https://objects.githubusercontent.com./foo.zip",
            f"https://{'a' * 60}.{'b' * 60}.{'c' * 60}.{'d' * 60}.githubusercontent.com/foo.zip",
            "https://api.github.com:8443/repos/manndreas/meltem-ha",
            "https://api.github.com:/repos/manndreas/meltem-ha",
            "https://user@api.github.com/repos/manndreas/meltem-ha",
            "https://user:pass@github.com/manndreas/meltem-ha",
            "https://[::1/bad",
            "https://github.com:99999/foo",
            "https://github.com/foo\r\nX-Injected: 1",
            "https:github.com/foo",
            "file:///etc/passwd",
        ):
            assert sources._is_trusted_github_url(untrusted) is False

        handler = sources.SafeGitHubRedirectHandler()
        req = urllib.request.Request(
            "https://api.github.com/repos/manndreas/meltem-ha/zipball/v6.0.2",
            headers={
                "Authorization": "Bearer secret",
                "Cookie": "session=abc",
                "Proxy-Authorization": "Basic xyz",
            },
        )
        req.add_unredirected_header("Authorization", "Bearer unredir")
        off_origin = handler.redirect_request(
            req,
            None,
            302,
            "Found",
            {},
            "https://release-assets.githubusercontent.com/asset.zip",
        )
        assert off_origin is not None
        for header_name in ("Authorization", "Cookie", "Proxy-Authorization"):
            assert not off_origin.has_header(header_name)
            assert header_name not in off_origin.unredirected_hdrs

        # Redirecting from a non-API origin onto api.github.com must never forward sensitive headers.
        github_req = urllib.request.Request(
            "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/a.zip",
            headers={"Authorization": "Bearer leak"},
        )
        cross_origin_to_api = handler.redirect_request(
            github_req, None, 302, "Found", {}, "https://api.github.com/other"
        )
        assert cross_origin_to_api is not None
        assert not cross_origin_to_api.has_header("Authorization")

        for bad_redirect in (
            "https://[::1/bad",
            "https://api.github.com:8443/spoof",
            "https://.githubusercontent.com/spoof",
        ):
            with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
                handler.redirect_request(req, None, 302, "Found", {}, bad_redirect)

        for bad_token in ("tok\nX-Injected: 1", "tok\rbad", "tok with space"):
            with pytest.raises(models.DeployConfigError, match="whitespace or control"):
                sources._github_headers(deploy_ha.SPEC, {"GITHUB_TOKEN": bad_token})

    def test_bounded_http_response_streaming_truncation_and_limits(self, tmp_path: Path) -> None:
        # Defense-in-depth rejects untrusted URLs before opening any socket.
        with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
            sources._read_bounded_http_response(
                urllib.request.Request("http://github.com/insecure"), 10.0
            )

        # Sub-MiB size limit reports exact bytes instead of "0 MiB".
        with pytest.raises(models.DeployRuntimeError, match="1024 bytes"):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/x"),
                10.0,
                opener=lambda _r, _t: b"x" * 1025,
                max_bytes=1024,
            )

        class _ChunkedStreamResp:
            def __init__(
                self,
                chunks: list[bytes],
                *,
                headers: dict[str, str] | http.client.HTTPMessage | None = None,
                chunked: bool = False,
            ) -> None:
                self._chunks = list(chunks)
                self.headers = headers
                self.chunked = chunked
                self.read_calls = 0

            def read(self, size: int = -1) -> bytes:
                del size
                self.read_calls += 1
                if not self._chunks:
                    return b""
                return self._chunks.pop(0)

            def __enter__(self) -> _ChunkedStreamResp:
                return self

            def __exit__(self, *args: object) -> None:
                return None

        # Multi-chunk partial reads reassemble cleanly up to exact max_bytes.
        resp_ok = _ChunkedStreamResp([b"abc", b"def", b"gh"], headers={"Content-Length": "8"})
        fake_opener = MagicMock()
        fake_opener.open.return_value = resp_ok
        with patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener):
            got = sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/ok"), 10.0, max_bytes=8
            )
        assert got == b"abcdefgh"

        # Declared Content-Length exceeding max_bytes aborts before reading the stream.
        resp_huge_cl = _ChunkedStreamResp([b"abc"], headers={"Content-Length": "9999"})
        fake_opener.open.return_value = resp_huge_cl
        with (
            patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener),
            pytest.raises(models.DeployRuntimeError, match="100 bytes"),
        ):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/big"), 10.0, max_bytes=100
            )
        assert resp_huge_cl.read_calls == 0

        # Stream exceeding max_bytes without Content-Length stops once limit is exceeded.
        resp_over = _ChunkedStreamResp([b"1234", b"5678", b"9999"])
        fake_opener.open.return_value = resp_over
        with (
            patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener),
            pytest.raises(models.DeployRuntimeError, match="6 bytes"),
        ):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/over"), 10.0, max_bytes=6
            )
        assert resp_over.read_calls == 2

        # Truncated HTTP response (EOF before Content-Length) raises Incomplete HTTP response.
        resp_trunc = _ChunkedStreamResp([b"abc"], headers={"Content-Length": "10"})
        fake_opener.open.return_value = resp_trunc
        with (
            patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener),
            pytest.raises(models.DeployRuntimeError, match="Incomplete HTTP response"),
        ):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/trunc"), 10.0, max_bytes=100
            )

        # Chunked transfer encoding ignores Content-Length per RFC 9112.
        resp_chunked = _ChunkedStreamResp([b"hi"], headers={"Content-Length": "999"}, chunked=True)
        fake_opener.open.return_value = resp_chunked
        with patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener):
            assert (
                sources._read_bounded_http_response(
                    urllib.request.Request("https://api.github.com/chunked"), 10.0, max_bytes=10
                )
                == b"hi"
            )

        # Conflicting duplicate or non-numeric Content-Length headers are ignored safely.
        dup_headers = http.client.HTTPMessage()
        dup_headers.add_header("Content-Length", "2")
        dup_headers.add_header("Content-Length", "999")
        resp_dup = _ChunkedStreamResp([b"ok"], headers=dup_headers)
        fake_opener.open.return_value = resp_dup
        with patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener):
            assert (
                sources._read_bounded_http_response(
                    urllib.request.Request("https://api.github.com/dup"), 10.0, max_bytes=10
                )
                == b"ok"
            )

        resp_bad_cl = _ChunkedStreamResp([b"ok"], headers={"Content-Length": "not-a-number"})
        fake_opener.open.return_value = resp_bad_cl
        with patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener):
            assert (
                sources._read_bounded_http_response(
                    urllib.request.Request("https://api.github.com/bad-cl"), 10.0, max_bytes=10
                )
                == b"ok"
            )

        # Download HTTPError closes its response handle and surfaces HTTP status clearly.
        dl_err = http_error(
            "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip",
            502,
            "Bad Gateway",
            b"upstream error",
        )

        def _http_502_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            if "/releases/tags/v6.0.2" in req.full_url:
                return json.dumps(
                    {
                        "tag_name": "v6.0.2",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.0.2.zip",
                                "browser_download_url": "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip",
                            }
                        ],
                    }
                ).encode("utf-8")
            raise dl_err

        with pytest.raises(models.DeployRuntimeError, match="HTTP 502"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_502",
                cache_dir=tmp_path / "cache_502",
                opener=_http_502_opener,
            )
        assert dl_err.fp is not None and dl_err.fp.closed

    def test_tag_validation_manifest_non_string_and_staging_safety(self, tmp_path: Path) -> None:
        # Reject dot-dot / trailing-dot prereleases and non-ASCII Unicode digits.
        for bad_tag in (
            "v1.2.3-..",
            "v1.2.3-.",
            "v1.2.3-rc..1",
            "v1.2.3-rc.",
            "v\u0666.\u0660.\u0662",
        ):
            with pytest.raises(models.DeployConfigError, match="Invalid release version"):
                sources._normalize_release_tag(bad_tag)

        # Non-string manifest fields (null, bool, int) must not stringify into "None"/"True".
        null_version_dir = make_integration_tree(tmp_path / "null_ver")
        (null_version_dir / "manifest.json").write_text(
            json.dumps({"domain": "meltem_ventilation", "version": None}), encoding="utf-8"
        )
        with pytest.raises(models.DeployConfigError, match="missing a 'version' field"):
            sources._build_verified_payload(
                deploy_ha.SPEC, null_version_dir, source_kind="local", source_label="test"
            )

        bool_version_dir = make_integration_tree(tmp_path / "bool_ver")
        (bool_version_dir / "manifest.json").write_text(
            json.dumps({"domain": "meltem_ventilation", "version": True}), encoding="utf-8"
        )
        with pytest.raises(models.DeployConfigError, match="missing a 'version' field"):
            sources._build_verified_payload(
                deploy_ha.SPEC, bool_version_dir, source_kind="local", source_label="test"
            )

        null_domain_dir = make_integration_tree(tmp_path / "null_dom")
        (null_domain_dir / "manifest.json").write_text(
            json.dumps({"domain": None, "version": "6.0.2"}), encoding="utf-8"
        )
        with pytest.raises(models.DeployConfigError, match="Manifest domain mismatch"):
            sources._build_verified_payload(
                deploy_ha.SPEC, null_domain_dir, source_kind="local", source_label="test"
            )

        # Rollback staging clears pre-existing stale files before extraction.
        backup_bytes = build_tar_bytes(
            [
                TarEntry(
                    "custom_components/meltem_ventilation/manifest.json",
                    json.dumps(
                        {
                            "domain": "meltem_ventilation",
                            "name": "Meltem Modbus",
                            "version": "6.0.2",
                        }
                    ).encode("utf-8"),
                ),
                TarEntry("custom_components/meltem_ventilation/__init__.py", b"# clean\n"),
            ]
        )
        backup_file = tmp_path / "backup.tar.gz"
        backup_file.write_bytes(backup_bytes)
        stale_temp = tmp_path / "reuse_tmp"
        stale_file = (
            stale_temp / "rollback" / "custom_components" / "meltem_ventilation" / "stale.py"
        )
        stale_file.parent.mkdir(parents=True)
        stale_file.write_text("# stale\n", encoding="utf-8")
        rb_payload = sources.prepare_rollback_payload(deploy_ha.SPEC, backup_file, stale_temp)
        assert "stale.py" not in rb_payload.files

        # Cache file symlink rejection and 0o600 permissions on POSIX.
        if sys.platform != "win32":
            cache_sym = tmp_path / "cache_sym"
            cache_sym.mkdir()
            outside = tmp_path / "outside.zip"
            outside.write_bytes(b"outside")
            (cache_sym / "meltem-ha-v6.0.2.zip").symlink_to(outside)

            def _meta_only_opener(req: urllib.request.Request, timeout: float) -> bytes:
                del req, timeout
                return json.dumps(
                    {
                        "tag_name": "v6.0.2",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.0.2.zip",
                                "browser_download_url": "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip",
                            }
                        ],
                    }
                ).encode("utf-8")

            with pytest.raises(
                models.DeployRuntimeError, match="Refusing symlink in release cache"
            ):
                sources.prepare_github_release_payload(
                    deploy_ha.SPEC,
                    "v6.0.2",
                    tmp_path / "ext_sym",
                    cache_dir=cache_sym,
                    opener=_meta_only_opener,
                )

            release_zip = build_release_zip(tmp_path / "perm.zip", version="6.0.2")
            zip_bytes = release_zip.read_bytes()

            def _perm_opener(req: urllib.request.Request, timeout: float) -> bytes:
                del timeout
                if "/releases/tags/v6.0.2" in req.full_url:
                    return _meta_only_opener(req, 0.0)
                return zip_bytes

            cache_perm = tmp_path / "cache_perm"
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_perm",
                cache_dir=cache_perm,
                opener=_perm_opener,
            )
            cached_mode = stat.S_IMODE((cache_perm / "meltem-ha-v6.0.2.zip").stat().st_mode)
            assert cached_mode == 0o600

    def test_subprocess_timeout_missing_repo_and_whitespace_stderr(self, tmp_path: Path) -> None:
        missing_repo = tmp_path / "does_not_exist"
        with pytest.raises(
            models.DeployConfigError, match="Repository root directory does not exist"
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=missing_repo)

        with pytest.raises(
            models.DeployRuntimeError, match="Git repository directory does not exist"
        ):
            sources._git_capture(["status"], repo_root=missing_repo)

        fake_repo = tmp_path / "timeout_repo"
        make_integration_tree(
            fake_repo / "custom_components" / "meltem_ventilation", version="6.10.0"
        )

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                side_effect=subprocess.TimeoutExpired(["git"], 60.0),
            ),
            pytest.raises(models.DeployRuntimeError, match="timed out"),
        ):
            sources.resolve_latest_stable_git_tag(fake_repo)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                side_effect=PermissionError("permission denied"),
            ),
            pytest.raises(models.DeployRuntimeError, match="permission denied"),
        ):
            sources.resolve_latest_stable_git_tag(fake_repo)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                side_effect=subprocess.TimeoutExpired(["npm"], 300.0),
            ),
            pytest.raises(models.DeployRuntimeError, match="Frontend build timed out"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo, run_build=True)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                side_effect=subprocess.TimeoutExpired(["npm"], 300.0),
            ),
            pytest.raises(models.DeployRuntimeError, match="Frontend bundle check timed out"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo)

        # Whitespace-only stderr must not mask stdout details from failed bundle check.
        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(
                    ["npm"], 1, "bundle mismatch in stdout", "   \n"
                ),
            ),
            pytest.raises(models.DeployConfigError, match="bundle mismatch in stdout"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo)

        # Failed git status does not falsely mark dirty; empty branch/sha falls back cleanly.
        with patch(
            "tools._ha_deploy.sources.subprocess.run",
            side_effect=[
                subprocess.CompletedProcess(["git"], 0, "main\n", ""),
                subprocess.CompletedProcess(["git"], 0, "abc1234\n", ""),
                subprocess.CompletedProcess(["git"], 128, "fatal noise", ""),
            ],
        ):
            assert sources._describe_local_git_source(fake_repo) == "Local (main @ abc1234)"

        with patch(
            "tools._ha_deploy.sources.subprocess.run",
            side_effect=[
                subprocess.CompletedProcess(["git"], 0, "\n", ""),
                subprocess.CompletedProcess(["git"], 0, "abc1234\n", ""),
                subprocess.CompletedProcess(["git"], 0, "", ""),
            ],
        ):
            assert sources._describe_local_git_source(fake_repo) == "Local working tree"

    def test_redirect_and_error_scrubbing_strips_ansi_bearer_and_credentials(
        self, tmp_path: Path
    ) -> None:
        import ssl

        # GitHub opener enforces TLSv1.2+.
        captured_ctx: list[ssl.SSLContext] = []
        real_create = ssl.create_default_context

        def _capture_ctx() -> ssl.SSLContext:
            ctx = real_create()
            captured_ctx.append(ctx)
            return ctx

        with patch("tools._ha_deploy.sources.ssl.create_default_context", side_effect=_capture_ctx):
            sources._build_github_opener()
        assert len(captured_ctx) == 1
        assert captured_ctx[0].minimum_version == ssl.TLSVersion.TLSv1_2

        handler = sources.SafeGitHubRedirectHandler()
        api_req = urllib.request.Request(
            "https://api.github.com/repos/manndreas/meltem-ha/zipball/v6.0.2",
            headers={
                "Authorization": "Bearer ghp_super_secret_999",
                "Proxy-Authorization": "Basic c2VjcmV0",
            },
        )

        # Untrusted redirect closes fp and strips ANSI escapes, credentials, query, and token.
        blocked_fp = MagicMock()
        with pytest.raises(models.DeployRuntimeError) as exc_info:
            handler.redirect_request(
                api_req,
                blocked_fp,
                302,
                "Found",
                {},
                "http://user:pw@evil.invalid/ghp_super_secret_999/\x1b[31m\x1b]0;title\x07?sig=leak#frag",
            )
        blocked_fp.close.assert_called_once()
        err_msg = str(exc_info.value)
        assert "untrusted or non-HTTPS" in err_msg
        assert "ghp_super_secret_999" not in err_msg
        assert "user:pw" not in err_msg
        assert "sig=leak" not in err_msg
        assert "\x1b" not in err_msg
        assert "\x07" not in err_msg
        assert "***" in err_msg

        # Raw CRLF in Location is blocked even though urljoin strips ASCII CR/LF.
        crlf_fp = MagicMock()
        with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
            handler.redirect_request(
                api_req,
                crlf_fp,
                302,
                "Found",
                {},
                "\r\nhttps://codeload.github.com/manndreas/meltem-ha/legacy.zip/v6.0.2",
            )
        crlf_fp.close.assert_called_once()

        # Metadata and download network errors scrub ANSI escapes, env token, and Bearer headers.
        env = {"GITHUB_TOKEN": "ghp_env_leak_123"}
        with pytest.raises(models.DeployRuntimeError) as meta_exc:
            sources._fetch_github_release_metadata(
                deploy_ha.SPEC,
                "latest",
                env_values=env,
                opener=lambda _r, _t: (_ for _ in ()).throw(
                    urllib.error.URLError(
                        "\x1b[31mProxy error Authorization: Bearer proxy_tok_456 and ghp_env_leak_123\x1b[0m"
                    )
                ),
            )
        meta_msg = str(meta_exc.value)
        assert "ghp_env_leak_123" not in meta_msg
        assert "proxy_tok_456" not in meta_msg
        assert "Authorization: Bearer ***" in meta_msg
        assert "\x1b" not in meta_msg

        asset_url = (
            "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip"
        )

        def _dl_fail_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            if "/releases/tags/v6.0.2" in req.full_url:
                return json.dumps(
                    {
                        "tag_name": "v6.0.2",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.0.2.zip",
                                "browser_download_url": asset_url,
                            }
                        ],
                    }
                ).encode("utf-8")
            raise urllib.error.URLError("\x1b]0;pwn\x07Bearer leak_dl_tok ghp_env_leak_123")

        with pytest.raises(models.DeployRuntimeError) as dl_exc:
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_dl_scrub",
                cache_dir=tmp_path / "cache_dl_scrub",
                env_values=env,
                opener=_dl_fail_opener,
            )
        dl_msg = str(dl_exc.value)
        assert "leak_dl_tok" not in dl_msg
        assert "ghp_env_leak_123" not in dl_msg
        assert "\x1b" not in dl_msg
        assert "\x07" not in dl_msg

    def test_blueprints_payload_loading_for_local_github_git_and_rollback_guards(
        self, tmp_path: Path
    ) -> None:
        # Local payload with blueprints succeeds and hashes blueprint files.
        spec = make_isolated_spec(tmp_path / "local_bp", version="6.0.2", with_blueprints=True)
        payload = sources.prepare_local_payload(
            spec, skip_build_check=True, include_blueprints=True
        )
        assert (
            payload.blueprints_dir
            == spec.repo_root / "blueprints" / "automation" / "meltem_ventilation"
        )
        assert set(payload.blueprint_files) == {"away_mode.yaml", "window_open_pause.yaml"}

        # Missing, empty, and symlinked blueprints directories raise DeployConfigError.
        spec_no_bp = make_isolated_spec(tmp_path / "no_bp", version="6.0.2", with_blueprints=False)
        with pytest.raises(models.DeployConfigError, match="Blueprints directory not found"):
            sources.prepare_local_payload(
                spec_no_bp, skip_build_check=True, include_blueprints=True
            )

        empty_bp_dir = spec_no_bp.repo_root / "blueprints" / "automation" / "meltem_ventilation"
        empty_bp_dir.mkdir(parents=True)
        with pytest.raises(models.DeployConfigError, match="No blueprint files found"):
            sources.prepare_local_payload(
                spec_no_bp, skip_build_check=True, include_blueprints=True
            )

        empty_bp_dir.rmdir()
        outside_bp = tmp_path / "outside_bp"
        outside_bp.mkdir()
        (outside_bp / "away.yaml").write_text("blueprint:\n", encoding="utf-8")
        empty_bp_dir.symlink_to(outside_bp, target_is_directory=True)
        with pytest.raises(models.DeployConfigError, match="Symbolic link not allowed"):
            sources.prepare_local_payload(
                spec_no_bp, skip_build_check=True, include_blueprints=True
            )

        # GitHub release ZIP (direct and wrapped zipball) extracts blueprints when requested.
        for label, prefix in (("direct", ""), ("zipball", "manndreas-meltem-ha-abc123/")):
            rel_zip = build_release_zip(
                tmp_path / f"rel_{label}.zip",
                version="6.0.2",
                prefix=prefix,
                include_blueprints=True,
            )
            rel_bytes = rel_zip.read_bytes()

            def _make_opener(data: bytes) -> Callable[[urllib.request.Request, float], bytes]:
                def _open(req: urllib.request.Request, timeout: float) -> bytes:
                    del timeout
                    if "/releases/tags/v6.0.2" in req.full_url:
                        return json.dumps(
                            {
                                "tag_name": "v6.0.2",
                                "assets": [
                                    {
                                        "name": "meltem-ha-v6.0.2.zip",
                                        "browser_download_url": "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip",
                                    }
                                ],
                            }
                        ).encode("utf-8")
                    return data

                return _open

            gh_payload = sources.prepare_github_release_payload(
                spec,
                "v6.0.2",
                tmp_path / f"ext_{label}",
                cache_dir=tmp_path / f"cache_{label}",
                opener=_make_opener(rel_bytes),
                include_blueprints=True,
            )
            assert gh_payload.blueprints_dir is not None
            assert set(gh_payload.blueprint_files) == {"away_mode.yaml"}

        # Git tag release passes blueprints_relpath to git archive and extracts blueprints.
        git_repo = tmp_path / "git_bp_repo"
        make_integration_tree(
            git_repo / "custom_components" / "meltem_ventilation", version="6.0.2"
        )
        make_blueprints_tree(git_repo, version="6.0.2")
        tar_buf = io.BytesIO()
        with tarfile.open(fileobj=tar_buf, mode="w") as tar:
            for file_path in sorted(git_repo.rglob("*")):
                if file_path.is_file():
                    tar.add(file_path, arcname=file_path.relative_to(git_repo).as_posix())
        git_tar_bytes = tar_buf.getvalue()
        seen_archive_cmd: list[str] = []

        def _fake_git_run(
            cmd: Sequence[str], **kwargs: object
        ) -> subprocess.CompletedProcess[str] | subprocess.CompletedProcess[bytes]:
            del kwargs
            cmd_list = list(cmd)
            if cmd_list[:3] == ["git", "rev-parse", "--verify"]:
                return subprocess.CompletedProcess(cmd_list, 0, "deadbeef\n", "")
            if cmd_list[:3] == ["git", "archive", "--format=tar"]:
                seen_archive_cmd.extend(cmd_list)
                return subprocess.CompletedProcess(cmd_list, 0, git_tar_bytes, b"")
            raise AssertionError(f"Unexpected git command: {cmd_list}")

        with patch("tools._ha_deploy.sources.subprocess.run", side_effect=_fake_git_run):
            git_payload = sources.prepare_git_release_payload(
                spec,
                "v6.0.2",
                tmp_path / "git_bp_extract",
                repo_root=git_repo,
                include_blueprints=True,
            )
        assert "blueprints/automation/meltem_ventilation" in seen_archive_cmd
        assert git_payload.blueprints_dir is not None
        assert set(git_payload.blueprint_files) == {"away_mode.yaml", "window_open_pause.yaml"}

        # Rollback rejects symlinked backup archives.
        real_bk = tmp_path / "real_rb.tar.gz"
        real_bk.write_bytes(b"placeholder")
        sym_bk = tmp_path / "sym_rb.tar.gz"
        sym_bk.symlink_to(real_bk)
        with pytest.raises(models.DeployConfigError, match="Symbolic link not allowed"):
            sources.prepare_rollback_payload(spec, sym_bk, tmp_path / "rb_sym")

        # Rollback rejects control chars in path and oversized archives.
        with pytest.raises(models.DeployConfigError, match="Invalid rollback backup path"):
            sources.prepare_rollback_payload(spec, Path("/tmp/bad\n.tar.gz"), tmp_path / "rb_ctrl")
        with (
            patch.object(sources, "MAX_ARCHIVE_BYTES", 4),
            pytest.raises(models.DeployConfigError, match="exceeds maximum allowed size"),
        ):
            sources.prepare_rollback_payload(spec, real_bk, tmp_path / "rb_big")

        # _sanitize_url_for_error handles malformed, bad-port, scheme-only, and escape-only URLs.
        assert sources._sanitize_url_for_error("http://[::bad") == "<malformed-url>"
        assert (
            sources._sanitize_url_for_error("https://evil.invalid:99999/path")
            == "https://evil.invalid/path"
        )
        assert sources._sanitize_url_for_error("file:///etc/passwd") == "file:///etc/passwd"
        assert sources._sanitize_url_for_error("\x1b[31m") == "<invalid-url>"

        # Local payload rejects symlinked repo_root and control chars in manifest version.
        sym_root = tmp_path / "sym_repo_root"
        sym_root.symlink_to(spec.repo_root, target_is_directory=True)
        with pytest.raises(models.DeployConfigError, match="Symbolic link not allowed"):
            sources.prepare_local_payload(spec, repo_root=sym_root, skip_build_check=True)

        bad_ver_dir = make_integration_tree(tmp_path / "ctrl_ver", version="6.0.2")
        (bad_ver_dir / "manifest.json").write_text(
            json.dumps({"domain": "meltem_ventilation", "version": "6.0.2\x1b[31m"}),
            encoding="utf-8",
        )
        with pytest.raises(models.DeployConfigError, match="invalid control characters"):
            sources._build_verified_payload(
                spec, bad_ver_dir, source_kind="local", source_label="test"
            )

        # Oversized git archive output and symlink cache dir fail cleanly.
        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                side_effect=[
                    subprocess.CompletedProcess(["git"], 0, "deadbeef\n", ""),
                    subprocess.CompletedProcess(["git"], 0, b"x" * 32, b""),
                ],
            ),
            patch.object(sources, "MAX_ARCHIVE_BYTES", 16),
            pytest.raises(models.DeployRuntimeError, match="git archive output exceeds"),
        ):
            sources.prepare_git_release_payload(
                spec, "v6.0.2", tmp_path / "git_big", repo_root=git_repo
            )

        sym_cache = tmp_path / "sym_cache_dir"
        sym_cache.symlink_to(tmp_path, target_is_directory=True)
        with pytest.raises(models.DeployRuntimeError, match="Refusing symlink in release cache"):
            sources._resolve_cached_release_path(spec, sym_cache, "v6.0.2")

        # _read_regular_file_bounded rejects non-regular files and oversized cached files.
        dir_as_file = tmp_path / "not_a_file"
        dir_as_file.mkdir()
        with pytest.raises(models.DeployRuntimeError, match="non-regular archive"):
            sources._read_regular_file_bounded(dir_as_file, max_bytes=1024)
        with pytest.raises(models.DeployRuntimeError, match="exceeds maximum allowed size"):
            sources._read_regular_file_bounded(real_bk, max_bytes=4)
