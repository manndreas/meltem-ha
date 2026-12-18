VENV ?= .venv
PYTHON := $(shell if [ -x "$(VENV)/bin/python" ]; then echo "$(VENV)/bin/python"; else command -v python3.14 || command -v python3 || echo python; fi)
RUFF := $(shell if [ -x "$(VENV)/bin/ruff" ]; then echo "$(VENV)/bin/ruff"; else echo ruff; fi)
MYPY := $(shell if [ -x "$(VENV)/bin/mypy" ]; then echo "$(VENV)/bin/mypy"; else echo mypy; fi)
PYTEST := $(shell if [ -x "$(VENV)/bin/pytest" ]; then echo "$(VENV)/bin/pytest"; else echo pytest; fi)
SCREENSHOT_PYTHON ?= .venv-screenshots/bin/python

.PHONY: help check lint hygiene format mypy pyright test docs-lint screenshots

help:
	@echo "Meltem developer targets:"
	@echo "  make check        Run the full local CI mirror (lint, hygiene, mypy, pyright, docs-lint, test)"
	@echo "  make lint         Run ruff format --check and ruff check"
	@echo "  make hygiene      Run repository hygiene checks (CodeQL workflow and executable bits)"
	@echo "  make format       Auto-format Python files with ruff"
	@echo "  make mypy         Run strict mypy type checking"
	@echo "  make pyright      Run pinned pyright type checking across code, tests, and tools"
	@echo "  make test         Run pytest in parallel with the coverage gate from pyproject.toml"
	@echo "  make docs-lint    Run pinned markdownlint-cli2 on all tracked Markdown files"
	@echo "  make screenshots  Regenerate README and docs screenshots using .venv-screenshots"

check: lint hygiene mypy pyright docs-lint test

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

pyright:
	npx --yes pyright@1.1.414 --pythonpath "$(PYTHON)" custom_components tests tools

test:
	$(PYTEST) -n auto --dist worksteal --cov --cov-report=term

docs-lint:
	git ls-files -z -- '*.md' | xargs -0 npx --yes markdownlint-cli2@0.24.0

screenshots:
	$(SCREENSHOT_PYTHON) -m tools.capture_screenshots
