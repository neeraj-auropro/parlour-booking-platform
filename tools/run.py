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
  python tools/run.py deploy-web [--project ID]
                                        build web-ui/ for the real project and PRINT the deploy command
                                        (docs/GO-LIVE.md). It never deploys and never signs in.

Frontend (web-ui/) — copied from auropro-hyd/predictive-maint-platform (D-006):

  python tools/run.py fe-install        npm ci in web-ui/ (exact versions from the lockfile)
  python tools/run.py fe-lint           ESLint, zero warnings allowed
  python tools/run.py fe-format         Prettier: rewrite files
  python tools/run.py fe-format-check   Prettier: fail if any file is unformatted
  python tools/run.py fe-typecheck      TypeScript type check (no emit)
  python tools/run.py fe-test           Vitest unit tests
  python tools/run.py fe-coverage       Vitest with coverage (threshold in web-ui/vite.config.ts)
  python tools/run.py fe-rules          security-rules tests in the emulators (npm run test:rules)
  python tools/run.py fe-e2e            Playwright on the seeded emulators (npm run test:e2e)
  python tools/run.py ports             the ports this run would use (prints only)
  python tools/run.py pre-commit-install   install the git commit + push hooks

Every fe- task skips cleanly until web-ui/package.json exists, and FAILS (not skips) if
web-ui/ exists but its deps are not installed: the code is there, so a silent skip would let
it through unchecked.

Parallel worktrees (CONTRIBUTING §2b): add `--port-base auto` (or a number) to any task to set
PARLOUR_PORT_BASE for it. `auto` gives this worktree its own stable, free block of ten ports, so
its emulators and test servers never meet another worktree's. Without it, the usual fixed ports.

  python tools/run.py fe-e2e --port-base auto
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
    # `--` so extra arguments reach the command inside the emulators (firebase emulators:exec).
    "fe-rules": ["npm", "run", "test:rules", "--"],
    "fe-e2e": ["npm", "run", "test:e2e", "--"],
    "ports": ["npm", "run", "--silent", "ports"],
}
PORT_SLOT = 10  # ports per base (web-ui/scripts/ports.mjs)
# The same pinned firebase-tools as the emulators (web-ui/scripts/emulators.mjs; a test keeps them equal).
FIREBASE_TOOLS = "firebase-tools@15.38.1"
# The files `vite build` reads, lowest priority first; a variable already in the shell wins over all of them.
BUILD_ENV_FILES = [".env", ".env.local", ".env.production", ".env.production.local"]


def split_port_base(argv):
    """(argv without `--port-base N|auto`, the value or None). Exits on a bad value."""
    rest, value = [], None
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--port-base":
            if i + 1 >= len(argv):
                sys.exit("--port-base needs a value: auto, or a number from 1024")
            value, i = argv[i + 1], i + 2
            continue
        if a.startswith("--port-base="):
            value = a.split("=", 1)[1]
        else:
            rest.append(a)
        i += 1
    if value is not None and value != "auto":
        if not value.isdigit() or not 1024 <= int(value) <= 65536 - PORT_SLOT:
            sys.exit(f"--port-base must be auto or a number from 1024 to {65536 - PORT_SLOT}, got {value!r}")
    return rest, value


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


def build_project_id(web, environ):
    """The Firebase project ID `vite build` will put into the app ("" if none)."""
    key = "VITE_FIREBASE_PROJECT_ID"
    if environ.get(key):
        return environ[key].strip()
    value = ""
    for name in BUILD_ENV_FILES:
        f = web / name
        if not f.is_file():
            continue
        for line in f.read_text(encoding="utf-8").splitlines():
            k, sep, v = line.partition("=")
            if sep and k.strip() == key:
                value = v.strip().strip("'\"")
    return value


def deploy_command(project):
    """What the person runs, signed in with their own `firebase login`: hosting, rules and indexes."""
    return ["npx", "--yes", FIREBASE_TOOLS, "deploy", "--only", "hosting,firestore", "--project", project]


def deploy_web(argv):
    """Go-live P5: build for the real project, then print the deploy command. Never deploys, never signs in."""
    asked = None
    if argv[:1] == ["--project"] and len(argv) == 2:
        asked = argv[1]
    elif argv:
        print("usage: python tools/run.py deploy-web [--project ID]")
        return 2
    project = build_project_id(WEB, os.environ)
    if not project or project.startswith("demo-"):
        print(f"deploy-web: the build would use project {project or '(none)'!r}. Put the real project's web app "
              "config into web-ui/.env.production (git-ignored; docs/GO-LIVE.md) first.")
        return 1
    if asked is not None and asked != project:
        print(f"deploy-web: --project {asked} differs from the build's project {project} (web-ui/.env.production).")
        return 1
    if not (WEB / "package.json").exists():
        print("deploy-web: web-ui/ not present")
        return 1
    print(f"deploy-web: building web-ui/ for project {project}")
    code = run_cmd(["npm", "run", "build"], WEB)
    if code:
        return code
    print("\nBuilt web-ui/dist. Nothing was deployed. To deploy hosting, rules and indexes, run from the repo root")
    print("(after `npx --yes " + FIREBASE_TOOLS + " login` with the parlour's Google account):\n")
    print("  " + " ".join(deploy_command(project)) + "\n")
    return 0


def pre_commit_install():
    r = subprocess.run([sys.executable, "-m", "pre_commit", "--version"], capture_output=True)
    if r.returncode:
        print("pre-commit not found. Run: python -m pip install --user pre-commit")
        return 1
    return subprocess.run([sys.executable, "-m", "pre_commit", "install",
                           "--hook-type", "pre-commit", "--hook-type", "pre-push"], cwd=ROOT).returncode


def main():
    argv, port_base = split_port_base(sys.argv[1:])
    if port_base is not None:
        os.environ["PARLOUR_PORT_BASE"] = port_base  # inherited by npm, the emulators and the tests
    task = argv[0] if argv else ""
    extra = argv[1:]
    if task in FE_TASKS or task == "fe-install":
        sys.exit(fe(task, extra))
    if task == "deploy-web":
        sys.exit(deploy_web(extra))
    if task == "pre-commit-install":
        sys.exit(pre_commit_install())
    if task not in TASKS:
        sys.exit(__doc__)
    for step in TASKS[task]:
        r = subprocess.run([sys.executable, *step, *extra], cwd=TOOLS,
                           env={**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"})
        if r.returncode:
            sys.exit(r.returncode)


if __name__ == "__main__":
    main()
