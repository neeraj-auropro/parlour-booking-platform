---
description: Step 7 — review a story PR in depth and post findings
argument-hint: <PR number>
---

# Review a PR

Read and follow `docs/AI-RULES.md`. Review as a strict senior engineer who did not write this code.

## Load
`gh pr view <N> --json title,body,headRefName,baseRefName,files,statusCheckRollup`, then the story
file for the key in the title, its demo page, the review file, and `gh pr diff <N>`.

## Check
1. **Contract** — every AC and V item has a test with its ID; read each test and confirm it asserts
   the Gherkin outcome. Flag weak assertions.
2. **Scope** — every changed file is justified by the plan; nothing extra.
3. **Correctness** — edge cases: empty data, two users at once, slow network, time zones,
   midnight, repeated taps, back button, signed-out state.
4. **Security** — every rule change: who can read, who can write, can a customer reach someone
   else's data or change her role? Secrets anywhere in the diff?
5. **Quality** — matches prototype; loading/empty/error states; accessibility; no console noise.
6. **Evidence** — PR evidence matches CI results; checklist ticks are backed by the review file.

## Report
Post findings with `gh pr review <N> --comment --body-file <file>`, grouped as
**Blocking** (must fix before merge), **Should fix**, **Note**. Each finding cites file and line.

If there are no blocking findings, say so plainly and tell the person they may tick the Reviewer
section and merge with `python tools/run.py merge <N>` (never GitHub's merge button; D-004,
C-007). Never merge yourself unless explicitly told to.
