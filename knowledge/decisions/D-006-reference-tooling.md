# D-006: Frontend layout and local checks copied from the reference repository

**Date**: 2026-11-26 · **Status**: Accepted

The person asked for this repository to work like `auropro-hyd/predictive-maint-platform`. After
comparing the two, they chose to copy its **pre-commit hooks, `web-ui/` folder and `fe-*` targets**,
and to keep this repository's GitHub Actions, branch/PR naming and story process.

Copied:

- `.pre-commit-config.yaml`: pre-commit-hooks fixers and checks, gitleaks, forbid-`.env`, and the
  frontend hooks (Prettier and ESLint on commit; `tsc` and Vitest on push).
- The app lives in `web-ui/`, with the reference's `web-ui/.prettierrc.json` unchanged.
- `fe-install`, `fe-lint`, `fe-format`, `fe-format-check`, `fe-typecheck`, `fe-test`, `fe-coverage`
  and `pre-commit-install`, with the same rule: skip until `web-ui/package.json` exists, fail if it
  exists but dependencies are not installed.

Adapted:

- Hooks call `python tools/run.py fe-…` instead of `make fe-…`; the person is on Windows without make.
  The Makefile has the same targets for anyone who has make.
- Python hooks (ruff, mypy, import-linter) are not copied: there is no Python application here.
- SonarQube is not copied: it needs a server, which breaks D-001.
- CI follows the same skip rule: app checks run in `web-ui/` once it exists; rules tests and Java
  only once `firebase.json` exists (FND-006/007). This removed the conflict where adding
  `package.json` in FND-001 would have made CI require `npm run test:rules` before Firebase existed.

FND-001 changed with it (C-005, C-006): the scaffold is in `web-ui/`, `npm run check` includes a
Prettier check, and `npm run build` is part of AC-1.
