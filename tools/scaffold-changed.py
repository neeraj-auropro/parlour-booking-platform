"""Should CI run the (slow) scaffold tests? Reads the changed paths, one per line, on stdin and prints
`run=true` or `run=false` for $GITHUB_OUTPUT.

The scaffold tests (web-ui/tests/scaffold) check the project setup: pinned versions, strict config,
broken files are caught, hooks, a fresh clone builds. Only a change to that setup can break them;
app code is already tested from a clean checkout by App checks. When the list is empty (unknown),
they run - never skipped blind.

Usage (CI):  git diff --name-only BASE HEAD | python tools/scaffold-changed.py >> "$GITHUB_OUTPUT"
"""
import re
import sys

SETUP = [
    r"web-ui/package(-lock)?\.json",
    r"web-ui/\.nvmrc",
    r"web-ui/tsconfig[^/]*\.json",
    r"web-ui/eslint\.config\.[cm]?[jt]s",
    r"web-ui/\.prettier[^/]*",
    r"web-ui/vite(st)?(\.[a-z]+)?\.config\.[cm]?[jt]s",
    r"web-ui/tests/scaffold/.*",
    r"\.pre-commit-config\.yaml",
    r"tools/run\.py",
    r"tools/scaffold-changed\.py",
    r"\.github/workflows/ci\.yml",
]
PATTERN = re.compile("|".join(f"(?:{p})" for p in SETUP))


def scaffold_changed(paths):
    files = [p.strip().replace("\\", "/") for p in paths if p.strip()]
    return not files or any(PATTERN.fullmatch(f) for f in files)


if __name__ == "__main__":
    run = scaffold_changed(sys.stdin.read().splitlines())
    print(f"run={'true' if run else 'false'}")
    if not run:
        print("No setup files changed: scaffold tests skipped (they run when the setup changes).", file=sys.stderr)
