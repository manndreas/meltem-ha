"""PR-blocking relative Markdown link, GFM heading anchor, and ADR reference checks."""

from __future__ import annotations

import os
import re
import unicodedata
from collections.abc import Iterator
from pathlib import Path
from typing import Final
from urllib.parse import unquote

import pytest

from tests._paths import REPO_ROOT

ADRS_DOC_REL_PATH: Final = Path("docs") / "dev" / "ADRS.md"
MIN_MARKDOWN_FILES: Final = 30

SKIP_DIR_NAMES: Final[frozenset[str]] = frozenset(
    {
        ".git",
        ".mypy_cache",
        ".pytest_cache",
        ".ruff_cache",
        ".venv",
        ".venv-compat",
        ".venv-screenshots",
        "__pycache__",
        "node_modules",
        "tmp",
    }
)


def _should_skip_dir(name: str) -> bool:
    """Return whether a directory name is a cache, build, or virtual environment folder."""
    return name in SKIP_DIR_NAMES or name.startswith(".venv")


ADR_SOURCE_ROOTS: Final[tuple[str, ...]] = (
    "custom_components",
    "frontend/src",
    "tools",
)
ADR_EXCLUDED_REL_DIRS: Final[tuple[Path, ...]] = (
    Path("custom_components") / "meltem_ventilation" / "frontend" / "bundle",
    Path("frontend") / "src" / "generated",
)
SOURCE_EXTENSIONS: Final[frozenset[str]] = frozenset(
    {".py", ".pyi", ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"}
)
_EXTERNAL_SCHEMES: Final[tuple[str, ...]] = (
    "http://",
    "https://",
    "mailto:",
    "tel:",
    "data:",
    "javascript:",
)

_FENCE_RE: Final = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")
_HEADING_RE: Final = re.compile(r"^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$")
_MD_LINK_IN_HEADING_RE: Final = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
_HTML_TAG_RE: Final = re.compile(r"<[^>]+>")
_REF_DEF_RE: Final = re.compile(r"^ {0,3}\[[^\]]+\]:[ \t]+<?([^>\s]+)>?")
_HTML_SRC_RE: Final = re.compile(r"""<img\b[^>]*\bsrc=["']([^"']+)["']""", re.IGNORECASE)
_HTML_SRCSET_RE: Final = re.compile(r"""<source\b[^>]*\bsrcset=["']([^"']+)["']""", re.IGNORECASE)
_ADR_HEADING_RE: Final = re.compile(r"^ {0,3}#{2,3}[ \t]+ADR-(\d+)\b")
_ADR_REF_RE: Final = re.compile(r"\bADR-(\d+)\b")


def iter_markdown_files(repo_root: Path = REPO_ROOT) -> list[Path]:
    """Return sorted regular Markdown files in ``repo_root``, pruning caches and symlinks."""
    resolved_root = repo_root.resolve()
    md_files: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(resolved_root, followlinks=False):
        current = Path(dirpath)
        dirnames[:] = sorted(
            name
            for name in dirnames
            if not _should_skip_dir(name) and not (current / name).is_symlink()
        )
        for filename in sorted(filenames):
            candidate = current / filename
            if (
                candidate.suffix.lower() == ".md"
                and not candidate.is_symlink()
                and candidate.is_file()
            ):
                md_files.append(candidate)
    return sorted(md_files)


def strip_fenced_code_blocks(text: str) -> list[str]:
    """Replace fenced code block lines with empty strings while preserving 1:1 line numbering."""
    out: list[str] = []
    active_fence: tuple[str, int] | None = None
    for line in text.splitlines():
        match = _FENCE_RE.match(line)
        if active_fence is None:
            if match is not None:
                marker, rest = match.group(1), match.group(2)
                # CommonMark backtick info strings cannot contain backticks.
                if marker[0] == "~" or "`" not in rest:
                    active_fence = (marker[0], len(marker))
                    out.append("")
                    continue
            out.append(line)
            continue

        fence_char, fence_len = active_fence
        if (
            match is not None
            and match.group(1)[0] == fence_char
            and len(match.group(1)) >= fence_len
            and not match.group(2).strip()
        ):
            active_fence = None
        out.append("")
    return out


def strip_inline_code_spans(line: str) -> str:
    """Remove CommonMark backtick code spans from a single Markdown line."""
    if "`" not in line:
        return line
    out: list[str] = []
    pos = 0
    length = len(line)
    while pos < length:
        if line[pos] != "`":
            out.append(line[pos])
            pos += 1
            continue
        run_end = pos
        while run_end < length and line[run_end] == "`":
            run_end += 1
        tick_count = run_end - pos
        search_pos = run_end
        closing_end: int | None = None
        while search_pos < length:
            next_tick = line.find("`", search_pos)
            if next_tick == -1:
                break
            close_end = next_tick
            while close_end < length and line[close_end] == "`":
                close_end += 1
            if close_end - next_tick == tick_count:
                closing_end = close_end
                break
            search_pos = close_end
        if closing_end is None:
            out.append(line[pos:run_end])
            pos = run_end
        else:
            pos = closing_end
    return "".join(out)


def gfm_slug(heading: str) -> str:
    """Compute a GitHub Flavored Markdown heading slug matching ``github-slugger``."""
    cleaned = _MD_LINK_IN_HEADING_RE.sub(r"\1", heading.strip())
    cleaned = _HTML_TAG_RE.sub("", cleaned)
    cleaned = cleaned.replace("`", "").lower()
    kept = "".join(
        ch for ch in cleaned if ch in (" ", "-", "_") or unicodedata.category(ch)[0] in ("L", "N")
    )
    return kept.replace(" ", "-")


def extract_heading_slugs(text: str) -> set[str]:
    """Extract all unique GFM heading slugs (including ``-1``, ``-2`` duplicates) from Markdown."""
    counts: dict[str, int] = {}
    slugs: set[str] = set()
    for line in strip_fenced_code_blocks(text):
        match = _HEADING_RE.match(line)
        if match is None:
            continue
        base = gfm_slug(match.group(1))
        occurrence = counts.get(base, 0)
        counts[base] = occurrence + 1
        slugs.add(base if occurrence == 0 else f"{base}-{occurrence}")
    return slugs


def _parse_link_destination(line: str, start_idx: int) -> tuple[str, int] | None:
    """Parse a Markdown inline link destination starting right after ``](``."""
    length = len(line)
    pos = start_idx
    while pos < length and line[pos] in (" ", "\t"):
        pos += 1
    if pos >= length:
        return None

    if line[pos] == "<":
        close_angle = line.find(">", pos + 1)
        if close_angle == -1:
            return None
        target = line[pos + 1 : close_angle].strip()
        close_paren = line.find(")", close_angle + 1)
        if close_paren == -1:
            return None
        return target, close_paren + 1

    depth = 0
    end = pos
    while end < length:
        ch = line[end]
        if ch == "\\" and end + 1 < length:
            end += 2
            continue
        if ch == "(":
            depth += 1
        elif ch == ")":
            if depth == 0:
                break
            depth -= 1
        elif ch in (" ", "\t") and depth == 0:
            break
        end += 1

    if end >= length:
        return None
    target = line[pos:end].strip()
    if line[end] == ")":
        return target, end + 1

    # Skip optional title before the closing ')'.
    close_paren = line.find(")", end)
    if close_paren == -1:
        return None
    return target, close_paren + 1


def _iter_inline_links_on_line(line: str) -> Iterator[str]:
    """Yield inline ``[text](target)`` and ``![alt](target)`` destinations on one line."""
    pos = 0
    length = len(line)
    while pos < length:
        marker = line.find("](", pos)
        if marker == -1:
            return
        parsed = _parse_link_destination(line, marker + 2)
        if parsed is None:
            pos = marker + 2
            continue
        target, next_pos = parsed
        if target:
            yield target
        pos = next_pos


def iter_markdown_links(text: str) -> Iterator[tuple[int, str]]:
    """Yield ``(line_number, target)`` pairs for Markdown and HTML image links outside code."""
    for lineno, raw_line in enumerate(strip_fenced_code_blocks(text), start=1):
        if not raw_line:
            continue
        cleaned = strip_inline_code_spans(raw_line)
        for target in _iter_inline_links_on_line(cleaned):
            yield lineno, target

        ref_match = _REF_DEF_RE.match(cleaned)
        if ref_match is not None:
            yield lineno, ref_match.group(1)

        for img_match in _HTML_SRC_RE.finditer(cleaned):
            yield lineno, img_match.group(1).strip()

        for srcset_match in _HTML_SRCSET_RE.finditer(cleaned):
            for candidate in srcset_match.group(1).split(","):
                parts = candidate.strip().split()
                if parts:
                    yield lineno, parts[0]


def _is_external_target(target: str) -> bool:
    return target.lower().startswith(_EXTERNAL_SCHEMES)


def validate_docs_links(repo_root: Path = REPO_ROOT) -> tuple[int, list[str]]:
    """Validate all relative file links and GFM heading anchors across Markdown files."""
    resolved_root = repo_root.resolve()
    md_files = iter_markdown_files(resolved_root)
    slug_cache: dict[Path, set[str]] = {}

    def _slugs_for(path: Path) -> set[str]:
        cached = slug_cache.get(path)
        if cached is None:
            cached = extract_heading_slugs(path.read_text(encoding="utf-8"))
            slug_cache[path] = cached
        return cached

    errors: list[str] = []
    for md_file in md_files:
        rel = md_file.relative_to(resolved_root).as_posix()
        text = md_file.read_text(encoding="utf-8")
        for lineno, raw_target in iter_markdown_links(text):
            target = raw_target.strip()
            if not target or _is_external_target(target):
                continue

            if target.startswith("#"):
                fragment = unquote(target[1:])
                if not fragment or fragment not in _slugs_for(md_file):
                    errors.append(f"{rel}:{lineno}: broken same-file anchor {target!r}")
                continue

            path_part, _, raw_fragment = target.partition("#")
            path_part = unquote(path_part.split("?", 1)[0])
            if not path_part or Path(path_part).is_absolute():
                errors.append(f"{rel}:{lineno}: invalid relative path {target!r}")
                continue

            resolved = (md_file.parent / path_part).resolve()
            if not resolved.is_relative_to(resolved_root):
                errors.append(f"{rel}:{lineno}: link escapes repository root {target!r}")
                continue
            if not resolved.exists():
                errors.append(f"{rel}:{lineno}: missing link target {target!r}")
                continue

            if raw_fragment:
                fragment = unquote(raw_fragment)
                if resolved.is_file() and resolved.suffix.lower() == ".md":
                    if fragment not in _slugs_for(resolved):
                        errors.append(f"{rel}:{lineno}: broken cross-file anchor {target!r}")

    return len(md_files), errors


def parse_documented_adrs(adrs_text: str) -> set[int]:
    """Return documented ADR numbers from ``## ADR-N`` / ``### ADR-N`` headings in ``ADRS.md``."""
    documented: set[int] = set()
    duplicates: set[int] = set()
    for line in strip_fenced_code_blocks(adrs_text):
        match = _ADR_HEADING_RE.match(line)
        if match is None:
            continue
        adr_num = int(match.group(1))
        if adr_num in documented:
            duplicates.add(adr_num)
        documented.add(adr_num)
    if duplicates:
        raise ValueError(f"Duplicate ADR headings found in ADRS.md: {sorted(duplicates)}")
    return documented


def _iter_adr_source_files(repo_root: Path) -> Iterator[Path]:
    """Yield non-generated source files under ``custom_components/``, ``frontend/src/``, ``tools/``."""
    resolved_root = repo_root.resolve()
    excluded_dirs = tuple((resolved_root / rel).resolve() for rel in ADR_EXCLUDED_REL_DIRS)
    for rel_root in ADR_SOURCE_ROOTS:
        root = resolved_root / rel_root
        if root.is_symlink() or not root.is_dir():
            continue
        for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
            current = Path(dirpath)
            if any(current.is_relative_to(excluded) for excluded in excluded_dirs):
                dirnames.clear()
                continue
            dirnames[:] = sorted(
                name
                for name in dirnames
                if not _should_skip_dir(name)
                and not (current / name).is_symlink()
                and not any((current / name).is_relative_to(ex) for ex in excluded_dirs)
            )
            for filename in sorted(filenames):
                candidate = current / filename
                if (
                    candidate.suffix.lower() in SOURCE_EXTENSIONS
                    and not candidate.is_symlink()
                    and candidate.is_file()
                ):
                    yield candidate


def validate_adr_references(repo_root: Path = REPO_ROOT) -> tuple[set[int], int, int, list[str]]:
    """Verify every ``ADR-N`` reference in docs and source resolves to ``docs/dev/ADRS.md``."""
    resolved_root = repo_root.resolve()
    adrs_path = resolved_root / ADRS_DOC_REL_PATH
    if not adrs_path.is_file():
        return set(), 0, 0, [f"Missing ADR index document: {ADRS_DOC_REL_PATH.as_posix()}"]

    documented = parse_documented_adrs(adrs_path.read_text(encoding="utf-8"))
    errors: list[str] = []
    if not documented:
        errors.append(f"No ## ADR-N / ### ADR-N headings found in {ADRS_DOC_REL_PATH.as_posix()}")

    doc_refs = 0
    for md_file in iter_markdown_files(resolved_root):
        rel = md_file.relative_to(resolved_root).as_posix()
        for lineno, line in enumerate(
            strip_fenced_code_blocks(md_file.read_text(encoding="utf-8")), start=1
        ):
            for match in _ADR_REF_RE.finditer(line):
                doc_refs += 1
                adr_num = int(match.group(1))
                if adr_num not in documented:
                    errors.append(f"{rel}:{lineno}: references undocumented ADR-{adr_num}")

    source_refs = 0
    for src_file in _iter_adr_source_files(resolved_root):
        rel = src_file.relative_to(resolved_root).as_posix()
        for lineno, line in enumerate(src_file.read_text(encoding="utf-8").splitlines(), start=1):
            for match in _ADR_REF_RE.finditer(line):
                source_refs += 1
                adr_num = int(match.group(1))
                if adr_num not in documented:
                    errors.append(f"{rel}:{lineno}: references undocumented ADR-{adr_num}")

    return documented, doc_refs, source_refs, errors


def test_repository_markdown_links_and_anchors_are_valid() -> None:
    """Enforce zero broken relative links or GFM heading anchors across all Markdown docs."""
    md_count, errors = validate_docs_links(REPO_ROOT)
    assert md_count >= MIN_MARKDOWN_FILES, (
        f"Expected at least {MIN_MARKDOWN_FILES} Markdown files, discovered {md_count}"
    )
    assert not errors, "Broken Markdown links or anchors:\n" + "\n".join(errors)


def test_repository_adr_references_resolve_to_adrs_doc() -> None:
    """Enforce every ADR-N reference in docs and source resolves to docs/dev/ADRS.md."""
    documented, doc_refs, _source_refs, errors = validate_adr_references(REPO_ROOT)
    assert len(documented) >= 9, f"Expected documented ADRs in ADRS.md, found {sorted(documented)}"
    assert doc_refs > 0, "Expected ADR-N cross-references in repository Markdown documentation"
    assert not errors, "Invalid ADR references:\n" + "\n".join(errors)


def test_gfm_slug_and_duplicate_headings() -> None:
    """Verify GFM slug normalization for punctuation, Unicode, inline code, and duplicates."""
    assert gfm_slug("`custom:meltem-filter-maintenance-card`") == (
        "custommeltem-filter-maintenance-card"
    )
    assert gfm_slug("Setup — Gateway & CO₂ (m³/h, °C)") == "setup--gateway--co₂-m³h-c"
    assert gfm_slug("Übersicht [Link](./README.md)") == "übersicht-link"
    assert gfm_slug("`max_requests_per_second`") == "max_requests_per_second"

    sample = (
        "# Title\n## Overview\n```markdown\n## Ignored Heading\n```\n### Overview\n### Overview\n"
    )
    slugs = extract_heading_slugs(sample)
    assert slugs == {"title", "overview", "overview-1", "overview-2"}
    assert "ignored-heading" not in slugs


def test_link_validator_detects_broken_targets_anchors_and_escapes(tmp_path: Path) -> None:
    """Verify relative links, cross-file anchors, HTML images, code ignoring, and escape checks."""
    (tmp_path / "outside.md").write_text("# Outside\n", encoding="utf-8")
    repo = tmp_path / "repo"
    (repo / "docs" / "images").mkdir(parents=True)
    (repo / ".venv-compat" / "pkg").mkdir(parents=True)
    (repo / ".venv-compat" / "pkg" / "README.md").write_text(
        "[Ignored broken link](./does-not-exist.md)\n",
        encoding="utf-8",
    )
    (repo / "docs" / "images" / "ok.webp").write_bytes(b"RIFF")
    (repo / "docs" / "target.md").write_text("# Target\n\n## Good Section\n", encoding="utf-8")
    (repo / "docs" / "index.md").write_text(
        "# Index\n\n"
        "[Valid](./target.md#good-section)\n"
        "[Valid same](#index)\n"
        "[Missing file](./nope.md)\n"
        "[Bad same](#missing-local)\n"
        "[Bad cross](./target.md#missing-remote)\n"
        "[Escapes](../../outside.md)\n"
        "[Absolute](/etc/passwd)\n"
        "[External](https://example.invalid/missing)\n"
        "`[Inline code](./ignored.md#nope)`\n"
        "``[Double ticks](./also-ignored.md)``\n"
        "```markdown\n"
        "[Fenced](./fenced-ignored.md#nope)\n"
        "```\n"
        "~~~\n"
        "[Tilde fenced](./tilde-ignored.md)\n"
        "~~~\n"
        "<picture>\n"
        '  <source media="(prefers-color-scheme: dark)" srcset="./images/ok.webp">\n'
        '  <source media="(prefers-color-scheme: light)" srcset="./images/missing-light.webp">\n'
        '  <img alt="demo" src="./images/missing-img.webp">\n'
        "</picture>\n",
        encoding="utf-8",
    )

    md_count, errors = validate_docs_links(repo)
    assert md_count == 2
    assert len(errors) == 7
    assert any("missing link target './nope.md'" in err for err in errors)
    assert any("broken same-file anchor '#missing-local'" in err for err in errors)
    assert any("broken cross-file anchor './target.md#missing-remote'" in err for err in errors)
    assert any("escapes repository root '../../outside.md'" in err for err in errors)
    assert any("invalid relative path '/etc/passwd'" in err for err in errors)
    assert any("missing link target './images/missing-light.webp'" in err for err in errors)
    assert any("missing link target './images/missing-img.webp'" in err for err in errors)


def test_adr_validator_detects_duplicates_and_undocumented_refs(tmp_path: Path) -> None:
    """Verify ADR parser rejects duplicates and flags undocumented ADR refs in docs and source."""
    with pytest.raises(ValueError, match=r"Duplicate ADR headings.*\[2\]"):
        parse_documented_adrs("## ADR-1: One\n### ADR-2: Two\n### ADR-2: Dup\n")

    repo = tmp_path / "repo"
    (repo / "docs" / "dev").mkdir(parents=True)
    (repo / "custom_components" / "meltem_ventilation" / "frontend" / "bundle").mkdir(parents=True)
    (repo / "frontend" / "src" / "generated").mkdir(parents=True)
    (repo / "tools").mkdir(parents=True)

    (repo / "docs" / "dev" / "ADRS.md").write_text(
        "# ADRs\n\n## ADR-1: First\n\n### ADR-2: Second\n",
        encoding="utf-8",
    )
    (repo / "docs" / "guide.md").write_text(
        "# Guide\n\nSee ADR-1 and ADR-99.\n\n```\nADR-77 in fence is ignored\n```\n",
        encoding="utf-8",
    )
    (repo / "custom_components" / "meltem_ventilation" / "mod.py").write_text(
        "# Matches ADR-2, breaks on ADR-42\n",
        encoding="utf-8",
    )
    (
        repo / "custom_components" / "meltem_ventilation" / "frontend" / "bundle" / "app.js"
    ).write_text(
        "// Bundled ADR-88 is excluded\n",
        encoding="utf-8",
    )
    (repo / "frontend" / "src" / "generated" / "ws_types.ts").write_text(
        "// Generated ADR-87 is excluded\n",
        encoding="utf-8",
    )
    (repo / "tools" / "helper.py").write_text("# Valid ADR-1\n", encoding="utf-8")

    documented, doc_refs, source_refs, errors = validate_adr_references(repo)
    assert documented == {1, 2}
    assert doc_refs >= 2
    assert source_refs == 3
    assert errors == [
        "docs/guide.md:3: references undocumented ADR-99",
        "custom_components/meltem_ventilation/mod.py:1: references undocumented ADR-42",
    ]
