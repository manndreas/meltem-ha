#!/usr/bin/env python3
"""Generate TypeScript WebSocket payload types from ``frontend/schemas.py``.

Pure Python standard-library AST generator (no Home Assistant runtime import
required) so it runs identically in local dev, pytest, and CI's ``Frontend JS``
job without installing Python test dependencies.
"""

from __future__ import annotations

import argparse
import ast
import contextlib
import json
import os
import stat
import sys
import tempfile
from collections.abc import Mapping, Sequence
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
_FIELD_QUALIFIERS: Final[frozenset[str]] = frozenset({"NotRequired", "Required", "ReadOnly"})
_TYPING_MODULES: Final[frozenset[str]] = frozenset({"typing", "typing_extensions"})
_TYPING_SUBSCRIPTS: Final[frozenset[str]] = frozenset(
    {"Literal", "Optional", "Union", "Mapping", "Sequence"}
)
_COLLECTIONS_ABC_SUBSCRIPTS: Final[frozenset[str]] = frozenset({"Mapping", "Sequence"})


def _display_path(path: Path) -> Path:
    """Return ``path`` relative to ``REPO_ROOT`` when inside the repository."""

    try:
        return path.relative_to(REPO_ROOT)
    except ValueError:
        return path


def _resolve_qualified_name(node: ast.expr) -> tuple[str | None, str] | None:
    """Return ``(module_prefix, symbol)`` for bare names and known typing attributes."""

    if isinstance(node, ast.Name):
        return (None, node.id)
    if isinstance(node, ast.Attribute):
        if isinstance(node.value, ast.Name) and node.value.id in _TYPING_MODULES:
            return (node.value.id, node.attr)
        if (
            isinstance(node.value, ast.Attribute)
            and node.value.attr == "abc"
            and isinstance(node.value.value, ast.Name)
            and node.value.value.id == "collections"
        ):
            return ("collections.abc", node.attr)
    return None


def _is_typeddict_base(node: ast.expr) -> bool:
    """Return ``True`` when ``node`` refers to ``TypedDict``."""

    resolved = _resolve_qualified_name(node)
    return (
        resolved is not None
        and resolved[1] == "TypedDict"
        and (resolved[0] is None or resolved[0] in _TYPING_MODULES)
    )


def _field_qualifier_name(node: ast.expr) -> str | None:
    """Return the field qualifier name if ``node`` is ``NotRequired``/``Required``/``ReadOnly``."""

    resolved = _resolve_qualified_name(node)
    if (
        resolved is not None
        and (resolved[0] is None or resolved[0] in _TYPING_MODULES)
        and resolved[1] in _FIELD_QUALIFIERS
    ):
        return resolved[1]
    return None


def _subscript_base_name(node: ast.expr) -> str | None:
    """Return the normalized generic base name for a supported subscript expression."""

    resolved = _resolve_qualified_name(node)
    if resolved is None:
        return None
    module, name = resolved
    if module is None:
        return name
    if module in _TYPING_MODULES and (name in _TYPING_SUBSCRIPTS or name in _FIELD_QUALIFIERS):
        return name
    if module == "collections.abc" and name in _COLLECTIONS_ABC_SUBSCRIPTS:
        return name
    return None


def _parse_forward_ref(expr: str) -> ast.expr:
    """Parse a PEP 484 stringized type annotation into an AST expression."""

    try:
        parsed = ast.parse(expr, mode="eval").body
    except SyntaxError as err:
        raise ValueError(f"Invalid forward-reference annotation {expr!r}: {err.msg}") from err
    if isinstance(parsed, ast.Constant) and isinstance(parsed.value, str):
        raise ValueError(f"Unsupported string literal outside Literal[...]: {expr!r}")
    return parsed


def _format_array_type(inner: str, *, readonly: bool = False) -> str:
    """Format a TS array type, using generic form when ``inner`` needs grouping."""

    needs_group = "|" in inner or " " in inner or inner.startswith("-")
    if readonly:
        return f"ReadonlyArray<{inner}>" if needs_group else f"readonly {inner}[]"
    return f"Array<{inner}>" if needs_group else f"{inner}[]"


def _convert_literal_arg(node: ast.expr) -> str:
    """Convert a single ``Literal[...]`` argument AST node into TypeScript."""

    if isinstance(node, ast.Constant):
        if node.value is None:
            return "null"
        if isinstance(node.value, (bool, int, str)):
            return json.dumps(node.value)
    if (
        isinstance(node, ast.UnaryOp)
        and isinstance(node.op, (ast.USub, ast.UAdd))
        and isinstance(node.operand, ast.Constant)
        and type(node.operand.value) is int
    ):
        value = -node.operand.value if isinstance(node.op, ast.USub) else node.operand.value
        return json.dumps(value)
    if isinstance(node, ast.Subscript) and _subscript_base_name(node.value) == "Literal":
        return _convert_literal_slice(node.slice)
    raise ValueError(f"Unsupported Literal argument AST: {ast.dump(node)}")


