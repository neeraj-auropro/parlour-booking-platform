"""Per-worktree ports (chore): `python tools/run.py <task> --port-base N|auto` sets PARLOUR_PORT_BASE
for the task (web-ui/scripts/ports.mjs), so several worktrees can run the emulators at once.

Run: python -m unittest discover -s tools/tests -v
"""
import importlib.util
import unittest
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("run_tasks", TOOLS / "run.py")
run = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(run)  # importing must not run a task


class PortBase(unittest.TestCase):
    def test_no_option_leaves_args_and_env_alone(self):
        self.assertEqual(run.split_port_base(["fe-e2e", "--grep", "x"]), (["fe-e2e", "--grep", "x"], None))

    def test_option_is_taken_out_in_both_spellings(self):
        self.assertEqual(run.split_port_base(["fe-e2e", "--port-base", "auto"]), (["fe-e2e"], "auto"))
        self.assertEqual(run.split_port_base(["fe-rules", "--port-base=21000", "-x"]), (["fe-rules", "-x"], "21000"))

    def test_bad_values_are_refused(self):
        for bad in (["fe-e2e", "--port-base"], ["fe-e2e", "--port-base", "abc"], ["fe-e2e", "--port-base=80"],
                    ["fe-e2e", "--port-base", "65530"]):
            with self.subTest(bad=bad), self.assertRaises(SystemExit):
                run.split_port_base(bad)

    def test_emulator_tasks_run_the_npm_scripts(self):
        self.assertEqual(run.FE_TASKS["fe-rules"], ["npm", "run", "test:rules", "--"])
        self.assertEqual(run.FE_TASKS["fe-e2e"], ["npm", "run", "test:e2e", "--"])
        self.assertEqual(run.FE_TASKS["ports"], ["npm", "run", "--silent", "ports"])


if __name__ == "__main__":
    unittest.main()
