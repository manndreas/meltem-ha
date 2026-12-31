"""Transitive AST import-boundary and purity guards for integration modules."""

from __future__ import annotations

import ast
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import Final

from tests._paths import REPO_ROOT

INTEGRATION_ROOT: Final = REPO_ROOT / "custom_components" / "meltem_ventilation"
INTEGRATION_PACKAGE: Final = "custom_components.meltem_ventilation"

# Pure computation, codec, data-model, schema, and static-catalog modules that never
# import Home Assistant, async runtimes, or wall-clock/network I/O primitives.
PURE_DOMAIN_MODULES: Final[frozenset[str]] = frozenset(
    {
        "coercion.py",
        "const.py",
        "device/components.py",
        "device/device.py",
        "device_settings.py",
        "environment.py",
        "frontend/const.py",
        "frontend/schemas.py",
        "gateway_connection.py",
        "i18n.py",
        "identifiers.py",
        "mode_codec.py",
        "models.py",
        "reference_facts.py",
        "schedule.py",
        "ventilation_concept.py",
    }
)

# Home-Assistant-free transport, probing, client, and scheduling modules that
# legitimately rely on asyncio, monotonic/wall clocks, or serial device paths.
HA_FREE_IO_AND_CLOCK_MODULES: Final[frozenset[str]] = frozenset(
    {
        "device/__init__.py",
        "device/transport.py",
        "gateway_pairing.py",
        "modbus_client.py",
        "modbus_device_config.py",
        "modbus_helpers.py",
        "polling.py",
    }
)

HA_FREE_MODULES: Final[frozenset[str]] = PURE_DOMAIN_MODULES | HA_FREE_IO_AND_CLOCK_MODULES

# Integration modules that directly or transitively depend on Home Assistant at runtime.
# ``frontend/widgets.py`` is a re-export facade with no direct HA import; transitive AST
# resolution keeps it classified here so pure-module guards never misclassify it.
HA_COUPLED_MODULES: Final[frozenset[str]] = frozenset(
    {
        "__init__.py",
        "automation.py",
        "binary_sensor.py",
        "button.py",
        "condition.py",
        "config_flow.py",
        "coordinator/__init__.py",
        "coordinator/_types.py",
        "coordinator/availability.py",
        "coordinator/building_physics.py",
        "coordinator/device_config.py",
        "coordinator/filter_maintenance.py",
        "coordinator/gateway_management.py",
        "coordinator/optional_entities.py",
        "coordinator/polling.py",
        "cumulative_diagnostics.py",
        "debounced_store.py",
        "device_config_store.py",
        "diagnostics.py",
        "entity.py",
        "fan.py",
        "filter_maintenance.py",
        "flow_helpers.py",
        "frontend/__init__.py",
        "frontend/_widget_common.py",
        "frontend/dashboard.py",
        "frontend/panel.py",
        "frontend/subscriptions.py",
        "frontend/widgets.py",
        "frontend/widgets_climate.py",
        "frontend/widgets_config.py",
        "frontend/widgets_maintenance.py",
        "frontend/widgets_overview.py",
        "frontend/ws_api.py",
        "gateway_reads.py",
        "integration_settings.py",
        "issue_report.py",
        "levels.py",
        "migration.py",
        "missing_sensors.py",
        "new_units.py",
        "number.py",
        "options_flow.py",
        "overlay.py",
        "platforms.py",
        "read_health.py",
        "repairs.py",
        "select.py",
        "self_test.py",
        "sensor.py",
        "services.py",
        "subentry_flow.py",
        "switch.py",
        "system_health.py",
        "thermal_energy.py",
        "trigger.py",
        "units.py",
        "write_confirmation.py",
        "write_controller.py",
    }
)

