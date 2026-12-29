"""Go-live P5 (G7, G2): `python tools/run.py deploy-web` builds the app for the real project and prints the
deploy command. It never deploys and never signs in: the person runs the printed command themself.

Run: python -m unittest discover -s tools/tests -v
"""
import importlib.util
import io
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

TOOLS = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("run_tasks", TOOLS / "run.py")
run = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(run)  # importing must not run a task


def web_dir(files):
    """A temporary web-ui/ with the given .env files and a package.json."""
    d = tempfile.TemporaryDirectory()
    p = Path(d.name)
    (p / "package.json").write_text("{}", encoding="utf-8")
    for name, text in files.items():
        (p / name).write_text(text, encoding="utf-8")
    return d, p


class BuildProjectId(unittest.TestCase):
    """The project ID `vite build` will use: Vite's production order, the shell's value first."""

    def test_reads_env_files_in_vite_order(self):
        d, p = web_dir({
            ".env": "VITE_FIREBASE_PROJECT_ID=demo-parlour\n",
            ".env.production": "# real\nVITE_FIREBASE_PROJECT_ID='parlour-a1'\n",
        })
        with d:
            self.assertEqual(run.build_project_id(p, {}), "parlour-a1")
            (p / ".env.production.local").write_text('VITE_FIREBASE_PROJECT_ID = "parlour-b2"\n', encoding="utf-8")
            self.assertEqual(run.build_project_id(p, {}), "parlour-b2")
            self.assertEqual(run.build_project_id(p, {"VITE_FIREBASE_PROJECT_ID": "parlour-c3"}), "parlour-c3")

    def test_missing_is_empty(self):
        d, p = web_dir({".env.example": "VITE_FIREBASE_PROJECT_ID=parlour-x\n"})
        with d:
            self.assertEqual(run.build_project_id(p, {}), "")


class DeployCommand(unittest.TestCase):
    def test_uses_the_pinned_firebase_tools_of_the_emulators(self):
        mjs = (TOOLS.parent / "web-ui" / "scripts" / "emulators.mjs").read_text(encoding="utf-8")
        self.assertIn(f"const FIREBASE_TOOLS = '{run.FIREBASE_TOOLS}'", mjs)
        self.assertEqual(
            run.deploy_command("parlour-a1"),
            ["npx", "--yes", run.FIREBASE_TOOLS, "deploy", "--only", "hosting,firestore", "--project", "parlour-a1"],
        )


class DeployWeb(unittest.TestCase):
    def call(self, p, argv, env=None):
        out = io.StringIO()
        with mock.patch.object(run, "WEB", p), mock.patch.object(run, "run_cmd", return_value=0) as cmd, \
                mock.patch.dict(run.os.environ, env or {}, clear=True), redirect_stdout(out):
            code = run.deploy_web(argv)
        return code, cmd, out.getvalue()

    def test_refuses_a_demo_or_missing_project_without_building(self):
        for files in ({}, {".env.production": "VITE_FIREBASE_PROJECT_ID=demo-parlour\n"}):
            d, p = web_dir(files)
            with d, self.subTest(files=files):
                code, cmd, out = self.call(p, [])
                self.assertEqual(code, 1)
                cmd.assert_not_called()
                self.assertIn(".env.production", out)

    def test_refuses_a_project_that_differs_from_the_build(self):
        d, p = web_dir({".env.production": "VITE_FIREBASE_PROJECT_ID=parlour-a1\n"})
        with d:
            code, cmd, out = self.call(p, ["--project", "parlour-zz"])
            self.assertEqual(code, 1)
            cmd.assert_not_called()
            self.assertIn("parlour-a1", out)

    def test_refuses_unknown_arguments(self):
        d, p = web_dir({".env.production": "VITE_FIREBASE_PROJECT_ID=parlour-a1\n"})
        with d:
            code, cmd, _ = self.call(p, ["--force"])
            self.assertEqual(code, 2)
            cmd.assert_not_called()

    def test_builds_then_only_prints_the_deploy_command(self):
        d, p = web_dir({".env.production": "VITE_FIREBASE_PROJECT_ID=parlour-a1\n"})
        with d:
            code, cmd, out = self.call(p, ["--project", "parlour-a1"])
            self.assertEqual(code, 0)
            cmd.assert_called_once_with(["npm", "run", "build"], p)  # the build is the only command run
            self.assertIn(" ".join(run.deploy_command("parlour-a1")), out)
            self.assertIn("Nothing was deployed", out)

    def test_a_failed_build_prints_no_command(self):
        d, p = web_dir({".env.production": "VITE_FIREBASE_PROJECT_ID=parlour-a1\n"})
        with d, mock.patch.object(run, "WEB", p), mock.patch.object(run, "run_cmd", return_value=3), \
                mock.patch.dict(run.os.environ, {}, clear=True), redirect_stdout(io.StringIO()) as out:
            self.assertEqual(run.deploy_web([]), 3)
            self.assertNotIn("deploy --only", out.getvalue())


if __name__ == "__main__":
    unittest.main()
