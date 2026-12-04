#!/usr/bin/env python3
"""Safe merge (FND-002, C-007, D-004). The only documented way to merge a pull request.

  python tools/run.py merge <PR number>        (or: make merge PR=<number>)

A free private repository cannot have branch protection, so GitHub will not block a merge itself.
This command does: it refuses, and merges nothing, unless the PR is open, not a draft, not in
conflict, and every check on its head commit is green - the required ones below must all be
present, and any other check that ran must be green too. For a check that ran more than once
(re-runs, or PR policy re-running when the description is edited), only its latest run counts.

When everything is green it merges with the method the workflow requires - a merge commit for a
`dev` -> `main` release, squash for everything else - pinned to the head commit it just checked
(`--match-head-commit`), and keeps the branch (`--delete-branch=false`).
"""
import json
import shutil
import subprocess
import sys

# The jobs CI defines (.github/workflows/ci.yml and pr-policy.yml). A test keeps this in step.
REQUIRED_CHECKS = ["Plan integrity", "PR policy", "App checks", "Scaffold tests"]
FIELDS = "number,title,state,isDraft,baseRefName,headRefName,headRefOid,mergeable,statusCheckRollup"


def run_gh(args):
    exe = shutil.which("gh")
    if not exe:
        return 127, "", "gh (GitHub CLI) not found on PATH. Install it and run: gh auth login"
    r = subprocess.run([exe, *args], capture_output=True, text=True, encoding="utf-8")
    return r.returncode, r.stdout, r.stderr


def _name(c):
    return c.get("name") or c.get("context") or "?"


def _state(c):
    """'green', 'failing (X)' or 'still running (X)' for one check run or status context."""
    if c.get("__typename") == "StatusContext":
        s = (c.get("state") or "").upper()
        return "green" if s == "SUCCESS" else ("still running (PENDING)" if s in ("PENDING", "EXPECTED")
                                                else f"failing ({s or 'unknown'})")
    status = (c.get("status") or "").upper()
    if status != "COMPLETED":
        return f"still running ({status or 'unknown'})"
    conclusion = (c.get("conclusion") or "").upper()
    return "green" if conclusion == "SUCCESS" else f"failing ({conclusion or 'unknown'})"


def latest_by_name(rollup):
    latest = {}
    for c in rollup or []:
        key = _name(c)
        when = c.get("startedAt") or c.get("completedAt") or ""
        if key not in latest or when >= (latest[key].get("startedAt") or latest[key].get("completedAt") or ""):
            latest[key] = c
    return latest


def problems(pr):
    """Every reason not to merge, as human-readable lines. Empty list = safe to merge."""
    out = []
    if pr.get("state") != "OPEN":
        out.append(f"PR is {pr.get('state')}, not OPEN")
    if pr.get("isDraft"):
        out.append("PR is a draft")
    if pr.get("mergeable") == "CONFLICTING":
        out.append("PR has merge conflicts with its base branch")
    checks = latest_by_name(pr.get("statusCheckRollup"))
    for name in REQUIRED_CHECKS:
        if name not in checks:
            out.append(f"{name}: missing (never ran on the head commit)")
    for name in sorted(checks):
        state = _state(checks[name])
        if state != "green":
            out.append(f"{name}: {state}")
    return out


def merge_args(pr):
    release = pr.get("headRefName") == "dev" and pr.get("baseRefName") == "main"
    return ["pr", "merge", str(pr["number"]), "--merge" if release else "--squash",
            "--match-head-commit", pr["headRefOid"], "--delete-branch=false"]


def main(argv, gh=run_gh):
    if len(argv) != 1 or not argv[0].isdigit():
        print("Usage: python tools/run.py merge <PR number>", file=sys.stderr)
        return 1
    number = argv[0]
    code, out, err = gh(["pr", "view", number, "--json", FIELDS])
    if code:
        print(f"Could not read PR #{number}: {err.strip() or out.strip()}", file=sys.stderr)
        return 1
    pr = json.loads(out)
    found = problems(pr)
    if found:
        print(f"Refusing to merge PR #{pr['number']} ({pr.get('title', '')}). Not green:")
        for line in found:
            print(f"  x {line}")
        print("Nothing was merged. Fix the above, wait for checks to finish, then run this again.")
        return 1
    args = merge_args(pr)
    method = "merge commit" if "--merge" in args else "squash"
    print(f"All checks green on {pr['headRefOid'][:7]}. Merging PR #{pr['number']} into "
          f"{pr['baseRefName']} ({method}, branch kept)...")
    code, out, err = gh(args)
    if code:
        print(f"gh pr merge failed: {err.strip() or out.strip()}", file=sys.stderr)
        return 1
    print(out.strip() or f"Merged PR #{pr['number']}.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