# Pure leaf modules whose entire transitive runtime closure must stay pure Python stdlib
# (no Home Assistant, no modbus_connection, no asyncio, no clock, and no filesystem paths).
STDLIB_ONLY_TRANSITIVE_MODULES: Final[frozenset[str]] = frozenset(
    {
        "coercion.py",
        "const.py",
        "environment.py",
        "frontend/const.py",
        "frontend/schemas.py",
        "identifiers.py",
        "models.py",
        "reference_facts.py",
        "ventilation_concept.py",
    }
)

# ``models.py`` declares ``MeltemRuntimeData`` / ``MeltemIntegrationConfigEntry`` under
# ``if TYPE_CHECKING:`` only; every other HA-free module stays strictly HA-free even there.
TYPE_CHECKING_HA_ALLOWED: Final[frozenset[str]] = frozenset({"models.py"})

# ``i18n.py`` loads static bundled ``locale/*.json`` catalogs once at import time.
PURE_PATHLIB_ALLOWED: Final[frozenset[str]] = frozenset({"i18n.py"})

# Restricted stdlib/runtime modules forbidden in pure domain modules.
FORBIDDEN_PURE_IMPORT_ROOTS: Final[frozenset[str]] = frozenset(
    {
        "aiohttp",
        "asyncio",
        "concurrent",
        "http",
        "multiprocessing",
        "os",
        "random",
        "selectors",
        "shutil",
        "socket",
        "ssl",
        "subprocess",
        "tempfile",
        "threading",
        "time",
        "urllib",
    }
)

# Exact per-module capability allowlist for HA-free I/O, async, and clock modules.
IO_AND_CLOCK_CAPABILITIES: Final[Mapping[str, frozenset[str]]] = MappingProxyType(
    {
        "device/__init__.py": frozenset(),
        "device/transport.py": frozenset({"asyncio", "datetime.now", "time", "time.monotonic"}),
        "gateway_pairing.py": frozenset({"asyncio", "datetime.now", "time", "time.monotonic"}),
        "modbus_client.py": frozenset({"datetime.now", "time", "time.monotonic"}),
        "modbus_device_config.py": frozenset(),
        "modbus_helpers.py": frozenset({"asyncio", "pathlib"}),
        "polling.py": frozenset({"time"}),
    }
)

_FORBIDDEN_WALL_CLOCK_CALLS: Final[frozenset[tuple[str, str]]] = frozenset(
    {
        ("date", "today"),
        ("datetime", "now"),
        ("datetime", "today"),
        ("datetime", "utcnow"),
        ("time", "monotonic"),
        ("time", "monotonic_ns"),
        ("time", "perf_counter"),
        ("time", "sleep"),
        ("time", "time"),
        ("time", "time_ns"),
    }
)

_FORBIDDEN_PURE_BUILTINS: Final[frozenset[str]] = frozenset({"__import__", "open", "print"})


@dataclass(frozen=True, slots=True)
class _ModuleAnalysis:
    rel_path: str
    module_name: str
    runtime_imports: frozenset[str]
    type_checking_imports: frozenset[str]
    wall_clock_calls: frozenset[str]
    builtin_calls: frozenset[str]
    dynamic_import_refs: frozenset[str]


def _module_name_for(rel_path: str) -> str:
    parts = list(Path(rel_path).with_suffix("").parts)
    if parts[-1] == "__init__":
        parts = parts[:-1]
    return ".".join([INTEGRATION_PACKAGE, *parts]) if parts else INTEGRATION_PACKAGE


def _is_type_checking_guard(test: ast.expr) -> bool:
    return (isinstance(test, ast.Name) and test.id == "TYPE_CHECKING") or (
        isinstance(test, ast.Attribute) and test.attr == "TYPE_CHECKING"
    )


