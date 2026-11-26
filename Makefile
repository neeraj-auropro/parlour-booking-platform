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
