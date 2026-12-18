"""AC-2 / AC-3: the safe-merge command (tools/merge-pr.py, C-007). GitHub is replaced by a fake,
so these tests never touch the network or a real pull request. Check fixtures use the shape of
`gh pr checks --json name,state,bucket,workflow,event,startedAt,completedAt`.

Run: python -m unittest discover -s tools/tests -v
"""
import importlib.util
import io
import json
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("merge_pr", TOOLS / "merge-pr.py")
merge_pr = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(merge_pr)

REQUIRED = ["Plan integrity", "PR policy", "App checks", "Scaffold tests", "Worker checks"]
WORKFLOW = {"PR policy": "PR policy"}
ZERO = "0001-01-01T00:00:00Z"  # what gh prints for a run that has not started


def check(name, bucket="pass", started="2026-12-04T10:00:00Z", event="pull_request", workflow=None):
    state = {"pass": "SUCCESS", "fail": "FAILURE", "pending": "QUEUED", "skipping": "SKIPPED",
             "cancel": "CANCELLED"}[bucket]
    return {"name": name, "state": state, "bucket": bucket, "workflow": workflow or WORKFLOW.get(name, "CI"),
            "event": event, "startedAt": started, "completedAt": ZERO if bucket == "pending" else started}


def green():
    return [check(n) for n in REQUIRED]


def pr(**over):
    data = {"number": 70, "title": "[FND-002] Continuous integration on every pull request",
            "state": "OPEN", "isDraft": False, "baseRefName": "dev",
            "headRefName": "story/FND-002-ci-pipeline", "headRefOid": "abc1234def", "mergeable": "MERGEABLE"}
    data.update(over)
    return data


class FakeGh:
    """Answers `gh pr view` / `gh pr checks` and records every call."""

    def __init__(self, data, checks, checks_exit=0, checks_out=None):
        self.data, self.checks, self.calls = data, checks, []
        self.checks_exit, self.checks_out = checks_exit, checks_out

    def __call__(self, args):
        self.calls.append(list(args))
        if args[:2] == ["pr", "view"]:
            return 0, json.dumps(self.data), ""
        if args[:2] == ["pr", "checks"]:
            out = self.checks_out if self.checks_out is not None else json.dumps(self.checks)
            return self.checks_exit, out, ""
        return 0, "", ""

    @property
    def merges(self):
        return [c for c in self.calls if c[:2] == ["pr", "merge"]]


def run(data=None, checks=None, **gh_opts):
    data = data or pr()
    gh, out = FakeGh(data, green() if checks is None else checks, **gh_opts), io.StringIO()
    with redirect_stdout(out), redirect_stderr(out):
        code = merge_pr.main([str(data["number"])], gh=gh)
    return code, out.getvalue(), gh


def others(*names):
    return [check(n) for n in REQUIRED if n not in names]