def _convert_literal_slice(sl: ast.expr) -> str:
    """Convert the slice of a ``Literal[...]`` subscript into a TS union."""

    elts = sl.elts if isinstance(sl, ast.Tuple) else [sl]
    if not elts:
        raise ValueError("Literal[...] requires at least one argument")
    return " | ".join(_convert_literal_arg(e) for e in elts)


def _convert_union_slice(sl: ast.expr, declared_types: frozenset[str]) -> str:
    """Convert the slice of a ``Union[...]`` subscript into a TS union."""

    elts = sl.elts if isinstance(sl, ast.Tuple) else [sl]
    if not elts:
        raise ValueError("Union[...] requires at least one type argument")
    return " | ".join(_convert_annotation(e, declared_types) for e in elts)


def _convert_tuple_slice(sl: ast.expr, declared_types: frozenset[str]) -> str:
    """Convert the slice of a ``tuple[...]`` subscript into a readonly TS array or tuple."""

    if (
        isinstance(sl, ast.Tuple)
        and len(sl.elts) == 2
        and isinstance(sl.elts[1], ast.Constant)
        and sl.elts[1].value is Ellipsis
    ):
        return _format_array_type(_convert_annotation(sl.elts[0], declared_types), readonly=True)
    elts = sl.elts if isinstance(sl, ast.Tuple) else [sl]
    inner = ", ".join(_convert_annotation(e, declared_types) for e in elts)
    return f"readonly [{inner}]"


def _convert_subscript(base: str, sl: ast.expr, declared_types: frozenset[str]) -> str | None:
    """Convert a supported generic subscript annotation into TypeScript, or return ``None``."""

    if base in _FIELD_QUALIFIERS:
        raise ValueError(
            f"Field qualifier {base!r} is only valid at the top level of a TypedDict field"
        )
    if base == "Literal":
        return _convert_literal_slice(sl)
    if base == "Optional":
        if isinstance(sl, ast.Tuple):
            raise ValueError(f"Optional[...] expects a single type argument: {ast.dump(sl)}")
        return f"{_convert_annotation(sl, declared_types)} | null"
    if base == "Union":
        return _convert_union_slice(sl, declared_types)
    if base in ("list", "Sequence"):
        return _format_array_type(
            _convert_annotation(sl, declared_types), readonly=base == "Sequence"
        )
    if base in ("dict", "Mapping") and isinstance(sl, ast.Tuple) and len(sl.elts) == 2:
        k = _convert_annotation(sl.elts[0], declared_types)
        v = _convert_annotation(sl.elts[1], declared_types)
        record = f"Record<{k}, {v}>"
        return f"Readonly<{record}>" if base == "Mapping" else record
    if base == "tuple":
        return _convert_tuple_slice(sl, declared_types)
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

    if isinstance(node, ast.Attribute):
        resolved = _resolve_qualified_name(node)
        if resolved is not None and resolved[0] in _TYPING_MODULES and resolved[1] == "Any":
            return "unknown"

    if isinstance(node, ast.Constant):
        if node.value is None:
            return "null"
        if isinstance(node.value, str):
            return _convert_annotation(_parse_forward_ref(node.value), declared_types)

    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitOr):
        left = _convert_annotation(node.left, declared_types)
        right = _convert_annotation(node.right, declared_types)
        return f"{left} | {right}"

    if isinstance(node, ast.Subscript):
        base = _subscript_base_name(node.value)
        if base is not None:
            converted = _convert_subscript(base, node.slice, declared_types)
            if converted is not None:
                return converted

    raise ValueError(f"Unsupported schema annotation AST: {ast.dump(node)}")


def _unwrap_field_qualifiers(node: ast.expr, *, total: bool) -> tuple[ast.expr, bool, bool]:
    """Strip outer ``NotRequired``/``Required``/``ReadOnly`` wrappers on a TypedDict field."""

    explicit_optional: bool | None = None
    readonly = False
    current = node
    while True:
        if isinstance(current, ast.Constant) and isinstance(current.value, str):
            current = _parse_forward_ref(current.value)
            continue
        if not isinstance(current, ast.Subscript):
            break
        wrapper = _field_qualifier_name(current.value)
        if wrapper is None:
            break
        if wrapper == "ReadOnly":
            readonly = True
        else:
            wants_optional = wrapper == "NotRequired"
            if explicit_optional is not None and explicit_optional != wants_optional:
                raise ValueError(
                    "Conflicting Required/NotRequired qualifiers on field annotation: "
                    f"{ast.dump(node)}"
                )
            explicit_optional = wants_optional
        current = current.slice
    optional = (not total) if explicit_optional is None else explicit_optional
    return current, optional, readonly


