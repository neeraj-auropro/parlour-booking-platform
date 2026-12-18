#!/usr/bin/env python3
"""Safe merge (FND-002, C-007, D-004). The only documented way to merge a pull request.

  python tools/run.py merge <PR number>        (or: make merge PR=<number>)

A free private repository cannot have branch protection, so GitHub will not block a merge itself.
This command does: it refuses, and merges nothing, unless the PR is open, not a draft, its
mergeability is known and conflict-free, and every check on its head commit is green - the
required ones below must all be present, and any other check that ran must be green too.

Checks come from `gh pr checks --json`, grouped by (workflow, check name, triggering event). In a
group only the latest run counts (re-runs, or PR policy re-running when the description is
edited), but any run that is still queued or running blocks the merge whatever its age. A queued
run reports its start time as empty or `0001-01-01…`; that is treated as "now", never as old. So a
release PR (`dev -> main`), whose head gets the same checks from both a push run and a
pull_request run, needs both green.

When everything is green it merges with the method the workflow requires - a merge commit for a
`dev` -> `main` release, squash for everything else (a hotfix is squashed into `main`, then the
same fix goes to `dev` by its own PR) - pinned to the head commit it just checked
(`--match-head-commit`), and keeps the branch (`--delete-branch=false`).
"""
import json
import shutil
import subprocess
import sys

# The jobs CI defines (.github/workflows/ci.yml and pr-policy.yml). A test keeps this in step.
REQUIRED_CHECKS = ["Plan integrity", "PR policy", "App checks", "Scaffold tests", "Worker checks"]
PR_FIELDS = "number,title,state,isDraft,baseRefName,headRefName,headRefOid,mergeable"
CHECK_FIELDS = "name,state,bucket,workflow,event,startedAt,completedAt"
NOT_STARTED = "9999-12-31T23:59:59Z"  # sorts after every real time: an unstarted run is the newest


def run_gh(args):
    exe = shutil.which("gh")
    if not exe:
        return 127, "", "gh (GitHub CLI) not found on PATH. Install it and run: gh auth login"
    r = subprocess.run([exe, *args], capture_output=True, text=True, encoding="utf-8")
    return r.returncode, r.stdout, r.stderr


def _started(c):
    t = c.get("startedAt") or ""
    return NOT_STARTED if not t or t.startswith("0001-") else t


def _state(c):
    """'green', 'failing (X)' or 'still running (X)' for one run, from gh's bucket."""
    bucket = (c.get("bucket") or "").lower()
    if bucket == "pass":
        return "green"
    if bucket == "pending":
        return f"still running ({c.get('state') or 'PENDING'})"
    return f"failing ({c.get('state') or bucket or 'unknown'})"


def _label(key, keys):
    workflow, name, event = key
    same_name = [k for k in keys if k[1] == name]
    return name if len(same_name) == 1 else f"{name} [{workflow}, {event}]"


def check_states(checks):
    """{(workflow, name, event): state} using the latest run per group; pending anywhere wins."""
    groups = {}
    for c in checks or []:
        groups.setdefault((c.get("workflow") or "", c.get("name") or "?", c.get("event") or ""), []).append(c)
    out = {}
    for key, runs in groups.items():
        # A run cancelled because a newer one replaced it (CI concurrency) says nothing; it counts only
        # when every run of the check was cancelled.
        kept = [r for r in runs if (r.get("state") or "").upper() != "CANCELLED"]
        runs = kept or runs
        if any(_state(r).startswith("still running") for r in runs):
            out[key] = next(_state(r) for r in runs if _state(r).startswith("still running"))
            continue
        newest = max(_started(r) for r in runs)
        latest = [r for r in runs if _started(r) == newest]
        bad = [r for r in latest if _state(r) != "green"]  # on a tie, a non-green run wins
        out[key] = _state(bad[0] if bad else latest[0])
    return out


def problems(pr, checks):
    """Every reason not to merge, as human-readable lines. Empty list = safe to merge."""
    out = []
    if pr.get("state") != "OPEN":
        out.append(f"PR is {pr.get('state')}, not OPEN")
    if pr.get("isDraft"):
        out.append("PR is a draft")
    mergeable = pr.get("mergeable")
    if mergeable == "CONFLICTING":
        out.append("PR has merge conflicts with its base branch")
    elif mergeable != "MERGEABLE":
        out.append(f"mergeability not computed yet ({mergeable or 'unknown'}); wait a moment and retry")
    if not pr.get("headRefOid"):
        out.append("PR head commit unknown")
    states = check_states(checks)
    names = {k[1] for k in states}
    for name in REQUIRED_CHECKS:
        if name not in names:
            out.append(f"{name}: missing (never ran on the head commit)")
    for key in sorted(states):
        if states[key] != "green":
            out.append(f"{_label(key, states)}: {states[key]}")
    return out


def merge_args(pr):
    release = pr.get("headRefName") == "dev" and pr.get("baseRefName") == "main"
    return ["pr", "merge", str(pr["number"]), "--merge" if release else "--squash",
            "--match-head-commit", pr["headRefOid"], "--delete-branch=false"]


def _read_json(gh, args, what, number):
    # `gh pr checks` exits 8 while checks are pending and 1 when one failed, but still prints the
    # JSON; so trust valid JSON of the right shape and treat anything else as an error.
    code, out, err = gh(args)
    try:
        return json.loads(out), None
    except (json.JSONDecodeError, TypeError):
        return None, f"Could not read {what} of PR #{number}: {(err or out or f'exit {code}').strip()}"


def main(argv, gh=run_gh):
    if len(argv) != 1 or not argv[0].isdigit():
        print("Usage: python tools/run.py merge <PR number>", file=sys.stderr)
        return 1
    number = argv[0]
    pr, error = _read_json(gh, ["pr", "view", number, "--json", PR_FIELDS], "details", number)
    if error or not isinstance(pr, dict):
        print(error or f"Could not read details of PR #{number}.", file=sys.stderr)
        return 1
    checks, error = _read_json(gh, ["pr", "checks", number, "--json", CHECK_FIELDS], "checks", number)
    if error or not isinstance(checks, list):
        print(error or f"Could not read checks of PR #{number}.", file=sys.stderr)
        return 1
    found = problems(pr, checks)
    if found:
        print(f"Refusing to merge PR #{pr.get('number', number)} ({pr.get('title', '')}). Not green:")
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
        print(f"gh pr merge failed: {(err or out).strip()}", file=sys.stderr)
        return 1
    print(out.strip() or f"Merged PR #{pr['number']}.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
