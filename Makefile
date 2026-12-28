VENV ?= .venv
PYTHON := $(shell if [ -x "$(VENV)/bin/python" ]; then echo "$(VENV)/bin/python"; else command -v python3.14 || command -v python3 || echo python; fi)
RUFF := $(shell if [ -x "$(VENV)/bin/ruff" ]; then echo "$(VENV)/bin/ruff"; else echo ruff; fi)
MYPY := $(shell if [ -x "$(VENV)/bin/mypy" ]; then echo "$(VENV)/bin/mypy"; else echo mypy; fi)
PYTEST := $(shell if [ -x "$(VENV)/bin/pytest" ]; then echo "$(VENV)/bin/pytest"; else echo pytest; fi)
SCREENSHOT_PYTHON ?= .venv-screenshots/bin/python
DEBUG_FIXTURES ?= default minimal full states
DEBUG_BREAKPOINTS ?=
DEBUG_THEMES ?= both
QUIET ?= 0

ifeq ($(QUIET),1)
PYTEST_ARGS := -n auto --dist worksteal -q --no-header --tb=short --cov --cov-report=term:skip-covered
VITEST_CMD := CI=1 npm run --silent test:cov -- --reporter=dot
VITEST_BROWSER_CMD := CI=1 npm run --silent test:browser -- --reporter=dot
else
PYTEST_ARGS := -n auto --dist worksteal --cov --cov-report=term
VITEST_CMD := npm run --silent test:cov
VITEST_BROWSER_CMD := npm run --silent test:browser
endif

.PHONY: help sync check check-ai check-changed check-full pre-push install-hooks \
	ship deploy-check deploy deploy-official \
	lint hygiene format mypy test \
	frontend-build js-check test-browser update-visual-baselines \
	brand-assets brand-assets-check ws-types ws-types-check i18n-sync i18n-check \
	docs-lint screenshots screenshots-debug

help:
	@echo "Meltem developer targets:"
	@echo "  make sync                Regenerate all derived artifacts (ws-types, i18n, bundle) and auto-format Python + TS"
	@echo "  make check               Run the parallel local CI mirror (lint/hygiene/mypy/i18n || js-check/docs-lint, then test)"
	@echo "  make check-ai            Run make check with compact, low-noise output for AI agents (QUIET=1)"
	@echo "  make check-changed       Run only checks affected by branch and working-tree changes"
	@echo "  make check-full          Run make check plus real-Chromium Vitest Browser Mode tests"
	@echo "  make pre-push            Fast 2-3s sanity gate (lint, hygiene, i18n, ws-types, Biome, bundle check)"
	@echo "  make install-hooks       Install local Git pre-push hook running make pre-push"
	@echo "  make ship                Validate, push, open PR, and arm GitHub auto-merge (see tools/ship_pr.py)"
	@echo "  make deploy-check        Read-only dry run comparing local files against HA (pass extra flags via DEPLOY_ARGS)"
	@echo "  make deploy              Install or update the local integration on HA and restart Core (DEPLOY_ARGS optional)"
	@echo "  make deploy-official     Restore the latest official GitHub Release on HA and restart Core (DEPLOY_ARGS optional)"
	@echo "  make lint                Run ruff format --check and ruff check"
	@echo "  make hygiene             Run repository hygiene checks (CodeQL workflow, workflow SHA pins, executable bits)"
	@echo "  make format              Auto-format Python and TypeScript files"
	@echo "  make mypy                Run strict mypy type checking across code, tests, and tools"
	@echo "  make test                Run pytest in parallel with >= 98% branch coverage gate"
	@echo "  make frontend-build      Compile frontend/src/ (TypeScript + Lit) into code-split ESM chunks"
	@echo "  make js-check            Verify ws_types, Biome, tsc, bundle check, JS syntax, and Vitest coverage"
	@echo "  make test-browser        Run real-Chromium Vitest Browser Mode Lit component tests"
	@echo "  make update-visual-baselines  Regenerate Chromium visual regression baselines for this platform"
	@echo "  make brand-assets        Regenerate brand SVGs (docs/images/brand/) and banner/HA brand PNGs"
	@echo "  make brand-assets-check  Verify brand SVGs and banner/HA brand PNGs are in sync without writing"
	@echo "  make ws-types            Regenerate frontend/src/generated/ws_types.ts from custom_components/meltem_ventilation/frontend/schemas.py"
	@echo "  make ws-types-check      Verify frontend/src/generated/ws_types.ts is in sync without writing"
	@echo "  make i18n-sync           Sync translations/en.json & per-card i18n/*.ts and validate locale parity"
	@echo "  make i18n-check          Verify translations, Hassfest rules, locale parity, and i18n/*.ts without writing"
	@echo "  make docs-lint           Run pinned local markdownlint-cli2 on all tracked Markdown files"
	@echo "  make screenshots         Regenerate README and docs screenshots using .venv-screenshots"
	@echo "  make screenshots-debug   Capture responsive & graded fixture debug shots under tmp/screenshots-debug/ (never touches docs/)"

