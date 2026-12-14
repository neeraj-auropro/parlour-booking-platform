"""CI minutes: the scaffold tests (slow: they npm ci in a fresh clone) run only when a change can affect
what they test - the project setup - not on every app change, which App checks already test from a
clean checkout. Pure function over the list of changed paths; no git needed.

Run: python -m unittest discover -s tools/tests -v
"""
import importlib.util
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("scaffold_changed", ROOT / "tools" / "scaffold-changed.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class ScaffoldChanged(unittest.TestCase):
    def test_setup_files_run_the_scaffold_tests(self):
        """Each kind of setup file, alone among app changes, makes the scaffold tests run"""
        for path in [
            "web-ui/package.json",
            "web-ui/package-lock.json",
            "web-ui/.nvmrc",
            "web-ui/tsconfig.json",
            "web-ui/tsconfig.app.json",
            "web-ui/eslint.config.js",
            "web-ui/.prettierrc.json",
            "web-ui/.prettierignore",
            "web-ui/vite.config.ts",
            "web-ui/vitest.scaffold.config.ts",
            "web-ui/tests/scaffold/fresh-clone.test.ts",
            ".pre-commit-config.yaml",
            "tools/run.py",
            ".github/workflows/ci.yml",
            "tools/scaffold-changed.py",
        ]:
            with self.subTest(path=path):
                self.assertTrue(mod.scaffold_changed(["web-ui/src/App.tsx", path]))

    def test_app_and_plan_changes_skip_them(self):
        """A story's usual changes - app code, its tests, rules, docs, plan - do not"""
        self.assertFalse(
            mod.scaffold_changed(
                [
                    "web-ui/src/booking/BookingStatus.tsx",
                    "web-ui/src/booking/status.test.tsx",
                    "web-ui/tests/rules/reschedule.test.ts",
                    "web-ui/e2e/reschedule.spec.ts",
                    "firestore.rules",
                    "knowledge/clarification-index.md",
                    "specs/STORY-INDEX.md",
                    "execution/booking/x/x.implementation.review.md",
                    "worker/src/index.ts",
                ]
            )
        )

    def test_nothing_known_runs_them(self):
        """When the changed files can't be listed (empty input), run them - never skip blind"""
        self.assertTrue(mod.scaffold_changed([]))

    def test_windows_separators_and_blank_lines(self):
        self.assertTrue(mod.scaffold_changed(["", "web-ui\\package.json", ""]))
        self.assertFalse(mod.scaffold_changed(["web-ui/src/main.tsx", "  "]))

    def test_output_for_github(self):
        """CI reads exactly `run=true` / `run=false` from stdout (anything else would skip every step)"""
        script = str(ROOT / "tools" / "scaffold-changed.py")
        cases = [("web-ui/package.json\n", "run=true"), ("web-ui/src/App.tsx\n", "run=false"), ("", "run=true")]
        for stdin, want in cases:
            with self.subTest(stdin=stdin):
                r = subprocess.run([sys.executable, script], input=stdin, capture_output=True, text=True)
                self.assertEqual(r.returncode, 0)
                self.assertEqual(r.stdout, want + "\n")


if __name__ == "__main__":
    unittest.main()
