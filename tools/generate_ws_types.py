#!/usr/bin/env python3
"""Generate TypeScript WebSocket payload types from ``frontend/schemas.py``.

Pure Python standard-library AST generator (no Home Assistant runtime import
required) so it runs identically in local dev, pytest, and CI's ``Frontend JS``
job without installing Python test dependencies.
"""

from __future__ import annotations

import ast
import json
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import Final

if __package__ in {None, ""}:
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from tools._codegen import display_path, run_codegen_cli

__all__ = (
    "OUTPUT_PATH",
    "REPO_ROOT",
    "SCHEMAS_PATH",
    "generate_ts_source",
    "main",
)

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
    {"Annotated", "Dict", "List", "Literal", "Mapping", "Optional", "Sequence", "Tuple", "Union"}
)
_COLLECTIONS_ABC_SUBSCRIPTS: Final[frozenset[str]] = frozenset({"Mapping", "Sequence"})
_MIN_ANNOTATED_ARGS: Final = 2

_INVALID_RECORD_KEY_ARMS: Final[frozenset[str]] = frozenset(
    {"boolean", "null", "unknown", "true", "false"}
)
_INVALID_RECORD_KEY_PREFIXES: Final[tuple[str, ...]] = (
    "Array<",
    "ReadonlyArray<",
    "Record<",
    "Readonly<",
    "readonly ",
)


@dataclass(frozen=True, slots=True)
class _ConvertContext:
    """Immutable traversal context threaded through annotation AST conversion."""

    declared_types: frozenset[str]
    typeddict_names: frozenset[str] = frozenset()
    allow_forward_ref: bool = True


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


def _typing_wrapper_name(node: ast.expr) -> str | None:
    """Return ``Annotated`` or field qualifier name if ``node`` refers to one."""

    resolved = _resolve_qualified_name(node)
    if resolved is not None and (resolved[0] is None or resolved[0] in _TYPING_MODULES):
        if resolved[1] == "Annotated" or resolved[1] in _FIELD_QUALIFIERS:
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


def _unwrap_annotated_slice(node: ast.Subscript) -> ast.expr:
    """Validate and return the underlying type expression from ``Annotated[T, ...]``."""

    if not isinstance(node.slice, ast.Tuple) or len(node.slice.elts) < _MIN_ANNOTATED_ARGS:
        raise ValueError(f"Malformed Annotated annotation: {ast.dump(node)}")
    return node.slice.elts[0]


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


def _is_ellipsis(node: ast.expr) -> bool:
    """Return ``True`` when ``node`` is the ``...`` literal."""

    return isinstance(node, ast.Constant) and node.value is Ellipsis


def _is_valid_record_key_arm(arm: str, typeddict_names: frozenset[str]) -> bool:
    """Return ``True`` when a converted TS union arm is assignable to TS ``PropertyKey``."""

    return (
        arm not in _INVALID_RECORD_KEY_ARMS
        and arm not in typeddict_names
        and not arm.endswith("[]")
        and not arm.startswith(_INVALID_RECORD_KEY_PREFIXES)
    )


def _convert_literal_arg(node: ast.expr) -> list[str]:
    """Convert a single ``Literal[...]`` argument AST node into one or more TS literal arms."""

    if isinstance(node, ast.Constant):
        if node.value is None:
            return ["null"]
        if isinstance(node.value, (bool, int, str)):
            return [json.dumps(node.value)]
    if (
        isinstance(node, ast.UnaryOp)
        and isinstance(node.op, (ast.USub, ast.UAdd))
        and isinstance(node.operand, ast.Constant)
        and type(node.operand.value) is int
    ):
        value = -node.operand.value if isinstance(node.op, ast.USub) else node.operand.value
        return [json.dumps(value)]
    if isinstance(node, ast.Subscript) and _subscript_base_name(node.value) == "Literal":
        return _convert_literal_slice(node.slice)
    raise ValueError(f"Unsupported Literal argument AST: {ast.dump(node)}")


