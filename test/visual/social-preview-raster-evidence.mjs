// Feature: ZER0-041
// slug: 'social-preview-raster'
/**
 * Before/after evidence for issue #696: SVG covers no longer become og:image.
 * ============================================================================
 * The change lives in <head>: `_includes/content/seo.html` used to copy an SVG
 * `preview` (or `site.og_image`) into og:image / twitter:image verbatim. The
 * large link-preview consumers accept only raster images there, so those pages
 * shared with no picture. The fix swaps in a configured raster companion
 * (`preview_raster`, `og_image`, a raster `preview`, `site.og_image_raster`,
 * `site.og_image`) and leaves the on-page SVG cover alone.
 *
 * A head-only change has nothing to see on the page itself, so this generator
 * shows what changed for a link-preview consumer:
 *
 *   01-share-cards.png    a simulated link-preview card per route, BEFORE over
 *                         AFTER. The card shows the og:image only when its
 *                         response is a raster type, which is how a raster-only
 *                         consumer treats it.
 *   02-head-tags.png      the og:image / twitter:image values and the
 *                         Content-Type each one is actually served with.
 *   03-on-page-cover.png  the fixture page's top at 390px and 1280px, BEFORE
 *                         over AFTER: the SVG cover still renders.
 *   metrics.json          every value above, per route and side.
 *
 * The theme's own site ships no SVG cover, so the committed evidence was
 * rendered from two builds with a consumer overlay (an SVG site banner, as
 * lifehacker.dev ships it) and one fixture page with an SVG `preview` plus a
 * `preview_raster`. The README in the evidence folder has the exact recipe.
 * Against a plain dev site the generator still runs: routes that 404 are
 * recorded and skipped.
 *
 * Env:
 *   BASE_URL       AFTER site (default http://localhost:4000)
 *   BEFORE_URL     BEFORE site (optional; omit for after-only evidence)
 *   ROUTES         comma-separated (default: /, the fixture, a raster-preview doc)
 *   COVER_ROUTE    route for 03-on-page-cover.png (default /social-preview-fixture/)
 *   BEFORE_LABEL / AFTER_LABEL   captions
 *   OUT_DIR        default test/visual/evidence/social-preview-raster
 *   CHROMIUM_PATH  executable override for runs outside the jammy image
 *
 * Usage:
 *   BASE_URL=http://localhost:4000 BEFORE_URL=http://localhost:4001 \
 *     node test/visual/social-preview-raster-evidence.mjs
 */
import { chromium } from '@playwright/test';
import fs from 'fs';
import { montage } from './evidence-kit.mjs';

const env = process.env;
const SLUG = 'social-preview-raster';
const trim = (u) => (u || '').replace(/\/+$/, '');
const base = trim(env.BASE_URL || 'http://localhost:4000');
const before = trim(env.BEFORE_URL);
const list = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null);
const routes = list(env.ROUTES) || [
  '/faq/',                                    // no preview: site.og_image (SVG banner)
  '/social-preview-fixture/',                 // page-level SVG preview + preview_raster
  '/docs/features/preview-image-generator/',  // raster preview: must not change
];
const coverRoute = env.COVER_ROUTE || '/social-preview-fixture/';
const outDir = env.OUT_DIR || `test/visual/evidence/${SLUG}`;
const beforeLabel = env.BEFORE_LABEL || 'BEFORE — base branch';
const afterLabel = env.AFTER_LABEL || 'AFTER — this PR';

// Raster types the large link-preview consumers accept for og:image.
const RASTER_TYPE = /^image\/(png|jpe?g|gif|webp)\b/i;
const LIVERELOAD_URL_RE = /\/livereload\.js(\?|$)/;
const BADGE_URL_RE = /(img\.shields\.io|badge\.fury\.io|github\.com\/.+\/badge\.svg)/;
const SEED_CONSENT = () => {
  localStorage.setItem('zer0-cookie-consent', JSON.stringify({
    essential: true, analytics: false, marketing: false, timestamp: Date.now(), version: '1.0',
  }));
};

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pathOf = (u) => { try { const x = new URL(u); return x.pathname + x.search; } catch { return u; } };

async function newPage(browser, width = 1280, height = 800) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.addInitScript(SEED_CONSENT);
  await page.route(LIVERELOAD_URL_RE, (r) => r.abort());
  await page.route(BADGE_URL_RE, (r) => r.abort());
  return page;
}

/**
 * Read the social image tags on one route and fetch the image they declare.
 * Builds stamp absolute URLs with `site.url`, so a same-host image is fetched
 * from the site under test (BEFORE and AFTER serve on different ports).
 */
