// Evidence for theme designs and the marketing layout (ZER0-093).
// After-only evidence (a new feature — there is no "before" state), plus one
// proof that the default changes nothing. Writes test/visual/evidence/theme-designs/:
//
//   01-designs-1280.png   the /designs/desktop/ component sampler under each
//                         design (classic · marketing · desktop), light mode
//   02-designs-dark.png   the same three in dark mode
//   03-marketing-layout.png  /designs/marketing/ at 1280 and 390
//   metrics.json          overflow per page and width, and the classic check:
//                         computed styles on / with data-theme-design="classic"
//                         equal those with the attribute removed (as on main)
//
// Usage (against a running site built from this branch):
//   BASE_URL=http://localhost:4000 node test/visual/theme-designs-evidence.mjs
import { chromium } from '@playwright/test';
import fs from 'fs';
import { montage } from './evidence-kit.mjs';

const base = (process.env.BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
const outDir = 'test/visual/evidence/theme-designs';
fs.mkdirSync(outDir, { recursive: true });

const DESIGNS = ['classic', 'marketing', 'desktop'];
const SAMPLER = '/designs/desktop/';
const MARKETING = '/designs/marketing/';

const browser = await chromium.launch({
  executablePath: process.env.PW_EXECUTABLE_PATH || undefined,
});

async function open(route, { width, scheme = 'light' }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
  await ctx.addInitScript(() => {
    localStorage.setItem('zer0-cookie-consent', JSON.stringify({
      essential: true, analytics: false, marketing: false, timestamp: Date.now(), version: '1.0',
    }));
  });
  const page = await ctx.newPage();
  const resp = await page.goto(base + route, { waitUntil: 'load' });
  if (!resp || resp.status() >= 400) throw new Error(`${route} returned ${resp?.status()}`);
  await page.waitForTimeout(400);
  return { ctx, page };
}

const setDesign = (page, d) => page.evaluate((v) => {
  if (v === null) document.documentElement.removeAttribute('data-theme-design');
  else document.documentElement.setAttribute('data-theme-design', v);
}, d);

const overflow = (page) => page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const metrics = { base, overflow: [], classicUnchanged: null };

// 1 + 2. The sampler under each design, light and dark.
for (const scheme of ['light', 'dark']) {
  const rows = [];
  for (const d of DESIGNS) {
    const { ctx, page } = await open(SAMPLER, { width: 1280, scheme });
    await setDesign(page, d);
    await page.waitForTimeout(250);
    const main = page.locator('#main-content');
    await main.scrollIntoViewIfNeeded();
    const img = await page.screenshot({ clip: { x: 0, y: 0, width: 1280, height: 900 } });
    rows.push({ label: `theme_design: ${d} (${scheme})`, img, w: 960 });
    metrics.overflow.push({ route: SAMPLER, design: d, scheme, width: 1280, px: await overflow(page) });
    await ctx.close();
  }
  await montage(browser, {
    title: `Theme designs — the same page under each design (${scheme} mode, skin: air)`,
    note: 'Form changes with the design; colour stays the skin\'s. /designs/desktop/ sampler at 1280px.',
    rows,
  }, `${outDir}/0${scheme === 'light' ? 1 : 2}-designs-${scheme === 'light' ? '1280' : 'dark'}.png`);
}

// 3. The marketing layout, wide and phone.
{
  const rows = [];
  for (const width of [1280, 390]) {
    const { ctx, page } = await open(MARKETING, { width });
    const img = await page.screenshot({ clip: { x: 0, y: 0, width, height: 900 } });
    rows.push({ label: `layout: marketing · ${width}px`, img, w: width === 1280 ? 960 : 390 });
    metrics.overflow.push({ route: MARKETING, design: 'marketing', scheme: 'light', width, px: await overflow(page) });
    if (width === 1280) {
      metrics.marketingLayout = await page.evaluate(() => ({
        h1: document.querySelectorAll('h1').length,
        headerH1: document.querySelectorAll('.zer0-page-header h1').length,
        tocLinks: document.querySelectorAll('#TableOfContents.zer0-toc a').length,
        summary: !!document.querySelector('.zer0-summary'),
        banner: !!document.querySelector('.zer0-page-banner'),
      }));
    }
    await ctx.close();
  }
  await montage(browser, {
    title: 'Marketing layout — /designs/marketing/',
    note: 'Dark page header (breadcrumbs, eyebrow, one H1, lead, date, banner), summary box, readable column, "On this page" rail (wide screens only).',
    rows,
  }, `${outDir}/03-marketing-layout.png`);
}

// 4. Classic adds no rules: computed styles on / match the attribute-free page.
{
  const { ctx, page } = await open('/', { width: 1280 });
  const probe = () => page.evaluate(() => {
    const pick = (sel, props) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]));
    };
    return {
      body: pick('body', ['background-color', 'color', 'font-family']),
      h1: pick('h1', ['font-weight', 'letter-spacing', 'line-height']),
      card: pick('.card', ['box-shadow', 'border-radius', 'border-top-color', 'background-color']),
      btn: pick('.btn', ['box-shadow', 'border-radius', 'font-weight']),
      navbar: pick('#navbar', ['box-shadow', 'border-bottom-width']),
      footer: pick('.bd-footer', ['display', 'flex-direction']),
    };
  });
  await setDesign(page, null);
  const without = await probe();
  await setDesign(page, 'classic');
  const classic = await probe();
  metrics.classicUnchanged = {
    equal: JSON.stringify(without) === JSON.stringify(classic),
    sample: classic,
  };
  await ctx.close();
}

await browser.close();
fs.writeFileSync(`${outDir}/metrics.json`, JSON.stringify(metrics, null, 2) + '\n');
console.log(JSON.stringify({ classicUnchanged: metrics.classicUnchanged.equal, overflow: metrics.overflow.map((o) => o.px), marketing: metrics.marketingLayout }));
