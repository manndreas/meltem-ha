"""Tests for the setting-family capture tool (tools/capture_setting_family.py)."""

from __future__ import annotations

import json
import sys
from argparse import ArgumentTypeError, Namespace
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import cast
from unittest.mock import patch

import pytest
from modbus_connection import (
    IllegalDataAddressError,
    ModbusConnectionError,
)
from modbus_connection.mock import MockModbusConnection

from tools import (
    _link,
    capture_setting_family,
)

from ._tool_helpers import fake_open_link as _fake_open_link


class TestCaptureSettingFamily:
    def test_cli_validation_ranges_and_preflight_guards(self) -> None:
        parsed_family = capture_setting_family.parse_args(
            ["--slave", " 1 ", "--family", "HUMIDITY", "--label", " baseline "]
        )
        assert parsed_family.slave == 1
        assert parsed_family.family == "humidity"
        assert parsed_family.label == "baseline"
        assert parsed_family.output_dir == capture_setting_family.DEFAULT_OUTPUT_DIR

        parsed_ranges = capture_setting_family.parse_args(
            [
                "--slave",
                "247",
                "--range",
                "42000:2",
                "--range",
                "41120-41124",
                "--label",
                "multi",
            ]
        )
        assert parsed_ranges.slave == 247
        assert parsed_ranges.ranges == [
            capture_setting_family.RegisterRange(42000, 42001, "range_42000_42001"),
            capture_setting_family.RegisterRange(41120, 41124, "range_41120_41124"),
        ]

        assert capture_setting_family.parse_args(["--list-families"]).list_families is True

        for bad_slave in ("0", "248", "-1", "+2", "1_0", "٢", "abc", "2.0", "9" * 5000):
            with pytest.raises(ArgumentTypeError):
                capture_setting_family.parse_slave(bad_slave)
        with pytest.raises(ArgumentTypeError):
            capture_setting_family.parse_slave(cast(str, 2))
        with pytest.raises(ArgumentTypeError):
            capture_setting_family.parse_custom_range(f"{'9' * 5000}:1")
        with pytest.raises(ArgumentTypeError):
            capture_setting_family.parse_custom_range(cast(str, 42000))
        with pytest.raises(ArgumentTypeError):
            capture_setting_family.parse_label(cast(str, None))

        for bad_args in (
            [],
            ["--slave", "2", "--label", "x"],
            ["--slave", "2", "--family", "humidity"],
            ["--label", "x", "--family", "humidity"],
            ["--slave", "0", "--label", "x", "--family", "humidity"],
            ["--slave", "248", "--label", "x", "--family", "humidity"],
            ["--slave", "+2", "--label", "x", "--family", "humidity"],
            ["--slave", "1_0", "--label", "x", "--family", "humidity"],
            ["--slave", "٢", "--label", "x", "--family", "humidity"],
            ["--slave", "2", "--label", "", "--family", "humidity"],
            ["--slave", "2", "--label", "   ", "--family", "humidity"],
            ["--slave", "2", "--label", "bad\x00lbl", "--family", "humidity"],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--output-dir", ""],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--output-dir", "   "],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--output-dir", "a\x00b"],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--compare-to", ""],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--compare-to", "a\x00b"],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--range", "42000:2"],
            [
                "--slave",
                "2",
                "--label",
                "x",
                "--family",
                "humidity",
                "--compare-to",
                "a.json",
                "--compare-latest",
            ],
        ):
            with (
                patch.object(sys, "argv", ["capture_setting_family", *bad_args]),
                pytest.raises(SystemExit),
            ):
                capture_setting_family.parse_args()

        for bad_range in (
            (10, 5, "reversed"),
            (-1, 5, "neg"),
            (0, 65536, "high"),
            (True, 5, "bool-start"),
            (0, False, "bool-end"),
            (0, 1, "   "),
        ):
            with pytest.raises(ValueError):
                capture_setting_family.RegisterRange(*bad_range)

        with pytest.raises(ValueError, match="at least one register range"):
            capture_setting_family.validate_capture(
                2, capture_setting_family.FamilySpec("empty", "none", ())
            )
        gateway_blocked = capture_setting_family.FamilySpec(
            "custom",
            "Ad-hoc",
            (capture_setting_family.RegisterRange(41000, 41050, "overlap"),),
        )
        with pytest.raises(_link.ForbiddenReadError):
            capture_setting_family.validate_capture(_link.GATEWAY_DEVICE_ID, gateway_blocked)
        capture_setting_family.validate_capture(2, gateway_blocked)
        capture_setting_family.validate_capture(
            _link.GATEWAY_DEVICE_ID, capture_setting_family.FAMILY_SPECS["keypad"]
        )

    async def test_sanitizes_labels_and_defers_mkdir(self, tmp_path: Path) -> None:
        ts = datetime(2026, 4, 1, 12, 30, 45)
        path = capture_setting_family.build_output_path(
            tmp_path, family="humidity", slave=2, label="../low/60 %%", timestamp=ts
        )
        assert path.parent == tmp_path
        assert "/" not in path.name
        assert ".." not in path.name
        assert path.name == "humidity-slave2-20260401-123045-low_60.json"

        traversal = capture_setting_family.build_output_path(
            tmp_path, family="../bad", slave=2, label="a/../b...c", timestamp=ts
        )
        assert traversal.parent == tmp_path
        assert ".." not in traversal.name
        assert traversal.name == "bad-slave2-20260401-123045-a_b_c.json"

        fallback = capture_setting_family.build_output_path(
            tmp_path, family="humidity", slave=2, label="---...", timestamp=ts
        )
        assert fallback.name == "humidity-slave2-20260401-123045-capture.json"

        long_path = capture_setting_family.build_output_path(
            tmp_path, family="humidity", slave=2, label="x" * 200, timestamp=ts
        )
        assert len(long_path.name) < 150

        for bad_slave in (0, 248, True):
            with pytest.raises(ValueError, match="slave address"):
                capture_setting_family.build_output_path(
                    tmp_path, family="humidity", slave=bad_slave, label="base", timestamp=ts
                )

        family = capture_setting_family.FAMILY_SPECS["humidity"]
        payload = capture_setting_family.build_payload(
            Namespace(slave=2, port=" /dev/ttyACM0 ", label=" base "),
            family,
            {"42000": 55, "42001": None},
            timestamp=ts,
        )
        assert payload["values"] == {"42000": 55}
        metadata = cast(dict[str, object], payload["metadata"])
        assert metadata["timestamp"] == "2026-04-01T12:30:45"
        assert metadata["port"] == "/dev/ttyACM0"
        assert metadata["label"] == "base"
        assert capture_setting_family.print_diff({"42000": 55}, {"42000": 55, "42001": 60}) == 1

        out_dir = tmp_path / "never-created"

        @asynccontextmanager
        async def _failing_open(_port: str) -> AsyncIterator[MockModbusConnection]:
            raise _link.LinkOpenError("busy")
            yield  # pragma: no cover

        with (
            patch.object(capture_setting_family, "open_link", _failing_open),
            patch.object(
                sys,
                "argv",
                [
                    "capture_setting_family",
                    "--slave",
                    "2",
                    "--family",
                    "humidity",
                    "--label",
                    "base",
                    "--output-dir",
                    str(out_dir),
                ],
            ),
            pytest.raises(_link.LinkOpenError),
        ):
            await capture_setting_family.main()
        assert not out_dir.exists()

    async def test_preflight_checks_reject_before_opening_link(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        opened_ports: list[str] = []
        link = MockModbusConnection()
        out_dir = tmp_path / "never-created"

        # Gateway setup block read on slave 1 must fail before opening the link.
        with (
            patch.object(
                capture_setting_family,
                "open_link",
                _fake_open_link(link, opened_ports=opened_ports),
            ),
            pytest.raises(_link.ForbiddenReadError, match="41030..41098"),
        ):
            await capture_setting_family.main(
                [
                    "--slave",
                    "1",
                    "--range",
                    "41000-41050",
                    "--label",
                    "gw",
                    "--output-dir",
                    str(out_dir),
                ]
            )
        assert opened_ports == []
        assert not out_dir.exists()

        # Existing file (or parent file) as --output-dir fails before opening the link.
        existing_file = tmp_path / "not-a-dir"
        existing_file.write_text("file", encoding="utf-8")
        for bad_out_dir in (existing_file, existing_file / "nested"):
            with patch.object(
                capture_setting_family,
                "open_link",
                _fake_open_link(link, opened_ports=opened_ports),
            ):
                assert (
                    await capture_setting_family.main(
                        [
                            "--slave",
                            "2",
                            "--range",
                            "42000:2",
                            "--label",
                            "x",
                            "--output-dir",
                            str(bad_out_dir),
                        ]
                    )
                    == 1
                )
            assert "not a directory" in capsys.readouterr().out
            assert opened_ports == []

        # Missing, directory, or malformed --compare-to fails with exit code 3 before opening link.
        bad_json = tmp_path / "corrupt.json"
        bad_json.write_text("{broken", encoding="utf-8")
        compare_dir = tmp_path / "compare-dir"
        compare_dir.mkdir()
        for bad_compare in (tmp_path / "does-not-exist.json", compare_dir, bad_json):
            with patch.object(
                capture_setting_family,
                "open_link",
                _fake_open_link(link, opened_ports=opened_ports),
            ):
                assert (
                    await capture_setting_family.main(
                        [
                            "--slave",
                            "2",
                            "--range",
                            "42000:2",
                            "--label",
                            "x",
                            "--output-dir",
                            str(out_dir),
                            "--compare-to",
                            str(bad_compare),
                        ]
                    )
                    == 3
                )
            assert "ERROR:" in capsys.readouterr().out
            assert opened_ports == []
            assert not out_dir.exists()

    async def test_read_range_falls_back_on_chunk_error_short_reply_and_chunks_large_spans(
        self,
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding.update({42000: 55, 42002: 70})
        # Refuse register 42001 so the 3-register chunk fails and single-register fallback runs.
        unit.fail_read(42001, IllegalDataAddressError())

        values = await capture_setting_family.read_range(
            unit, capture_setting_family.RegisterRange(42000, 42002, "humidity")
        )
        assert values == {42000: 55, 42001: None, 42002: 70}

        # A refused single-register range stays None without issuing a redundant retry.
        unit.read_events.clear()
        single_refused = await capture_setting_family.read_range(
            unit, capture_setting_family.RegisterRange(42001, 42001, "single")
        )
        assert single_refused == {42001: None}
        assert len(unit.read_events) == 1

        # Short chunk reply falls back to single reads instead of crashing in zip(strict=True).
        class _ShortReplyReader:
            def __init__(self) -> None:
                self.calls: list[tuple[int, int]] = []

            async def read_holding_registers(self, address: int, count: int) -> list[int]:
                self.calls.append((address, count))
                if count > 1:
                    return [55]  # shorter than requested
                if address == 42000:
                    return [55]
                if address == 42001:
                    return []  # malformed empty single reply
                return [70, 71]  # malformed oversized single reply

            async def read_input_registers(self, address: int, count: int) -> list[int]:
                raise AssertionError("not used")

        short_reader = _ShortReplyReader()
        short_values = await capture_setting_family.read_range(
            short_reader, capture_setting_family.RegisterRange(42000, 42002, "short")
        )
        assert short_values == {42000: 55, 42001: None, 42002: None}
        assert short_reader.calls == [(42000, 3), (42000, 1), (42001, 1), (42002, 1)]

        # Ranges exceeding MAX_REGISTERS_PER_READ are chunked cleanly and snapshot keys sort numerically.
        big_link = MockModbusConnection()
        big_unit = big_link.for_unit(2)
        big_unit.holding[40000] = list(range(125))
        big_unit.holding[9000] = 7
        big_family = capture_setting_family.FamilySpec(
            "custom",
            "big",
            (
                capture_setting_family.RegisterRange(40000, 40124, "big"),
                capture_setting_family.RegisterRange(9000, 9000, "low"),
            ),
        )
        snap = await capture_setting_family.capture_snapshot(big_unit, big_family)
        assert list(snap)[:3] == ["9000", "40000", "40001"]
        assert snap["9000"] == 7
        assert snap["40124"] == 124
        assert [(e.address, e.count) for e in big_unit.read_events] == [
            (40000, 120),
            (40120, 5),
            (9000, 1),
        ]

        # Link loss still propagates out of read_range.
        big_unit.fail_requests(ModbusConnectionError("port closed"))
        with pytest.raises(ModbusConnectionError, match="port closed"):
            await capture_setting_family.read_range(
                big_unit, capture_setting_family.RegisterRange(40000, 40001, "lost")
            )

    def test_atomic_write_cleanup_same_second_collisions_and_find_latest_capture(
        self, tmp_path: Path
    ) -> None:
        target = tmp_path / "sub" / "snap.json"
        capture_setting_family.write_json_atomic(target, {"values": {"42000": 55}})
        raw = target.read_text(encoding="utf-8")
        assert raw.endswith("\n")
        assert json.loads(raw) == {"values": {"42000": 55}}

        # If atomic replace fails, original file stays intact and temp file is removed.
        with (
            patch.object(Path, "replace", side_effect=OSError("disk full")),
            pytest.raises(OSError, match="disk full"),
        ):
            capture_setting_family.write_json_atomic(target, {"values": {"42000": 99}})
        assert json.loads(target.read_text(encoding="utf-8")) == {"values": {"42000": 55}}
        assert list(target.parent.glob("*.tmp")) == []

        # find_latest_capture ignores missing dirs, directories, non-matching slaves, and excluded paths,
        # and orders timestamp + numeric collision suffix properly.
        assert (
            capture_setting_family.find_latest_capture(
                tmp_path / "missing", family="custom", slave=2
            )
            is None
        )
        cap_dir = tmp_path / "captures"
        cap_dir.mkdir()
        (cap_dir / "custom-slave2-20260401-120000-dir.json").mkdir()
        (cap_dir / ".custom-slave2-20260401-120000-temp.json.tmp").write_text(
            "{}", encoding="utf-8"
        )
        (cap_dir / "custom-slave20-20260402-120000-other.json").write_text("{}", encoding="utf-8")
        base = cap_dir / "custom-slave2-20260401-120000-step.json"
        seq2 = cap_dir / "custom-slave2-20260401-120000_02-step.json"
        seq10 = cap_dir / "custom-slave2-20260401-120000_10-step.json"
        for file_path in (base, seq2, seq10):
            file_path.write_text("{}", encoding="utf-8")

        assert (
            capture_setting_family.find_latest_capture(
                cap_dir, family="custom", slave=2, exclude=cap_dir / "." / seq10.name
            )
            == seq2
        )
        assert (
            capture_setting_family.find_latest_capture(cap_dir, family="custom", slave=2) == seq10
        )

        # Same-second collision resolution allocates _02, then _03 without overwriting.
        ts = datetime(2026, 4, 1, 12, 0, 0)
        unique_dir = tmp_path / "unique"
        unique_dir.mkdir()
        first = unique_dir / "humidity-slave2-20260401-120000-step.json"
        first.write_text("{}", encoding="utf-8")
        second = capture_setting_family._resolve_unique_output_path(
            unique_dir, family="humidity", slave=2, label="step", timestamp=ts
        )
        assert second == unique_dir / "humidity-slave2-20260401-120000_02-step.json"
        second.write_text("{}", encoding="utf-8")
        third = capture_setting_family._resolve_unique_output_path(
            unique_dir, family="humidity", slave=2, label="step", timestamp=ts
        )
        assert third == unique_dir / "humidity-slave2-20260401-120000_03-step.json"

    def test_load_values_and_print_diff_edge_cases(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        structured = tmp_path / "structured.json"
        structured.write_text(
            json.dumps({"metadata": {"slave": 2}, "values": {"42000": 50, "42001": None}}),
            encoding="utf-8",
        )
        plain = tmp_path / "plain.json"
        plain.write_text(json.dumps({"42000": 55}), encoding="utf-8")
        empty_structured = tmp_path / "empty.json"
        empty_structured.write_text(json.dumps({"metadata": {}, "values": {}}), encoding="utf-8")

        assert capture_setting_family.load_values(structured) == {"42000": 50, "42001": None}
        assert capture_setting_family.load_values(plain) == {"42000": 55}
        assert capture_setting_family.load_values(empty_structured) == {}

        for name, content, match in (
            ("list.json", json.dumps([1, 2]), "unsupported snapshot format"),
            ("missing_values.json", json.dumps({"metadata": {"slave": 2}}), "unsupported snapshot"),
            ("bad_values.json", json.dumps({"metadata": {}, "values": [1]}), "unsupported"),
            ("bad_json.json", "{broken", "invalid JSON"),
            ("bad_key.json", json.dumps({"not_a_reg": 1}), "invalid register address"),
            ("high_key.json", json.dumps({"70000": 1}), "invalid register address"),
            ("dup_key.json", json.dumps({"042000": 1, "42000": 2}), "duplicate register address"),
            ("bool_val.json", json.dumps({"42000": True}), "invalid register value"),
            ("str_val.json", json.dumps({"42000": "55"}), "invalid register value"),
            ("neg_val.json", json.dumps({"42000": -1}), "invalid register value"),
            ("high_val.json", json.dumps({"42000": 65536}), "invalid register value"),
        ):
            bad_file = tmp_path / name
            bad_file.write_text(content, encoding="utf-8")
            with pytest.raises(ValueError, match=match):
                capture_setting_family.load_values(bad_file)

        bad_utf8 = tmp_path / "bad_utf8.json"
        bad_utf8.write_bytes(b"\xff\xfe")
        with pytest.raises(ValueError, match="not valid UTF-8"):
            capture_setting_family.load_values(bad_utf8)

        assert capture_setting_family.print_diff({"42000": 55}, {"42000": 55}) == 0
        assert capsys.readouterr().out.strip() == "no changes"

        changed = capture_setting_family.print_diff(
            {"42000": 55, "9000": 1}, {"42000": None, "9000": 2, "extra": 3}
        )
        assert changed == 3
        lines = capsys.readouterr().out.strip().splitlines()
        assert lines == ["9000: 1 -> 2", "42000: 55 -> None", "extra: None -> 3"]

    async def test_main_workflows_and_exit_codes(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with patch.object(sys, "argv", ["capture_setting_family", "--list-families"]):
            assert await capture_setting_family.main() == 0
        list_out = capsys.readouterr().out
        assert "humidity:" in list_out
        assert "42000..42002 (3)" in list_out

        # Capture with --compare-latest when no earlier file exists prints a clear note.
        out_dir = tmp_path / "captures"
        link = MockModbusConnection()
        link.for_unit(2).holding[42000] = [50, 20]
        with patch.object(capture_setting_family, "open_link", _fake_open_link(link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--range",
                        "42000-42001",
                        "--label",
                        "before",
                        "--output-dir",
                        str(out_dir),
                        "--compare-latest",
                    ]
                )
                == 0
            )
        first_out = capsys.readouterr().out
        assert "(2/2 registers)" in first_out
        assert "no earlier custom capture for slave 2" in first_out
        saved_files = sorted(out_dir.glob("custom-slave2-*.json"))
        assert len(saved_files) == 1
        # Duplicate --range arguments were deduplicated before reading.
        assert [(e.address, e.count) for e in link.for_unit(2).read_events] == [(42000, 2)]

        # Second capture compares against the first capture (even within the same second).
        link.for_unit(2).holding[42000] = [60, 20]
        with patch.object(capture_setting_family, "open_link", _fake_open_link(link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--label",
                        "after",
                        "--output-dir",
                        str(out_dir),
                        "--compare-latest",
                    ]
                )
                == 0
            )
        diff_out = capsys.readouterr().out
        assert "42000: 50 -> 60" in diff_out
        assert "42001:" not in diff_out

        # Explicit --compare-to diffs cleanly against a specific prior snapshot.
        with patch.object(capture_setting_family, "open_link", _fake_open_link(link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--label",
                        "explicit",
                        "--output-dir",
                        str(out_dir),
                        "--compare-to",
                        str(saved_files[0]),
                    ]
                )
                == 0
            )
        assert "42000: 50 -> 60" in capsys.readouterr().out

        # Corrupt latest snapshot returns exit code 3 cleanly after saving the new capture.
        corrupt_dir = tmp_path / "corrupt-latest"
        corrupt_dir.mkdir()
        (corrupt_dir / "custom-slave2-20260101-000000-broken.json").write_text(
            "{broken", encoding="utf-8"
        )
        with patch.object(capture_setting_family, "open_link", _fake_open_link(link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--label",
                        "fresh",
                        "--output-dir",
                        str(corrupt_dir),
                        "--compare-latest",
                    ]
                )
                == 3
            )
        assert "could not load compare snapshot" in capsys.readouterr().out

        # Named family capture without comparison writes valid JSON with matching metadata.
        family_dir = tmp_path / "family-only"
        family_link = MockModbusConnection()
        family_link.for_unit(2).holding[42000] = [55, 65, 75]
        with patch.object(capture_setting_family, "open_link", _fake_open_link(family_link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--family",
                        "humidity",
                        "--label",
                        "baseline",
                        "--output-dir",
                        str(family_dir),
                    ]
                )
                == 0
            )
        family_out = capsys.readouterr().out
        assert "captured humidity snapshot to" in family_out
        assert "diff against" not in family_out
        family_files = list(family_dir.glob("humidity-slave2-*.json"))
        assert len(family_files) == 1
        saved_payload = json.loads(family_files[0].read_text(encoding="utf-8"))
        assert saved_payload["metadata"]["family"] == "humidity"
        assert saved_payload["values"]["42000"] == 55

        # Write I/O error returns exit code 1 cleanly without traceback.
        with (
            patch.object(capture_setting_family, "open_link", _fake_open_link(link)),
            patch.object(
                capture_setting_family,
                "write_json_atomic",
                side_effect=OSError("read-only filesystem"),
            ),
        ):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--label",
                        "ro",
                        "--output-dir",
                        str(out_dir),
                    ]
                )
                == 1
            )
        assert "could not write snapshot" in capsys.readouterr().out