async function inspect(browser, site, route) {
  const page = await newPage(browser);
  let status = -1;
  try {
    const resp = await page.goto(site + route, { waitUntil: 'load', timeout: 45000 });
    status = resp ? resp.status() : -1;
  } catch { /* recorded as -1 */ }
  const result = { route, status };
  if (status < 200 || status >= 400) {
    await page.close();
    return result;
  }
  const head = await page.evaluate(() => {
    const all = (sel) => [...document.querySelectorAll(sel)].map((m) => m.getAttribute('content'));
    const meta = (sel) => document.querySelector(sel)?.getAttribute('content') || '';
    const intro = document.querySelector('.bd-intro');
    const bg = intro ? getComputedStyle(intro).backgroundImage : '';
    const m = bg.match(/url\("?([^")]+)"?\)/);
    return {
      ogImage: all('meta[property="og:image"]'),
      twitterImage: all('meta[name="twitter:image"]'),
      twitterCard: meta('meta[name="twitter:card"]'),
      title: meta('meta[property="og:title"]') || document.title,
      description: meta('meta[property="og:description"]'),
      cover: m ? m[1] : null,
    };
  });
  Object.assign(result, head, { cover: head.cover ? pathOf(head.cover) : null });
  result.tagsMatch = head.ogImage.length === 1 && head.twitterImage.length === 1
    && head.ogImage[0] === head.twitterImage[0];
  const declared = head.ogImage[0];
  if (declared) {
    const u = new URL(declared, site);
    const sameHost = ['localhost', '127.0.0.1'].includes(u.hostname);
    const fetchUrl = sameHost ? site + u.pathname + u.search : u.href;
    try {
      const r = await page.request.get(fetchUrl, { timeout: 20000 });
      result.imageStatus = r.status();
      result.contentType = (r.headers()['content-type'] || '').split(';')[0];
      result.shareable = r.ok() && RASTER_TYPE.test(result.contentType);
      if (result.shareable) result._image = await r.body();
    } catch (err) {
      result.imageStatus = -1;
      result.contentType = null;
      result.shareable = false;
      result.fetchError = String(err.message || err).split('\n')[0];
    }
  } else {
    result.shareable = false;
  }
  result.imagePath = declared ? pathOf(declared) : null;
  await page.close();
  return result;
}

/** A neutral link-preview card, drawn the way a raster-only consumer sees the page. */
async function card(browser, r) {
  const page = await browser.newPage({ viewport: { width: 560, height: 420 } });
  const host = (() => { try { return new URL(r.ogImage?.[0] || 'http://localhost').host; } catch { return ''; } })();
  const picture = r.shareable
    ? `<img src="data:${r.contentType};base64,${r._image.toString('base64')}">`
    : `<div class="none"><b>No preview image</b><span>${r.imagePath
      ? `og:image is served as ${esc(r.contentType || 'unknown')}, which raster-only consumers drop`
      : 'the page declares no og:image'}</span></div>`;
  await page.setContent(`<!doctype html><meta charset="utf8"><style>
    *{box-sizing:border-box;margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif}
    body{background:#fff;padding:10px;width:520px}
    .card{border:1px solid #d0d7de;border-radius:10px;overflow:hidden;width:500px;background:#fff}
    img,.none{display:block;width:500px;height:262px;object-fit:cover;background:#eaeef2}
    .none{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:#57606a;text-align:center;padding:0 40px}
    .none b{font-size:16px;color:#24292f}.none span{font-size:12px}
    .meta{padding:10px 12px;border-top:1px solid #d0d7de;background:#f6f8fa}
    .host{font-size:11px;color:#57606a;text-transform:uppercase;letter-spacing:.03em}
    .t{font-size:15px;font-weight:600;color:#24292f;margin-top:2px}
    .d{font-size:12px;color:#57606a;margin-top:2px;max-height:32px;overflow:hidden}
  </style><div class="card">${picture}<div class="meta"><div class="host">${esc(host)}</div>
    <div class="t">${esc(r.title)}</div><div class="d">${esc(r.description)}</div></div></div>`,
  { waitUntil: 'load' });
  const img = await (await page.$('.card')).screenshot();
  await page.close();
  return img;
}

/** The head tags for every route and side, rendered as a table image. */
async function tagTable(browser, rows) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 400 } });
  const cell = (r, key) => esc(r?.[key] ?? '—');
  const body = rows.map(({ route, side, r }) => `<tr>
      <td>${esc(route)}</td><td>${esc(side)}</td>
      <td><code>${esc(r.ogImage?.length ? r.imagePath : '(none)')}</code></td>
      <td>${r.tagsMatch ? 'yes' : (r.ogImage?.length ? 'NO' : '—')}</td>
      <td><code>${cell(r, 'contentType')}</code></td>
      <td class="${r.shareable ? 'ok' : 'bad'}">${r.shareable ? 'image shown' : 'no image'}</td></tr>`).join('');
  await page.setContent(`<!doctype html><meta charset="utf8"><style>
    *{box-sizing:border-box;margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif}
    body{background:#fff;padding:10px;width:1080px}
    table{border-collapse:collapse;width:1060px;font-size:13px;color:#24292f}
    th,td{border:1px solid #d0d7de;padding:6px 8px;text-align:left;vertical-align:top}
    th{background:#f6f8fa}code{font-size:12px;word-break:break-all}
    .ok{color:#1a7f37;font-weight:600}.bad{color:#cf222e;font-weight:600}
  </style><table><tr><th>Route</th><th>Side</th><th>og:image path</th><th>twitter:image equal</th>
    <th>Served Content-Type</th><th>Raster-only consumer</th></tr>${body}</table>`, { waitUntil: 'load' });
  const img = await (await page.$('table')).screenshot();
  await page.close();
  return img;
}

