"""Transitive AST import-boundary guards for HA-free core and stdlib-only leaf modules."""

from __future__ import annotations

import ast
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from tests._paths import REPO_ROOT

INTEGRATION_ROOT: Final = REPO_ROOT / "custom_components" / "meltem_ventilation"
INTEGRATION_PACKAGE: Final = "custom_components.meltem_ventilation"

# Core domain, codec, protocol, client, pairing, and scheduling modules that must
# remain usable without Home Assistant at runtime.
HA_FREE_CORE: Final[frozenset[str]] = frozenset(
    (
        "coercion.py const.py device/__init__.py device/components.py device/device.py "
        "device/transport.py device_settings.py environment.py frontend/const.py "
        "frontend/schemas.py gateway_connection.py gateway_pairing.py i18n.py identifiers.py "
        "modbus_client.py modbus_device_config.py modbus_helpers.py mode_codec.py models.py "
        "polling.py reference_facts.py schedule.py ventilation_concept.py"
    ).split()
)

# Pure leaf modules whose entire transitive runtime closure must depend solely on
# Python stdlib (no third-party packages, async runtimes, wall clocks, or I/O).
STDLIB_ONLY_LEAVES: Final[frozenset[str]] = frozenset(
    (
        "coercion.py const.py environment.py frontend/const.py frontend/schemas.py "
        "identifiers.py models.py reference_facts.py ventilation_concept.py"
    ).split()
)

_FORBIDDEN_LEAF_ROOTS: Final[frozenset[str]] = frozenset(
    (
        "aiohttp asyncio concurrent http multiprocessing os pathlib random "
        "selectors shutil socket ssl subprocess tempfile threading time urllib"
    ).split()
)
_FORBIDDEN_CLOCK_CALLS: Final[frozenset[tuple[str, str]]] = frozenset(
    (pair.split(".")[0], pair.split(".")[1])
    for pair in (
        "date.today datetime.now datetime.today datetime.utcnow "
        "time.monotonic time.monotonic_ns time.perf_counter time.sleep time.time time.time_ns"
    ).split()
)
_FORBIDDEN_BUILTINS: Final[frozenset[str]] = frozenset({"__import__", "open", "print"})


@dataclass(frozen=True, slots=True)
class _ModuleInfo:
    rel_path: str
    module_name: str
    runtime_imports: frozenset[str]
    wall_clock_calls: frozenset[str]
    builtin_calls: frozenset[str]
    dynamic_imports: frozenset[str]


def _module_name_for(rel_path: str) -> str:
    parts = list(Path(rel_path).with_suffix("").parts)
    if parts[-1] == "__init__":
        parts = parts[:-1]
    return ".".join([INTEGRATION_PACKAGE, *parts]) if parts else INTEGRATION_PACKAGE


def _resolve_import_from(current_module: str, *, is_pkg: bool, node: ast.ImportFrom) -> list[str]:
    if node.level == 0:
        if not node.module:
            return []
        targets = [node.module]
        if node.module == INTEGRATION_PACKAGE or node.module.startswith(f"{INTEGRATION_PACKAGE}."):
            targets.extend(f"{node.module}.{a.name}" for a in node.names if a.name != "*")
        return targets

    base = current_module.split(".") if is_pkg else current_module.split(".")[:-1]
    if node.level > 1:
        base = base[: -(node.level - 1)]
    prefix = ".".join(base)
    if node.module:
        full = f"{prefix}.{node.module}" if prefix else node.module
        return [full, *(f"{full}.{a.name}" for a in node.names if a.name != "*")]
    return [f"{prefix}.{a.name}" if prefix else a.name for a in node.names if a.name != "*"]


def _inspect_call(
    node: ast.Call,
    aliases: Mapping[str, tuple[str, str | None]],
    wall_clocks: set[str],
    builtins: set[str],
    dynamic: set[str],
) -> None:
    func = node.func
    if isinstance(func, ast.Name):
        if func.id in _FORBIDDEN_BUILTINS:
            builtins.add(func.id)
            if func.id == "__import__":
                dynamic.add("__import__")
        if (aliased := aliases.get(func.id)) is not None and aliased[1] is not None:
            if (aliased[0], aliased[1]) in _FORBIDDEN_CLOCK_CALLS:
                wall_clocks.add(f"{aliased[0]}.{aliased[1]}")
    elif isinstance(func, ast.Attribute) and isinstance(func.value, ast.Name):
        aliased = aliases.get(func.value.id)
        owner = (aliased[1] or aliased[0]) if aliased is not None else func.value.id
        if (owner, func.attr) in _FORBIDDEN_CLOCK_CALLS:
            wall_clocks.add(f"{owner}.{func.attr}")


def _analyze_source(source: str, *, rel_path: str, module_name: str) -> _ModuleInfo:
    is_pkg = Path(rel_path).name == "__init__.py"
    imports: set[str] = set()
    aliases: dict[str, tuple[str, str | None]] = {}
    wall_clocks: set[str] = set()
    builtins: set[str] = set()
    dynamic: set[str] = set()

    def _visit(node: ast.AST) -> None:
        if isinstance(node, ast.If) and (
            (isinstance(node.test, ast.Name) and node.test.id == "TYPE_CHECKING")
            or (isinstance(node.test, ast.Attribute) and node.test.attr == "TYPE_CHECKING")
        ):
            for stmt in node.orelse:
                _visit(stmt)
            return

        if isinstance(node, ast.Import):
            for alias in node.names:
                imports.add(alias.name)
                aliases[alias.asname or alias.name.split(".")[0]] = (alias.name, None)
                if alias.name == "importlib" or alias.name.startswith("importlib."):
                    dynamic.add(alias.name)
        elif isinstance(node, ast.ImportFrom):
            for target in _resolve_import_from(module_name, is_pkg=is_pkg, node=node):
                imports.add(target)
                if target == "importlib" or target.startswith("importlib."):
                    dynamic.add(target)
            if node.level == 0 and node.module:
                for alias in node.names:
                    aliases[alias.asname or alias.name] = (node.module, alias.name)
        elif isinstance(node, ast.Call):
            _inspect_call(node, aliases, wall_clocks, builtins, dynamic)

        for child in ast.iter_child_nodes(node):
            _visit(child)

    _visit(ast.parse(source, filename=rel_path))
    return _ModuleInfo(
        rel_path=rel_path,
        module_name=module_name,
        runtime_imports=frozenset(imports),
        wall_clock_calls=frozenset(wall_clocks),
        builtin_calls=frozenset(builtins),
        dynamic_imports=frozenset(dynamic),
    )