def _convert_literal_slice(sl: ast.expr) -> list[str]:
    """Convert the slice of a ``Literal[...]`` subscript into deduplicated TS literal arms."""

    elts = sl.elts if isinstance(sl, ast.Tuple) else [sl]
    if not elts:
        raise ValueError("Literal[...] requires at least one argument")
    arms: list[str] = []
    for elt in elts:
        arms.extend(_convert_literal_arg(elt))
    return list(dict.fromkeys(arms))


def _convert_union_slice(sl: ast.expr, ctx: _ConvertContext) -> list[str]:
    """Convert the slice of a ``Union[...]`` subscript into deduplicated TS union arms."""

    elts = sl.elts if isinstance(sl, ast.Tuple) else [sl]
    if not elts:
        raise ValueError("Union[...] requires at least one type argument")
    arms: list[str] = []
    for elt in elts:
        arms.extend(_collect_type_arms(elt, ctx))
    return list(dict.fromkeys(arms))


def _convert_tuple_slice(sl: ast.expr, ctx: _ConvertContext) -> str:
    """Convert the slice of a ``tuple[...]`` subscript into a readonly TS array or tuple."""

    elts = sl.elts if isinstance(sl, ast.Tuple) else [sl]
    if len(elts) == 2 and _is_ellipsis(elts[1]) and not _is_ellipsis(elts[0]):
        return _format_array_type(_convert_inner(elts[0], ctx), readonly=True)
    if any(_is_ellipsis(elt) for elt in elts):
        raise ValueError(f"Unsupported variadic tuple annotation: {ast.dump(sl)}")
    inner = ", ".join(_convert_inner(elt, ctx) for elt in elts)
    return f"readonly [{inner}]"


def _convert_record_slice(sl: ast.expr, *, readonly: bool, ctx: _ConvertContext) -> str:
    """Convert ``dict[K, V]`` / ``Mapping[K, V]`` into TS ``Record`` / ``Readonly<Record>``."""

    if not isinstance(sl, ast.Tuple) or len(sl.elts) != 2:
        raise ValueError(f"Mapping annotation expects exactly two type arguments: {ast.dump(sl)}")
    key_arms = _collect_type_arms(sl.elts[0], ctx)
    bad_keys = [arm for arm in key_arms if not _is_valid_record_key_arm(arm, ctx.typeddict_names)]
    if bad_keys:
        raise ValueError(f"Unsupported TypeScript Record key type(s): {', '.join(bad_keys)}")
    val_ts = _convert_inner(sl.elts[1], ctx)
    record = f"Record<{' | '.join(key_arms)}, {val_ts}>"
    return f"Readonly<{record}>" if readonly else record


def _convert_subscript_arms(
    node: ast.Subscript, base: str, ctx: _ConvertContext
) -> list[str] | None:
    """Convert a supported generic subscript annotation into TS union arms, or return ``None``."""

    sl = node.slice
    if base in _FIELD_QUALIFIERS:
        raise ValueError(
            f"Field qualifier {base!r} is only valid at the top level of a TypedDict field"
        )
    if base == "Annotated":
        return _collect_type_arms(_unwrap_annotated_slice(node), ctx)
    if base == "Literal":
        return _convert_literal_slice(sl)
    if base == "Optional":
        if isinstance(sl, ast.Tuple):
            raise ValueError(f"Optional[...] expects a single type argument: {ast.dump(sl)}")
        return list(dict.fromkeys([*_collect_type_arms(sl, ctx), "null"]))
    if base == "Union":
        return _convert_union_slice(sl, ctx)
    if base in ("list", "List", "Sequence"):
        if isinstance(sl, ast.Tuple):
            raise ValueError(f"Sequence annotation expects a single type argument: {ast.dump(sl)}")
        return [_format_array_type(_convert_inner(sl, ctx), readonly=base == "Sequence")]
    if base in ("dict", "Dict", "Mapping"):
        return [_convert_record_slice(sl, readonly=base == "Mapping", ctx=ctx)]
    if base in ("tuple", "Tuple"):
        return [_convert_tuple_slice(sl, ctx)]
    return None


