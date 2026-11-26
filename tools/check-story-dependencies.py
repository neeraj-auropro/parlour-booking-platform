#!/usr/bin/env python3
"""Which stories are ready to start?

BUILT   execution/.../{story}.implementation.review.md contains `**Status**: Done`
READY   every story in its Dependencies table is BUILT and its prerequisite modules are fully BUILT
BLOCKED otherwise

  python3 tools/check-story-dependencies.py              # all stories
  python3 tools/check-story-dependencies.py --tier S3    # one tier
  python3 tools/check-story-dependencies.py --story BKG-003 --require-ready   # exit 1 unless READY or BUILT
"""
import argparse
import sys

from plan import load, readiness

ICON = {"BUILT": "✅", "READY": "🟢", "BLOCKED": "⛔"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tier")
    ap.add_argument("--story", help="story key, e.g. BKG-003")
    ap.add_argument("--require-ready", action="store_true")
    a = ap.parse_args()
    stories, by = load()
    sel = [s for s in stories if (not a.tier or s.tier == a.tier) and (not a.story or s.key == a.story)]
    if a.story and not sel:
        sys.exit(f"Unknown story key: {a.story}")
    blocked = False
    for s in sel:
        state, waiting = readiness(s, stories, by)
        blocked |= state == "BLOCKED"
        print(f"{ICON[state]} {s.tier} {state:<7} {s.key:<8} {s.slug}" + (f"  — waiting on: {', '.join(waiting)}" if waiting else ""))
    if a.require_ready and blocked:
        sys.exit(1)


if __name__ == "__main__":
    main()