sync:
	@$(MAKE) --no-print-directory ws-types i18n-sync
	@$(MAKE) --no-print-directory format
	@$(MAKE) --no-print-directory frontend-build

check:
	@set -eu; \
	py_log=""; js_log=""; pid_py=""; pid_js=""; \
	cleanup() { [ -n "$$py_log" ] && rm -f "$$py_log"; [ -n "$$js_log" ] && rm -f "$$js_log"; return 0; }; \
	abort() { \
		[ -n "$$pid_py" ] && kill "$$pid_py" 2>/dev/null || true; \
		[ -n "$$pid_js" ] && kill "$$pid_js" 2>/dev/null || true; \
		[ -n "$$pid_py" ] && wait "$$pid_py" 2>/dev/null || true; \
		[ -n "$$pid_js" ] && wait "$$pid_js" 2>/dev/null || true; \
		trap - EXIT; cleanup; exit "$$1"; \
	}; \
	trap cleanup EXIT; \
	trap 'abort 130' INT; \
	trap 'abort 143' TERM; \
	py_log=$$(mktemp); js_log=$$(mktemp); \
	$(MAKE) --no-print-directory QUIET="$(QUIET)" lint hygiene mypy i18n-check >"$$py_log" 2>&1 & pid_py=$$!; \
	$(MAKE) --no-print-directory QUIET="$(QUIET)" js-check docs-lint >"$$js_log" 2>&1 & pid_js=$$!; \
	rc_py=0; rc_js=0; \
	wait "$$pid_py" || rc_py=$$?; \
	wait "$$pid_js" || rc_js=$$?; \
	if [ "$(QUIET)" = "1" ]; then \
		if [ "$$rc_py" -ne 0 ]; then echo "=== Python static checks FAILED ==="; cat "$$py_log"; else echo "OK: lint, hygiene, mypy, i18n-check"; fi; \
		if [ "$$rc_js" -ne 0 ]; then echo "=== Frontend/Docs checks FAILED ==="; cat "$$js_log"; else echo "OK: js-check, docs-lint"; fi; \
	else \
		cat "$$py_log"; cat "$$js_log"; \
	fi; \
	[ "$$rc_py" -eq 0 ] && [ "$$rc_js" -eq 0 ]
	@$(MAKE) --no-print-directory QUIET="$(QUIET)" test

check-ai:
	@$(MAKE) --no-print-directory QUIET=1 check

check-changed:
	$(PYTHON) -m tools.check_changed

check-full: check test-browser

pre-push: lint hygiene i18n-check ws-types-check
	npm run --silent format:check
	npm run --silent build:check

install-hooks:
	@set -eu; \
	hooks_dir=$$(git rev-parse --git-path hooks); \
	mkdir -p "$$hooks_dir"; \
	printf '#!/usr/bin/env bash\nset -euo pipefail\nexec make pre-push\n' > "$$hooks_dir/pre-push"; \
	chmod +x "$$hooks_dir/pre-push"; \
	echo "Installed $$hooks_dir/pre-push (runs make pre-push)."

ship:
	$(PYTHON) -m tools.ship_pr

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
	npm run --silent format

mypy:
	$(MYPY)

test:
	$(PYTEST) $(PYTEST_ARGS)

frontend-build:
	npm run --silent build

js-check: ws-types-check
	npm run --silent format:check
	npm run --silent typecheck
	npm run --silent build:check
	npm run --silent check:js-syntax
	$(VITEST_CMD)

test-browser:
	$(VITEST_BROWSER_CMD)

update-visual-baselines:
	npx vitest run --config vitest.browser.config.ts frontend/tests/browser/visual_regression.browser.test.ts --update

brand-assets:
	$(PYTHON) tools/generate_brand_assets.py

brand-assets-check:
	$(PYTHON) tools/generate_brand_assets.py --check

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
	$(SCREENSHOT_PYTHON) -m tools.capture_screenshots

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