def _typeddict_total(stmt: ast.ClassDef) -> bool:
    """Return the ``total`` flag of a ``TypedDict`` class definition (default ``True``)."""

    total = True
    for kw in stmt.keywords:
        if kw.arg != "total":
            raise ValueError(f"Unsupported TypedDict keyword argument {kw.arg!r} on {stmt.name}")
        if isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, bool):
            total = kw.value.value
            continue
        raise ValueError(
            f"Unsupported TypedDict total= argument on {stmt.name}: {ast.dump(kw.value)}"
        )
    return total


def _typeddict_parent_bases(stmt: ast.ClassDef, typeddict_names: frozenset[str]) -> list[str]:
    """Return local ``TypedDict`` parent names for ``stmt`` and reject unknown bases."""

    parent_bases: list[str] = []
    for base in stmt.bases:
        if _is_typeddict_base(base):
            continue
        if isinstance(base, ast.Name) and base.id in typeddict_names:
            if base.id == stmt.name:
                raise ValueError(f"TypedDict {stmt.name!r} cannot inherit from itself")
            if base.id not in parent_bases:
                parent_bases.append(base.id)
            continue
        raise ValueError(f"Unsupported TypedDict base on {stmt.name}: {ast.dump(base)}")
    return parent_bases


def _is_typeddict_class(stmt: ast.ClassDef, typeddict_names: set[str]) -> bool:
    """Return ``True`` when ``stmt`` inherits directly from ``TypedDict`` or a known subclass."""

    return any(
        _is_typeddict_base(base) or (isinstance(base, ast.Name) and base.id in typeddict_names)
        for base in stmt.bases
    )


def _collect_declared_types(
    tree: ast.Module,
) -> tuple[frozenset[str], frozenset[str], frozenset[ast.ClassDef]]:
    """Collect locally declared ``type`` aliases and ``TypedDict`` class definitions."""

    alias_names: set[str] = set()
    typeddict_names: set[str] = set()
    typeddict_nodes: set[ast.ClassDef] = set()
    classes: list[ast.ClassDef] = []

    for stmt in tree.body:
        if isinstance(stmt, ast.TypeAlias) and isinstance(stmt.name, ast.Name):
            if stmt.type_params:
                raise ValueError(f"Generic type aliases are not supported: {stmt.name.id}")
            if stmt.name.id in alias_names:
                raise ValueError(f"Duplicate schema type declaration: {stmt.name.id!r}")
            alias_names.add(stmt.name.id)
        elif isinstance(stmt, ast.ClassDef):
            classes.append(stmt)

    changed = True
    while changed:
        changed = False
        for stmt in classes:
            if stmt in typeddict_nodes or not _is_typeddict_class(stmt, typeddict_names):
                continue
            if stmt.type_params:
                raise ValueError(f"Generic TypedDict classes are not supported: {stmt.name}")
            if stmt.name in alias_names or stmt.name in typeddict_names:
                raise ValueError(f"Duplicate schema type declaration: {stmt.name!r}")
            typeddict_names.add(stmt.name)
            typeddict_nodes.add(stmt)
            changed = True

    return (
        frozenset(alias_names | typeddict_names),
        frozenset(typeddict_names),
        frozenset(typeddict_nodes),
    )


def _is_ignored_class_item(item: ast.stmt) -> bool:
    """Return ``True`` for docstrings, ``...``, and ``pass`` inside a ``TypedDict`` body."""

    if isinstance(item, ast.Pass):
        return True
    return (
        isinstance(item, ast.Expr)
        and isinstance(item.value, ast.Constant)
        and (isinstance(item.value.value, str) or item.value.value is Ellipsis)
    )


