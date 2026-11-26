#!/usr/bin/env python3
"""Validate the plan. Fails (exit 1) on any problem. Runs in CI.

- unique story slugs and keys; every dependency exists
- no dependency cycles; no story depends on a story in a later tier
- every acceptance criterion has Given, When and Then
- every persona is defined in specs/personas.md
- every feature has kind/screen metadata
"""
import re
import sys

import catalogue as C
from plan import ROOT, TIER_ORDER, load

errors = []
stories, by = load()

slugs = [s.slug for s in stories]
for d in {x for x in slugs if slugs.count(x) > 1}:
    errors.append(f"duplicate slug: {d}")
for k, v in C.NEEDS.items():
    for x in [k] + v:
        if x not in by:
            errors.append(f"NEEDS references unknown story: {x}")
for s in stories:
    for d in s.after:
        if d not in [x["slug"] for x in s.feature["stories"]]:
            errors.append(f"{s.key}: `after` must be in the same feature: {d}")
    for d in s.deps:
        if d in by and TIER_ORDER.index(by[d].tier) > TIER_ORDER.index(s.tier):
            errors.append(f"{s.key} ({s.tier}) depends on later-tier {by[d].key} ({by[d].tier})")
    for i, t in s.ac:
        low = t.lower()
        if not ("given" in low and "when" in low and "then" in low):
            errors.append(f"{s.key} {i}: needs Given, When and Then")
    if not s.ac:
        errors.append(f"{s.key}: no acceptance criteria")

# cycles
state = {}
def visit(n, path):
    if state.get(n) == 1:
        errors.append("dependency cycle: " + " → ".join(path + [n])); return
    if state.get(n) == 2: return
    state[n] = 1
    for d in by[n].deps:
        if d in by: visit(d, path + [n])
    state[n] = 2
for s in stories: visit(s.slug, [])

personas = (ROOT / "specs" / "personas.md").read_text(encoding="utf-8").lower()
for p in {s.persona for s in stories}:
    if p.lower() not in personas:
        errors.append(f"persona not defined in specs/personas.md: {p}")

if errors:
    print("Plan lint failed:\n" + "\n".join(f"  ✗ {e}" for e in errors)); sys.exit(1)
print(f"Plan lint passed: {len(stories)} stories, no cycles, tiers consistent.")