def _resolve_import_from(current_module: str, *, is_pkg: bool, node: ast.ImportFrom) -> list[str]:
    if node.level == 0:
        if not node.module:
            return []
        targets = [node.module]
        if node.module == INTEGRATION_PACKAGE or node.module.startswith(f"{INTEGRATION_PACKAGE}."):
            targets.extend(
                f"{node.module}.{alias.name}" for alias in node.names if alias.name != "*"
            )
        return targets

    base_parts = current_module.split(".") if is_pkg else current_module.split(".")[:-1]
    up = node.level - 1
    if up:
        base_parts = base_parts[:-up]
    prefix = ".".join(base_parts)
    if node.module:
        full_mod = f"{prefix}.{node.module}" if prefix else node.module
        return [
            full_mod,
            *(f"{full_mod}.{alias.name}" for alias in node.names if alias.name != "*"),
        ]
    return [
        f"{prefix}.{alias.name}" if prefix else alias.name
        for alias in node.names
        if alias.name != "*"
    ]


def _is_dynamic_import_target(name: str) -> bool:
    return name == "importlib" or name.startswith("importlib.")


def _record_import(
    node: ast.Import,
    *,
    in_tc: bool,
    runtime_imports: set[str],
    type_checking_imports: set[str],
    symbol_aliases: dict[str, tuple[str, str | None]],
    dynamic_import_refs: set[str],
) -> None:
    target_set = type_checking_imports if in_tc else runtime_imports
    for alias in node.names:
        target_set.add(alias.name)
        if not in_tc:
            local = alias.asname or alias.name.split(".")[0]
            symbol_aliases[local] = (alias.name, None)
            if _is_dynamic_import_target(alias.name):
                dynamic_import_refs.add(alias.name)


def _record_import_from(
    node: ast.ImportFrom,
    *,
    module_name: str,
    is_pkg: bool,
    in_tc: bool,
    runtime_imports: set[str],
    type_checking_imports: set[str],
    symbol_aliases: dict[str, tuple[str, str | None]],
    dynamic_import_refs: set[str],
) -> None:
    target_set = type_checking_imports if in_tc else runtime_imports
    for resolved in _resolve_import_from(module_name, is_pkg=is_pkg, node=node):
        target_set.add(resolved)
        if not in_tc and _is_dynamic_import_target(resolved):
            dynamic_import_refs.add(resolved)
    if not in_tc and node.level == 0 and node.module:
        for alias in node.names:
            local = alias.asname or alias.name
            symbol_aliases[local] = (node.module, alias.name)


def _record_call(
    node: ast.Call,
    *,
    symbol_aliases: Mapping[str, tuple[str, str | None]],
    wall_clock_calls: set[str],
    builtin_calls: set[str],
    dynamic_import_refs: set[str],
) -> None:
    func = node.func
    if isinstance(func, ast.Name):
        if func.id in _FORBIDDEN_PURE_BUILTINS:
            builtin_calls.add(func.id)
            if func.id == "__import__":
                dynamic_import_refs.add("__import__")
        if (aliased := symbol_aliases.get(func.id)) is not None:
            mod_name, attr_name = aliased
            if attr_name is not None and (mod_name, attr_name) in _FORBIDDEN_WALL_CLOCK_CALLS:
                wall_clock_calls.add(f"{mod_name}.{attr_name}")
    elif isinstance(func, ast.Attribute) and isinstance(func.value, ast.Name):
        base_name = func.value.id
        if (aliased := symbol_aliases.get(base_name)) is not None:
            mod_name, attr_name = aliased
            owner = attr_name or mod_name
        else:
            owner = base_name
        if (owner, func.attr) in _FORBIDDEN_WALL_CLOCK_CALLS:
            wall_clock_calls.add(f"{owner}.{func.attr}")


