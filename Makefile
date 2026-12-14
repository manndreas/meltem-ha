VENV ?= .venv
PYTHON := $(shell if [ -x "$(VENV)/bin/python" ]; then echo "$(VENV)/bin/python"; else command -v python3.14 || command -v python3 || echo python; fi)
RUFF := $(shell if [ -x "$(VENV)/bin/ruff" ]; then echo "$(VENV)/bin/ruff"; else echo ruff; fi)
MYPY := $(shell if [ -x "$(VENV)/bin/mypy" ]; then echo "$(VENV)/bin/mypy"; else echo mypy; fi)
PYTEST := $(shell if [ -x "$(VENV)/bin/pytest" ]; then echo "$(VENV)/bin/pytest"; else echo pytest; fi)

.PHONY: help check lint format mypy pyright test docs-lint

help:
	@echo "Meltem developer targets:"
	@echo "  make check      Run the full local CI mirror (lint, mypy, pyright, docs-lint, pytest)"
	@echo "  make lint       Run ruff format --check and ruff check"
	@echo "  make format     Auto-format Python files with ruff"
	@echo "  make mypy       Run strict mypy type checking"
	@echo "  make pyright    Run pinned pyright type checking across code, tests, and tools"
	@echo "  make test       Run pytest in parallel with the coverage gate from pyproject.toml"
	@echo "  make docs-lint  Run pinned markdownlint-cli2 on all tracked Markdown files"

check: lint mypy pyright docs-lint test

lint:
	$(RUFF) format --check custom_components tests tools
	$(RUFF) check custom_components tests tools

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
