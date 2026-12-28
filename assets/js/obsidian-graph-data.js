/**
 * obsidian-graph-data.js — shared data loader for the graph views.
 *
 * The full graph (obsidian-graph.js) and the local graph panel
 * (obsidian-local-graph.js) both read wiki-index.json, whose edges come only
 * from [[wiki-links]]. A site whose content uses ordinary Markdown links has a
 * generated link graph instead: assets/data/graph.json in the graph/v1 shape
 * (written by year-of-ai.github.io's scripts/build-graph.rb, among others).
 * _includes/components/js-cdn.html sets window.OBSIDIAN_CONFIG.graphDataUrl
 * only when the site ships that file; this loader then reads it and adapts it
 * to the wiki-index entry shape, so both renderers, their filters and their
 * text fallbacks work unchanged. Without graphDataUrl, or if graph.json fails
 * to load or parse, it returns wiki-index.json exactly as before.
 *
 * Adapting graph/v1 (nodes[], edges[], baseurl) to wiki-index entries:
 *   - a node with a site-relative id ("/news/people/x/") becomes an entry
 *     whose url carries the site baseurl; synthetic section nodes
 *     ("section:people") are skipped, they have no page to open
 *   - entry.collection is the node's section, so the per-collection filter
 *     toggles become per-section toggles; colors come from SECTION_COLORS
 *   - edges become entry.outgoing keys. Each entry's basename is set to a
 *     unique "graph:<id>" key and outgoing lists the target's key, so the
 *     renderers' title/basename lookup resolves every edge exactly
 *   - a see_also edge to another member ("member:<name>[:<path>]") becomes a
 *     node in collection "member" pointing at /<name><path> on the same host
 *
 * Exposes window.ObsidianGraphData = { load(indexUrl), adapt(graph), colors }.
 */
(function () {
  'use strict';

  if (window.ObsidianGraphData) return; // included by both graph views

  // Distinct, colorblind-friendly hues for sections (Okabe-Ito order, then
  // Bootstrap accents). Assigned in order of first appearance.
  var SECTION_COLORS = [
    [0, 114, 178], [230, 159, 0], [0, 158, 115], [204, 121, 167],
    [86, 180, 233], [213, 94, 0], [240, 228, 66], [111, 66, 193],
    [32, 201, 151], [220, 53, 69]
  ];
  var MEMBER_COLOR = [52, 58, 64];

  var colors = Object.create(null);

  function key(id) { return 'graph:' + id; }

  function joinBase(base, path) {
    base = String(base || '').replace(/\/+$/, '');
    return base + path;
  }

  function memberUrl(target) {
    // "member:<name>" or "member:<name>:<path>"
    var rest = target.slice('member:'.length);
    var i = rest.indexOf(':');
    var name = i === -1 ? rest : rest.slice(0, i);
    var path = i === -1 ? '/' : rest.slice(i + 1);
    if (path.charAt(0) !== '/') path = '/' + path;
    return { name: name, path: path, url: '/' + name + path };
  }

  function adapt(graph) {
    var nodes = (graph && graph.nodes) || [];
    var edges = (graph && graph.edges) || [];
    var base = graph && graph.baseurl;
    var byId = Object.create(null);
    var entries = [];
    var nextColor = 0;

    nodes.forEach(function (n) {
      if (!n || typeof n.id !== 'string' || n.id.charAt(0) !== '/') return;
      var section = n.section || (n.kind === 'page' ? 'page' : n.kind) || 'page';
      if (!(section in colors) && section !== 'page') {
        colors[section] = SECTION_COLORS[nextColor % SECTION_COLORS.length];
        nextColor += 1;
      }
      var entry = {
        url: joinBase(base, n.url || n.id),
        title: n.title || n.id,
        basename: key(n.id),
        collection: section,
        tags: n.tags || [],
        excerpt: [n.kind, n.date].filter(Boolean).join(' · '),
        outgoing: []
      };
      byId[n.id] = entry;
      entries.push(entry);
    });

    edges.forEach(function (e) {
      if (!e) return;
      var src = byId[e.source];
      if (!src) return;
      var target = String(e.target || '');
      if (target.indexOf('member:') === 0) {
        if (!byId[target]) {
          var m = memberUrl(target);
          colors.member = MEMBER_COLOR;
          byId[target] = {
            url: m.url,
            title: m.path === '/' ? m.name : m.name + ' ' + m.path,
            basename: key(target),
            collection: 'member',
            tags: [],
            excerpt: 'Another site in this collection',
            outgoing: []
          };
          entries.push(byId[target]);
        }
      } else if (!byId[target]) {
        return; // synthetic section node or unknown target: nothing to open
      }
      if (src.outgoing.indexOf(key(target)) === -1) src.outgoing.push(key(target));
    });

    return { entries: entries, source: 'graph', schema: graph && graph.schema };
  }

  function fetchJson(url) {
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function load(indexUrl) {
    var cfg = window.OBSIDIAN_CONFIG || {};
    if (!cfg.graphDataUrl) return fetchJson(indexUrl);
    return fetchJson(cfg.graphDataUrl)
      .then(function (graph) {
        var out = adapt(graph);
        if (!out.entries.length) throw new Error('graph.json has no page nodes');
        return out;
      })
      .catch(function (err) {
        console.warn('[obsidian-graph-data] graph.json unusable, using wiki-index:', err);
        return fetchJson(indexUrl);
      });
  }

  window.ObsidianGraphData = { load: load, adapt: adapt, colors: colors };
})();
