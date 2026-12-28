/**
 * Before/after evidence for:
 *   - Fork Project href (/fork vs /fork/fork)
 *   - vscode:// leak on production HTML
 *   - /fr/ 404 vs landing page
 *   - same-month Gantt bars (YYYY-MM, YYYY-MM vs 30d)
 *
 * BEFORE is the live site. AFTER is a local production build (and a local
 * development build for the vscode:// shortcut that must remain in dev).
 *
 *   node test/visual/landing-fork-fr-vscode-evidence.mjs
 */
import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const slug = 'landing-fork-fr-vscode';
const outDir = path.join('test/visual/evidence', slug);
const live = process.env.LIVE_URL || 'https://zer0-mistakes.com';
const prod = process.env.PROD_URL || 'http://127.0.0.1:4010';
const dev = process.env.DEV_URL || 'http://127.0.0.1:4011';

fs.mkdirSync(outDir, { recursive: true });

async function inspect(page, base, route) {
  const response = await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 45000 });
  const status = response ? response.status() : 0;
  const html = response ? await response.text() : await page.content();
  const fork = route === '/'
    ? await page.locator('a', { hasText: 'Fork Project' }).first().getAttribute('href').catch(() => null)
    : null;
  return {
    url: base + route,
    status,
    forkHref: fork,
    forkFork: /\/fork\/fork/.test(html),
    vscodeCount: (html.match(/vscode:\/\//g) || []).length,
    vscodeSample: (html.match(/vscode:\/\/[^"']+/) || [null])[0],
    zeroWidthGantt: (html.match(/:done, \d{4}-\d{2}, \d{4}-\d{2}/g) || []).filter((line) => {
      const m = line.match(/(\d{4}-\d{2}), (\d{4}-\d{2})/);
      return m && m[1] === m[2];
    }).length,
    durationGantt: (html.match(/:done, \d{4}-\d{2}, 30d/g) || []).length,
    frCrumb: /href="\/fr\/"/.test(html),
  };
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(15000);

console.log('inspect live home');
const beforeHome = await inspect(page, live, '/');
await page.screenshot({ path: path.join(outDir, '01-before-home.png'), fullPage: false });

console.log('inspect prod home');
const afterHome = await inspect(page, prod, '/');
await page.screenshot({ path: path.join(outDir, '02-after-home.png'), fullPage: false });

console.log('inspect live /fr/');
const beforeFr = await inspect(page, live, '/fr/');
await page.screenshot({ path: path.join(outDir, '03-before-fr.png'), fullPage: false });

console.log('inspect prod /fr/');
const afterFr = await inspect(page, prod, '/fr/');
await page.screenshot({ path: path.join(outDir, '04-after-fr.png'), fullPage: false });

console.log('inspect docs');
const beforeDocs = await inspect(page, live, '/fr/docs/');
const afterDocsProd = await inspect(page, prod, '/fr/docs/');
const afterDocsDev = await inspect(page, dev, '/docs/');

const beforeRoadmap = await inspect(page, live, '/roadmap/');
const afterRoadmap = await inspect(page, prod, '/roadmap/');

await browser.close();

const metrics = {
  slug,
  generator: 'test/visual/landing-fork-fr-vscode-evidence.mjs',
  before: live,
  afterProd: prod,
  afterDev: dev,
  fork: {
    beforeHref: beforeHome.forkHref,
    afterHref: afterHome.forkHref,
    beforeHadForkFork: beforeHome.forkFork,
    afterHadForkFork: afterHome.forkFork,
  },
  vscode: {
    beforeDocsCount: beforeDocs.vscodeCount,
    beforeSample: beforeDocs.vscodeSample,
    afterProdDocsCount: afterDocsProd.vscodeCount,
    afterDevDocsCount: afterDocsDev.vscodeCount,
    afterDevSample: afterDocsDev.vscodeSample,
  },
  frenchHome: {
    beforeStatus: beforeFr.status,
    afterStatus: afterFr.status,
    beforeDocsLinkedFr: beforeDocs.frCrumb,
    afterFrStatus: afterFr.status,
  },
  gantt: {
    beforeZeroWidthDoneBars: beforeRoadmap.zeroWidthGantt,
    afterZeroWidthDoneBars: afterRoadmap.zeroWidthGantt,
    afterDurationBars: afterRoadmap.durationGantt,
  },
};

fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
console.log(JSON.stringify(metrics, null, 2));