/** Top of a page at one width, with the full viewport so the cover banner shows. */
async function pageTop(browser, site, route, width) {
  const page = await newPage(browser, width, 560);
  let ok = false;
  try {
    const resp = await page.goto(site + route, { waitUntil: 'load', timeout: 45000 });
    ok = !!resp && resp.ok();
  } catch { /* not served */ }
  if (!ok) { await page.close(); return null; }
  await page.evaluate(() => (document.fonts ? document.fonts.ready : null)).catch(() => {});
  await page.waitForTimeout(300);
  const img = await page.screenshot();
  await page.close();
  return img;
}

const browser = await chromium.launch(env.CHROMIUM_PATH ? { executablePath: env.CHROMIUM_PATH } : {});
fs.mkdirSync(outDir, { recursive: true });
const sides = [...(before ? [['before', before, beforeLabel]] : []), ['after', base, afterLabel]];
const metrics = {
  slug: SLUG, generator: 'test/visual/social-preview-raster-evidence.mjs',
  base, before: before || null, beforeLabel, afterLabel,
  rasterTypes: 'image/png, image/jpeg, image/gif, image/webp', routes: [],
};

const cardRows = [];
const tableRows = [];
for (const route of routes) {
  const entry = { route };
  for (const [key, site, label] of sides) {
    console.log(`[${SLUG}] ${key} ${route}`);
    const r = await inspect(browser, site, route);
    if (r.status >= 200 && r.status < 400) {
      const verdict = r.shareable ? `image shown (${r.contentType})` : `no image (${r.contentType || 'no og:image'})`;
      cardRows.push({ label: esc(`${label} · ${route} · og:image ${r.imagePath || '(none)'} → ${verdict}`),
        img: await card(browser, r), w: 500 });
      tableRows.push({ route, side: key, r });
    } else {
      console.log(`   ${route} → HTTP ${r.status} on ${key}; skipped`);
    }
    delete r._image;
    entry[key] = r;
  }
  if (entry.before && entry.after) {
    entry.ogImageChanged = entry.before.imagePath !== entry.after.imagePath;
  }
  metrics.routes.push(entry);
}

let n = 0;
const next = () => String(++n).padStart(2, '0');
if (cardRows.length) {
  await montage(browser, {
    title: 'Issue #696 — link-preview card, before vs after',
    note: 'Simulated card for a raster-only link-preview consumer: the image is drawn only when og:image is served as PNG, JPEG, GIF or WebP.',
    rows: cardRows, width: 640,
  }, `${outDir}/${next()}-share-cards.png`);
  await montage(browser, {
    title: 'Issue #696 — og:image / twitter:image and their served Content-Type',
    note: 'Values read from the built pages; each og:image was fetched from the site under test.',
    rows: [{ label: 'Head tags per route', img: await tagTable(browser, tableRows), w: 1060 }], width: 1140,
  }, `${outDir}/${next()}-head-tags.png`);
}

const coverRows = [];
for (const width of [390, 1280]) {
  for (const [key, site, label] of sides) {
    const img = await pageTop(browser, site, coverRoute, width);
    if (!img) continue;
    const cover = metrics.routes.find((e) => e.route === coverRoute)?.[key]?.cover;
    coverRows.push({ label: esc(`${label} · ${coverRoute} · ${width}px · cover ${cover ? pathOf(cover) : '(none)'}`),
      img, w: Math.min(width, 900) });
  }
}
if (coverRows.length) {
  await montage(browser, {
    title: 'Issue #696 — the page still shows the SVG cover',
    note: `${coverRoute}: only the social metadata changes; the intro banner keeps the SVG in preview.`,
    rows: coverRows, width: 980,
  }, `${outDir}/${next()}-on-page-cover.png`);
}

fs.writeFileSync(`${outDir}/metrics.json`, JSON.stringify(metrics, null, 2) + '\n');
const fixed = metrics.routes.filter((e) => e.before && e.after && !e.before.shareable && e.after.shareable).length;
const snippet = `<!-- CHANGELOG snippet — evidence: test/visual/evidence/${SLUG}/ -->\n` +
  `  (evidence: [\`test/visual/evidence/${SLUG}/\`](test/visual/evidence/${SLUG}/README.md)` +
  (fixed ? ` — og:image moves from SVG to a raster image on ${fixed} of ${metrics.routes.length} routes)` : ')');
fs.writeFileSync(`${outDir}/CHANGELOG-snippet.txt`, snippet + '\n');
console.log(`  wrote ${outDir}/metrics.json + CHANGELOG-snippet.txt`);
await browser.close();
console.log(`[${SLUG}] done → ${outDir}/`);
