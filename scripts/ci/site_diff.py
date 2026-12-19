#!/usr/bin/env python3
"""
site_diff.py — compare two built Jekyll sites and say what a pull request changed.

The site-diff workflow (.github/workflows/site-diff.yml) builds a site twice,
once at the pull request's merge base and once at its head, and hands both
output trees to this script. The script answers two questions from the output
alone, without knowing which source files changed:

  1. Which pages changed, and how?
       text      the reader-visible words in <body> changed
       markup    the body's HTML changed but its words did not (layout, classes,
                 attributes, images, links): the change a screenshot catches
       metadata  only <head> changed (SEO tags, preloads, structured data)
     Plus added and removed pages, and changed non-page files (stylesheets,
     scripts, feeds, search indexes, images).

  2. What evidence does a reviewer need?
       none      nothing a reader sees changed (or only <head> or data files)
       pages     some page bodies changed: look at those pages
       global    a stylesheet or script changed, or so many pages changed that
                 the change is site-wide: look at one page per template
     For "pages" and "global" it picks representative pages, one per template
     (a template is guessed from the page's structural skeleton), so a change
     that touches 400 pages through one include yields a handful of pages to
     check, not 400.

Build noise (timestamps, cache-busting query strings, commit SHAs) is normalised
away before comparison, so two builds of the same source compare equal. Extra
patterns can be added with --ignore.

Standard library only, so it runs on any runner and in any fleet repository.

Usage:
    python3 scripts/ci/site_diff.py BASE_SITE HEAD_SITE \
        [--json report.json] [--markdown summary.md] \
        [--base-url https://example.com] [--ignore REGEX ...] [--max-list 50]

Exit status is 0 whether or not anything changed; read the report. It is 2 when
an input directory is missing or empty, since a failed build must not read as
"nothing changed".
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

# ── Build noise ──────────────────────────────────────────────────────────────
# Each pattern is replaced by a fixed token in both builds before comparing.
NOISE_PATTERNS = [
    # ISO 8601 timestamps with a time part (site.time, feed <updated>, sitemaps).
    r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\s?[+-]\d{2}:?\d{2})?",
    # RFC 822 dates (RSS pubDate / lastBuildDate).
    r"(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{1,2} \w{3} \d{4} \d{2}:\d{2}:\d{2} [+-]\d{4}",
    # Human-readable build stamps with a clock time ("Dec 17, 17:54", the
    # theme's theme-build-stamp). A date without a clock time is left alone.
    r"\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? (?:\d{4},? )?\d{1,2}:\d{2}(?::\d{2})?\b",
    # Cache-busting query strings: ?v=1734451200, &t=abc123ef.
    r"(?:[?&](?:v|t|ver|version|cb)=)[0-9A-Za-z._-]{6,}",
    # Full git SHAs (jekyll-github-metadata build_revision, "built from" footers).
    r"\b[0-9a-f]{40}\b",
    # Unix epoch seconds or milliseconds in attributes (data-build="1734451200").
    r'(?<=")\d{10,13}(?=")',
]

HTML_EXT = {".html", ".htm"}
STYLE_EXT = {".css", ".scss"}
SCRIPT_EXT = {".js", ".mjs"}
DATA_EXT = {".xml", ".json", ".txt", ".yml", ".yaml", ".csv", ".webmanifest"}

# Above this fraction of changed pages the change is treated as site-wide.
GLOBAL_FRACTION = 0.25


class Normaliser:
    def __init__(self, extra: list[str]):
        self.patterns = [re.compile(p) for p in NOISE_PATTERNS + list(extra)]

    def __call__(self, text: str) -> str:
        for pat in self.patterns:
            text = pat.sub("\u2400", text)
        return text


# ── HTML parsing ─────────────────────────────────────────────────────────────
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
INVISIBLE = {"script", "style", "noscript", "template"}


class PageParser(HTMLParser):
    """Splits a page into head, body markup, visible text, title and skeleton."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.section = "pre"  # pre | head | body
        self.head: list[str] = []
        self.body: list[str] = []
        self.text: list[str] = []
        self.title = ""
        self._in_title = False
        self._hidden = 0
        self._main_depth = -1  # depth inside <main>, -1 when outside
        self.skeleton: list[str] = []

    def _emit(self, chunk: str):
        (self.body if self.section == "body" else self.head).append(chunk)

    def handle_starttag(self, tag, attrs):
        if tag == "head":
            self.section = "head"
        elif tag == "body":
            self.section = "body"
        attrs_s = " ".join(f'{k}="{v}"' if v is not None else k for k, v in sorted(attrs))
        self._emit(f"<{tag} {attrs_s}>")
        if tag == "title":
            self._in_title = True
        if tag in INVISIBLE:
            self._hidden += 1
        cls = dict(attrs).get("class") or ""
        if tag == "main":
            self._main_depth = 0
            self.skeleton.append("main." + ".".join(sorted(cls.split())))
        elif self._main_depth >= 0 and tag not in VOID:
            self._main_depth += 1
            if self._main_depth <= 3 and tag not in {"a", "span", "em", "strong", "code", "p", "li", "h1", "h2", "h3", "h4", "h5", "h6"}:
                self.skeleton.append(f"{self._main_depth}:{tag}." + ".".join(sorted(cls.split())))
        elif self.section == "body" and tag in {"aside", "nav"} and self._main_depth < 0:
            self.skeleton.append(f"{tag}." + ".".join(sorted(cls.split())))

    def handle_startendtag(self, tag, attrs):
        attrs_s = " ".join(f'{k}="{v}"' if v is not None else k for k, v in sorted(attrs))
        self._emit(f"<{tag} {attrs_s}/>")

    def handle_endtag(self, tag):
        self._emit(f"</{tag}>")
        if tag == "title":
            self._in_title = False
        if tag in INVISIBLE and self._hidden:
            self._hidden -= 1
        if tag == "main":
            self._main_depth = -1
        elif self._main_depth > 0 and tag not in VOID:
            self._main_depth -= 1
        if tag == "head" and self.section == "head":
            self.section = "pre"

    def handle_data(self, data):
        self._emit(data)
        if self._in_title:
            self.title += data
        if self.section == "body" and not self._hidden:
            self.text.append(data)


