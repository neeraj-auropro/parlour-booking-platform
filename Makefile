.PHONY: generate specs demos board lint-plan check-deps issues sync-issues
PY := cd tools && python3

generate: specs demos board   ## regenerate every derived file from tools/catalogue.py
specs:
	$(PY) gen-specs.py
demos:
	$(PY) gen-story-demos.py
board:
	$(PY) gen-dev-board.py
lint-plan:                     ## validate dependencies, tiers, cycles and Gherkin
	$(PY) lint-plan.py
check-deps:                    ## make check-deps TIER=S0   or   make check-deps STORY=BKG-003
	$(PY) check-story-dependencies.py $(if $(TIER),--tier $(TIER),) $(if $(STORY),--story $(STORY),)
issues:                        ## create/update GitHub labels, milestones and one issue per story (needs gh)
	$(PY) gen-issues.py
sync-issues:
	$(PY) gen-issues.py --sync-status
.PHONY: merge test-tools deploy-web
merge:                         ## make merge PR=70 — merge only if every check is green (D-004, C-007)
	$(PY) merge-pr.py $(PR)
test-tools:                    ## unit tests for tools/ (tools/tests/)
	$(PY) -m unittest discover -s tests -v
deploy-web:                    ## build for the real project and PRINT the deploy command; never deploys (go-live P5)
	python3 tools/run.py deploy-web $(if $(PROJECT),--project $(PROJECT),)

# ---- frontend (web-ui/) -------------------------------------------------------
# Copied from auropro-hyd/predictive-maint-platform (D-006). On Windows without make, use
# `python tools/run.py fe-…` — the same tasks with the same skip/fail rules.
.PHONY: fe-install fe-lint fe-format fe-format-check fe-typecheck fe-test fe-coverage

# Tools run straight from web-ui/node_modules (npx --no-install). Prettier reads
# web-ui/.prettierrc.json. Every target skips cleanly until web-ui/ exists, and FAILS (not skips)
# if web-ui/ exists but its deps are not installed: the code is there, so a silent skip would
# let it through unchecked.
FE_RUN = @if [ ! -f web-ui/package.json ]; then echo "$@: web-ui/ not present yet - skipping"; \
	elif [ ! -d web-ui/node_modules ]; then echo "$@: web-ui deps missing. Run: make fe-install"; exit 1; \
	else cd web-ui &&

fe-install: ## Install frontend deps (exact versions from web-ui/package-lock.json)
	@if [ -f web-ui/package.json ]; then cd web-ui && npm ci; \
	else echo "fe-install: web-ui/ not present yet - skipping"; fi

fe-lint: ## ESLint on web-ui/, zero warnings allowed
	$(FE_RUN) npx --no-install eslint . --max-warnings=0; fi

fe-format: ## Prettier: rewrite web-ui/ files
	$(FE_RUN) npx --no-install prettier --write "src/**/*.{ts,tsx,css}" "*.{ts,js,html}"; fi

fe-format-check: ## Prettier: fail if any web-ui/ file is unformatted
	$(FE_RUN) npx --no-install prettier --check "src/**/*.{ts,tsx,css}" "*.{ts,js,html}"; fi

fe-typecheck: ## TypeScript type check of web-ui/ (no emit)
	$(FE_RUN) npx --no-install tsc -b --noEmit; fi

fe-test: ## Vitest unit tests for web-ui/
	$(FE_RUN) npx --no-install vitest run; fi

fe-coverage: ## Vitest with coverage (threshold set in web-ui/vite.config.ts)
	$(FE_RUN) npx --no-install vitest run --coverage; fi

# ---- developer tooling --------------------------------------------------------
# Hooks are defined in .pre-commit-config.yaml. Install the tool once: pip install pre-commit
.PHONY: pre-commit-install
pre-commit-install: ## Install the git commit + push hooks
	@command -v pre-commit >/dev/null || { echo "pre-commit not found. Run: pip install pre-commit"; exit 1; }
	@pre-commit install --hook-type pre-commit --hook-type pre-push
