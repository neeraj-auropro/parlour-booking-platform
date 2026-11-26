# Story template

Stories are **generated**, not written by hand, so every story has the same professional layout.

To add or change a story:

1. On a `plan/<topic>` branch, edit `tools/catalogue.py`:
   - add a `dict(slug=…, title=…, p=…, who=…, want=…, so=…, ac="""Given…When…Then…""", verify=[…], after=[…])`
     to the right feature (blank line between scenarios)
   - add cross-feature dependencies to `NEEDS`, and a screen to `STORY_SCREEN` if it differs from the feature's
2. `make generate && make lint-plan`
3. Open a PR into `develop`. After merge, `make issues` creates the GitHub issue.

See any file in `specs/*/*/*/*.story.md` for the rendered layout (10 sections), and
`CONTRIBUTING.md` §1 for what each section is for.
