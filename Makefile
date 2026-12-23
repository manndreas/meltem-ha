VENV ?= .venv
PYTHON := $(shell if [ -x "$(VENV)/bin/python" ]; then echo "$(VENV)/bin/python"; else command -v python3.14 || command -v python3 || echo python; fi)
RUFF := $(shell if [ -x "$(VENV)/bin/ruff" ]; then echo "$(VENV)/bin/ruff"; else echo ruff; fi)
MYPY := $(shell if [ -x "$(VENV)/bin/mypy" ]; then echo "$(VENV)/bin/mypy"; else echo mypy; fi)
PYTEST := $(shell if [ -x "$(VENV)/bin/pytest" ]; then echo "$(VENV)/bin/pytest"; else echo pytest; fi)
SCREENSHOT_PYTHON ?= .venv-screenshots/bin/python

.PHONY: help check check-full lint hygiene format mypy test frontend-build js-check test-browser ws-types i18n-sync i18n-check docs-lint screenshots

help:
	@echo "Meltem developer targets:"
	@echo "  make check           Run the local CI mirror (lint, hygiene, mypy, i18n-check, js-check, docs-lint, test)"
	@echo "  make check-full      Run make check plus real-Chromium Vitest Browser Mode tests"
	@echo "  make lint            Run ruff format --check and ruff check"
	@echo "  make hygiene         Run repository hygiene checks (CodeQL workflow and executable bits)"
	@echo "  make format          Auto-format Python files with ruff"
	@echo "  make mypy            Run strict mypy type checking across code, tests, and tools"
	@echo "  make test            Run pytest in parallel with >= 98% branch coverage gate"
	@echo "  make frontend-build  Compile frontend/src/ (TypeScript + Lit) into code-split ESM chunks"
	@echo "  make js-check        Verify ws_types, Biome, tsc, bundle check, JS syntax, and Vitest coverage"
	@echo "  make test-browser    Run real-Chromium Vitest Browser Mode Lit component tests"
	@echo "  make ws-types        Regenerate frontend/src/generated/ws_types.ts from frontend/schemas.py"
	@echo "  make i18n-sync       Sync translations/en.json & card_i18n.ts and validate locale parity"
	@echo "  make i18n-check      Verify translations, Hassfest rules, locale parity, and card_i18n.ts without writing"
	@echo "  make docs-lint       Run pinned local markdownlint-cli2 on all tracked Markdown files"
	@echo "  make screenshots     Regenerate README and docs screenshots using .venv-screenshots"

check: lint hygiene mypy i18n-check js-check docs-lint test

check-full: check test-browser

lint:
	$(RUFF) format --check custom_components tests tools
	$(RUFF) check custom_components tests tools

hygiene:
	$(PYTHON) -c 'import subprocess; from pathlib import Path; assert Path(".github/workflows/codeql.yml").is_file(), "CodeQL workflow is missing"; bad = [p for line in subprocess.check_output(["git", "ls-files", "-s"], text=True).splitlines() for m, _, r in [line.split(" ", 2)] for _, p in [r.split("\t", 1)] if m == "100755" and not Path(p).read_bytes().startswith(b"#!")]; assert not bad, f"Unexpected executable bit on tracked files: {bad[:10]}"'

format:
	$(RUFF) format custom_components tests tools
	$(RUFF) check --fix custom_components tests tools

mypy:
	$(MYPY)

test:
	$(PYTEST) -n auto --dist worksteal --cov --cov-report=term

frontend-build:
	node frontend/build.mjs

js-check:
	$(PYTHON) tools/generate_ws_types.py --check
	./node_modules/.bin/biome check
	./node_modules/.bin/tsc --noEmit
	node frontend/build.mjs --check
	@git ls-files -z -- '*.js' '*.mjs' | xargs -0 -P 4 -n 1 node --check
	./node_modules/.bin/vitest run --coverage

test-browser:
	./node_modules/.bin/vitest run --config vitest.browser.config.ts

ws-types:
	$(PYTHON) tools/generate_ws_types.py

i18n-sync:
	$(PYTHON) tools/sync_translations.py

i18n-check:
	$(PYTHON) tools/sync_translations.py --check

docs-lint:
	git ls-files -z -- '*.md' | xargs -0 ./node_modules/.bin/markdownlint-cli2

screenshots:
	$(SCREENSHOT_PYTHON) -m tools.capture_screenshots