def parse_page(text: str) -> PageParser:
    p = PageParser()
    try:
        p.feed(text)
        p.close()
    except Exception:  # noqa: BLE001 — a malformed page still compares by bytes below
        pass
    return p


def squash(parts: list[str]) -> str:
    return re.sub(r"\s+", " ", "".join(parts)).strip()


def template_of(p: PageParser) -> str:
    return hashlib.sha1("|".join(p.skeleton).encode()).hexdigest()[:8]


# ── Tree walk ────────────────────────────────────────────────────────────────
def files_in(root: Path) -> dict[str, Path]:
    out = {}
    for dirpath, _dirs, names in os.walk(root):
        for name in names:
            full = Path(dirpath) / name
            out[full.relative_to(root).as_posix()] = full
    return out


def kind_of(rel: str) -> str:
    ext = Path(rel).suffix.lower()
    if ext in HTML_EXT:
        return "page"
    if ext in STYLE_EXT:
        return "style"
    if ext in SCRIPT_EXT:
        return "script"
    if ext in DATA_EXT:
        return "data"
    return "asset"


def url_of(rel: str) -> str:
    if rel == "index.html":
        return "/"
    if rel.endswith("/index.html"):
        return "/" + rel[: -len("index.html")]
    return "/" + rel


def read_text(path: Path) -> str | None:
    try:
        return path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        return None


