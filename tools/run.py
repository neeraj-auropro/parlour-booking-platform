#!/usr/bin/env python3
"""Cross-platform task runner — the same tasks as the Makefile, for Windows without `make`.

  python tools/run.py generate
  python tools/run.py lint-plan
  python tools/run.py check-deps --tier S0
  python tools/run.py check-deps --story FND-001
  python tools/run.py issues            (needs: gh auth login)
  python tools/run.py sync-issues
"""
import subprocess
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
TASKS = {
    "specs": [["gen-specs.py"]],
    "demos": [["gen-story-demos.py"]],
    "board": [["gen-dev-board.py"]],
    "generate": [["gen-specs.py"], ["gen-story-demos.py"], ["gen-dev-board.py"]],
    "lint-plan": [["lint-plan.py"]],
    "check-deps": [["check-story-dependencies.py"]],
    "issues": [["gen-issues.py"]],
    "sync-issues": [["gen-issues.py", "--sync-status"]],
}

if len(sys.argv) < 2 or sys.argv[1] not in TASKS:
    sys.exit(__doc__)
extra = sys.argv[2:]
for step in TASKS[sys.argv[1]]:
    r = subprocess.run([sys.executable, *step, *extra], cwd=TOOLS,
                       env={**__import__("os").environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"})
    if r.returncode:
        sys.exit(r.returncode)
