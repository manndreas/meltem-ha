"""Guards for sorted, unique, resolvable ``__all__`` declarations across the integration."""

from __future__ import annotations

import ast
import importlib
import re
from collections import Counter
from pathlib import Path
from typing import Final

from tests._paths import REPO_ROOT

INTEGRATION_ROOT: Final = REPO_ROOT / "custom_components" / "meltem_ventilation"
INTEGRATION_PACKAGE: Final = "custom_components.meltem_ventilation"
_DIGIT_SPLIT_RE: Final = re.compile(r"(\d+)")


def _natural_parts(value: str) -> tuple[tuple[int, int | str], ...]:
    """Split ``value`` into natural-sort chunks matching Ruff ``RUF022`` ordering."""
    parts: list[tuple[int, int | str]] = []
    for chunk in _DIGIT_SPLIT_RE.split(value):
        if chunk.isdigit():
            parts.append((0, int(chunk)))
        elif chunk:
            parts.append((1, chunk))
    return tuple(parts)


def _ruf022_sort_key(name: str) -> tuple[int, tuple[tuple[int, int | str], ...]]:
    """Return Ruff ``RUF022`` (isort-style) sort key: CONSTANTS, Classes, snake_case."""
    stripped = name.lstrip("_")
    if stripped and stripped.isupper():
        kind = 0
    elif stripped and stripped[0].isupper():
        kind = 1
    else:
        kind = 2
    return (kind, _natural_parts(name))


def _module_name_for(path: Path) -> str:
    rel = path.relative_to(INTEGRATION_ROOT).with_suffix("")
    parts = list(rel.parts)
    if parts[-1] == "__init__":
        parts = parts[:-1]
    return ".".join([INTEGRATION_PACKAGE, *parts]) if parts else INTEGRATION_PACKAGE


def _extract_dunder_all(path: Path) -> list[object] | None:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    for stmt in tree.body:
        if isinstance(stmt, ast.Assign):
            if any(
                isinstance(target, ast.Name) and target.id == "__all__" for target in stmt.targets
            ):
                value = ast.literal_eval(stmt.value)
                assert isinstance(value, (list, tuple)), f"{path}: __all__ must be a list or tuple"
                return list(value)
        elif (
            isinstance(stmt, ast.AnnAssign)
            and isinstance(stmt.target, ast.Name)
            and stmt.target.id == "__all__"
            and stmt.value is not None
        ):
            value = ast.literal_eval(stmt.value)
            assert isinstance(value, (list, tuple)), f"{path}: __all__ must be a list or tuple"
            return list(value)
    return None


def test_all_declarations_are_ruf022_sorted_unique_and_resolvable() -> None:
    """Every module declaring ``__all__`` must be RUF022-sorted, duplicate-free, and resolvable."""
    declared_count = 0
    violations: list[str] = []

    for path in sorted(INTEGRATION_ROOT.rglob("*.py")):
        if "__pycache__" in path.parts:
            continue
        rel = path.relative_to(INTEGRATION_ROOT).as_posix()
        exports = _extract_dunder_all(path)
        if exports is None:
            continue
        declared_count += 1

        if not all(isinstance(item, str) and bool(item) for item in exports):
            violations.append(f"{rel}: __all__ contains non-string or empty entries: {exports!r}")
            continue
        names = [str(item) for item in exports]

        if len(names) != len(set(names)):
            dups = sorted(name for name, count in Counter(names).items() if count > 1)
            violations.append(f"{rel}: duplicate entries in __all__: {dups}")

        expected = sorted(names, key=_ruf022_sort_key)
        if names != expected:
            violations.append(f"{rel}: __all__ is not sorted in RUF022 order")

        module = importlib.import_module(_module_name_for(path))
        missing = [name for name in names if not hasattr(module, name)]
        if missing:
            violations.append(f"{rel}: unresolvable __all__ entries: {missing}")

    assert declared_count >= 60, f"Expected >= 60 modules with __all__, found {declared_count}"
    assert not violations, "Invalid __all__ declarations:\n" + "\n".join(violations)


def test_top_level_public_modules_declare_all() -> None:
    """Every public top-level module in ``custom_components/meltem_ventilation`` declares ``__all__``."""
    missing_all: list[str] = []
    for path in sorted(INTEGRATION_ROOT.glob("*.py")):
        if path.name.startswith("_") and path.name != "__init__.py":
            continue
        if _extract_dunder_all(path) is None:
            missing_all.append(path.name)

    assert not missing_all, f"Public top-level modules missing __all__: {missing_all}"