def _analyze_source(source: str, *, rel_path: str, module_name: str) -> _ModuleAnalysis:
    tree = ast.parse(source, filename=rel_path)
    is_pkg = Path(rel_path).name == "__init__.py"
    runtime_imports: set[str] = set()
    type_checking_imports: set[str] = set()
    # Track local aliases of stdlib time/datetime symbols so aliased calls are caught too.
    symbol_aliases: dict[str, tuple[str, str | None]] = {}
    wall_clock_calls: set[str] = set()
    builtin_calls: set[str] = set()
    dynamic_import_refs: set[str] = set()

    def _visit(node: ast.AST, *, in_tc: bool) -> None:
        if isinstance(node, ast.If) and _is_type_checking_guard(node.test):
            for body_stmt in node.body:
                _visit(body_stmt, in_tc=True)
            for else_stmt in node.orelse:
                _visit(else_stmt, in_tc=in_tc)
            return

        if isinstance(node, ast.Import):
            _record_import(
                node,
                in_tc=in_tc,
                runtime_imports=runtime_imports,
                type_checking_imports=type_checking_imports,
                symbol_aliases=symbol_aliases,
                dynamic_import_refs=dynamic_import_refs,
            )
        elif isinstance(node, ast.ImportFrom):
            _record_import_from(
                node,
                module_name=module_name,
                is_pkg=is_pkg,
                in_tc=in_tc,
                runtime_imports=runtime_imports,
                type_checking_imports=type_checking_imports,
                symbol_aliases=symbol_aliases,
                dynamic_import_refs=dynamic_import_refs,
            )
        elif isinstance(node, ast.Call) and not in_tc:
            _record_call(
                node,
                symbol_aliases=symbol_aliases,
                wall_clock_calls=wall_clock_calls,
                builtin_calls=builtin_calls,
                dynamic_import_refs=dynamic_import_refs,
            )

        for child in ast.iter_child_nodes(node):
            _visit(child, in_tc=in_tc)

    _visit(tree, in_tc=False)
    return _ModuleAnalysis(
        rel_path=rel_path,
        module_name=module_name,
        runtime_imports=frozenset(runtime_imports),
        type_checking_imports=frozenset(type_checking_imports),
        wall_clock_calls=frozenset(wall_clock_calls),
        builtin_calls=frozenset(builtin_calls),
        dynamic_import_refs=frozenset(dynamic_import_refs),
    )


def _load_integration_analyses() -> dict[str, _ModuleAnalysis]:
    analyses: dict[str, _ModuleAnalysis] = {}
    for path in sorted(INTEGRATION_ROOT.rglob("*.py")):
        if "__pycache__" in path.parts:
            continue
        rel_path = path.relative_to(INTEGRATION_ROOT).as_posix()
        mod_name = _module_name_for(rel_path)
        analyses[rel_path] = _analyze_source(
            path.read_text(encoding="utf-8"),
            rel_path=rel_path,
            module_name=mod_name,
        )
    return analyses


def _is_ha_import(target: str) -> bool:
    return target == "homeassistant" or target.startswith("homeassistant.")


def _transitive_runtime_imports(
    start_rel: str,
    analyses: Mapping[str, _ModuleAnalysis],
) -> tuple[set[str], set[str]]:
    """Return ``(all_imports, visited_rel_paths)`` reachable at runtime from ``start_rel``."""

    by_module_name = {info.module_name: rel for rel, info in analyses.items()}
    visited: set[str] = set()
    all_imports: set[str] = set()
    stack = [start_rel]
    while stack:
        current = stack.pop()
        if current in visited:
            continue
        visited.add(current)
        for imp in analyses[current].runtime_imports:
            all_imports.add(imp)
            if (target_rel := by_module_name.get(imp)) is not None:
                stack.append(target_rel)
    return all_imports, visited


def _direct_capabilities(info: _ModuleAnalysis) -> set[str]:
    roots = {imp.split(".")[0] for imp in info.runtime_imports}
    caps: set[str] = set()
    for restricted in FORBIDDEN_PURE_IMPORT_ROOTS | {"pathlib"}:
        if restricted in roots:
            caps.add(restricted)
    caps.update(info.wall_clock_calls)
    return caps