class Refuses(unittest.TestCase):
    def assertRefused(self, *must_mention, **kw):
        code, out, gh = run(**kw)
        self.assertEqual(code, 1, out)
        self.assertEqual(gh.merges, [], "nothing may be merged when refusing")
        for text in must_mention:
            self.assertIn(text, out)
        return out

    def test_failing(self):
        """AC-2: refuses when a required check is failing"""
        self.assertRefused("App checks", "failing", checks=others("App checks") + [check("App checks", "fail")])

    def test_running(self):
        """AC-2: refuses when a required check is still running"""
        self.assertRefused("Scaffold tests", "still running",
                           checks=others("Scaffold tests") + [check("Scaffold tests", "pending", started=ZERO)])

    def test_missing(self):
        """AC-2: refuses when a required check is missing"""
        self.assertRefused("PR policy", "missing", checks=others("PR policy"))

    def test_skipped_is_not_green(self):
        """AC-2: refuses when a required check was skipped or cancelled"""
        self.assertRefused("Scaffold tests", checks=others("Scaffold tests") + [check("Scaffold tests", "skipping")])
        self.assertRefused("App checks", checks=others("App checks") + [check("App checks", "cancel")])

    def test_only_cancelled_runs_refused(self):
        """AC-2: a check whose every run was cancelled is not green"""
        self.assertRefused("App checks", checks=others("App checks")
                           + [check("App checks", "cancel"), check("App checks", "cancel", started=ZERO)])

    def test_latest_run_failed(self):
        """AC-2: refuses when the latest run failed after an earlier pass"""
        self.assertRefused("PR policy", "failing",
                           checks=green() + [check("PR policy", "fail", started="2026-12-04T11:00:00Z")])

    def test_queued_rerun_after_pass(self):
        """AC-2: refuses when a re-run is queued (zero start time) after an earlier pass"""
        self.assertRefused("PR policy", "still running", checks=green() + [check("PR policy", "pending", started=ZERO)])
        self.assertRefused("PR policy", "still running", checks=green() + [check("PR policy", "pending", started="")])

    def test_release_push_green_pull_request_red(self):
        """AC-2: refuses a release when the pull_request run is red even if a later push run is green"""
        checks = green() + [check("App checks", "fail", started="2026-12-04T10:00:01Z"),
                            check("App checks", started="2026-12-04T10:00:02Z", event="push")]
        checks = [c for c in checks if not (c["name"] == "App checks" and c["bucket"] == "pass"
                                            and c["event"] == "pull_request")]
        out = self.assertRefused("App checks", "pull_request", data=pr(baseRefName="main", headRefName="dev"),
                                 checks=checks)
        self.assertIn("failing", out)

    def test_tie_prefers_failure(self):
        """AC-2: refuses when two runs of a check start at the same time and one failed"""
        self.assertRefused("App checks", checks=green() + [check("App checks", "fail")])

    def test_extra_check_failing(self):
        """AC-2: refuses when an extra non-required check is failing"""
        self.assertRefused("Lighthouse", "failing", checks=green() + [check("Lighthouse", "fail", workflow="Perf")])

    def test_names_every_problem(self):
        """AC-2: names every check that is not green, not just the first"""
        self.assertRefused("Plan integrity", "App checks", "PR policy", "Scaffold tests",
                           checks=[check("Plan integrity", "fail"), check("App checks", "pending", started=ZERO)])

    def test_pr_state(self):
        """AC-2: refuses when the PR is a draft, closed, merged, conflicting or not yet computed"""
        self.assertRefused("draft", data=pr(isDraft=True))
        self.assertRefused("CLOSED", data=pr(state="CLOSED"))
        self.assertRefused("MERGED", data=pr(state="MERGED"))
        self.assertRefused("conflict", data=pr(mergeable="CONFLICTING"))
        self.assertRefused("not computed", data=pr(mergeable="UNKNOWN"))

    def test_bad_replies(self):
        """AC-2: refuses cleanly when gh returns no JSON or the wrong shape"""
        self.assertRefused("Could not read checks", checks_exit=1, checks_out="no checks reported")
        self.assertRefused("Could not read checks", checks_out="{}")

    def test_bad_argument(self):
        """AC-2: refuses without a PR number and calls nothing"""
        gh, out = FakeGh(pr(), green()), io.StringIO()
        with redirect_stdout(out), redirect_stderr(out):
            code = merge_pr.main([], gh=gh)
        self.assertEqual(code, 1)
        self.assertEqual(gh.calls, [])


class Merges(unittest.TestCase):
    def assertMerged(self, method, **kw):
        code, out, gh = run(**kw)
        self.assertEqual(code, 0, out)
        self.assertEqual(len(gh.merges), 1, gh.calls)
        args, data = gh.merges[0], kw.get("data") or pr()
        self.assertEqual(args[2], str(data["number"]))
        self.assertIn(method, args)
        self.assertNotIn("--merge" if method == "--squash" else "--squash", args)
        self.assertIn("--match-head-commit", args)
        self.assertEqual(args[args.index("--match-head-commit") + 1], data["headRefOid"])
        self.assertIn("--delete-branch=false", args)
        return args

    def test_story_squash(self):
        """AC-3: squash-merges a green story PR, pinned to the head commit, keeping the branch"""
        self.assertMerged("--squash")

    def test_release_merge_commit(self):
        """AC-3: uses a merge commit for a dev into main release (push and pull_request runs both green)"""
        self.assertMerged("--merge", data=pr(baseRefName="main", headRefName="dev"),
                          checks=green() + [check(n, event="push") for n in REQUIRED if n != "PR policy"])

    def test_hotfix_squash(self):
        """AC-3: squash-merges a hotfix into main (only dev into main is a release)"""
        self.assertMerged("--squash", data=pr(baseRefName="main", headRefName="hotfix/urgent"))

    def test_latest_run_passed(self):
        """AC-3: uses the latest run when a check failed then passed"""
        self.assertMerged("--squash", checks=[check("PR policy", "fail", started="2026-12-04T09:00:00Z")] + green())

    def test_cancelled_run_superseded(self):
        """CI minutes: a run cancelled because a newer one replaced it (concurrency) is ignored when the
        same check has another run - even a cancelled one that never started"""
        self.assertMerged("--squash", checks=green() + [check("PR policy", "cancel", started=ZERO)])
        self.assertMerged("--squash", checks=green() + [check("App checks", "cancel", started="2026-12-04T11:00:00Z")])

    def test_pending_exit_code_with_json(self):
        """AC-3: still reads checks when gh exits non-zero but prints valid JSON"""
        self.assertMerged("--squash", checks_exit=8)

    def test_reads_the_pr_first(self):
        """AC-3: reads the PR and its checks before merging"""
        _, _, gh = run()
        self.assertEqual(gh.calls[0][:3], ["pr", "view", "70"])
        self.assertEqual(gh.calls[1][:3], ["pr", "checks", "70"])
        self.assertEqual(gh.calls[-1][:2], ["pr", "merge"])


if __name__ == "__main__":
    unittest.main()