def compare(base: Path, head: Path, norm: Normaliser) -> dict:
    bf, hf = files_in(base), files_in(head)
    pages, files = [], []
    noise = 0
    templates: dict[str, str] = {}  # template -> first page URL that uses it
    total_pages = 0

    for rel in sorted(set(bf) | set(hf)):
        kind = kind_of(rel)
        if kind == "page":
            total_pages += 1
        if rel not in bf or rel not in hf:
            change = "added" if rel not in bf else "removed"
            entry = {"path": rel, "change": change, "kind": kind}
            if kind == "page":
                p = parse_page(read_text(hf.get(rel) or bf[rel]) or "")
                entry.update(url=url_of(rel), title=p.title.strip(), template=template_of(p))
                pages.append(entry)
            else:
                files.append(entry)
            continue

        b_bytes, h_bytes = bf[rel].read_bytes(), hf[rel].read_bytes()
        if b_bytes == h_bytes:
            if kind == "page":
                t = template_of(parse_page(h_bytes.decode("utf-8", "replace")))
                templates.setdefault(t, url_of(rel))
            continue

        b_text, h_text = read_text(bf[rel]), read_text(hf[rel])
        if b_text is None or h_text is None:
            files.append({"path": rel, "change": "changed", "kind": kind})
            continue
        b_n, h_n = norm(b_text), norm(h_text)
        if b_n == h_n:
            noise += 1
            if kind == "page":
                templates.setdefault(template_of(parse_page(h_n)), url_of(rel))
            continue

        if kind != "page":
            files.append({"path": rel, "change": "changed", "kind": kind})
            continue

        bp, hp = parse_page(b_n), parse_page(h_n)
        t = template_of(hp)
        templates.setdefault(t, url_of(rel))
        if squash(bp.text) != squash(hp.text):
            change = "text"
        elif squash(bp.body) != squash(hp.body):
            change = "markup"
        elif squash(bp.head) != squash(hp.head):
            change = "metadata"
        else:
            noise += 1  # only whitespace differed
            continue
        pages.append({
            "path": rel, "url": url_of(rel), "change": change, "kind": "page",
            "title": parse_page(h_text).title.strip(), "template": t,
        })

    return {"pages": pages, "files": files, "noise": noise, "total_pages": total_pages, "templates": templates}


def decide(result: dict, max_reps: int = 8) -> dict:
    pages, files = result["pages"], result["files"]
    visible = [p for p in pages if p["change"] in {"text", "markup", "added"}]
    style_or_script = [f for f in files if f["kind"] in {"style", "script"}]
    fraction = len(visible) / result["total_pages"] if result["total_pages"] else 0.0

    if style_or_script or fraction > GLOBAL_FRACTION:
        level = "global"
        reasons = []
        if style_or_script:
            reasons.append(f"{len(style_or_script)} stylesheet or script file(s) changed, which can affect every page")
        if fraction > GLOBAL_FRACTION:
            reasons.append(f"{len(visible)} of {result['total_pages']} pages changed visibly ({fraction:.0%})")
        pool = visible or [p for p in pages if p["change"] != "removed"]
    elif visible:
        level = "pages"
        reasons = [f"{len(visible)} page(s) changed what a reader sees"]
        pool = visible
    else:
        level = "none"
        reasons = ["no page body changed" + (" (head metadata or data files only)" if pages or files else "")]
        pool = []

    # One representative per template: the shallowest URL, so "/docs/" beats
    # "/docs/a/b/c/". Markup changes first, since text changes read fine in a diff.
    reps: dict[str, dict] = {}
    order = {"markup": 0, "added": 1, "text": 2, "metadata": 3}
    for p in sorted(pool, key=lambda p: (order.get(p["change"], 9), p["url"].count("/"), p["url"])):
        reps.setdefault(p["template"], p)
    representatives = sorted(reps.values(), key=lambda p: (order.get(p["change"], 9), p["url"].count("/"), p["url"]))[:max_reps]

    # A stylesheet or script change shows up in no page's HTML, yet it can move
    # any of them: when that leaves too few pages to look at, top up with one
    # unchanged page per template, so each layout is still seen once.
    if level == "global" and len(representatives) < max_reps:
        seen = {r["template"] for r in representatives}
        for t, url in sorted(result["templates"].items(), key=lambda kv: (kv[1].count("/"), kv[1])):
            if t not in seen and len(representatives) < max_reps:
                representatives.append({"url": url, "change": "unchanged", "template": t})
                seen.add(t)

    return {
        "level": level,
        "reasons": reasons,
        "representatives": [{"url": p["url"], "change": p["change"], "template": p["template"]} for p in representatives],
        "template_count": len(result["templates"]),
    }


