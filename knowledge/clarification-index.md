# Clarification index

| ID | Question | Status | Answer / assumption |
|---|---|---|---|
| C-001 | Does the owner serve one customer at a time, or do helpers allow parallel bookings? | **Open** | Assumed: capacity per slot is a setting, default 1 (story `set-capacity`). Update when the owner answers. |
| C-002 | Parlour name, logo, colours | Open | Placeholders until provided. |
| C-003 | Services, prices, durations, opening hours | Open | Sample data in the prototype until provided. |
| C-004 | Should guest booking stay available once Google sign-in exists? | Answered 2026-11-26 | Yes — both are supported. |
| C-005 | FND-001 §1 says "formatting" but no AC tested it. Is formatting enforced? | Answered 2026-11-26 | Yes — `npm run check` includes a Prettier check and the commit hook runs it, as in the reference repo (D-006). |
| C-006 | Where does the app live, and how does CI avoid requiring rules tests before Firebase exists? | Answered 2026-11-26 | In `web-ui/`, as in the reference repo. CI runs app checks once `web-ui/package.json` exists and rules tests once `firebase.json` exists (D-006). |
| C-007 | FND-002 AC-2 needs branch protection to block failing merges, which a free private repo cannot have (D-004). How is the merge blocked? | Answered 2026-12-04 | A safe-merge command, `python tools/run.py merge <PR>`, refuses unless every check is green, then merges with the required method and keeps the branch; it is the only documented way to merge. The repo stays private and free; the GitHub merge button is still possible, so this is enforced by process (D-004). FND-002 AC-2/V-1 reworded, V-3 added. |