def _render_typeddict(
    stmt: ast.ClassDef,
    declared_types: frozenset[str],
    typeddict_names: frozenset[str],
) -> str:
    """Render one ``TypedDict`` class AST node as a TypeScript ``interface``."""

    parent_bases = _typeddict_parent_bases(stmt, typeddict_names)
    extends_clause = f" extends {', '.join(parent_bases)}" if parent_bases else ""
    total = _typeddict_total(stmt)
    lines = [f"export interface {stmt.name}{extends_clause} {{"]
    seen_fields: set[str] = set()
    for item in stmt.body:
        if _is_ignored_class_item(item):
            continue
        if not isinstance(item, ast.AnnAssign) or not isinstance(item.target, ast.Name):
            raise ValueError(f"Unsupported statement in TypedDict {stmt.name}: {ast.dump(item)}")
        if item.value is not None:
            raise ValueError(
                f"TypedDict field {stmt.name}.{item.target.id} must not have a default value"
            )
        field_name = item.target.id
        if field_name in seen_fields:
            raise ValueError(f"Duplicate field {field_name!r} in TypedDict {stmt.name}")
        seen_fields.add(field_name)
        inner, optional, readonly = _unwrap_field_qualifiers(item.annotation, total=total)
        prefix = "readonly " if readonly else ""
        opt_mark = "?" if optional else ""
        ts_type = _convert_annotation(inner, declared_types)
        lines.append(f"  {prefix}{field_name}{opt_mark}: {ts_type};")
    lines.append("}")
    return "\n".join(lines)


def generate_ts_source(schemas_path: Path | None = None) -> str:
    """Parse ``schemas.py`` and return deterministic TypeScript declarations."""

    source_path = SCHEMAS_PATH if schemas_path is None else schemas_path
    tree = ast.parse(source_path.read_text(encoding="utf-8"), filename=str(source_path))
    declared_types, typeddict_names, typeddict_nodes = _collect_declared_types(tree)
    blocks: list[str] = [_HEADER.rstrip()]

    for stmt in tree.body:
        if isinstance(stmt, ast.TypeAlias) and isinstance(stmt.name, ast.Name):
            ts_type = _convert_annotation(stmt.value, declared_types)
            blocks.append(f"export type {stmt.name.id} = {ts_type};")
        elif isinstance(stmt, ast.ClassDef) and stmt in typeddict_nodes:
            blocks.append(_render_typeddict(stmt, declared_types, typeddict_names))

    return "\n\n".join(blocks) + "\n"


def _write_text_atomic(path: Path, content: str) -> None:
    """Atomically write UTF-8 text with LF newlines via a sibling temporary file."""

    path.parent.mkdir(parents=True, exist_ok=True)
    existing_mode: int | None = None
    with contextlib.suppress(OSError):
        st = path.stat()
        if stat.S_ISREG(st.st_mode):
            existing_mode = stat.S_IMODE(st.st_mode)

    part_path: Path | None = None
    try:
        fd, tmp_name = tempfile.mkstemp(
            prefix=f".{path.name}.",
            suffix=".tmp",
            dir=path.parent,
        )
        part_path = Path(tmp_name)
        try:
            handle = os.fdopen(fd, "w", encoding="utf-8", newline="\n")
        except BaseException:
            os.close(fd)
            raise
        with handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        if sys.platform != "win32":
            os.chmod(part_path, existing_mode if existing_mode is not None else 0o644)
        part_path.replace(path)
        part_path = None
    finally:
        if part_path is not None:
            with contextlib.suppress(OSError):
                part_path.unlink(missing_ok=True)


def main(argv: Sequence[str] | None = None) -> int:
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

    rel_schema = _display_path(SCHEMAS_PATH).as_posix()
    rel_out = _display_path(OUTPUT_PATH).as_posix()
    try:
        rendered = generate_ts_source(SCHEMAS_PATH)
    except (OSError, SyntaxError, ValueError) as err:
        print(f"ERROR: Failed to generate types from {rel_schema}: {err}", file=sys.stderr)
        return 1

    if args.check:
        current: str | None
        try:
            current = OUTPUT_PATH.read_text(encoding="utf-8")
        except FileNotFoundError:
            current = None
        except UnicodeDecodeError as err:
            print(
                f"ERROR: {rel_out} is not valid UTF-8 ({err}) — run `make ws-types`.",
                file=sys.stderr,
            )
            return 1
        except OSError as err:
            print(f"ERROR: Could not read {rel_out}: {err}", file=sys.stderr)
            return 1
        if current != rendered:
            print(f"ERROR: {rel_out} is out of sync with {rel_schema} — run `make ws-types`.")
            return 1
        print(f"OK: {rel_out} is in sync ({len(rendered.splitlines())} lines).")
        return 0

    try:
        _write_text_atomic(OUTPUT_PATH, rendered)
    except OSError as err:
        print(f"ERROR: Could not write {rel_out}: {err}", file=sys.stderr)
        return 1
    print(f"Generated {rel_out} ({len(rendered.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
