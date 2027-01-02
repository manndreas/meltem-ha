.DEFAULT_GOAL := help

VENV ?= .venv
PYTHON := $(shell if [ -x "$(VENV)/bin/python" ]; then echo "$(VENV)/bin/python"; else command -v python3.14 || command -v python3 || echo python; fi)
RUFF := $(shell if [ -x "$(VENV)/bin/ruff" ]; then echo "$(VENV)/bin/ruff"; else echo ruff; fi)
MYPY := $(shell if [ -x "$(VENV)/bin/mypy" ]; then echo "$(VENV)/bin/mypy"; else echo mypy; fi)
PYTEST := $(shell if [ -x "$(VENV)/bin/pytest" ]; then echo "$(VENV)/bin/pytest"; else echo pytest; fi)
SCREENSHOT_PYTHON ?= .venv-screenshots/bin/python
DEBUG_FIXTURES ?= default minimal full states
DEBUG_BREAKPOINTS ?=
DEBUG_THEMES ?= both
PYTEST_WORKERS ?= auto
TOOLS_COV_FAIL_UNDER ?= 0
QUIET ?= 0
FORCE ?= 0

ifeq ($(QUIET),1)
PYTEST_ARGS := -n $(PYTEST_WORKERS) --dist worksteal -q --no-header --tb=short --cov --cov-report=term:skip-covered
VITEST_CMD := CI=1 ./node_modules/.bin/vitest run --coverage --reporter=dot
VITEST_BROWSER_CMD := CI=1 ./node_modules/.bin/vitest run --config vitest.browser.config.ts --reporter=dot
else
PYTEST_ARGS := -n $(PYTEST_WORKERS) --dist worksteal --cov --cov-report=term
VITEST_CMD := ./node_modules/.bin/vitest run --coverage
VITEST_BROWSER_CMD := ./node_modules/.bin/vitest run --config vitest.browser.config.ts
endif

.PHONY: help sync check check-ai check-changed check-full pre-push install-hooks \
	ship deploy-check deploy deploy-official \
	lint hygiene format mypy test coverage-tools \
	frontend-build js-check test-browser update-visual-baselines \
	ws-types ws-types-check i18n-sync i18n-check \
	docs-lint screenshots screenshots-debug

help:
	@echo "Meltem developer targets:"
	@echo "  make sync                 Auto-format Python + TS and regenerate all derived artifacts (ws-types, i18n, bundle)"
	@echo "  make check                Run the parallel local CI mirror (lint/hygiene/mypy/i18n || js-check/docs-lint, then test)"
	@echo "  make check-ai             Run make check with compact, low-noise output for AI agents (QUIET=1)"
	@echo "  make check-changed        Run only checks affected by branch and working-tree changes (CHECK_CHANGED_ARGS optional)"
	@echo "  make check-full           Run make check plus real-Chromium Vitest Browser Mode tests"
	@echo "  make pre-push             Fast 2-3s sanity gate (lint, hygiene, i18n, ws-types, Biome, bundle check)"
	@echo "  make install-hooks        Install managed Git pre-push hook running make pre-push (FORCE=1 to replace custom hook)"
	@echo "  make ship                 Run make check-ai, push branch, open PR, and arm GitHub auto-merge"
	@echo "  make deploy-check         Read-only dry run comparing local files against HA (pass extra flags via DEPLOY_ARGS)"
	@echo "  make deploy               Install or update the local integration on HA and restart Core (DEPLOY_ARGS optional)"
	@echo "  make deploy-official      Restore the latest official GitHub Release on HA and restart Core (DEPLOY_ARGS optional)"
	@echo "  make lint                 Run ruff format --check and ruff check"
	@echo "  make hygiene              Run repository hygiene checks (CodeQL workflow, workflow/action SHA pins, executable bits)"
	@echo "  make format               Auto-format Python and TypeScript files"
	@echo "  make mypy                 Run strict mypy type checking across code, tests, and tools"
	@echo "  make test                 Run pytest in parallel with >= 94% branch coverage gate (PYTEST_WORKERS, TEST_ARGS optional)"
	@echo "  make coverage-tools       Run tooling test suite with separate branch coverage report for tools/ (COVERAGE_TOOLS_ARGS optional)"
	@echo "  make frontend-build       Compile frontend/src/ (TypeScript + Lit) into code-split ESM chunks"
	@echo "  make js-check             Verify ws_types, Biome, tsc, bundle check, JS syntax, and Vitest coverage"
	@echo "  make test-browser         Run real-Chromium Vitest Browser Mode Lit component tests"
	@echo "  make update-visual-baselines  Regenerate Linux Chromium visual regression baselines (Linux only)"
	@echo "  make ws-types             Regenerate frontend/src/generated/ws_types.ts from custom_components/meltem_ventilation/frontend/schemas.py"
	@echo "  make ws-types-check       Verify frontend/src/generated/ws_types.ts is in sync without writing"
	@echo "  make i18n-sync            Sync translations/en.json & per-card i18n/*.ts and validate locale parity"
	@echo "  make i18n-check           Verify translations, Hassfest rules, locale parity, and i18n/*.ts without writing"
	@echo "  make docs-lint            Run pinned local markdownlint-cli2 on all tracked Markdown files"
	@echo "  make screenshots          Regenerate README and docs screenshots using .venv-screenshots (SCREENSHOT_ARGS optional)"
	@echo "  make screenshots-debug    Capture responsive & graded fixture debug shots under tmp/screenshots-debug/ (never touches docs/)"

