"""AC-2 / AC-3: the safe-merge command (tools/merge-pr.py, C-007). GitHub is replaced by a fake,
so these tests never touch the network or a real pull request.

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

REQUIRED = ["Plan integrity", "PR policy", "App checks", "Scaffold tests"]


def check(name, status="COMPLETED", conclusion="SUCCESS", started="2026-12-04T10:00:00Z"):
    return {"__typename": "CheckRun", "name": name, "status": status,
            "conclusion": conclusion if status == "COMPLETED" else "", "startedAt": started}


def pr(**over):
    data = {"number": 70, "title": "[FND-002] Continuous integration on every pull request",
            "state": "OPEN", "isDraft": False, "baseRefName": "dev",
            "headRefName": "story/FND-002-ci-pipeline", "headRefOid": "abc1234def",
            "mergeable": "MERGEABLE", "statusCheckRollup": [check(n) for n in REQUIRED]}
    data.update(over)
    return data


class FakeGh:
    """Answers `gh pr view` with the given PR and records every call."""

    def __init__(self, data):
        self.data, self.calls = data, []

    def __call__(self, args):
        self.calls.append(list(args))
        if args[:2] == ["pr", "view"]:
            return 0, json.dumps(self.data), ""
        return 0, "", ""

    @property
    def merges(self):
        return [c for c in self.calls if c[:2] == ["pr", "merge"]]


def run(data):
    gh, out = FakeGh(data), io.StringIO()
    with redirect_stdout(out), redirect_stderr(out):
        code = merge_pr.main([str(data["number"])], gh=gh)
    return code, out.getvalue(), gh


def with_checks(*checks):
    return pr(statusCheckRollup=list(checks))


class Refuses(unittest.TestCase):
    def assertRefused(self, data, *must_mention):
        code, out, gh = run(data)
        self.assertEqual(code, 1, out)
        self.assertEqual(gh.merges, [], "nothing may be merged when refusing")
        for text in must_mention:
            self.assertIn(text, out)
        return out

    def test_failing(self):
        """AC-2: refuses when a required check is failing"""
        self.assertRefused(with_checks(*[check(n) for n in REQUIRED[:2]],
                                       check("App checks", conclusion="FAILURE"), check("Scaffold tests")),
                           "App checks", "failing")

    def test_running(self):
        """AC-2: refuses when a required check is still running"""
        self.assertRefused(with_checks(*[check(n) for n in REQUIRED[:3]],
                                       check("Scaffold tests", status="IN_PROGRESS")),
                           "Scaffold tests", "still running")

    def test_missing(self):
        """AC-2: refuses when a required check is missing"""
        self.assertRefused(with_checks(*[check(n) for n in REQUIRED if n != "PR policy"]),
                           "PR policy", "missing")

    def test_skipped_is_not_green(self):
        """AC-2: refuses when a required check was skipped or neutral"""
        self.assertRefused(with_checks(*[check(n) for n in REQUIRED[:3]],
                                       check("Scaffold tests", conclusion="SKIPPED")),
                           "Scaffold tests")

    def test_latest_run_failed(self):
        """AC-2: refuses when the latest run failed after an earlier pass"""
        self.assertRefused(with_checks(*[check(n) for n in REQUIRED],
                                       check("PR policy", conclusion="FAILURE", started="2026-12-04T11:00:00Z")),
                           "PR policy", "failing")

    def test_extra_check_failing(self):
        """AC-2: refuses when an extra non-required check is failing"""
        self.assertRefused(with_checks(*[check(n) for n in REQUIRED], check("Lighthouse", conclusion="FAILURE")),
                           "Lighthouse", "failing")

    def test_names_every_problem(self):
        """AC-2: names every check that is not green, not just the first"""
        self.assertRefused(with_checks(check("Plan integrity", conclusion="FAILURE"),
                                       check("App checks", status="QUEUED")),
                           "Plan integrity", "App checks", "PR policy", "Scaffold tests")

    def test_pr_state(self):
        """AC-2: refuses when the PR is a draft, closed or conflicting"""
        self.assertRefused(pr(isDraft=True), "draft")
        self.assertRefused(pr(state="CLOSED"), "CLOSED")
        self.assertRefused(pr(state="MERGED"), "MERGED")
        self.assertRefused(pr(mergeable="CONFLICTING"), "conflict")

    def test_bad_argument(self):
        """AC-2: refuses without a PR number and calls nothing"""
        gh, out = FakeGh(pr()), io.StringIO()
        with redirect_stdout(out), redirect_stderr(out):
            code = merge_pr.main([], gh=gh)
        self.assertEqual(code, 1)
        self.assertEqual(gh.calls, [])


class Merges(unittest.TestCase):
    def assertMerged(self, data, method):
        code, out, gh = run(data)
        self.assertEqual(code, 0, out)
        self.assertEqual(len(gh.merges), 1, gh.calls)
        args = gh.merges[0]
        self.assertEqual(args[2], str(data["number"]))
        self.assertIn(method, args)
        self.assertNotIn("--merge" if method == "--squash" else "--squash", args)
        self.assertIn("--match-head-commit", args)
        self.assertEqual(args[args.index("--match-head-commit") + 1], data["headRefOid"])
        self.assertIn("--delete-branch=false", args)
        return args

    def test_story_squash(self):
        """AC-3: squash-merges a green story PR, pinned to the head commit, keeping the branch"""
        self.assertMerged(pr(), "--squash")

    def test_release_merge_commit(self):
        """AC-3: uses a merge commit for a dev into main release"""
        self.assertMerged(pr(baseRefName="main", headRefName="dev"), "--merge")

    def test_hotfix_squash(self):
        """AC-3: squash-merges a hotfix into main (only dev into main is a release)"""
        self.assertMerged(pr(baseRefName="main", headRefName="hotfix/urgent"), "--squash")

    def test_latest_run_passed(self):
        """AC-3: uses the latest run when a check failed then passed"""
        self.assertMerged(with_checks(check("PR policy", conclusion="FAILURE", started="2026-12-04T09:00:00Z"),
                                      *[check(n) for n in REQUIRED]), "--squash")

    def test_reads_the_pr_first(self):
        """AC-3: reads the PR with gh pr view before merging"""
        _, _, gh = run(pr())
        self.assertEqual(gh.calls[0][:3], ["pr", "view", "70"])
        self.assertEqual(gh.calls[-1][:2], ["pr", "merge"])


if __name__ == "__main__":
    unittest.main()
