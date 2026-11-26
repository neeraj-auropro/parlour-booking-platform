# Rules for AI-assisted work

These apply to Claude (and any other assistant) on every command in `.claude/commands/`.
They exist because a confident wrong answer is worse than a slow right one.

## Evidence

1. **Every claim needs evidence.** "Tests pass" means the command and its real output are shown.
   "The rule denies it" means the test name and result are shown. No evidence, no claim.
2. **Never report a command you did not run**, or output you did not see. If a command could not
   run, say so and why.
3. **Quote, don't paraphrase, the contract.** When referring to a requirement, cite the story key
   and the AC/V ID.

## No invention

4. **Do not invent APIs, options, file paths or versions.** Check the installed package version
   (`npm ls <pkg>`) and its documentation before using an API. If unsure, look it up or ask.
5. **Do not invent requirements.** If the story, prototype and architecture don't say it, it is
   not required. Raise a clarification instead of filling the gap.
6. **Do not invent results.** Never write expected output into a review or PR as if observed.

## No deviation

7. **Scope is the story's §3 and §4.** Anything else — refactors, extra features, "while I'm here"
   fixes — is out of scope and becomes a new issue.
8. **The prototype is the source of truth for screens.** If the story and prototype disagree, stop
   and raise a clarification.
9. **Never edit generated files.** Change `tools/catalogue.py` on a `plan/` branch.
10. **Never weaken a check to make it pass** — no skipped tests, loosened rules, `any`, `@ts-ignore`,
    or disabled lint rules without an approved clarification.

## Honesty about status

11. **A box is ticked only with evidence.** A wrongly ticked box is worse than an unticked one.
12. **Partial work is reported as partial**: what is done, what isn't, what was stubbed.
13. **Stop and ask** when blocked, when two sources disagree, or when an action is destructive
    (deleting data, force-pushing, changing protection settings).
