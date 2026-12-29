"""AC-1 / V-2 / V-3 (FND-002): what CI runs, that it needs no secrets, and that the docs name the
safe-merge command. Reads the committed workflow and doc files as text (no YAML library needed).

Run: python -m unittest discover -s tools/tests -v
"""
import importlib.util
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = ROOT / ".github" / "workflows"


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def jobs(text):
    """Map each job's check name (its `name:`, or its id when it has none, as GitHub shows it) to
    the text of that job."""
    body = text.split("\njobs:\n", 1)[1]
    blocks = re.split(r"\n(?=  [A-Za-z0-9_-]+:\s*\n)", "\n" + body)
    out = {}
    for block in blocks:
        job_id = re.match(r"\s*([A-Za-z0-9_-]+):\s*\n", block)
        if not job_id:
            continue
        m = re.search(r"^    name: (.+)$", block, re.M)
        out[m.group(1).strip() if m else job_id.group(1)] = block
    return out


CI, POLICY = read(".github/workflows/ci.yml"), read(".github/workflows/pr-policy.yml")
CI_JOBS, POLICY_JOBS = jobs(CI), jobs(POLICY)


class Ci(unittest.TestCase):
    def test_every_check(self):
        """AC-1: every check runs on pull requests into dev and main and reports on the PR"""
        for name, text in [("ci.yml", CI), ("pr-policy.yml", POLICY)]:
            self.assertRegex(text, r"on:\s*\n\s+pull_request:", name)
            self.assertIn("branches: [dev, main]", text, name)
        self.assertIn("PR policy", POLICY_JOBS)
        for job in ["Plan integrity", "App checks", "Scaffold tests", "Worker checks"]:
            self.assertIn(job, CI_JOBS, f"ci.yml has no job named {job}")

        plan = CI_JOBS["Plan integrity"]
        for step in ["make lint-plan", "make generate", "git diff --exit-code", "unittest discover -s tools/tests"]:
            self.assertIn(step, plan, f"Plan integrity does not run {step}")

        app = CI_JOBS["App checks"]
        for step in ["npm ci", "npm run check", "npm run build:check", "npm run test:rules", "npm run test:e2e", "playwright install"]:
            self.assertIn(step, app, f"App checks does not run {step}")
        self.assertIn("hashFiles('firebase.json') != ''", app, "rules tests must start once firebase.json exists")

        scaffold = CI_JOBS["Scaffold tests"]
        worker = CI_JOBS["Worker checks"]
        for step in ["npm ci", "npm run check", "node-version-file: worker/.nvmrc"]:
            self.assertIn(step, worker, f"Worker checks is missing {step}")
        for step in ["npm run test:scaffold", "pre-commit", "fetch-depth: 0", "node-version-file: web-ui/.nvmrc"]:
            self.assertIn(step, scaffold, f"Scaffold tests is missing {step}")

    def test_minutes_saved(self):
        """CI minutes: a newer CI run for the same PR or branch cancels the older one; the scaffold tests
        run in full only when setup files changed, on release PRs and on main, still reporting as a check"""
        for name, text, key in [("ci.yml", CI, r" \|\| github\.ref"), ("pr-policy.yml", POLICY, "")]:
            self.assertRegex(text, r"\nconcurrency:\n\s+group: .*github\.event\.pull_request\.number" + key, name)
            self.assertIn("cancel-in-progress: true", text, name)
        scaffold = CI_JOBS["Scaffold tests"]
        self.assertNotRegex(scaffold, r"^    if:", "the job itself must always run and report")
        self.assertIn("python tools/scaffold-changed.py", scaffold)
        self.assertIn("refs/heads/main", scaffold, "pushes to main must always run the scaffold tests")
        self.assertIn("github.base_ref", scaffold, "release PRs into main must run them in full")
        steps = scaffold.split("\n      - ")
        for step in ["setup-node", "npm ci", "npm run test:scaffold", "name: Install pre-commit"]:
            block = next(b for b in steps if step in b)
            self.assertIn("steps.scope.outputs.run == 'true'", block, f"{step} must wait on the decision")

    def test_repo_hooks_always_run(self):
        """The repo-wide hooks (secrets, .env files, large files, YAML/JSON, whitespace) run on every PR,
        also when the scaffold tests are skipped; only the app hooks, which App checks covers, are left out"""
        scaffold = CI_JOBS["Scaffold tests"]
        block = next(b for b in scaffold.split("\n      - ") if "pre_commit run --all-files" in b)
        self.assertIn("steps.scope.outputs.run != 'true'", block)
        self.assertIn("SKIP: fe-prettier,fe-eslint,fe-typecheck,fe-unit-tests", block)
        for stage in ["pre-commit", "pre-push"]:
            self.assertIn(f"--hook-stage {stage}", block)

    def test_merge_command_requires_ci_jobs(self):
        """AC-2: the merge command requires exactly the checks CI defines"""
        spec = importlib.util.spec_from_file_location("merge_pr", ROOT / "tools" / "merge-pr.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        self.assertEqual(set(mod.REQUIRED_CHECKS), set(CI_JOBS) | set(POLICY_JOBS))

    def test_no_secrets(self):
        """V-2: CI needs no secrets beyond the built-in GITHUB_TOKEN"""
        used = set()
        for wf in WORKFLOWS.glob("*.yml"):
            text = wf.read_text(encoding="utf-8")
            used |= set(re.findall(r"secrets\.([A-Za-z0-9_]+)", text))
            for word in ["service-account", "serviceAccount", ".env"]:
                self.assertNotIn(word, text, f"{wf.name} mentions {word}")
        self.assertLessEqual(used, {"GITHUB_TOKEN"})


class Docs(unittest.TestCase):
    def test_merge_command_documented(self):
        """V-3: WORKFLOW and CONTRIBUTING name the merge command as the only way to merge"""
        workflow, contributing = read("docs/WORKFLOW.md"), read("CONTRIBUTING.md")
        for name, text in [("docs/WORKFLOW.md", workflow), ("CONTRIBUTING.md", contributing)]:
            self.assertIn("python tools/run.py merge", text, name)
        self.assertNotIn("GitHub: *Squash and merge*", workflow)
        self.assertRegex(workflow, r"(?i)never use github's\s+merge button")


if __name__ == "__main__":
    unittest.main()