# Format before codegen/bundling so Biome import sorting never invalidates the built bundle.
sync:
	@$(MAKE) --no-print-directory format
	@$(MAKE) --no-print-directory ws-types i18n-sync
	@$(MAKE) --no-print-directory frontend-build

check:
	@set -eu; \
	py_log=""; js_log=""; pid_py=""; pid_js=""; \
	cleanup_files() { \
		if [ -n "$$py_log" ]; then rm -f -- "$$py_log"; fi; \
		if [ -n "$$js_log" ]; then rm -f -- "$$js_log"; fi; \
	}; \
	cleanup_children() { \
		if [ -n "$$pid_py" ]; then kill "$$pid_py" 2>/dev/null || true; fi; \
		if [ -n "$$pid_js" ]; then kill "$$pid_js" 2>/dev/null || true; fi; \
		wait 2>/dev/null || true; \
		cleanup_files; \
	}; \
	trap cleanup_files EXIT; \
	trap 'cleanup_children; exit 130' INT; \
	trap 'cleanup_children; exit 143' TERM; \
	trap 'cleanup_children; exit 129' HUP; \
	py_log=$$(mktemp); js_log=$$(mktemp); \
	$(MAKE) --no-print-directory QUIET="$(QUIET)" lint hygiene mypy i18n-check >"$$py_log" 2>&1 & pid_py=$$!; \
	$(MAKE) --no-print-directory QUIET="$(QUIET)" js-check docs-lint >"$$js_log" 2>&1 & pid_js=$$!; \
	rc_py=0; rc_js=0; \
	wait "$$pid_py" || rc_py=$$?; pid_py=""; \
	wait "$$pid_js" || rc_js=$$?; pid_js=""; \
	if [ "$(QUIET)" = "1" ]; then \
		if [ "$$rc_py" -ne 0 ]; then echo "=== Python static checks FAILED ==="; cat -- "$$py_log"; else echo "OK: lint, hygiene, mypy, i18n-check"; fi; \
		if [ "$$rc_js" -ne 0 ]; then echo "=== Frontend/Docs checks FAILED ==="; cat -- "$$js_log"; else echo "OK: js-check, docs-lint"; fi; \
	else \
		cat -- "$$py_log"; cat -- "$$js_log"; \
	fi; \
	if [ "$$rc_py" -ne 0 ]; then exit "$$rc_py"; fi; \
	if [ "$$rc_js" -ne 0 ]; then exit "$$rc_js"; fi
	@$(MAKE) --no-print-directory QUIET="$(QUIET)" PYTEST_WORKERS="$(PYTEST_WORKERS)" test

check-ai:
	@$(MAKE) --no-print-directory QUIET=1 check

check-changed:
	$(PYTHON) -m tools.check_changed $(CHECK_CHANGED_ARGS)

check-full: check test-browser

pre-push: lint hygiene i18n-check ws-types-check
	./node_modules/.bin/biome check
	node frontend/build.mjs --check

install-hooks:
	@set -eu; \
	hook=$$(git rev-parse --git-path hooks/pre-push); \
	case "$$hook" in -*) hook="./$$hook" ;; esac; \
	hook_dir=$$(dirname -- "$$hook"); \
	if [ -L "$$hook" ]; then \
		echo "ERROR: $$hook is a symlink; refusing to overwrite." >&2; \
		exit 1; \
	fi; \
	if [ -e "$$hook" ] && [ ! -f "$$hook" ]; then \
		echo "ERROR: $$hook is not a regular file; refusing to overwrite." >&2; \
		exit 1; \
	fi; \
	if [ -f "$$hook" ] && [ "$(FORCE)" != "1" ]; then \
		if ! grep -Fq -e "Managed by Meltem Modbus" -- "$$hook" 2>/dev/null \
			&& ! printf '#!/usr/bin/env bash\nset -euo pipefail\nexec make pre-push\n' | cmp -s -- - "$$hook" 2>/dev/null; then \
			echo "ERROR: Existing custom hook at $$hook; refusing to overwrite (pass FORCE=1 to replace)." >&2; \
			exit 1; \
		fi; \
	fi; \
	mkdir -p -- "$$hook_dir"; \
	tmp=""; \
	trap 'if [ -n "$$tmp" ]; then rm -f -- "$$tmp"; fi' EXIT; \
	trap 'if [ -n "$$tmp" ]; then rm -f -- "$$tmp"; fi; exit 130' INT; \
	trap 'if [ -n "$$tmp" ]; then rm -f -- "$$tmp"; fi; exit 143' TERM; \
	trap 'if [ -n "$$tmp" ]; then rm -f -- "$$tmp"; fi; exit 129' HUP; \
	tmp=$$(mktemp "$$hook_dir/.pre-push.XXXXXX"); \
	printf '#!/usr/bin/env bash\n# Managed by Meltem Modbus (make install-hooks)\nset -euo pipefail\nexec make pre-push\n' > "$$tmp"; \
	chmod -- 0755 "$$tmp"; \
	mv -f -- "$$tmp" "$$hook"; \
	tmp=""; \
	echo "Installed $$hook (runs make pre-push)."