def _collect_type_arms(node: ast.expr, ctx: _ConvertContext) -> list[str]:
    """Convert a Python type annotation AST node into ordered, deduplicated TS union arms."""

    if isinstance(node, ast.Name):
        if (scalar := _SCALAR_TS_TYPES.get(node.id)) is not None:
            return [scalar]
        if node.id in ctx.declared_types:
            return [node.id]
        raise ValueError(
            f"Unknown or non-local schema type {node.id!r}; declare it in frontend/schemas.py"
        )

    if isinstance(node, ast.Attribute):
        resolved = _resolve_qualified_name(node)
        if resolved is not None and resolved[0] in _TYPING_MODULES and resolved[1] == "Any":
            return ["unknown"]

    if isinstance(node, ast.Constant):
        if node.value is None:
            return ["null"]
        if isinstance(node.value, str) and ctx.allow_forward_ref:
            nested_ctx = _ConvertContext(
                declared_types=ctx.declared_types,
                typeddict_names=ctx.typeddict_names,
                allow_forward_ref=False,
            )
            return _collect_type_arms(_parse_forward_ref(node.value), nested_ctx)

    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitOr):
        left = _collect_type_arms(node.left, ctx)
        right = _collect_type_arms(node.right, ctx)
        return list(dict.fromkeys([*left, *right]))

    if isinstance(node, ast.Subscript):
        base = _subscript_base_name(node.value)
        if base is not None:
            converted = _convert_subscript_arms(node, base, ctx)
            if converted is not None:
                return converted

    raise ValueError(f"Unsupported schema annotation AST: {ast.dump(node)}")


def _convert_inner(node: ast.expr, ctx: _ConvertContext) -> str:
    """Convert a nested annotation AST node into a deduplicated TypeScript type string."""

    return " | ".join(_collect_type_arms(node, ctx))


def _convert_annotation(
    node: ast.expr,
    declared_types: frozenset[str],
    *,
    typeddict_names: frozenset[str] = frozenset(),
) -> str:
    """Convert a Python type annotation AST node into a TypeScript type string."""

    ctx = _ConvertContext(declared_types=declared_types, typeddict_names=typeddict_names)
    return _convert_inner(node, ctx)


def _unwrap_field_qualifiers(node: ast.expr, *, total: bool) -> tuple[ast.expr, bool, bool]:
    """Strip outer ``Annotated``/``NotRequired``/``Required``/``ReadOnly`` TypedDict wrappers."""

    explicit_optional: bool | None = None
    readonly = False
    current = node
    while True:
        if isinstance(current, ast.Constant) and isinstance(current.value, str):
            current = _parse_forward_ref(current.value)
            continue
        if not isinstance(current, ast.Subscript):
            break
        wrapper = _typing_wrapper_name(current.value)
        if wrapper is None:
            break
        if wrapper == "Annotated":
            current = _unwrap_annotated_slice(current)
            continue
        if isinstance(current.slice, ast.Tuple):
            raise ValueError(f"Malformed {wrapper} annotation: {ast.dump(current)}")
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
        ts_type = _convert_annotation(inner, declared_types, typeddict_names=typeddict_names)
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
            ts_type = _convert_annotation(
                stmt.value, declared_types, typeddict_names=typeddict_names
            )
            blocks.append(f"export type {stmt.name.id} = {ts_type};")
        elif isinstance(stmt, ast.ClassDef) and stmt in typeddict_nodes:
            blocks.append(_render_typeddict(stmt, declared_types, typeddict_names))

    return "\n\n".join(blocks) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    """Regenerate ``frontend/src/generated/ws_types.ts`` or verify sync with ``--check``."""

    return run_codegen_cli(
        argv=argv,
        description="Generate TypeScript WebSocket payload types from frontend/schemas.py.",
        check_help="Check whether frontend/src/generated/ws_types.ts is in sync without writing.",
        output_path=OUTPUT_PATH,
        repo_root=REPO_ROOT,
        source_label=display_path(SCHEMAS_PATH, REPO_ROOT),
        sync_command="make ws-types",
        render=lambda: generate_ts_source(SCHEMAS_PATH),
        artifact_label="types",
    )


if __name__ == "__main__":
    raise SystemExit(main())
