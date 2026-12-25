#!/usr/bin/env python3
"""Generate TypeScript WebSocket payload types from ``frontend/schemas.py``.

Pure Python standard-library AST generator (no Home Assistant runtime import
required) so it runs identically in local dev, pytest, and CI's ``Frontend JS``
job without installing Python test dependencies.
"""

from __future__ import annotations

import argparse
import ast
import json
from collections.abc import Mapping
from pathlib import Path
from types import MappingProxyType
from typing import Final

REPO_ROOT = Path(__file__).resolve().parent.parent
SCHEMAS_PATH = REPO_ROOT / "custom_components" / "meltem_ventilation" / "frontend" / "schemas.py"
OUTPUT_PATH = REPO_ROOT / "frontend" / "src" / "generated" / "ws_types.ts"

_HEADER: Final = """/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/frontend/schemas.py`.
 *
 * Do NOT edit by hand — run `python3 tools/generate_ws_types.py` (or `make ws-types`).
 */
"""

_SCALAR_TS_TYPES: Final[Mapping[str, str]] = MappingProxyType(
    {
        "str": "string",
        "int": "number",
        "float": "number",
        "bool": "boolean",
        "None": "null",
        "Any": "unknown",
    }
)


def _format_array_type(inner: str, *, readonly: bool = False) -> str:
    """Format a TS array type, using generic form when ``inner`` needs grouping."""

    needs_group = "|" in inner or " " in inner
    if readonly:
        return f"ReadonlyArray<{inner}>" if needs_group else f"readonly {inner}[]"
    return f"Array<{inner}>" if needs_group else f"{inner}[]"


def _convert_subscript(base: str, sl: ast.expr, declared_types: frozenset[str]) -> str | None:
    """Convert a supported generic subscript annotation into TypeScript, or return ``None``."""

    if base == "Literal":
        elts = sl.elts if isinstance(sl, ast.Tuple) else [sl]
        return " | ".join(_convert_annotation(e, declared_types) for e in elts)
    if base == "list":
        return _format_array_type(_convert_annotation(sl, declared_types))
    if base in ("dict", "Mapping") and isinstance(sl, ast.Tuple) and len(sl.elts) == 2:
        k = _convert_annotation(sl.elts[0], declared_types)
        v = _convert_annotation(sl.elts[1], declared_types)
        record = f"Record<{k}, {v}>"
        return f"Readonly<{record}>" if base == "Mapping" else record
    if base == "tuple":
        if (
            isinstance(sl, ast.Tuple)
            and len(sl.elts) == 2
            and isinstance(sl.elts[1], ast.Constant)
            and sl.elts[1].value is Ellipsis
        ):
            return _format_array_type(
                _convert_annotation(sl.elts[0], declared_types), readonly=True
            )
        elts = sl.elts if isinstance(sl, ast.Tuple) else [sl]
        inner = ", ".join(_convert_annotation(e, declared_types) for e in elts)
        return f"readonly [{inner}]"
    if base in ("NotRequired", "Required", "ReadOnly"):
        return _convert_annotation(sl, declared_types)
    return None


def _convert_annotation(node: ast.expr, declared_types: frozenset[str]) -> str:
    """Convert a Python type annotation AST node into a TypeScript type string."""

    if isinstance(node, ast.Name):
        if (scalar := _SCALAR_TS_TYPES.get(node.id)) is not None:
            return scalar
        if node.id in declared_types:
            return node.id
        raise ValueError(
            f"Unknown or non-local schema type {node.id!r}; declare it in frontend/schemas.py"
        )

    if isinstance(node, ast.Constant):
        if node.value is None:
            return "null"
        if isinstance(node.value, (str, int, float, bool)):
            return json.dumps(node.value)

    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitOr):
        left = _convert_annotation(node.left, declared_types)
        right = _convert_annotation(node.right, declared_types)
        return f"{left} | {right}"

    if isinstance(node, ast.Subscript) and isinstance(node.value, ast.Name):
        converted = _convert_subscript(node.value.id, node.slice, declared_types)
        if converted is not None:
            return converted

    raise ValueError(f"Unsupported schema annotation AST: {ast.dump(node)}")


