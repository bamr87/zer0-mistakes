/*
 * test_graph_data.js — Node test for assets/js/obsidian-graph-data.js
 *
 * The loader adapts a generated link graph (graph/v1, assets/data/graph.json)
 * to the wiki-index entry shape that obsidian-graph.js and
 * obsidian-local-graph.js already render. These assertions pin that adapter:
 * baseurl-prefixed urls, section collections and colors, exact edge keys,
 * skipped synthetic sections, cross-site member nodes, and the fallback to
 * wiki-index.json when graph.json is missing or empty. Run with:
 *
 *   node test/test_graph_data.js
 *
 * Exit codes: 0 all passed, 1 a failure.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SRC = fs.readFileSync(
  path.join(__dirname, '..', 'assets/js/obsidian-graph-data.js'), 'utf8');

/** Load the module in a fresh sandbox with a fake fetch keyed by url. */
function sandbox(config, responses) {
  const requested = [];
  const ctx = {
    console: { warn() {} },
    window: { OBSIDIAN_CONFIG: config },
    fetch(url) {
      requested.push(url);
      const body = responses[url];
      if (body === undefined) return Promise.resolve({ ok: false, status: 404 });
      return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
    }
  };
  ctx.window.fetch = ctx.fetch;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { api: ctx.window.ObsidianGraphData, requested };
}

const GRAPH = {
  schema: 'graph/v1',
  baseurl: '/2008',
  nodes: [
    { id: '/news/people/', kind: 'section', title: 'People', url: '/news/people/', section: 'People' },
    { id: '/news/people/a/', kind: 'article', title: 'A', url: '/news/people/a/', section: 'People', tags: ['x'], date: '2008-05-01' },
    { id: '/news/arts/b/', kind: 'article', title: 'B', url: '/news/arts/b/', section: 'Arts' },
    { id: 'section:science', kind: 'section', title: 'Science', section: 'Science' }
  ],
  edges: [
    { source: '/news/people/a/', target: '/news/arts/b/', type: 'links_to', weight: 2 },
    { source: '/news/people/a/', target: '/news/people/', type: 'in_section', weight: 1 },
    { source: '/news/arts/b/', target: 'section:science', type: 'in_section', weight: 1 },
    { source: '/news/arts/b/', target: 'member:2009:/news/people/x/', type: 'see_also', weight: 1 },
    { source: '/news/arts/b/', target: 'member:2007', type: 'see_also', weight: 1 },
    { source: '/nowhere/', target: '/news/arts/b/', type: 'links_to', weight: 1 }
  ]
};

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

test('adapts nodes to wiki-index entries with baseurl urls', () => {
  const { api } = sandbox({}, {});
  const out = api.adapt(GRAPH);
  const byUrl = Object.fromEntries(out.entries.map((e) => [e.url, e]));
  assert.ok(byUrl['/2008/news/people/a/'], 'article url carries the baseurl');
  assert.strictEqual(byUrl['/2008/news/people/a/'].collection, 'People');
  assert.strictEqual(byUrl['/2008/news/people/a/'].basename, 'graph:/news/people/a/');
  assert.deepStrictEqual(Array.from(byUrl['/2008/news/people/a/'].tags), ['x']);
  assert.ok(!out.entries.some((e) => e.url.includes('section:')), 'synthetic sections are skipped');
});

test('edges become exact basename keys, deduplicated', () => {
  const { api } = sandbox({}, {});
  const a = api.adapt(GRAPH).entries.find((e) => e.title === 'A');
  assert.deepStrictEqual(Array.from(a.outgoing), ['graph:/news/arts/b/', 'graph:/news/people/']);
});

test('cross-site edges become member nodes on the same host', () => {
  const { api } = sandbox({}, {});
  const out = api.adapt(GRAPH);
  const members = JSON.parse(JSON.stringify(out.entries.filter((e) => e.collection === 'member').map((e) => [e.url, e.title])));
  assert.deepStrictEqual(members, [['/2009/news/people/x/', '2009 /news/people/x/'], ['/2007/', '2007']]);
  const b = out.entries.find((e) => e.title === 'B');
  assert.ok(b.outgoing.includes('graph:member:2007'));
  assert.ok(!b.outgoing.includes('graph:section:science'));
});

test('each section gets a stable color, pages and members are handled', () => {
  const { api } = sandbox({}, {});
  api.adapt(GRAPH);
  assert.ok(api.colors.People && api.colors.Arts, 'sections colored');
  assert.notDeepStrictEqual(Array.from(api.colors.People), Array.from(api.colors.Arts));
  assert.ok(api.colors.member, 'member color registered');
});

test('load() without graphDataUrl fetches only the wiki-index', async () => {
  const idx = { entries: [{ url: '/x/', title: 'X' }] };
  const { api, requested } = sandbox({}, { '/idx.json': idx });
  const out = await api.load('/idx.json');
  assert.deepStrictEqual(requested, ['/idx.json']);
  assert.strictEqual(out, idx);
});

test('load() prefers graph.json when configured', async () => {
  const { api, requested } = sandbox({ graphDataUrl: '/2008/assets/data/graph.json' },
    { '/2008/assets/data/graph.json': GRAPH, '/idx.json': { entries: [] } });
  const out = await api.load('/idx.json');
  assert.deepStrictEqual(requested, ['/2008/assets/data/graph.json']);
  assert.strictEqual(out.source, 'graph');
  assert.strictEqual(out.entries.filter((e) => e.collection !== 'member').length, 3);
});

test('load() falls back to the wiki-index when graph.json is missing or empty', async () => {
  const idx = { entries: [{ url: '/x/', title: 'X' }] };
  let s = sandbox({ graphDataUrl: '/g.json' }, { '/idx.json': idx });
  assert.strictEqual(await s.api.load('/idx.json'), idx);
  assert.deepStrictEqual(s.requested, ['/g.json', '/idx.json']);
  s = sandbox({ graphDataUrl: '/g.json' }, { '/g.json': { nodes: [], edges: [] }, '/idx.json': idx });
  assert.strictEqual(await s.api.load('/idx.json'), idx);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`  ok   ${name}`);
    } catch (err) {
      failed += 1;
      console.log(`  FAIL ${name}\n       ${err.message}`);
    }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
