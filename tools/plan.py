"""Shared model of the plan. Every tool imports this, so keys, dependencies and
status are computed in exactly one place.
"""
from dataclasses import dataclass, field
from pathlib import Path

import catalogue as C

ROOT = Path(__file__).resolve().parent.parent
TIER_ORDER = ["S0", "S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9"]


@dataclass
class Story:
    key: str
    slug: str
    title: str
    priority: str
    persona: str
    want: str
    so: str
    ac: list            # [(id, gherkin text)]
    traps: list         # [(id, text)]
    after: list         # same-feature slugs
    needs: list         # cross-feature slugs
    module: dict
    feature: dict
    kind: list
    screen: str | None
    deps: list = field(default_factory=list)       # all story slugs this needs merged first
    unblocks: list = field(default_factory=list)   # story slugs that need this

    @property
    def tier(self):
        return self.module["tier"]

    @property
    def branch(self):
        return f"story/{self.key}-{self.slug}"

    @property
    def rel_dir(self):
        return f"{self.module['slug']}/{self.feature['slug']}/{self.slug}"

    @property
    def story_path(self):
        return f"specs/{self.rel_dir}/{self.slug}.story.md"

    @property
    def review_path(self):
        return f"execution/{self.rel_dir}/{self.slug}.implementation.review.md"

    @property
    def demo_path(self):
        return f"mocks/stories/{self.key}-{self.slug}.html"

    @property
    def issue_title(self):
        return f"[{self.key}] {self.title}"

    def built(self, root=ROOT):
        p = root / self.review_path
        return p.exists() and "**Status**: Done" in p.read_text(encoding="utf-8")


def _split_ac(text):
    blocks = [b.strip() for b in text.strip().split("\n\n") if b.strip()]
    return [(f"AC-{i}", b) for i, b in enumerate(blocks, 1)]


def load():
    stories, by_slug = [], {}
    for m in C.MODULES:
        n = 0
        code = C.MODULE_CODE[m["slug"]]
        for f in m["features"]:
            meta = C.FEATURE_META[f["slug"]]
            for s in f["stories"]:
                n += 1
                while n in C.RETIRED_NUMBERS.get(m["slug"], []):
                    n += 1  # a moved story's old number is never reused (C-020)
                st = Story(
                    key=f"{code}-{n:03d}", slug=s["slug"], title=s["title"], priority=s["p"],
                    persona=s["who"], want=s["want"], so=s["so"], ac=_split_ac(s["ac"]),
                    traps=[(f"V-{i}", v) for i, v in enumerate(s["verify"], 1)],
                    after=list(s["after"]), needs=list(C.NEEDS.get(s["slug"], [])),
                    module=m, feature=f,
                    kind=C.STORY_KIND.get(s["slug"], meta["kind"]),
                    screen=C.STORY_SCREEN.get(s["slug"], meta["screen"]),
                )
                stories.append(st)
                by_slug[st.slug] = st
    for st in stories:
        st.deps = list(dict.fromkeys(st.after + st.needs))
    for st in stories:
        for d in st.deps:
            if d in by_slug:
                by_slug[d].unblocks.append(st.slug)
    return stories, by_slug


def module_done(module_slug, stories, root=ROOT):
    return all(s.built(root) for s in stories if s.module["slug"] == module_slug)


def readiness(st, stories, by_slug, root=ROOT):
    """Return (state, waiting_on) where state is BUILT, READY or BLOCKED."""
    if st.built(root):
        return "BUILT", []
    waiting = [f"{by_slug[d].key} {d}" for d in st.deps if not by_slug[d].built(root)]
    for dm in st.module["depends"]:
        if not module_done(dm, stories, root):
            waiting.append(f"module {dm}")
    return ("BLOCKED" if waiting else "READY"), waiting


# Standard checks added to every story's verification checklist, by kind of work.
STANDARD_CHECKS = {
    "ui": [
        "Matches the prototype screen: layout, copy, spacing and tokens (screenshots attached to the PR)",
        "Loading, empty, error and success states are all implemented and demonstrated",
        "Works at 360 px wide on Android Chrome and on iPhone Safari (Playwright mobile viewports)",
        "No console errors or warnings; no layout shift while loading",
        "Fully usable by keyboard; every control has an accessible name; focus is visible",
        "Respects reduced motion; text contrast meets WCAG AA in light and dark themes",
    ],
    "data": [
        "Firestore rules updated in the same PR as the code that needs them",
        "Rules tests pass for signed out, guest, customer, another customer and owner",
        "Every state change that depends on current data runs in a transaction",
        "Timestamps are server timestamps; nothing trusts the phone clock",
        "No personal data (names, phone numbers) in publicly readable documents",
    ],
    "job": [
        "Idempotent: running the job twice for the same event sends or changes nothing extra (tested)",
        "Uses server time in Asia/Kolkata for every time decision",
        "Failures are logged and retried; nothing fails silently",
        "Secrets are read only from Worker secrets; none in the repo or the web app",
    ],
    "infra": [
        "Works from a clean clone using only the documented commands",
        "No secrets, keys or personal data committed",
        "README or CONTRIBUTING updated for any new command or setup step",
    ],
}

PROCESS_CHECKS = [
    "Issue was READY (all dependencies merged) when work started — `make check-deps` output in the PR",
    "Branch is named exactly as in this story and was cut from the latest `dev`",
    "Implementation plan was written in the review file and approved before coding",
    "Every AC and V item has a test whose title starts with its ID, and each test failed before the change",
    "In `web-ui/`: `npm run check` and build pass locally (and rules tests, once `firebase.json` exists); output pasted in the review",
    "No changes outside this story's scope; any deviation is recorded as a clarification and approved",
    "Implementation review complete with `**Status**: Done`",
    "PR uses the template, links the issue with `Closes #…`, and all CI checks are green",
    "PR reviewed with `/review-pr` (and by a second person where possible) before merging",
]