def _unwrap_field_qualifiers(node: ast.expr, *, total: bool) -> tuple[ast.expr, bool, bool]:
    """Strip outer ``NotRequired``/``Required``/``ReadOnly`` wrappers on a TypedDict field."""

    optional = not total
    readonly = False
    current = node
    while isinstance(current, ast.Subscript) and isinstance(current.value, ast.Name):
        wrapper = current.value.id
        if wrapper == "NotRequired":
            optional = True
            current = current.slice
        elif wrapper == "Required":
            optional = False
            current = current.slice
        elif wrapper == "ReadOnly":
            readonly = True
            current = current.slice
        else:
            break
    return current, optional, readonly


def _typeddict_total(stmt: ast.ClassDef) -> bool:
    """Return the ``total`` flag of a ``TypedDict`` class definition (default ``True``)."""

    for kw in stmt.keywords:
        if kw.arg == "total":
            if isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, bool):
                return kw.value.value
            raise ValueError(
                f"Unsupported TypedDict total= argument on {stmt.name}: {ast.dump(kw.value)}"
            )
    return True


def _collect_declared_types(tree: ast.Module) -> tuple[frozenset[str], frozenset[str]]:
    """Collect locally declared ``type`` aliases and ``TypedDict`` class names."""

    alias_names: set[str] = set()
    typeddict_names: set[str] = set()
    for stmt in tree.body:
        if isinstance(stmt, ast.TypeAlias) and isinstance(stmt.name, ast.Name):
            alias_names.add(stmt.name.id)
        elif isinstance(stmt, ast.ClassDef):
            bases = [b.id for b in stmt.bases if isinstance(b, ast.Name)]
            if "TypedDict" in bases or any(base in typeddict_names for base in bases):
                typeddict_names.add(stmt.name)
    return frozenset(alias_names | typeddict_names), frozenset(typeddict_names)


def generate_ts_source(schemas_path: Path = SCHEMAS_PATH) -> str:
    """Parse ``schemas.py`` and return deterministic TypeScript declarations."""

    tree = ast.parse(schemas_path.read_text(encoding="utf-8"), filename=str(schemas_path))
    declared_types, typeddict_names = _collect_declared_types(tree)
    blocks: list[str] = [_HEADER.rstrip()]

    for stmt in tree.body:
        if isinstance(stmt, ast.TypeAlias) and isinstance(stmt.name, ast.Name):
            ts_type = _convert_annotation(stmt.value, declared_types)
            blocks.append(f"export type {stmt.name.id} = {ts_type};")
        elif isinstance(stmt, ast.ClassDef) and stmt.name in typeddict_names:
            parent_bases = [
                b.id for b in stmt.bases if isinstance(b, ast.Name) and b.id in typeddict_names
            ]
            extends_clause = f" extends {', '.join(parent_bases)}" if parent_bases else ""
            total = _typeddict_total(stmt)
            lines = [f"export interface {stmt.name}{extends_clause} {{"]
            for item in stmt.body:
                if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name):
                    field_name = item.target.id
                    inner, optional, readonly = _unwrap_field_qualifiers(
                        item.annotation, total=total
                    )
                    prefix = "readonly " if readonly else ""
                    opt_mark = "?" if optional else ""
                    ts_type = _convert_annotation(inner, declared_types)
                    lines.append(f"  {prefix}{field_name}{opt_mark}: {ts_type};")
            lines.append("}")
            blocks.append("\n".join(lines))

    return "\n\n".join(blocks) + "\n"


def main(argv: list[str] | None = None) -> int:
    """Regenerate ``frontend/src/generated/ws_types.ts`` or verify sync with ``--check``."""

    parser = argparse.ArgumentParser(
        description="Generate TypeScript WebSocket payload types from frontend/schemas.py."
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Check whether frontend/src/generated/ws_types.ts is in sync without writing.",
    )
    args = parser.parse_args(argv)
    rendered = generate_ts_source()
    rel_out = OUTPUT_PATH.relative_to(REPO_ROOT)
    if args.check:
        current = OUTPUT_PATH.read_text(encoding="utf-8") if OUTPUT_PATH.exists() else ""
        if current != rendered:
            print(
                f"ERROR: {rel_out} is out of sync with "
                "custom_components/meltem_ventilation/frontend/schemas.py — run `make ws-types`."
            )
            return 1
        print(f"OK: {rel_out} is in sync ({len(rendered.splitlines())} lines).")
        return 0
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(rendered, encoding="utf-8")
    print(f"Generated {rel_out} ({len(rendered.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
