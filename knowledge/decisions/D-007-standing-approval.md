# D-007: Standing approval to build stories back to back

**Date**: 2026-12-04 · **Status**: Accepted · **Decided by**: Mala Neeraj Srinivas (in chat)

The person asked for the stories to be built one after another, with a report once there is a
part of the web app they can actually try. They gave **standing approval** for each story's
plan, verification and merge, so the AI does not stop at those gates.

What does **not** change (docs/AI-RULES.md still binds):

- Every story still gets a written plan in its review file, tests first and seen failing,
  evidence for every §9 item, `/review-pr`, and a merge only through
  `python tools/run.py merge <N>` with every check green (C-007).
- Each review records: "Approved under the standing approval of 2026-12-04 (D-007)".
- The AI still **stops and asks** for: two sources disagreeing or anything unclear; anything
  outside a story's scope; anything that costs money or needs a card; creating accounts or
  signing in (Firebase, Cloudflare, Google); anything irreversible beyond the story itself;
  publishing the app.

Revoke or narrow this at any time by saying so; record the change here.
