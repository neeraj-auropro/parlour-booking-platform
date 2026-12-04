<!-- Story PRs: title = "[KEY] Story title". Branch = story/<KEY>-<slug>. Target = dev. -->

## Story

- **Key**: <!-- e.g. BKG-003 -->
- Closes #<!-- issue number; keep "Closes #N" plain (no bold): PR policy and GitHub only recognise it that way -->
- **Story file**: <!-- specs/.../<slug>.story.md -->
- **Implementation review**: <!-- execution/.../<slug>.implementation.review.md -->

## What changed

<!-- 2–5 sentences. What the user can now do, and the approach taken. -->

## Evidence

<details><summary>make check-deps (story was READY when work started)</summary>

```
paste output
```
</details>

<details><summary>web-ui/: npm run check · build · rules tests (once firebase.json exists)</summary>

```
paste output
```
</details>

## Screenshots

<!-- UI stories: 360 px Android + iPhone, light and dark, every state (loading, empty, error, success). -->

## Deviations from the story

<!-- "None", or each deviation with the clarification ID that approved it. Unapproved deviations block merge. -->
None

## Verification checklist

<!-- Paste §9 of the story here (or use "Copy checklist as markdown" on the demo page).
     CI fails while any box is unticked. Tick only what has evidence above or in the review. -->

## Reviewer

- [ ] Read the story file and demo page before the diff
- [ ] Every AC and V item maps to a test with its ID in the title, and the test asserts the behaviour (not just that code runs)
- [ ] No scope beyond the story; deviations are approved
- [ ] Security rules and data access reviewed line by line
- [ ] `/review-pr` findings resolved
