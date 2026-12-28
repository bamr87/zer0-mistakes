#!/usr/bin/env python3
"""Unit tests for scripts/ci/site_diff.py, the site-diff workflow's comparer.

Each test writes two tiny built sites into a temporary directory and checks the
report. The cases are the ones the workflow depends on:

  * two builds of the same source compare equal once build noise (timestamps,
    cache busters, build stamps, SHAs) is normalised away;
  * a change is classified as text, markup or metadata from the HTML alone;
  * a stylesheet change escalates to "global" evidence and still names pages
    to look at, one per template;
  * a missing build directory is an error, never "nothing changed".

Standard library only:

    python3 scripts/ci/test_site_diff.py
"""
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_diff  # noqa: E402


def page(body: str, title: str = "T", head: str = "", main_class: str = "doc") -> str:
    return (
        f"<!doctype html><html><head><title>{title}</title>{head}</head>"
        f'<body><nav class="top"></nav><main class="{main_class}"><div class="wrap">{body}</div></main></body></html>'
    )


class SiteDiffTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.base, self.head = root / "base", root / "head"

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, side: Path, files: dict[str, str]):
        for rel, text in files.items():
            p = side / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(text, encoding="utf-8")

    def both(self, files: dict[str, str]):
        self.write(self.base, files)
        self.write(self.head, files)

    def report(self) -> dict:
        result = site_diff.compare(self.base, self.head, site_diff.Normaliser([]))
        return {**result, "evidence": site_diff.decide(result)}

    def test_build_noise_is_not_a_change(self):
        self.write(self.base, {
            "index.html": page('<p>Hi</p><code>Dec 17, 17:54</code><script src="/a.js?v=1797530063"></script>'),
            "feed.xml": "<updated>2026-12-17T17:54:01+00:00</updated>",
        })
        self.write(self.head, {
            "index.html": page('<p>Hi</p><code>Dec 17, 17:56</code><script src="/a.js?v=1797530185"></script>'),
            "feed.xml": "<updated>2026-12-17T17:56:44+00:00</updated>",
        })
        r = self.report()
        self.assertEqual(r["pages"], [])
        self.assertEqual(r["files"], [])
        self.assertEqual(r["noise"], 2)
        self.assertEqual(r["evidence"]["level"], "none")

    def test_change_kinds(self):
        self.both({f"p{i}/index.html": page(f"<p>same {i}</p>") for i in range(10)})
        self.write(self.base, {
            "text/index.html": page("<p>old words</p>"),
            "markup/index.html": page('<p class="a">same</p>'),
            "meta/index.html": page("<p>same</p>", head='<meta name="description" content="old">'),
        })
        self.write(self.head, {
            "text/index.html": page("<p>new words</p>"),
            "markup/index.html": page('<p class="b">same</p>'),
            "meta/index.html": page("<p>same</p>", head='<meta name="description" content="new">'),
            "added/index.html": page("<p>brand new</p>"),
        })
        r = self.report()
        kinds = {p["url"]: p["change"] for p in r["pages"]}
        self.assertEqual(kinds, {"/text/": "text", "/markup/": "markup", "/meta/": "metadata", "/added/": "added"})
        self.assertEqual(r["evidence"]["level"], "pages")
        # All four share one template, so one page stands for them; markup first.
        self.assertEqual([x["url"] for x in r["evidence"]["representatives"]], ["/markup/"])

    def test_metadata_only_needs_no_evidence(self):
        self.write(self.base, {"index.html": page("<p>x</p>", head='<meta property="og:image" content="/a.svg">')})
        self.write(self.head, {"index.html": page("<p>x</p>", head='<meta property="og:image" content="/a.png">')})
        r = self.report()
        self.assertEqual([p["change"] for p in r["pages"]], ["metadata"])
        self.assertEqual(r["evidence"]["level"], "none")

    def test_stylesheet_change_is_global_with_one_page_per_template(self):
        self.both({
            "index.html": page("<p>home</p>", main_class="home"),
            "docs/a/index.html": page("<p>a</p>", main_class="doc"),
            "docs/b/index.html": page("<p>b</p>", main_class="doc"),
        })
        self.write(self.base, {"assets/css/main.css": "body{color:red}"})
        self.write(self.head, {"assets/css/main.css": "body{color:blue}"})
        r = self.report()
        self.assertEqual(r["evidence"]["level"], "global")
        self.assertEqual(r["files"], [{"path": "assets/css/main.css", "change": "changed", "kind": "style"}])
        reps = r["evidence"]["representatives"]
        self.assertEqual(sorted(x["url"] for x in reps), ["/", "/docs/a/"])
        self.assertTrue(all(x["change"] == "unchanged" for x in reps))

    def test_markdown_links_pages_to_the_live_site(self):
        self.write(self.base, {"index.html": page("<p>old</p>")})
        self.write(self.head, {"index.html": page("<p>new</p>")})
        result = site_diff.compare(self.base, self.head, site_diff.Normaliser([]))
        report = {**result, "evidence": site_diff.decide(result)}
        md = site_diff.to_markdown(report, "https://example.com", 50)
        self.assertIn("[`/`](https://example.com/)", md)
        self.assertIn("<!-- site-diff-report -->", md)

    def test_extra_ignore_pattern(self):
        self.write(self.base, {"index.html": page("<p>build 41</p>")})
        self.write(self.head, {"index.html": page("<p>build 42</p>")})
        result = site_diff.compare(self.base, self.head, site_diff.Normaliser([r"build \d+"]))
        self.assertEqual(result["pages"], [])

    def test_missing_build_is_an_error(self):
        self.write(self.head, {"index.html": page("<p>x</p>")})
        self.assertEqual(site_diff.main([str(self.base), str(self.head)]), 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