def _load_analyses() -> dict[str, _ModuleInfo]:
    return {
        (rel := path.relative_to(INTEGRATION_ROOT).as_posix()): _analyze_source(
            path.read_text(encoding="utf-8"), rel_path=rel, module_name=_module_name_for(rel)
        )
        for path in sorted(INTEGRATION_ROOT.rglob("*.py"))
        if "__pycache__" not in path.parts
    }


def _runtime_closure(
    start_rel: str, analyses: Mapping[str, _ModuleInfo]
) -> tuple[set[str], set[str]]:
    by_mod = {info.module_name: rel for rel, info in analyses.items()}
    visited, all_imports, stack = set[str](), set[str](), [start_rel]
    while stack:
        current = stack.pop()
        if current in visited:
            continue
        visited.add(current)
        for imp in analyses[current].runtime_imports:
            all_imports.add(imp)
            if (target := by_mod.get(imp)) is not None:
                stack.append(target)
    return all_imports, visited


def _is_ha_import(target: str) -> bool:
    return target == "homeassistant" or target.startswith("homeassistant.")


def test_ha_free_core_modules_have_no_transitive_homeassistant_or_dynamic_imports() -> None:
    """Every ``HA_FREE_CORE`` module must exist and stay free of HA/dynamic runtime imports."""

    analyses = _load_analyses()
    assert STDLIB_ONLY_LEAVES <= HA_FREE_CORE
    missing = sorted(HA_FREE_CORE - frozenset(analyses))
    assert not missing, f"Remove renamed/deleted modules from HA_FREE_CORE: {missing}"

    violations = [
        f"{rel}: ha_imports={ha}, dynamic={dyn}"
        for rel in sorted(HA_FREE_CORE)
        for all_imports, visited in (_runtime_closure(rel, analyses),)
        if (ha := sorted(imp for imp in all_imports if _is_ha_import(imp)))
        or (dyn := sorted(ref for dep in visited for ref in analyses[dep].dynamic_imports))
    ]
    assert not violations, "HA-free core boundary violated:\n" + "\n".join(violations)


def test_stdlib_only_leaves_forbid_third_party_clock_async_and_io_primitives() -> None:
    """``STDLIB_ONLY_LEAVES`` closures must rely only on pure stdlib and internal modules."""

    analyses = _load_analyses()
    allowed_roots = sys.stdlib_module_names | {"__future__", "custom_components"}
    violations: list[str] = []
    for rel in sorted(STDLIB_ONLY_LEAVES):
        all_imports, visited = _runtime_closure(rel, analyses)
        roots = {imp.split(".")[0] for imp in all_imports}
        non_stdlib = sorted(roots - allowed_roots)
        forbidden = sorted(roots & _FORBIDDEN_LEAF_ROOTS)
        clocks = sorted(call for dep in visited for call in analyses[dep].wall_clock_calls)
        builtins = sorted(call for dep in visited for call in analyses[dep].builtin_calls)
        if non_stdlib or forbidden or clocks or builtins:
            violations.append(
                f"{rel}: non_stdlib={non_stdlib}, forbidden={forbidden}, "
                f"wall_clock={clocks}, builtins={builtins}"
            )
    assert not violations, "Stdlib-only leaf boundary violated:\n" + "\n".join(violations)


def test_ast_scanner_catches_transitive_ha_aliased_clocks_and_dynamic_imports() -> None:
    """Ensure the AST scanner detects facades, aliased clocks, and dynamic imports."""

    synthetic = {
        "facade.py": _analyze_source(
            "from . import helper\n",
            rel_path="facade.py",
            module_name=f"{INTEGRATION_PACKAGE}.facade",
        ),
        "helper.py": _analyze_source(
            "from homeassistant.core import HomeAssistant\n",
            rel_path="helper.py",
            module_name=f"{INTEGRATION_PACKAGE}.helper",
        ),
        "aliased.py": _analyze_source(
            "from datetime import datetime as dt\n"
            "import importlib\n"
            "from typing import TYPE_CHECKING\n"
            "if TYPE_CHECKING:\n"
            "    from homeassistant.core import HomeAssistant\n"
            "def f() -> object:\n"
            "    return dt.now()\n",
            rel_path="aliased.py",
            module_name=f"{INTEGRATION_PACKAGE}.aliased",
        ),
    }

    facade_imports, visited = _runtime_closure("facade.py", synthetic)
    assert "helper.py" in visited
    assert any(_is_ha_import(imp) for imp in facade_imports)
    aliased = synthetic["aliased.py"]
    assert not any(_is_ha_import(imp) for imp in aliased.runtime_imports)
    assert "datetime.now" in aliased.wall_clock_calls
    assert "importlib" in aliased.dynamic_imports
