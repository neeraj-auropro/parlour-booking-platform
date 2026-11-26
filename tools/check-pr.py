#!/usr/bin/env python3
"""PR policy, run by CI on every pull request. Exit 1 with reasons on any violation.

  BRANCH=story/BKG-003-request-booking BASE=develop python3 tools/check-pr.py < pr_body.md

Rules
- Story branches: `story/<KEY>-<slug>` exactly matching a story; non-story branches:
  `chore/`, `fix/`, `docs/` or `release/`.
- Story PRs target `develop`. Only `develop` or `hotfix/…` may target `main`.
- Story PRs: every dependency is BUILT on this branch (i.e. merged into develop before branching),
  the story's implementation review exists with `**Status**: Done`, and the PR body links an
  issue with `Closes #N` and contains no unticked verification boxes.
"""
import os
import re
import sys

from plan import ROOT, load

STORIES, BY = load()
BYKEY = {s.key: s for s in STORIES}
branch, base = os.environ.get("BRANCH", ""), os.environ.get("BASE", "")
body = sys.stdin.read() if not sys.stdin.isatty() else ""
errors = []

if base == "main" and not (branch == "develop" or branch.startswith("hotfix/")):
    errors.append("Only `develop` (release) or `hotfix/…` branches may target `main`.")

m = re.fullmatch(r"story/([A-Z]{2,3}-\d{3})-([a-z0-9-]+)", branch)
if m:
    st = BYKEY.get(m.group(1))
    if not st or st.slug != m.group(2):
        errors.append(f"Branch `{branch}` does not match any story. Expected e.g. `{STORIES[0].branch}`.")
    else:
        if base != "develop":
            errors.append("Story PRs must target `develop`.")
        missing = [f"{BY[d].key} {d}" for d in st.deps if not BY[d].built(ROOT)]
        if missing:
            errors.append("Dependencies not merged into develop before this branch: " + ", ".join(missing))
        if not st.built(ROOT):
            errors.append(f"`{st.review_path}` missing or not `**Status**: Done`.")
        if not re.search(r"(?i)\b(closes|fixes|resolves)\s+#\d+", body):
            errors.append("PR body must link the story issue with `Closes #<number>`.")
        if "- [ ]" in body:
            errors.append("PR body has unticked checklist items. Tick them with evidence or explain why in the PR.")
elif not re.match(r"(chore|fix|docs|plan|release|hotfix)/[a-z0-9._-]+$", branch) and branch != "develop":
    errors.append(f"Branch `{branch}` must be `story/<KEY>-<slug>` or start with chore/, fix/, docs/, plan/, release/ or hotfix/.")

if errors:
    print("PR policy failed:\n" + "\n".join(f"  ✗ {e}" for e in errors)); sys.exit(1)
print("PR policy passed.")