def test_all_integration_modules_are_classified() -> None:
    """Every integration Python module must be explicitly classified as HA-free or HA-coupled."""

    analyses = _load_integration_analyses()
    discovered = frozenset(analyses)

    assert PURE_DOMAIN_MODULES.isdisjoint(HA_FREE_IO_AND_CLOCK_MODULES)
    assert HA_FREE_MODULES.isdisjoint(HA_COUPLED_MODULES)
    assert STDLIB_ONLY_TRANSITIVE_MODULES <= PURE_DOMAIN_MODULES
    assert TYPE_CHECKING_HA_ALLOWED <= HA_FREE_MODULES
    assert PURE_PATHLIB_ALLOWED <= PURE_DOMAIN_MODULES
    assert frozenset(IO_AND_CLOCK_CAPABILITIES) == HA_FREE_IO_AND_CLOCK_MODULES
    assert "frontend/widgets.py" in HA_COUPLED_MODULES
    assert "frontend/widgets.py" not in HA_FREE_MODULES

    unclassified = sorted(discovered - (HA_FREE_MODULES | HA_COUPLED_MODULES))
    missing = sorted((HA_FREE_MODULES | HA_COUPLED_MODULES) - discovered)
    assert not unclassified, f"Classify new integration modules: {unclassified}"
    assert not missing, f"Remove deleted modules from classification: {missing}"


def test_ha_free_modules_have_no_transitive_homeassistant_imports() -> None:
    """None of the HA-free modules may reach Home Assistant at runtime, directly or transitively."""

    analyses = _load_integration_analyses()
    violations: list[str] = []
    for rel_path in sorted(HA_FREE_MODULES):
        all_imports, visited_rels = _transitive_runtime_imports(rel_path, analyses)
        ha_imports = sorted(imp for imp in all_imports if _is_ha_import(imp))
        coupled_deps = sorted(visited_rels & HA_COUPLED_MODULES)
        if ha_imports or coupled_deps:
            violations.append(f"{rel_path}: ha_imports={ha_imports}, coupled_deps={coupled_deps}")
    assert not violations, "HA-free module boundary violated:\n" + "\n".join(violations)


def test_ha_coupled_modules_actually_depend_on_homeassistant() -> None:
    """Keep HA_COUPLED_MODULES honest: any decoupled module should move to HA_FREE_MODULES."""

    analyses = _load_integration_analyses()
    decoupled: list[str] = []
    for rel_path in sorted(HA_COUPLED_MODULES):
        all_imports, _ = _transitive_runtime_imports(rel_path, analyses)
        if not any(_is_ha_import(imp) for imp in all_imports):
            decoupled.append(rel_path)
    assert not decoupled, (
        "These modules no longer depend on Home Assistant at runtime; "
        f"promote them into HA_FREE_MODULES: {decoupled}"
    )


def test_ha_free_modules_restrict_type_checking_ha_imports() -> None:
    """Only explicitly allowlisted HA-free modules may reference HA under TYPE_CHECKING."""

    analyses = _load_integration_analyses()
    coupled_mod_names = {analyses[rel].module_name for rel in HA_COUPLED_MODULES}
    violations: list[str] = []
    for rel_path in sorted(HA_FREE_MODULES):
        tc_ha = sorted(
            imp
            for imp in analyses[rel_path].type_checking_imports
            if _is_ha_import(imp) or imp in coupled_mod_names
        )
        if rel_path in TYPE_CHECKING_HA_ALLOWED:
            assert tc_ha, f"{rel_path} no longer needs TYPE_CHECKING_HA_ALLOWED"
        elif tc_ha:
            violations.append(f"{rel_path}: {tc_ha}")
    assert not violations, (
        "Unexpected Home Assistant TYPE_CHECKING imports in HA-free modules:\n"
        + "\n".join(violations)
    )