ship:
	$(MAKE) --no-print-directory check-ai
	git push -u origin HEAD
	gh pr create --fill
	gh pr merge --auto --squash

deploy-check:
	$(PYTHON) -m tools.deploy_ha $(DEPLOY_ARGS)

deploy:
	$(PYTHON) -m tools.deploy_ha --apply --restart $(DEPLOY_ARGS)

deploy-official:
	$(PYTHON) -m tools.deploy_ha --release --apply --restart $(DEPLOY_ARGS)

lint:
	$(RUFF) format --check custom_components tests tools
	$(RUFF) check custom_components tests tools

hygiene:
	$(PYTHON) -m tools.check_changed --hygiene

format:
	$(RUFF) check --fix custom_components tests tools
	$(RUFF) format custom_components tests tools
	./node_modules/.bin/biome check --write

mypy:
	$(MYPY)

test:
	$(PYTEST) $(PYTEST_ARGS) $(TEST_ARGS)

coverage-tools:
	$(PYTEST) -n $(PYTEST_WORKERS) --dist worksteal tests/tooling/ \
		--cov=tools --cov-branch --cov-report=term-missing:skip-covered \
		--cov-fail-under=$(TOOLS_COV_FAIL_UNDER) $(COVERAGE_TOOLS_ARGS)

frontend-build:
	node frontend/build.mjs

js-check: ws-types-check
	./node_modules/.bin/biome check
	./node_modules/.bin/tsc --noEmit
	node frontend/build.mjs --check
	npm run --silent check:js-syntax
	$(VITEST_CMD)

test-browser:
	$(VITEST_BROWSER_CMD)

update-visual-baselines:
	@if [ "$$(uname -s)" != "Linux" ]; then \
		branch=$$(git branch --show-current 2>/dev/null || echo "<branch>"); \
		pw_ver=$$($(PYTHON) -m tools.ci_helpers playwright-version 2>/dev/null | sed 's/^version=//' || echo "1.66.1"); \
		echo "ERROR: Visual baselines must be generated on Linux (*-chromium-linux.png)." >&2; \
		echo "  CI:     gh workflow run update-visual-baselines.yml --ref $$branch" >&2; \
		echo "  Docker: docker run --rm -v \"\$$PWD:/work\" -w /work mcr.microsoft.com/playwright:v$$pw_ver-noble bash -lc 'apt-get update && apt-get install -y --no-install-recommends fonts-liberation fonts-noto-core && npm ci && make update-visual-baselines'" >&2; \
		exit 1; \
	fi
	./node_modules/.bin/vitest run --config vitest.browser.config.ts frontend/tests/browser/visual_regression.browser.test.ts --update

ws-types:
	$(PYTHON) tools/generate_ws_types.py

ws-types-check:
	$(PYTHON) tools/generate_ws_types.py --check

i18n-sync:
	$(PYTHON) tools/sync_translations.py

i18n-check:
	$(PYTHON) tools/sync_translations.py --check

docs-lint:
	npm run --silent lint:md

screenshots:
	$(SCREENSHOT_PYTHON) -m tools.capture_screenshots $(SCREENSHOT_ARGS)

screenshots-debug:
	@set -eu; \
	for fixture in $(DEBUG_FIXTURES); do \
		echo "=== Capturing debug fixture: $$fixture ==="; \
		$(SCREENSHOT_PYTHON) -m tools.capture_screenshots \
			--fixture "$$fixture" \
			--responsive-only \
			--responsive-dir "tmp/screenshots-debug/$$fixture" \
			--theme "$(DEBUG_THEMES)" \
			$(if $(strip $(DEBUG_BREAKPOINTS)),--breakpoints "$(DEBUG_BREAKPOINTS)",); \
	done
