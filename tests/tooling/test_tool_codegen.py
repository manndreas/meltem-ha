"""Tests for frontend codegen, translation sync, and brand asset generation tools."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from argparse import ArgumentTypeError
from pathlib import Path
from typing import cast
from unittest.mock import patch

import pytest

from tools import _codegen, generate_ws_types, sync_translations

from ._tool_helpers import raise_error as _raise


class TestFrontendCodegenTools:
    def test_ws_types_and_translations_scripts_are_in_sync(self) -> None:
        assert generate_ws_types.main(["--check"]) == 0
        assert sync_translations.main(["--check"]) == 0

    def test_generate_ws_types_rejects_unsupported_ast_and_detects_drift(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        bad_schema = tmp_path / "schemas.py"
        bad_schema.write_text(
            "from typing import TypedDict\n\nclass Bad(TypedDict):\n    x: set[str]\n",
            encoding="utf-8",
        )
        with pytest.raises(ValueError, match="Unsupported schema annotation AST"):
            generate_ws_types.generate_ts_source(bad_schema)

        out_file = tmp_path / "ws_types.ts"
        monkeypatch.setattr(generate_ws_types, "REPO_ROOT", tmp_path)
        monkeypatch.setattr(generate_ws_types, "OUTPUT_PATH", out_file)

        # Missing output file fails --check cleanly.
        assert generate_ws_types.main(["--check"]) == 1
        assert "out of sync" in capsys.readouterr().out

        out_file.write_text("// stale\n", encoding="utf-8")
        assert generate_ws_types.main(["--check"]) == 1
        assert "out of sync" in capsys.readouterr().out

        assert generate_ws_types.main([]) == 0
        assert out_file.read_text(encoding="utf-8") == generate_ws_types.generate_ts_source()
        assert generate_ws_types.main(["--check"]) == 0

    def test_generate_ws_types_supports_qualifiers_tuples_inheritance_and_rejects_external_types(
        self, tmp_path: Path
    ) -> None:
        rich_schema = tmp_path / "rich_schemas.py"
        rich_schema.write_text(
            "from collections.abc import Mapping\n"
            "from typing import Any, Literal, NotRequired, ReadOnly, Required, TypedDict\n\n"
            'type Tag = Literal["a", "b", 1, True, None]\n\n'
            "class Base(TypedDict):\n"
            "    id: ReadOnly[str]\n\n"
            "class Child(Base, total=False):\n"
            "    req: Required[Tag]\n"
            "    opt_ro: ReadOnly[NotRequired[int | None]]\n"
            "    flags: list[bool]\n"
            "    nullable_items: list[str | None]\n"
            "    pair: tuple[int, str]\n"
            "    nums: tuple[int, ...]\n"
            "    opt_nums: tuple[int | None, ...]\n"
            "    counts: dict[str, int]\n"
            "    meta: Mapping[str, float]\n"
            "    raw: Any\n",
            encoding="utf-8",
        )
        rendered = generate_ws_types.generate_ts_source(rich_schema)
        assert 'export type Tag = "a" | "b" | 1 | true | null;' in rendered
        assert "export interface Base {\n  readonly id: string;\n}" in rendered
        assert "export interface Child extends Base {" in rendered
        assert "  req: Tag;" in rendered
        assert "  readonly opt_ro?: number | null;" in rendered
        assert "  flags?: boolean[];" in rendered
        assert "  nullable_items?: Array<string | null>;" in rendered
        assert "  pair?: readonly [number, string];" in rendered
        assert "  nums?: readonly number[];" in rendered
        assert "  opt_nums?: ReadonlyArray<number | null>;" in rendered
        assert "  counts?: Record<string, number>;" in rendered
        assert "  meta?: Readonly<Record<string, number>>;" in rendered
        assert "  raw?: unknown;" in rendered

        external_schema = tmp_path / "external_schemas.py"
        external_schema.write_text(
            "from typing import TypedDict\n\n"
            "class BadExternal(TypedDict):\n"
            "    status: WriteStatus\n",
            encoding="utf-8",
        )
        with pytest.raises(ValueError, match="Unknown or non-local schema type 'WriteStatus'"):
            generate_ws_types.generate_ts_source(external_schema)

        bad_total = tmp_path / "bad_total.py"
        bad_total.write_text(
            "from typing import TypedDict\n\nclass BadTotal(TypedDict, total=1):\n    x: int\n",
            encoding="utf-8",
        )
        with pytest.raises(ValueError, match="Unsupported TypedDict total="):
            generate_ws_types.generate_ts_source(bad_total)

    def test_generate_ws_types_supports_forward_refs_nested_unions_literals_and_qualified_typing(
        self, tmp_path: Path
    ) -> None:
        schema = tmp_path / "advanced_schemas.py"
        schema.write_text(
            "import collections.abc\n"
            "import typing\n"
            "from typing import Literal, Optional, TypedDict, Union\n\n"
            'type Escaped = Literal[\'quote"here\', "back\\\\slash", "line\\nbreak", '
            '"sep\\u2028", -1, +2, 0, False, None]\n'
            'type NestedLit = Literal[Literal["x"], "y"]\n'
            'type MaybeLeaf = "Leaf | None"\n\n'
            "class Empty(typing.TypedDict):\n"
            "    ...\n\n"
            "class PassEmpty(TypedDict):\n"
            "    pass\n\n"
            "class PartialBase(TypedDict, total=False):\n"
            "    optional_flag: bool\n\n"
            "class Node(PartialBase):\n"
            '    leaf: "Leaf"\n'
            '    leaves: list["Leaf"]\n'
            '    qualified: "typing.ReadOnly[typing.NotRequired[Leaf]]"\n'
            "    children: list[Node]\n"
            "    opt_name: Optional[str]\n"
            '    qualified_opt_lit: typing.Optional[typing.Literal["ok"]]\n'
            "    mixed: Union[int, str, None]\n"
            "    nested_union_items: list[Union[str, int]]\n"
            "    seq: collections.abc.Sequence[str | None]\n"
            "    mapping: collections.abc.Mapping[str, typing.Any]\n"
            "    empty_tuple: tuple[()]\n"
            "    neg_list: list[Literal[-1]]\n"
            "    neg_tuple: tuple[Literal[-1], ...]\n\n"
            "class Leaf(TypedDict):\n"
            "    value: int\n",
            encoding="utf-8",
        )
        rendered = generate_ws_types.generate_ts_source(schema)
        assert (
            'export type Escaped = "quote\\"here" | "back\\\\slash" | "line\\nbreak" '
            '| "sep\\u2028" | -1 | 2 | 0 | false | null;'
        ) in rendered
        assert 'export type NestedLit = "x" | "y";' in rendered
        assert "export type MaybeLeaf = Leaf | null;" in rendered
        assert "export interface Empty {\n}" in rendered
        assert "export interface PassEmpty {\n}" in rendered
        assert "export interface PartialBase {\n  optional_flag?: boolean;\n}" in rendered
        assert "export interface Node extends PartialBase {" in rendered
        assert "  leaf: Leaf;" in rendered
        assert "  leaves: Leaf[];" in rendered
        assert "  readonly qualified?: Leaf;" in rendered
        assert "  children: Node[];" in rendered
        assert "  opt_name: string | null;" in rendered
        assert '  qualified_opt_lit: "ok" | null;' in rendered
        assert "  mixed: number | string | null;" in rendered
        assert "  nested_union_items: Array<string | number>;" in rendered
        assert "  seq: ReadonlyArray<string | null>;" in rendered
        assert "  mapping: Readonly<Record<string, unknown>>;" in rendered
        assert "  empty_tuple: readonly [];" in rendered
        assert "  neg_list: Array<-1>;" in rendered
        assert "  neg_tuple: ReadonlyArray<-1>;" in rendered
        assert "export interface Leaf {\n  value: number;\n}" in rendered

    @pytest.mark.parametrize(
        ("source", "error_pattern"),
        [
            (
                "from typing import NotRequired, Required, TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: Required[NotRequired[int]]\n",
                "Conflicting Required/NotRequired qualifiers",
            ),
            (
                "from typing import NotRequired, TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: NotRequired[int] | None\n",
                "Field qualifier 'NotRequired' is only valid at the top level",
            ),
            (
                "from typing import ReadOnly\ntype Bad = ReadOnly[str]\n",
                "Field qualifier 'ReadOnly' is only valid at the top level",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: 42\n",
                "Unsupported schema annotation AST",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: \"'a'\"\n",
                "Unsupported string literal outside Literal",
            ),
            (
                'from typing import TypedDict\nclass Bad(TypedDict):\n    x: "int |"\n',
                "Invalid forward-reference annotation",
            ),
            (
                "from typing import Literal\ntype Bad = Literal[()]\n",
                r"Literal\[\.\.\.\] requires at least one argument",
            ),
            (
                "from typing import Literal\ntype Bad = Literal[int]\n",
                "Unsupported Literal argument AST",
            ),
            (
                "from typing import Literal\ntype Bad = Literal[1.5]\n",
                "Unsupported Literal argument AST",
            ),
            (
                "from typing import Literal\ntype Bad = Literal[-True]\n",
                "Unsupported Literal argument AST",
            ),
            (
                "from typing import Optional, TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: Optional[int, str]\n",
                r"Optional\[\.\.\.\] expects a single type argument",
            ),
            (
                "from typing import Union\ntype Bad = Union[()]\n",
                r"Union\[\.\.\.\] requires at least one type argument",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict, totla=False):\n    x: int\n",
                "Unsupported TypedDict keyword argument 'totla'",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict, ExternalBase):\n    x: int\n",
                "Unsupported TypedDict base on Bad",
            ),
            (
                "from typing import TypedDict\nclass Loop(TypedDict, Loop):\n    x: int\n",
                "cannot inherit from itself",
            ),
            (
                "import typing\n"
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: typing.Unknown[int]\n",
                "Unsupported schema annotation AST",
            ),
            (
                "import collections.abc\n"
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: collections.abc.Callable[[int], int]\n",
                "Unsupported schema annotation AST",
            ),
            (
                "import other\n"
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: other.Thing\n",
                "Unsupported schema annotation AST",
            ),
            (
                "import other\n"
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: other.Box[int]\n",
                "Unsupported schema annotation AST",
            ),
            (
                "type Box[T] = list[T]\n",
                "Generic type aliases are not supported",
            ),
            (
                "from typing import TypedDict\nclass Box[T](TypedDict):\n    x: T\n",
                "Generic TypedDict classes are not supported",
            ),
            (
                "type Dup = str\ntype Dup = int\n",
                "Duplicate schema type declaration: 'Dup'",
            ),
            (
                "from typing import TypedDict\ntype Dup = str\nclass Dup(TypedDict):\n    x: int\n",
                "Duplicate schema type declaration: 'Dup'",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: int\n    x: str\n",
                "Duplicate field 'x' in TypedDict Bad",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: int = 1\n",
                "must not have a default value",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x = int\n",
                "Unsupported statement in TypedDict Bad",
            ),
        ],
    )
    def test_generate_ws_types_rejects_invalid_schema_constructs(
        self, tmp_path: Path, source: str, error_pattern: str
    ) -> None:
        bad_schema = tmp_path / "bad_schema.py"
        bad_schema.write_text(source, encoding="utf-8")
        with pytest.raises(ValueError, match=error_pattern):
            generate_ws_types.generate_ts_source(bad_schema)

    def test_generate_ws_types_cli_handles_io_errors_non_utf8_and_atomic_writes(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        schema = tmp_path / "schemas.py"
        schema.write_text(
            "from typing import TypedDict\n\nclass Ping(TypedDict):\n    ok: bool\n",
            encoding="utf-8",
        )
        # Keep OUTPUT_PATH outside REPO_ROOT to verify _display_path fallback.
        repo_dir = tmp_path / "repo"
        repo_dir.mkdir()
        out_dir = tmp_path / "external_out"
        out_file = out_dir / "ws_types.ts"

        monkeypatch.setattr(generate_ws_types, "REPO_ROOT", repo_dir)
        monkeypatch.setattr(generate_ws_types, "SCHEMAS_PATH", schema)
        monkeypatch.setattr(generate_ws_types, "OUTPUT_PATH", out_file)

        # Dynamic SCHEMAS_PATH lookup works for both generate_ts_source() and main().
        expected = generate_ws_types.generate_ts_source()
        assert "export interface Ping {\n  ok: boolean;\n}" in expected
        assert generate_ws_types.main([]) == 0
        raw_bytes = out_file.read_bytes()
        assert b"\r\n" not in raw_bytes
        assert raw_bytes.decode("utf-8") == expected
        assert generate_ws_types.main(["--check"]) == 0
        capsys.readouterr()

        # Non-UTF-8 output fails --check with a clean stderr diagnostic.
        out_file.write_bytes(b"\xff\xfe\x00")
        assert generate_ws_types.main(["--check"]) == 1
        assert "not valid UTF-8" in capsys.readouterr().err

        # Atomic write preserves existing file and cleans up temporary sibling on failure.
        out_file.write_text("// previous valid content\n", encoding="utf-8")

        def _failing_replace(self: Path, target: Path) -> Path:
            raise OSError("simulated replace failure")

        with patch.object(Path, "replace", _failing_replace):
            assert generate_ws_types.main([]) == 1
        assert "Could not write" in capsys.readouterr().err
        assert out_file.read_text(encoding="utf-8") == "// previous valid content\n"
        assert list(out_dir.iterdir()) == [out_file]

        # Directory as OUTPUT_PATH fails cleanly in both --check and write modes.
        dir_output = tmp_path / "dir_output"
        dir_output.mkdir()
        monkeypatch.setattr(generate_ws_types, "OUTPUT_PATH", dir_output)
        assert generate_ws_types.main(["--check"]) == 1
        assert "Could not read" in capsys.readouterr().err
        assert generate_ws_types.main([]) == 1
        assert "Could not write" in capsys.readouterr().err

        # Missing, non-UTF-8, and syntactically invalid SCHEMAS_PATH fail cleanly with exit 1.
        monkeypatch.setattr(generate_ws_types, "OUTPUT_PATH", out_file)
        monkeypatch.setattr(generate_ws_types, "SCHEMAS_PATH", tmp_path / "missing.py")
        assert generate_ws_types.main(["--check"]) == 1
        assert "Failed to generate types" in capsys.readouterr().err

        bad_utf8_schema = tmp_path / "non_utf8.py"
        bad_utf8_schema.write_bytes(b"\x80\x81\x82")
        monkeypatch.setattr(generate_ws_types, "SCHEMAS_PATH", bad_utf8_schema)
        assert generate_ws_types.main(["--check"]) == 1
        assert "Failed to generate types" in capsys.readouterr().err

        syntax_err_schema = tmp_path / "broken.py"
        syntax_err_schema.write_text("class Broken(:\n", encoding="utf-8")
        monkeypatch.setattr(generate_ws_types, "SCHEMAS_PATH", syntax_err_schema)
        assert generate_ws_types.main([]) == 1
        assert "Failed to generate types" in capsys.readouterr().err

    def test_sync_translations_reports_parity_hassfest_and_out_of_sync_errors(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        base = tmp_path / "en.json"
        bad_root = tmp_path / "bad_root.json"
        bad_tree = tmp_path / "de.json"
        nested_mismatch = tmp_path / "fr.json"
        base.write_text(
            json.dumps(
                {
                    "title": "Hello {name}",
                    "subtitle": "Keep me",
                    "items": ["{count} rooms", {"nested": "{x}"}],
                    "flag": True,
                }
            ),
            encoding="utf-8",
        )
        bad_root.write_text(json.dumps(["not", "an", "object"]), encoding="utf-8")
        bad_tree.write_text(
            json.dumps(
                {
                    "title": "Hallo '{wrong}'",
                    "items": ["only-one"],
                    "flag": "wrong-type",
                    "extra": "x",
                }
            ),
            encoding="utf-8",
        )
        nested_mismatch.write_text(
            json.dumps(
                {
                    "title": "Bonjour {name}",
                    "subtitle": "Garde-moi",
                    "items": ["{count} pieces", {"nested": "{y}"}],
                    "flag": True,
                }
            ),
            encoding="utf-8",
        )

        root_errors = sync_translations.validate_json_tree_parity(bad_root, [base])
        assert any("root must be a JSON object" in err for err in root_errors)

        parity_errors = sync_translations.validate_json_tree_parity(
            base, [bad_root, bad_tree, nested_mismatch]
        )
        assert any("root must be a JSON object" in err for err in parity_errors)
        assert any("missing 1 keys" in err for err in parity_errors)
        assert any("extra 1 keys" in err for err in parity_errors)
        assert any("placeholder mismatch" in err for err in parity_errors)
        assert any("list length mismatch" in err for err in parity_errors)
        assert any("type mismatch" in err for err in parity_errors)
        assert any("items[1].nested" in err for err in parity_errors)

        hassfest_errors = sync_translations.validate_hassfest_strings([bad_tree])
        assert any("quoted placeholder forbidden by Hassfest" in err for err in hassfest_errors)

        # Non-flat card i18n section raises ValueError during generation.
        locale_dir = tmp_path / "locale"
        locale_dir.mkdir()
        (locale_dir / "en.json").write_text(
            json.dumps({"common_ui": {"nested": {"bad": "value"}}}), encoding="utf-8"
        )
        monkeypatch.setattr(sync_translations, "LOCALE_DIR", locale_dir)
        with pytest.raises(ValueError, match="must be a flat string map"):
            sync_translations.generate_card_i18n_sources()

        # --check fails when EN translation, card i18n, or locale codes drift.
        translations_dir = tmp_path / "translations"
        translations_dir.mkdir()
        strings_path = tmp_path / "strings.json"
        strings_path.write_text(json.dumps({"a": "ok"}), encoding="utf-8")
        en_trans = translations_dir / "en.json"
        en_trans.write_text(json.dumps({"a": "stale"}), encoding="utf-8")
        (translations_dir / "de.json").write_text(json.dumps({"a": "ok"}), encoding="utf-8")
        monkeypatch.setattr(sync_translations, "STRINGS_PATH", strings_path)
        monkeypatch.setattr(sync_translations, "EN_TRANSLATION_PATH", en_trans)
        monkeypatch.setattr(sync_translations, "TRANSLATIONS_DIR", translations_dir)
        monkeypatch.setattr(sync_translations, "sync_card_i18n", lambda *, check_only=False: False)
        assert sync_translations.main(["--check"]) == 1
        err_out = capsys.readouterr().err
        assert "translations/en.json is out of sync" in err_out
        assert "frontend/src/generated/i18n/*.ts is out of sync" in err_out
        assert "Locale code mismatch" in err_out

    def test_sync_card_i18n_generates_detects_drift_and_prunes_stale_modules(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        locale_dir = tmp_path / "locale"
        locale_dir.mkdir()
        out_dir = tmp_path / "generated_i18n"
        en_catalog = {
            section: {"label": f"EN {section}"}
            for section, *_ in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog = {
            section: {"label": f"DE {section}"}
            for section, *_ in sync_translations.CARD_I18N_SECTIONS
        }
        (locale_dir / "en.json").write_text(json.dumps(en_catalog), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")

        monkeypatch.setattr(sync_translations, "LOCALE_DIR", locale_dir)
        monkeypatch.setattr(sync_translations, "CARD_I18N_OUTPUT_DIR", out_dir)

        # Initial check sees missing output files without writing them.
        assert sync_translations.sync_card_i18n(check_only=True) is False
        assert not out_dir.exists()

        # Sync writes all expected card modules and becomes clean on re-check.
        assert sync_translations.sync_card_i18n(check_only=False) is False
        assert sync_translations.sync_card_i18n(check_only=True) is True
        expected_stems = {f"{stem}.ts" for _, stem, _, _ in sync_translations.CARD_I18N_SECTIONS}
        assert {p.name for p in out_dir.glob("*.ts")} == expected_stems
        common_ts = (out_dir / "common.ts").read_text(encoding="utf-8")
        assert 'export const SUPPORTED_CARD_LOCALES = ["en", "de"] as const;' in common_ts
        assert "export type CardLocale = (typeof SUPPORTED_CARD_LOCALES)[number];" in common_ts

        # Adding another locale updates SUPPORTED_CARD_LOCALES automatically (en first, then sorted).
        (locale_dir / "fr.json").write_text(
            json.dumps(
                {
                    section: {"label": f"FR {section}"}
                    for section, *_ in sync_translations.CARD_I18N_SECTIONS
                }
            ),
            encoding="utf-8",
        )
        assert sync_translations.sync_card_i18n(check_only=True) is False
        assert sync_translations.sync_card_i18n(check_only=False) is False
        common_ts_fr = (out_dir / "common.ts").read_text(encoding="utf-8")
        assert 'export const SUPPORTED_CARD_LOCALES = ["en", "de", "fr"] as const;' in common_ts_fr
        (locale_dir / "fr.json").unlink()
        assert sync_translations.sync_card_i18n(check_only=False) is False
        assert sync_translations.sync_card_i18n(check_only=True) is True

        # Stale generated .ts module triggers check failure without deleting, then is pruned on sync.
        stale_file = out_dir / "obsolete.ts"
        stale_file.write_text("// obsolete\n", encoding="utf-8")
        assert sync_translations.sync_card_i18n(check_only=True) is False
        assert stale_file.exists()
        assert sync_translations.sync_card_i18n(check_only=False) is False
        assert not stale_file.exists()
        assert sync_translations.sync_card_i18n(check_only=True) is True

    def test_sync_translations_validates_hassfest_keys(self, tmp_path: Path) -> None:
        valid_path = tmp_path / "valid.json"
        valid_path.write_text(
            json.dumps(
                {
                    "a": "ok",
                    "entity_name": {"foo-bar_2": "value"},
                    "items": [{"nested_key": "ok"}],
                }
            ),
            encoding="utf-8",
        )
        assert sync_translations.validate_hassfest_strings([valid_path]) == []

        invalid_path = tmp_path / "invalid.json"
        invalid_path.write_text(
            json.dumps(
                {
                    "BadUpper": "x",
                    "_leading": "y",
                    "nested": {"bad space": "z"},
                    "items": [{"trailing_": "w"}],
                }
            ),
            encoding="utf-8",
        )
        errors = sync_translations.validate_hassfest_strings([invalid_path])
        assert len(errors) == 4
        assert any("BadUpper" in err for err in errors)
        assert any("_leading" in err for err in errors)
        assert any("bad space" in err for err in errors)
        assert any("trailing_" in err for err in errors)

    def test_sync_translations_validates_hassfest_lists_values_and_json_errors(
        self, tmp_path: Path
    ) -> None:
        list_issues = tmp_path / "list_issues.json"
        list_issues.write_text(
            json.dumps(
                {
                    "ok_possessive": '"{unit}\'s filter"',
                    "ok_escaped": "Literal '{{x}}'",
                    "items": [
                        "Hello '{name}'",
                        {"nested_msg": 'See "{count}"'},
                        [["'{deep}'"]],
                        "   ",
                        42,
                        "Unclosed {placeholder",
                    ],
                }
            ),
            encoding="utf-8",
        )
        errors = sync_translations.validate_hassfest_strings([list_issues])
        assert any("items[0]" in err and "quoted placeholder" in err for err in errors)
        assert any("items[1].nested_msg" in err and "quoted placeholder" in err for err in errors)
        assert any("items[2][0][0]" in err and "quoted placeholder" in err for err in errors)
        assert any("items[3]" in err and "must not be empty" in err for err in errors)
        assert any("items[4]" in err and "must be a string, got int" in err for err in errors)
        assert any("items[5]" in err and "invalid placeholder syntax" in err for err in errors)
        assert not any("ok_possessive" in err for err in errors)
        assert not any("ok_escaped" in err for err in errors)

        dup_path = tmp_path / "dup.json"
        dup_path.write_text('{"a": "one", "a": "two"}', encoding="utf-8")
        null_root = tmp_path / "null_root.json"
        null_root.write_text("null", encoding="utf-8")
        bad_json = tmp_path / "bad.json"
        bad_json.write_text("{broken", encoding="utf-8")
        bad_utf8 = tmp_path / "bad_utf8.json"
        bad_utf8.write_bytes(b"\xff\xfe\x00")
        missing_path = tmp_path / "missing.json"

        load_errors = sync_translations.validate_hassfest_strings(
            [dup_path, null_root, bad_json, bad_utf8, missing_path]
        )
        assert any("duplicate JSON key 'a'" in err for err in load_errors)
        assert any("null_root.json: root must be a JSON object" in err for err in load_errors)
        assert any("bad.json: invalid JSON" in err for err in load_errors)
        assert any("bad_utf8.json: unable to read file" in err for err in load_errors)
        assert any("missing.json: file not found" in err for err in load_errors)

    def test_sync_translations_checks_duplicates_empty_dicts_dotted_keys_and_placeholders(
        self, tmp_path: Path
    ) -> None:
        base = tmp_path / "en.json"
        base.write_text(
            json.dumps(
                {
                    "empty_sec": {},
                    "a.b": "dotted",
                    "section": {"leaf": "ok"},
                    "escaped": "Literal {{name}}",
                    "plain": "Hello",
                    "broken_base": "Bad {unclosed",
                }
            ),
            encoding="utf-8",
        )
        target = tmp_path / "de.json"
        target.write_text(
            json.dumps(
                {
                    "extra_empty": {},
                    "a": {"b": "nested"},
                    "section": "not-a-dict",
                    "escaped": "Live {name}",
                    "plain": "Hallo {bad-key}",
                    "broken_base": "Also {bad",
                }
            ),
            encoding="utf-8",
        )
        dup_target = tmp_path / "fr.json"
        dup_target.write_text('{"dup": "1", "dup": "2"}', encoding="utf-8")
        missing_target = tmp_path / "es.json"

        errors = sync_translations.validate_json_tree_parity(
            base, [base, target, dup_target, missing_target]
        )
        assert any("en.json [broken_base]: invalid placeholder syntax" in err for err in errors)
        assert any("de.json: missing 2 keys (first: a.b)" in err for err in errors)
        assert any("de.json: extra 2 keys (first: a)" in err for err in errors)
        assert any(
            "de.json [section]: type mismatch expected=dict got=str" in err for err in errors
        )
        assert any("de.json [escaped]: placeholder mismatch" in err for err in errors)
        assert any("de.json [plain]: placeholder mismatch" in err for err in errors)
        assert any("de.json [broken_base]: invalid placeholder syntax" in err for err in errors)
        assert any("fr.json: duplicate JSON key 'dup'" in err for err in errors)
        assert any("es.json: file not found" in err for err in errors)

        # Matching escaped literal braces pass cleanly; format-spec / conversion mismatches fail.
        esc_en = tmp_path / "esc_en.json"
        esc_de = tmp_path / "esc_de.json"
        esc_en.write_text(
            json.dumps({"msg": "Literal {{name}} and {val:.1f} {tag!r}"}), encoding="utf-8"
        )
        esc_de.write_text(
            json.dumps({"msg": "Wörtlich {{name}} und {val:.1f} {tag!r}"}), encoding="utf-8"
        )
        assert sync_translations.validate_json_tree_parity(esc_en, [esc_de]) == []
        esc_de.write_text(
            json.dumps({"msg": "Wörtlich {{name}} und {val:.2f} {tag}"}), encoding="utf-8"
        )
        fmt_errors = sync_translations.validate_json_tree_parity(esc_en, [esc_de])
        assert any("placeholder mismatch" in err for err in fmt_errors)

        # Missing base file returns a clean error without raising.
        assert sync_translations.validate_json_tree_parity(tmp_path / "nope.json", [target]) == [
            "nope.json: file not found"
        ]

    def test_sync_card_i18n_handles_missing_en_escaping_and_corrupt_outputs(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        locale_dir = tmp_path / "locale"
        locale_dir.mkdir()
        out_dir = tmp_path / "generated_i18n"
        monkeypatch.setattr(sync_translations, "LOCALE_DIR", locale_dir)
        monkeypatch.setattr(sync_translations, "CARD_I18N_OUTPUT_DIR", out_dir)

        # Missing locale/en.json raises descriptive ValueError instead of raw KeyError.
        (locale_dir / "de.json").write_text(json.dumps({"common_ui": {"a": "b"}}), encoding="utf-8")
        with pytest.raises(ValueError, match="Missing required English locale file"):
            sync_translations.generate_card_i18n_sources()

        # Duplicate JSON key inside locale catalog raises ValueError.
        (locale_dir / "en.json").write_text(
            '{"common_ui": {"a": "1", "a": "2"}}',
            encoding="utf-8",
        )
        with pytest.raises(ValueError, match="duplicate JSON key 'a'"):
            sync_translations.generate_card_i18n_sources()

        # Case-folded duplicate locale filenames raise ValueError instead of silently overwriting.
        with (
            patch.object(
                Path,
                "glob",
                return_value=[locale_dir / "de.json", locale_dir / "DE.json"],
            ),
            pytest.raises(ValueError, match="Duplicate locale code 'de'"),
        ):
            sync_translations.generate_card_i18n_sources()

        # Mismatched card section keys between EN and DE raise ValueError.
        en_catalog = {
            section.section_key: {"label": f"EN {section.section_key}"}
            for section in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog = {
            section.section_key: {"label": f"DE {section.section_key}"}
            for section in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog["common_ui"] = {"other": "DE"}
        (locale_dir / "en.json").write_text(json.dumps(en_catalog), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")
        with pytest.raises(ValueError, match="keys do not match locale/en.json"):
            sync_translations.generate_card_i18n_sources()

        # U+2028 / U+2029 line/paragraph separators are escaped safely in TS output.
        en_catalog["common_ui"]["label"] = 'Quote "x" \\ line\u2028sep\u2029end (m³/h)'
        de_catalog["common_ui"] = {"label": "Anführung „x“ \u2028\u2029 (m³/h)"}
        (locale_dir / "en.json").write_text(json.dumps(en_catalog), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")
        sources = sync_translations.generate_card_i18n_sources()
        assert "\u2028" not in sources["common.ts"]
        assert "\u2029" not in sources["common.ts"]
        assert "\\u2028" in sources["common.ts"]
        assert "\\u2029" in sources["common.ts"]
        assert "m³/h" in sources["common.ts"]

        # Corrupt non-UTF-8 output file is reported out of sync in --check and fixed on sync.
        out_dir.mkdir(parents=True)
        (out_dir / "common.ts").write_bytes(b"\xff\xfe\x00invalid")
        assert sync_translations.sync_card_i18n(check_only=True) is False
        assert (out_dir / "common.ts").read_bytes() == b"\xff\xfe\x00invalid"
        assert sync_translations.sync_card_i18n(check_only=False) is False
        assert sync_translations.sync_card_i18n(check_only=True) is True

    def test_sync_translations_main_validates_before_card_sync_and_handles_errors_cleanly(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        strings_path = tmp_path / "strings.json"
        translations_dir = tmp_path / "translations"
        locale_dir = tmp_path / "locale"
        out_dir = tmp_path / "generated_i18n"
        translations_dir.mkdir()
        locale_dir.mkdir()
        en_trans = translations_dir / "en.json"

        monkeypatch.setattr(sync_translations, "STRINGS_PATH", strings_path)
        monkeypatch.setattr(sync_translations, "EN_TRANSLATION_PATH", en_trans)
        monkeypatch.setattr(sync_translations, "TRANSLATIONS_DIR", translations_dir)
        monkeypatch.setattr(sync_translations, "LOCALE_DIR", locale_dir)
        monkeypatch.setattr(sync_translations, "CARD_I18N_OUTPUT_DIR", out_dir)

        # Missing strings.json and locale/en.json return exit code 1 with clean stderr messages.
        assert sync_translations.main(["--check"]) == 1
        err_missing = capsys.readouterr().err
        assert "strings.json: file not found" in err_missing
        assert "en.json: file not found" in err_missing
        assert not en_trans.exists()
        assert not out_dir.exists()

        # Valid strings/translations paired with a non-flat card section exits 1 cleanly (no crash).
        strings_path.write_text(json.dumps({"title": "Hello {name}"}), encoding="utf-8")
        en_trans.write_text(json.dumps({"title": "Hello {name}"}), encoding="utf-8")
        (translations_dir / "de.json").write_text(
            json.dumps({"title": "Hallo {name}"}), encoding="utf-8"
        )
        non_flat_locale = {"common_ui": {"nested": {"bad": "value"}}}
        (locale_dir / "en.json").write_text(json.dumps(non_flat_locale), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(non_flat_locale), encoding="utf-8")
        out_dir.mkdir()
        sentinel_ts = out_dir / "common.ts"
        sentinel_ts.write_text("// existing\n", encoding="utf-8")

        assert sync_translations.main([]) == 1
        assert "must be a flat string map" in capsys.readouterr().err
        assert sentinel_ts.read_text(encoding="utf-8") == "// existing\n"

        # Locale parity error prevents sync_card_i18n from overwriting or pruning generated files.
        en_catalog = {
            section.section_key: {"label": f"EN {section.section_key}"}
            for section in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog = {
            section.section_key: {"label": f"DE {section.section_key}"}
            for section in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog["room_card"] = {}
        (locale_dir / "en.json").write_text(json.dumps(en_catalog), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")
        stale_ts = out_dir / "obsolete.ts"
        stale_ts.write_text("// keep until valid\n", encoding="utf-8")

        assert sync_translations.main([]) == 1
        assert "missing 1 keys" in capsys.readouterr().err
        assert sentinel_ts.read_text(encoding="utf-8") == "// existing\n"
        assert stale_ts.exists()

        # Once locale parity is restored, --check detects drift without mutating, and sync fixes it.
        de_catalog["room_card"] = {"label": "DE room_card"}
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")
        en_trans.unlink()

        assert sync_translations.main(["--check"]) == 1
        check_err = capsys.readouterr().err
        assert "translations/en.json is out of sync" in check_err
        assert "frontend/src/generated/i18n/*.ts is out of sync" in check_err
        assert not en_trans.exists()
        assert stale_ts.exists()

        assert sync_translations.main([]) == 0
        assert "i18n sync & parity check OK" in capsys.readouterr().out
        assert en_trans.read_text(encoding="utf-8") == strings_path.read_text(encoding="utf-8")
        assert not stale_ts.exists()
        assert sync_translations.main(["--check"]) == 0

        # OSError during EN translation sync exits 1 cleanly instead of raising.
        monkeypatch.setattr(
            sync_translations,
            "sync_english_translation",
            lambda *, check_only=False: _raise(OSError("disk full")),
        )
        assert sync_translations.main([]) == 1
        assert "unable to sync file: disk full" in capsys.readouterr().err

    def test_codegen_helpers_diff_preview_symlink_and_crlf_guards(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        parser = _codegen.build_check_parser(description="demo", check_help="check")
        assert parser.parse_args(["--check"]).check is True
        with pytest.raises(SystemExit) as exit_info:
            parser.parse_args(["--ch"])
        assert exit_info.value.code == 2

        repo_root = tmp_path / "repo"
        repo_root.mkdir()
        inside = repo_root / "a" / "b.ts"
        outside = tmp_path / "other" / "c.ts"
        assert _codegen.display_path(inside, repo_root) == "a/b.ts"
        assert _codegen.display_path(outside, repo_root) == outside.as_posix()
        assert _codegen.display_path(outside, repo_root, basename_fallback=True) == "c.ts"

        assert _codegen.format_diff_preview("a\n", "a\n", label="x.ts") == ""
        diff = _codegen.format_diff_preview(
            "line1\nold\n", "line1\nnew\n", label="x.ts", max_lines=3
        )
        assert "a/x.ts" in diff
        assert "more diff lines omitted" in diff

        out_file = repo_root / "out.ts"
        out_file.write_bytes(b"line1\r\n")
        assert (
            _codegen.check_or_write_text(out_file, "line1\n", check_only=True, label="out.ts")
            is False
        )
        assert (
            _codegen.check_or_write_text(out_file, "line1\n", check_only=False, label="out.ts")
            is False
        )
        assert out_file.read_bytes() == b"line1\n"
        assert (
            _codegen.check_or_write_text(out_file, "line1\n", check_only=True, label="out.ts")
            is True
        )

        # Invalid UTF-8 raises by default unless allow_invalid_utf8_drift is enabled.
        out_file.write_bytes(b"\xff\xfe")
        with pytest.raises(UnicodeDecodeError):
            _codegen.check_or_write_text(out_file, "ok\n", check_only=True, label="out.ts")
        assert (
            _codegen.check_or_write_text(
                out_file, "ok\n", check_only=True, label="out.ts", allow_invalid_utf8_drift=True
            )
            is False
        )

        # run_codegen_cli shows diff preview when requested and rejects symlinks.
        out_file.write_text("stale\n", encoding="utf-8")
        rc = _codegen.run_codegen_cli(
            argv=["--check"],
            description="demo",
            check_help="check",
            output_path=out_file,
            repo_root=repo_root,
            source_label="src.py",
            sync_command="make sync",
            render=lambda: "fresh\n",
            show_diff=True,
        )
        assert rc == 1
        diff_out = capsys.readouterr().out
        assert "out of sync" in diff_out
        assert "-stale" in diff_out
        assert "+fresh" in diff_out

        if os.name == "posix":
            target = tmp_path / "real.ts"
            target.write_text("fresh\n", encoding="utf-8")
            link = repo_root / "link.ts"
            link.symlink_to(target)
            assert (
                _codegen.run_codegen_cli(
                    argv=["--check"],
                    description="demo",
                    check_help="check",
                    output_path=link,
                    repo_root=repo_root,
                    source_label="src.py",
                    sync_command="make sync",
                    render=lambda: "fresh\n",
                )
                == 1
            )
            assert "is a symlink" in capsys.readouterr().err
            assert (
                _codegen.run_codegen_cli(
                    argv=[],
                    description="demo",
                    check_help="check",
                    output_path=link,
                    repo_root=repo_root,
                    source_label="src.py",
                    sync_command="make sync",
                    render=lambda: "updated\n",
                )
                == 1
            )
            assert "symlink" in capsys.readouterr().err
            assert target.read_text(encoding="utf-8") == "fresh\n"

    def test_generate_ws_types_supports_annotated_union_dedup_and_record_key_safety(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        schema = tmp_path / "hardened_schemas.py"
        schema.write_text(
            "import typing\n"
            "from typing import Annotated, Dict, List, Literal, NotRequired, Optional, "
            "ReadOnly, Tuple, TypedDict, Union\n\n"
            'type KeyKind = Annotated[Literal["a", "b", "a", Literal["b", "c"]], "doc"]\n'
            "type Num = int | float | int\n"
            "type DedupUnion = Union[str, int, str, None]\n"
            "type MaybeStr = Optional[str | None]\n\n"
            "class Entry(TypedDict):\n"
            '    ro_opt: Annotated[ReadOnly[NotRequired[Annotated[str, "trim"]]], "outer"]\n'
            '    nested_ro: ReadOnly[Annotated[NotRequired[typing.Annotated[int, "gt=0"]], "inner"]]\n'
            '    tags: List[Annotated[KeyKind, "tag"]]\n'
            "    pair: Tuple[str, Annotated[int, 'n']]\n"
            "    by_key: Dict[KeyKind, Num]\n"
            "    by_union: dict[str | int | str, MaybeStr]\n",
            encoding="utf-8",
        )
        rendered = generate_ws_types.generate_ts_source(schema)
        assert 'export type KeyKind = "a" | "b" | "c";' in rendered
        assert "export type Num = number;" in rendered
        assert "export type DedupUnion = string | number | null;" in rendered
        assert "export type MaybeStr = string | null;" in rendered
        assert "  readonly ro_opt?: string;" in rendered
        assert "  readonly nested_ro?: number;" in rendered
        assert "  tags: KeyKind[];" in rendered
        assert "  pair: readonly [string, number];" in rendered
        assert "  by_key: Record<KeyKind, Num>;" in rendered
        assert "  by_union: Record<string | number, MaybeStr>;" in rendered

        for bad_source, pattern in (
            (
                "from typing import Annotated, TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: Annotated[int]\n",
                "Malformed Annotated annotation",
            ),
            (
                "from typing import Annotated\ntype Bad = Annotated[str]\n",
                "Malformed Annotated annotation",
            ),
            (
                "from typing import NotRequired, TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: NotRequired[int, str]\n",
                "Malformed NotRequired annotation",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: dict[bool, int]\n",
                "Unsupported TypeScript Record key type",
            ),
            (
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: dict[str | None, int]\n",
                "Unsupported TypeScript Record key type",
            ),
            (
                "from typing import Any, TypedDict\nclass Bad(TypedDict):\n    x: dict[Any, int]\n",
                "Unsupported TypeScript Record key type",
            ),
            (
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: dict[list[str], int]\n",
                "Unsupported TypeScript Record key type",
            ),
            (
                "from typing import TypedDict\n"
                "class KeyObj(TypedDict):\n"
                "    id: str\n"
                "class Bad(TypedDict):\n"
                "    x: dict[KeyObj, int]\n",
                "Unsupported TypeScript Record key type",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: dict[str]\n",
                "Mapping annotation expects exactly two type arguments",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: list[str, int]\n",
                "Sequence annotation expects a single type argument",
            ),
            (
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: tuple[int, ..., str]\n",
                "Unsupported variadic tuple annotation",
            ),
        ):
            bad_file = tmp_path / "bad_record.py"
            bad_file.write_text(bad_source, encoding="utf-8")
            with pytest.raises(ValueError, match=pattern):
                generate_ws_types.generate_ts_source(bad_file)

        # CRLF drift in ws_types.ts fails --check even when logical lines match.
        out_file = tmp_path / "ws_types.ts"
        monkeypatch.setattr(generate_ws_types, "REPO_ROOT", tmp_path)
        monkeypatch.setattr(generate_ws_types, "SCHEMAS_PATH", schema)
        monkeypatch.setattr(generate_ws_types, "OUTPUT_PATH", out_file)
        out_file.write_bytes(rendered.replace("\n", "\r\n").encode("utf-8"))
        assert generate_ws_types.main(["--check"]) == 1

    def test_sync_translations_rejects_bom_crlf_nan_infinity_and_prototype_keys(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        bom_file = tmp_path / "bom.json"
        bom_file.write_bytes(b'\xef\xbb\xbf{"a": "ok"}\n')
        crlf_file = tmp_path / "crlf.json"
        crlf_file.write_bytes(b'{"a": "ok"}\r\n')
        nan_file = tmp_path / "nan.json"
        nan_file.write_text('{"a": NaN}\n', encoding="utf-8")
        inf_file = tmp_path / "inf.json"
        inf_file.write_text('{"a": Infinity}\n', encoding="utf-8")
        neg_inf_file = tmp_path / "neg_inf.json"
        neg_inf_file.write_text('{"a": -Infinity}\n', encoding="utf-8")
        proto_file = tmp_path / "proto.json"
        proto_file.write_text(
            '{"__proto__": "x", "nested": {"constructor": "y", "prototype": "z"}}\n',
            encoding="utf-8",
        )

        errors = sync_translations.validate_hassfest_strings(
            [bom_file, crlf_file, nan_file, inf_file, neg_inf_file, proto_file]
        )
        assert any("bom.json: contains UTF-8 BOM" in err for err in errors)
        assert any("crlf.json: contains CR/CRLF line endings" in err for err in errors)
        assert any("nan.json: non-standard JSON constant 'NaN'" in err for err in errors)
        assert any("inf.json: non-standard JSON constant 'Infinity'" in err for err in errors)
        assert any("neg_inf.json: non-standard JSON constant '-Infinity'" in err for err in errors)
        assert any("forbidden JavaScript prototype key '__proto__'" in err for err in errors)
        assert any("forbidden JavaScript prototype key 'constructor'" in err for err in errors)
        assert any("forbidden JavaScript prototype key 'prototype'" in err for err in errors)

        # Prototype keys and invalid locale codes are rejected during card i18n generation.
        locale_dir = tmp_path / "locale"
        locale_dir.mkdir()
        monkeypatch.setattr(sync_translations, "LOCALE_DIR", locale_dir)
        (locale_dir / "bad locale!.json").write_text(
            '{"common_ui": {"a": "b"}}\n', encoding="utf-8"
        )
        with pytest.raises(ValueError, match="invalid locale code"):
            sync_translations.generate_card_i18n_sources()
        (locale_dir / "bad locale!.json").unlink()

        (locale_dir / "en.json").write_text(
            '{"common_ui": {"constructor": "bad"}}\n', encoding="utf-8"
        )
        with pytest.raises(ValueError, match="forbidden JavaScript prototype key 'constructor'"):
            sync_translations.generate_card_i18n_sources()

        # Symlinked output directory is rejected by sync_card_i18n.
        en_catalog = {
            section.section_key: {"label": f"EN {section.section_key}"}
            for section in sync_translations.CARD_I18N_SECTIONS
        }
        (locale_dir / "en.json").write_text(json.dumps(en_catalog) + "\n", encoding="utf-8")
        if os.name == "posix":
            real_out = tmp_path / "real_out"
            real_out.mkdir()
            link_out = tmp_path / "link_out"
            link_out.symlink_to(real_out)
            monkeypatch.setattr(sync_translations, "CARD_I18N_OUTPUT_DIR", link_out)
            with pytest.raises(OSError, match="is a symlink; expected a directory"):
                sync_translations.sync_card_i18n(check_only=True)

        # Non-directory output path is also rejected cleanly.
        file_as_dir = tmp_path / "not_a_dir"
        file_as_dir.write_text("file\n", encoding="utf-8")
        monkeypatch.setattr(sync_translations, "CARD_I18N_OUTPUT_DIR", file_as_dir)
        with pytest.raises(OSError, match="is not a directory"):
            sync_translations.sync_card_i18n(check_only=True)

        # CRLF drift in translations/en.json fails --check and gets normalized on sync.
        strings_path = tmp_path / "strings.json"
        en_trans = tmp_path / "translations_en.json"
        strings_path.write_bytes(b'{"a": "ok"}\n')
        en_trans.write_bytes(b'{"a": "ok"}\r\n')
        monkeypatch.setattr(sync_translations, "STRINGS_PATH", strings_path)
        monkeypatch.setattr(sync_translations, "EN_TRANSLATION_PATH", en_trans)
        assert sync_translations.sync_english_translation(check_only=True) is False
        assert sync_translations.sync_english_translation(check_only=False) is False
        assert en_trans.read_bytes() == b'{"a": "ok"}\n'
        assert sync_translations.sync_english_translation(check_only=True) is True

        # Abbreviated CLI flag is rejected explicitly.
        with pytest.raises(SystemExit) as exit_info:
            sync_translations.main(["--ch"])
        assert exit_info.value.code == 2


class TestGenerateBrandAssets:
    def test_svg_builders_match_tracked_svgs_and_validate_xml(self) -> None:
        from tools import generate_brand_assets as gba

        expected_svgs = {
            "logo-icon.svg": gba.build_icon_svg(512),
            "logo-banner.svg": gba.build_banner_svg(dark=False),
            "logo-banner-dark.svg": gba.build_banner_svg(dark=True),
        }
        for filename, svg in expected_svgs.items():
            gba.validate_svg(svg, filename)
            tracked = (gba.BRAND_SVG_DIR / filename).read_text(encoding="utf-8")
            assert svg == tracked, f"Generated {filename} drifted from tracked SVG"

        assert gba.main(["--check", "--svg-only"]) == 0

        for bad_size in (0, -16, cast(int, True)):
            with pytest.raises(ValueError, match="size"):
                gba.build_icon_svg(bad_size)

        for bad_prefix in ("", "1abc", "bad id", 'bad"quote', "a<b"):
            with pytest.raises(ValueError, match="prefix"):
                gba.build_turbine_inner(bad_prefix)
            with pytest.raises(ValueError, match="pid"):
                gba.build_bento_tiles(bad_prefix, gba.LIGHT_PALETTE)

        with pytest.raises(ValueError, match="not valid SVG XML"):
            gba.validate_svg("<svg><unclosed></svg>", "broken.svg")
        with pytest.raises(ValueError, match="unexpected root element"):
            gba.validate_svg("<html/>", "wrong.svg")
        with pytest.raises(ValueError, match="duplicate SVG id"):
            gba.validate_svg(
                '<svg xmlns="http://www.w3.org/2000/svg"><g id="dup"/><g id="dup"/></svg>',
                "dup.svg",
            )
        with pytest.raises(ValueError, match="undefined SVG id"):
            gba.validate_svg(
                '<svg xmlns="http://www.w3.org/2000/svg">'
                '<rect fill="url(#missing)" width="10" height="10"/></svg>',
                "missing-ref.svg",
            )

    def test_scale_validation_and_cli_parsing(self) -> None:
        from tools import generate_brand_assets as gba

        assert gba.banner_png_dimensions(1.0) == (2096, 384)
        assert gba.banner_png_dimensions(2.0) == (4192, 768)
        assert gba.banner_png_dimensions(0.5) == (1048, 192)
        assert gba.parse_scale("1.5") == 1.5
        assert gba.parse_scale(" 2 ") == 2.0

        for bad_scale in (
            0,
            -1.0,
            float("nan"),
            float("inf"),
            float("-inf"),
            0.001,
            gba.MAX_BANNER_SCALE + 0.5,
            cast(float, True),
        ):
            with pytest.raises(ValueError, match="scale"):
                gba.banner_png_dimensions(bad_scale)

        for bad_raw in ("", "abc", "0", "-2", "nan", "inf", "0.001", "9", cast(str, None)):
            with pytest.raises(ArgumentTypeError):
                gba.parse_scale(bad_raw)

        with pytest.raises(SystemExit) as exit_info:
            gba.main(["--scale", "0"])
        assert exit_info.value.code == 2

    def test_render_svg_to_image_and_zero_padding_validation(self) -> None:
        import io

        from PIL import Image

        from tools import generate_brand_assets as gba

        def _png_bytes(width: int, height: int, *, fill: tuple[int, int, int, int]) -> bytes:
            buf = io.BytesIO()
            with Image.new("RGBA", (width, height), fill) as im:
                im.save(buf, format="PNG")
            return buf.getvalue()

        valid_png = _png_bytes(16, 12, fill=(10, 20, 30, 255))
        with patch.object(
            subprocess,
            "run",
            return_value=subprocess.CompletedProcess(["rsvg-convert"], 0, valid_png, b""),
        ) as run_mock:
            with gba.render_svg_to_image("<svg/>", width=16, height=12) as rendered:
                assert rendered.mode == "RGBA"
                assert rendered.size == (16, 12)
                gba.assert_zero_padding(rendered, "ok.png")
        assert run_mock.call_args.args[0] == ["rsvg-convert", "-f", "png", "-w", "16", "-h", "12"]

        for bad_dim in (0, -4, cast(int, True)):
            with pytest.raises(ValueError, match="width"):
                gba.render_svg_to_image("<svg/>", width=bad_dim)
            with pytest.raises(ValueError, match="height"):
                gba.render_svg_to_image("<svg/>", height=bad_dim)
        for bad_timeout in (0, -1, float("nan"), float("inf"), cast(float, True)):
            with pytest.raises(ValueError, match="timeout"):
                gba.render_svg_to_image("<svg/>", timeout=bad_timeout)

        with (
            patch.object(subprocess, "run", side_effect=FileNotFoundError("rsvg-convert")),
            pytest.raises(gba._CommandError, match="librsvg") as missing_err,
        ):
            gba.render_svg_to_image("<svg/>")
        assert missing_err.value.returncode == 127

        with (
            patch.object(
                subprocess, "run", side_effect=subprocess.TimeoutExpired(["rsvg-convert"], 1.0)
            ),
            pytest.raises(gba._CommandError, match="timed out"),
        ):
            gba.render_svg_to_image("<svg/>", timeout=1.0)

        with (
            patch.object(subprocess, "run", side_effect=OSError("exec format error")),
            pytest.raises(gba._CommandError, match="exec format error"),
        ):
            gba.render_svg_to_image("<svg/>")

        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 2, b"", b"bad svg\n"),
            ),
            pytest.raises(gba._CommandError, match="exit code 2: bad svg"),
        ):
            gba.render_svg_to_image("<svg/>")

        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 0, b"", b""),
            ),
            pytest.raises(RuntimeError, match="empty PNG output"),
        ):
            gba.render_svg_to_image("<svg/>")

        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 0, b"not-a-png", b""),
            ),
            pytest.raises(RuntimeError, match="Failed to decode PNG output"),
        ):
            gba.render_svg_to_image("<svg/>")

        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 0, valid_png, b""),
            ),
            pytest.raises(RuntimeError, match="produced 16x12 image, expected 32x12"),
        ):
            gba.render_svg_to_image("<svg/>", width=32, height=12)

        with Image.new("RGBA", (10, 10), (255, 0, 0, 0)) as padded:
            padded.putpixel((5, 5), (0, 0, 0, 255))
            with pytest.raises(RuntimeError, match="unexpected transparent margin"):
                gba.assert_zero_padding(padded, "padded.png")

        with Image.new("RGBA", (10, 10), (0, 0, 0, 0)) as blank:
            with pytest.raises(RuntimeError, match="unexpected transparent margin"):
                gba.assert_zero_padding(blank, "blank.png")

        with Image.new("RGB", (10, 10), (0, 0, 0)) as rgb_im:
            with pytest.raises(ValueError, match="must be RGBA"):
                gba.assert_zero_padding(rgb_im, "rgb.png")

    def test_generate_check_atomic_cleanup_and_cli_exit_codes(
        self,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        import io

        from PIL import Image

        from tools import generate_brand_assets as gba

        rendered_sizes: list[tuple[int, int]] = []

        def _fake_rsvg(
            cmd: list[str], *, input: bytes, capture_output: bool, check: bool, timeout: float
        ) -> subprocess.CompletedProcess[bytes]:
            assert cmd[:3] == ["rsvg-convert", "-f", "png"]
            assert input.startswith(b"<svg ")
            assert capture_output is True and check is False and timeout > 0
            w = int(cmd[cmd.index("-w") + 1])
            h = int(cmd[cmd.index("-h") + 1])
            rendered_sizes.append((w, h))
            buf = io.BytesIO()
            with Image.new("RGBA", (w, h), (18, 28, 38, 255)) as im:
                im.save(buf, format="PNG")
            return subprocess.CompletedProcess(cmd, 0, buf.getvalue(), b"")

        docs_dir = tmp_path / "docs" / "images"
        ha_dir = tmp_path / "ha" / "brand"
        svg_dir = docs_dir / "brand"

        with patch.object(subprocess, "run", side_effect=_fake_rsvg):
            written = gba.generate_all(docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
            assert len(written) == 9
            assert rendered_sizes == [
                (256, 256),
                (512, 512),
                (1048, 192),
                (2096, 384),
                (1048, 192),
                (2096, 384),
            ]
            assert (ha_dir / "icon.png").read_bytes() == (ha_dir / "logo.png").read_bytes()
            assert (ha_dir / "icon@2x.png").read_bytes() == (ha_dir / "logo@2x.png").read_bytes()
            assert (svg_dir / "logo-icon.svg").is_file()
            assert gba.check_assets(docs_images_dir=docs_dir, ha_brand_dir=ha_dir) == []

            # Scale 0.5 renders 1x banner once per theme instead of duplicating 1x verification.
            rendered_sizes.clear()
            gba.generate_all(scale=0.5, docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
            assert rendered_sizes == [(256, 256), (512, 512), (1048, 192), (1048, 192)]

            # Mutating and deleting assets causes check_assets to report them without writing.
            (ha_dir / "logo.png").write_bytes(b"corrupted")
            (svg_dir / "logo-banner.svg").unlink()
            stale = gba.check_assets(scale=0.5, docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
            assert stale == [ha_dir / "logo.png", svg_dir / "logo-banner.svg"]
            assert not (svg_dir / "logo-banner.svg").exists()

        # Non-macOS warning is emitted for PNG renders, but skipped for --svg-only.
        capsys.readouterr()
        monkeypatch.setattr(sys, "platform", "linux")
        svg_only_dir = tmp_path / "svg_only"
        with patch.object(subprocess, "run", side_effect=AssertionError("rsvg should not run")):
            svg_written = gba.generate_all(brand_svg_dir=svg_only_dir, svg_only=True)
        assert len(svg_written) == 3
        assert capsys.readouterr().err == ""

        with patch.object(subprocess, "run", side_effect=_fake_rsvg):
            gba.render_all_assets(docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
        assert "Avenir Next" in capsys.readouterr().err

        # A mid-render failure must leave target directories untouched.
        untouched_docs = tmp_path / "untouched_docs"
        untouched_ha = tmp_path / "untouched_ha"
        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 1, b"", b"boom"),
            ),
            pytest.raises(gba._CommandError, match="boom"),
        ):
            gba.generate_all(docs_images_dir=untouched_docs, ha_brand_dir=untouched_ha)
        assert not untouched_docs.exists()
        assert not untouched_ha.exists()

        # Failed atomic rename cleans up the temporary file cleanly.
        atomic_dir = tmp_path / "atomic"
        with (
            patch.object(Path, "replace", side_effect=OSError("disk full")),
            pytest.raises(OSError, match="disk full"),
        ):
            gba.generate_all(brand_svg_dir=atomic_dir, svg_only=True)
        assert list(atomic_dir.iterdir()) == []

        # CLI main() exit codes when pointed at isolated tmp_path directories.
        monkeypatch.setattr(gba, "DOCS_IMAGES_DIR", docs_dir)
        monkeypatch.setattr(gba, "BRAND_SVG_DIR", svg_dir)
        monkeypatch.setattr(gba, "HA_BRAND_DIR", ha_dir)
        with patch.object(subprocess, "run", side_effect=_fake_rsvg):
            assert gba.main([]) == 0
            assert gba.main(["--check"]) == 0
            (docs_dir / "logo-banner-dark.png").write_bytes(b"stale")
            assert gba.main(["--check"]) == 1
        assert "is out of sync" in capsys.readouterr().err

        with patch.object(subprocess, "run", side_effect=FileNotFoundError("rsvg-convert")):
            assert gba.main([]) == 127
        assert "rsvg-convert" in capsys.readouterr().err

        with patch.object(gba, "generate_all", side_effect=RuntimeError("unexpected failure")):
            assert gba.main([]) == 1
        assert "ERROR: unexpected failure" in capsys.readouterr().err

    def test_real_rsvg_convert_renders_clean_assets_to_tmp_path(self, tmp_path: Path) -> None:
        import shutil

        from tools import generate_brand_assets as gba

        if shutil.which("rsvg-convert") is None:
            pytest.skip("rsvg-convert is not installed in this environment")

        docs_dir = tmp_path / "docs" / "images"
        ha_dir = tmp_path / "ha" / "brand"
        written = gba.generate_all(docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
        assert len(written) == 9
        assert gba.check_assets(docs_images_dir=docs_dir, ha_brand_dir=ha_dir) == []

        for name in ("logo-icon.svg", "logo-banner.svg", "logo-banner-dark.svg"):
            assert (docs_dir / "brand" / name).read_bytes() == (
                gba.BRAND_SVG_DIR / name
            ).read_bytes()

        if sys.platform == "darwin":
            for name in ("icon.png", "icon@2x.png", "logo.png", "logo@2x.png"):
                assert (ha_dir / name).read_bytes() == (gba.HA_BRAND_DIR / name).read_bytes()
            for name in ("logo-banner.png", "logo-banner-dark.png"):
                assert (docs_dir / name).read_bytes() == (gba.DOCS_IMAGES_DIR / name).read_bytes()