def test_pure_domain_modules_forbid_async_clock_and_io_primitives() -> None:
    """Pure computation/codec/model modules must not import async, clock, or I/O primitives."""

    analyses = _load_integration_analyses()
    violations: list[str] = []
    for rel_path in sorted(PURE_DOMAIN_MODULES):
        info = analyses[rel_path]
        roots = {imp.split(".")[0] for imp in info.runtime_imports}
        forbidden_roots = set(FORBIDDEN_PURE_IMPORT_ROOTS)
        if rel_path not in PURE_PATHLIB_ALLOWED:
            forbidden_roots.add("pathlib")
        bad_imports = sorted(roots & forbidden_roots)
        if bad_imports or info.wall_clock_calls or info.builtin_calls:
            violations.append(
                f"{rel_path}: imports={bad_imports}, "
                f"wall_clock={sorted(info.wall_clock_calls)}, "
                f"builtins={sorted(info.builtin_calls)}"
            )
    assert not violations, "Pure domain module violated purity rules:\n" + "\n".join(violations)


def test_io_and_clock_module_allowlist_stays_minimal() -> None:
    """Each HA-free I/O or clock module must match its exact declared capability allowlist."""

    analyses = _load_integration_analyses()
    for rel_path in sorted(HA_FREE_IO_AND_CLOCK_MODULES):
        actual = _direct_capabilities(analyses[rel_path])
        expected = IO_AND_CLOCK_CAPABILITIES[rel_path]
        assert actual == expected, (
            f"{rel_path} capabilities drifted: actual={sorted(actual)}, expected={sorted(expected)}"
        )


def test_stdlib_only_pure_modules_have_no_third_party_or_io_closure() -> None:
    """Leaf pure modules must transitively depend only on Python stdlib and internal modules."""

    analyses = _load_integration_analyses()
    allowed_roots = sys.stdlib_module_names | {"__future__", "custom_components"}
    violations: list[str] = []
    for rel_path in sorted(STDLIB_ONLY_TRANSITIVE_MODULES):
        all_imports, visited_rels = _transitive_runtime_imports(rel_path, analyses)
        external_roots = {imp.split(".")[0] for imp in all_imports}
        non_stdlib = sorted(external_roots - allowed_roots)
        forbidden = sorted(external_roots & (FORBIDDEN_PURE_IMPORT_ROOTS | {"pathlib"}))
        wall_clock = sorted(call for dep in visited_rels for call in analyses[dep].wall_clock_calls)
        if non_stdlib or forbidden or wall_clock:
            violations.append(
                f"{rel_path}: non_stdlib={non_stdlib}, forbidden={forbidden}, "
                f"wall_clock={wall_clock}"
            )
    assert not violations, "Stdlib-only pure closure violated:\n" + "\n".join(violations)


def test_ha_free_modules_avoid_dynamic_imports() -> None:
    """HA-free modules must not smuggle Home Assistant via importlib or __import__."""

    analyses = _load_integration_analyses()
    violations = [
        f"{rel_path}: {sorted(analyses[rel_path].dynamic_import_refs)}"
        for rel_path in sorted(HA_FREE_MODULES)
        if analyses[rel_path].dynamic_import_refs
    ]
    assert not violations, "Dynamic imports found in HA-free modules:\n" + "\n".join(violations)


def test_ast_import_scanner_catches_transitive_and_aliased_violations() -> None:
    """Verify the AST analyzer catches re-export facades, aliased clocks, and TYPE_CHECKING."""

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

    facade_imports, visited = _transitive_runtime_imports("facade.py", synthetic)
    assert "helper.py" in visited
    assert any(_is_ha_import(imp) for imp in facade_imports)

    aliased = synthetic["aliased.py"]
    assert not any(_is_ha_import(imp) for imp in aliased.runtime_imports)
    assert any(_is_ha_import(imp) for imp in aliased.type_checking_imports)
    assert "datetime.now" in aliased.wall_clock_calls
    assert "importlib" in aliased.dynamic_import_refs