# ── Output ───────────────────────────────────────────────────────────────────
def counts(items: list[dict], key: str) -> dict[str, int]:
    out: dict[str, int] = {}
    for i in items:
        out[i[key]] = out.get(i[key], 0) + 1
    return out


def to_markdown(report: dict, base_url: str, max_list: int) -> str:
    pages, files, ev = report["pages"], report["files"], report["evidence"]
    link = (lambda u: f"[`{u}`]({base_url.rstrip('/')}{u})") if base_url else (lambda u: f"`{u}`")
    pc = counts(pages, "change")
    icon = {"none": "✅", "pages": "👀", "global": "🌐"}[ev["level"]]
    lines = [
        "## Site diff",
        "",
        f"{icon} **Evidence needed: {ev['level']}** — " + "; ".join(ev["reasons"]) + ".",
        "",
        f"Compared {report['total_pages']} pages. "
        + ", ".join(f"{n} {k}" for k, n in sorted(pc.items()))
        + (" changed." if pc else "No page changed.")
        + (f" {report['noise']} file(s) differed only by build noise (timestamps, cache busters) and were ignored." if report["noise"] else ""),
        "",
    ]
    if ev["representatives"]:
        lines += ["### Pages to look at", "", "One page per template, so a change made through a shared include is checked once per layout, not once per page.", ""]
        lines += [f"- {link(r['url'])} ({r['change']})" for r in ev["representatives"]]
        lines.append("")
    if pages:
        lines += ["<details><summary>All changed pages (" + str(len(pages)) + ")</summary>", "", "| Page | Change | Title |", "|---|---|---|"]
        for p in pages[:max_list]:
            title = (p.get("title") or "").replace("|", "\\|")[:80]
            lines.append(f"| {link(p['url'])} | {p['change']} | {title} |")
        if len(pages) > max_list:
            lines.append(f"| … and {len(pages) - max_list} more in the JSON report | | |")
        lines += ["", "</details>", ""]
    if files:
        lines += ["<details><summary>Other changed files (" + str(len(files)) + ")</summary>", ""]
        lines += [f"- `{f['path']}` ({f['kind']}, {f['change']})" for f in files[:max_list]]
        if len(files) > max_list:
            lines.append(f"- … and {len(files) - max_list} more in the JSON report")
        lines += ["", "</details>", ""]
    lines += [
        "**Change kinds:** *text* means the words a reader sees changed; *markup* means the HTML changed but not the words "
        "(the kind a screenshot catches); *metadata* means only `<head>` changed.",
        "",
        "<!-- site-diff-report -->",
    ]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("base", type=Path, help="built site at the merge base")
    ap.add_argument("head", type=Path, help="built site at the pull request head")
    ap.add_argument("--json", type=Path, help="write the full report here")
    ap.add_argument("--markdown", type=Path, help="write the Markdown summary here")
    ap.add_argument("--base-url", default="", help="prefix for page links in the summary (e.g. the live site)")
    ap.add_argument("--ignore", action="append", default=[], help="extra regex to treat as build noise (repeatable)")
    ap.add_argument("--max-list", type=int, default=50, help="rows per list in the Markdown summary")
    args = ap.parse_args(argv)

    for d in (args.base, args.head):
        if not d.is_dir() or not any(d.iterdir()):
            print(f"site_diff: {d} is missing or empty; did the build fail?", file=sys.stderr)
            return 2

    result = compare(args.base, args.head, Normaliser(args.ignore))
    report = {
        "total_pages": result["total_pages"],
        "noise": result["noise"],
        "pages": result["pages"],
        "files": result["files"],
        "evidence": decide(result),
    }
    md = to_markdown(report, args.base_url, args.max_list)
    if args.json:
        args.json.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    if args.markdown:
        args.markdown.write_text(md + "\n", encoding="utf-8")
    if not args.json and not args.markdown:
        print(md)
    else:
        ev = report["evidence"]
        print(f"site_diff: {len(report['pages'])} page(s) changed, {len(report['files'])} other file(s); evidence: {ev['level']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
