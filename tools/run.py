#!/usr/bin/env python3
"""Cross-platform task runner — the same tasks as the Makefile, for Windows without `make`.

  python tools/run.py generate
  python tools/run.py lint-plan
  python tools/run.py check-deps --tier S0
  python tools/run.py check-deps --story FND-001
  python tools/run.py issues            (needs: gh auth login)
  python tools/run.py sync-issues
  python tools/run.py merge 70          merge PR #70 only if every check is green (D-004, C-007)
  python tools/run.py test-tools        unit tests for tools/ (tools/tests/)
  python tools/run.py gallery           gallery photos -> compressed WebP sizes (CX-005, needs Pillow)
  python tools/run.py gallery-samples   placeholder gallery originals (C-008)

Frontend (web-ui/) — copied from auropro-hyd/predictive-maint-platform (D-006):

  python tools/run.py fe-install        npm ci in web-ui/ (exact versions from the lockfile)
  python tools/run.py fe-lint           ESLint, zero warnings allowed
  python tools/run.py fe-format         Prettier: rewrite files
  python tools/run.py fe-format-check   Prettier: fail if any file is unformatted
  python tools/run.py fe-typecheck      TypeScript type check (no emit)
  python tools/run.py fe-test           Vitest unit tests
  python tools/run.py fe-coverage       Vitest with coverage (threshold in web-ui/vite.config.ts)
  python tools/run.py pre-commit-install   install the git commit + push hooks

Every fe- task skips cleanly until web-ui/package.json exists, and FAILS (not skips) if
web-ui/ exists but its deps are not installed: the code is there, so a silent skip would let
it through unchecked.
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
WEB = ROOT / "web-ui"
TASKS = {
    "specs": [["gen-specs.py"]],
    "demos": [["gen-story-demos.py"]],
    "board": [["gen-dev-board.py"]],
    "generate": [["gen-specs.py"], ["gen-story-demos.py"], ["gen-dev-board.py"]],
    "lint-plan": [["lint-plan.py"]],
    "check-deps": [["check-story-dependencies.py"]],
    "issues": [["gen-issues.py"]],
    "sync-issues": [["gen-issues.py", "--sync-status"]],
    "merge": [["merge-pr.py"]],
    "test-tools": [["-m", "unittest", "discover", "-s", "tests", "-v"]],
    "gallery": [["gallery.py", "build"]],
    "gallery-samples": [["gallery.py", "samples"]],
}
NPX = ["npx", "--no-install"]
# Every file in web-ui/; exclusions live in web-ui/.prettierignore (same as `npm run format:check`).
PRETTIER_GLOBS = ["."]
FE_TASKS = {
    "fe-lint": NPX + ["eslint", ".", "--max-warnings=0"],
    "fe-format": NPX + ["prettier", "--write", *PRETTIER_GLOBS],
    "fe-format-check": NPX + ["prettier", "--check", *PRETTIER_GLOBS],
    "fe-typecheck": NPX + ["tsc", "-b", "--noEmit"],
    "fe-test": NPX + ["vitest", "run"],
    "fe-coverage": NPX + ["vitest", "run", "--coverage"],
}


def run_cmd(cmd, cwd):
    exe = shutil.which(cmd[0])  # npm/npx are .cmd files on Windows
    if not exe:
        sys.exit(f"{cmd[0]} not found on PATH. Install Node.js (see web-ui/.nvmrc).")
    return subprocess.run([exe, *cmd[1:]], cwd=cwd).returncode


def fe(task, extra):
    if not (WEB / "package.json").exists():
        print(f"{task}: web-ui/ not present yet - skipping")
        return 0
    if task == "fe-install":
        return run_cmd(["npm", "ci", *extra], WEB)
    if not (WEB / "node_modules").is_dir():
        print(f"{task}: web-ui deps missing. Run: python tools/run.py fe-install")
        return 1
    return run_cmd(FE_TASKS[task] + extra, WEB)


def pre_commit_install():
    r = subprocess.run([sys.executable, "-m", "pre_commit", "--version"], capture_output=True)
    if r.returncode:
        print("pre-commit not found. Run: python -m pip install --user pre-commit")
        return 1
    return subprocess.run([sys.executable, "-m", "pre_commit", "install",
                           "--hook-type", "pre-commit", "--hook-type", "pre-push"], cwd=ROOT).returncode


task = sys.argv[1] if len(sys.argv) > 1 else ""
extra = sys.argv[2:]
if task in FE_TASKS or task == "fe-install":
    sys.exit(fe(task, extra))
if task == "pre-commit-install":
    sys.exit(pre_commit_install())
if task not in TASKS:
    sys.exit(__doc__)
for step in TASKS[task]:
    r = subprocess.run([sys.executable, *step, *extra], cwd=TOOLS,
                       env={**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"})
    if r.returncode:
        sys.exit(r.returncode)
