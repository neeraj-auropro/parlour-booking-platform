"""Go-live P5 (G6): firebase.json serves the built app from Firebase Hosting.

The app is a single-page app, so every route (/menu, /owner/requests, ...) must rewrite to /index.html;
/index.html, /sw.js and the manifest must not be cached (or phones keep an old service worker); hashed
files under /assets/ can be cached for a year. The emulators must still start Auth and Firestore only.

Run: python -m unittest discover -s tools/tests -v
"""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIREBASE = json.loads((ROOT / "firebase.json").read_text(encoding="utf-8"))
HOSTING = FIREBASE.get("hosting", {})
NO_CACHE = "no-cache"
YEAR = "public, max-age=31536000, immutable"


def header_rules(value):
    """The `source` globs whose Cache-Control is `value`."""
    return [
        h["source"]
        for h in HOSTING.get("headers", [])
        for kv in h["headers"]
        if kv["key"] == "Cache-Control" and kv["value"] == value
    ]


class HostingConfig(unittest.TestCase):
    def test_serves_the_vite_build(self):
        self.assertEqual(HOSTING.get("public"), "web-ui/dist")
        vite = (ROOT / "web-ui" / "vite.config.ts").read_text(encoding="utf-8")
        self.assertNotIn("outDir", vite, "the build must stay in web-ui/dist (Vite's default)")

    def test_every_route_rewrites_to_the_app(self):
        self.assertEqual(HOSTING.get("rewrites"), [{"source": "**", "destination": "/index.html"}])
        self.assertNotIn("cleanUrls", HOSTING)
        self.assertNotIn("redirects", HOSTING)

    def test_app_shell_service_worker_and_manifest_are_never_cached(self):
        self.assertEqual(
            header_rules(NO_CACHE),
            ["**/!(*.*)", "**/@(index.html|sw.js|manifest.webmanifest)"],
            "routes without a dot (/, /menu, /owner/...) and the three app files",
        )

    def test_hashed_assets_are_cached_for_a_year(self):
        self.assertEqual(header_rules(YEAR), ["/assets/**"])

    def test_nothing_private_is_uploaded(self):
        self.assertEqual(HOSTING.get("ignore"), ["firebase.json", "**/.*", "**/node_modules/**"])

    def test_emulators_still_start_auth_and_firestore_only(self):
        mjs = (ROOT / "web-ui" / "scripts" / "emulators.mjs").read_text(encoding="utf-8")
        self.assertRegex(mjs, re.compile(r"'--only',\s*'auth,firestore'"))
        self.assertNotIn("hosting", FIREBASE.get("emulators", {}))

    def test_rules_and_indexes_are_unchanged(self):
        self.assertEqual(FIREBASE["firestore"], {"rules": "firestore.rules", "indexes": "firestore.indexes.json"})


if __name__ == "__main__":
    unittest.main()
