// The token source has to say exactly what the theme says today. These tests
// compare it with the three hand-written files it will eventually generate:
// the design-system mirror (which scripts/design-system-check.rb already ties
// to _sass/tokens/), the skin mirror, and the zer0-ui-tokens kit in studio/.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_DIR, loadSource } from "../scripts/node.mjs";
import { resolveTheme, declarations, emitBootstrapBridge, COMPAT } from "../lib/index.mjs";
import { parseCss, resolveVars, normalize, collect } from "./helpers.mjs";

const ROOT = join(PACKAGE_DIR, "..", "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const source = loadSource();

// Tokens this package adds to the theme's vocabulary. Additions only.
const ADDED = new Set(["--zer0-color-primary-hover", "--zer0-color-primary-active"]);

const mirrorDir = "_design-system/tokens";
const mirrorBlocks = readdirSync(join(ROOT, mirrorDir))
  .filter((f) => f.endsWith(".css") && f !== "skins.css")
  .flatMap((f) => parseCss(read(`${mirrorDir}/${f}`)));
const plain = (b) => b.at.length === 0;
const mirrorLight = collect(mirrorBlocks, (b) => plain(b) && /(^|,\s*):root\b/.test(b.selector));
const mirrorDark = new Map([
  ...mirrorLight,
  ...collect(mirrorBlocks, (b) => plain(b) && b.selector === '[data-bs-theme="dark"]'),
]);

const built = (opts) => {
  const map = new Map(declarations(resolveTheme(source, opts)).map(([n, v]) => [n, v]));
  return (name) => normalize(resolveVars(map.get(name) ?? "", map));
};
const names = (opts) => new Set(declarations(resolveTheme(source, opts)).map(([n]) => n));

test("declares exactly the theme's --zer0-* names, plus the documented additions", () => {
  const mirror = new Set([...mirrorLight.keys()].filter((n) => n.startsWith("--zer0-")));
  const ours = names({});
  assert.deepEqual([...mirror].filter((n) => !ours.has(n)), [], "names the theme has and the source lacks");
  assert.deepEqual([...ours].filter((n) => !mirror.has(n) && !ADDED.has(n)), [], "undocumented new names");
  assert.equal(mirror.size, 100);
});

for (const [mode, mirror] of [["light", mirrorLight], ["dark", mirrorDark]]) {
  test(`every --zer0-* value matches the theme in ${mode} mode`, () => {
    const ours = built({ mode });
    const wrong = [];
    for (const [name, value] of mirror) {
      if (!name.startsWith("--zer0-")) continue;
      const want = normalize(resolveVars(value, mirror));
      if (ours(name) !== want) wrong.push(`${name}: source ${ours(name)} != theme ${want}`);
    }
    assert.deepEqual(wrong, []);
  });
}

test("reduced motion collapses the same durations to the same value", () => {
  const mirror = collect(mirrorBlocks, (b) => b.at.some((a) => a.includes("prefers-reduced-motion")));
  const theme = resolveTheme(source, {});
  for (const [name, value] of mirror) {
    const path = name.replace("--zer0-", "").replace("motion-duration-", "motion.duration.");
    const t = theme.get(path);
    assert.ok(t?.reducedMotion, `${name} has no reduced-motion value`);
    assert.equal(`${t.reducedMotion.value}${t.reducedMotion.unit}`, value);
  }
  assert.equal(mirror.size, 3);
});

test("each palette skin sets the values the theme's skin file sets, in both modes", () => {
  const blocks = parseCss(read(`${mirrorDir}/skins.css`));
  const bridge = (skin, mode) => {
    const css = emitBootstrapBridge(source, { skin, modes: [mode], components: false });
    return collect(parseCss(css), () => true);
  };
  const seen = new Set();
  const wrong = [];
  for (const b of blocks) {
    const m = /^\[data-theme-skin="([a-z]+)"\](\[data-bs-theme="dark"\])?$/.exec(b.selector);
    assert.ok(m, `unexpected selector in skins.css: ${b.selector}`);
    const [, skin, dark] = m;
    const mode = dark ? "dark" : "light";
    seen.add(skin);
    const tokens = new Map(declarations(resolveTheme(source, { skin, mode })).map(([n, v]) => [n, v]));
    const all = new Map([...tokens, ...bridge(skin, mode)]);
    for (const [name, value] of b.decls) {
      const ours = normalize(resolveVars(all.get(name) ?? "", all));
      if (ours !== normalize(value)) wrong.push(`${skin} ${mode} ${name}: source ${ours} != theme ${normalize(value)}`);
    }
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual([...seen].sort(), ["air", "aqua", "dirt", "mint", "neon", "plum", "sunrise"]);
});

test("the primer skin reproduces the zer0-ui-tokens kit that studio/ vendors", () => {
  const blocks = parseCss(read("studio/app/assets/stylesheets/zer0-tokens.css"));
  const isRoot = (b) => b.selector === ":root";
  const kitDark = collect(blocks, (b) => isRoot(b) && !b.at.some((a) => a.startsWith("@media")));
  const kitLight = new Map([
    ...kitDark,
    ...collect(blocks, (b) => isRoot(b) && b.at.some((a) => a.includes("prefers-color-scheme: light"))),
  ]);
  const opts = COMPAT["zer0-ui-tokens"].options;
  const wrong = [];
  for (const [mode, kit] of [["light", kitLight], ["dark", kitDark]]) {
    const ours = new Map(declarations(resolveTheme(source, { skin: opts.skin, mode }), opts).map(([n, v]) => [n, v]));
    for (const [name, value] of kit) {
      if (!name.startsWith("--")) continue;
      const mine = normalize(resolveVars(ours.get(name) ?? "", ours));
      if (mine !== normalize(value)) wrong.push(`${mode} ${name}: source ${mine} != kit ${normalize(value)}`);
    }
    const extra = [...ours.keys()].filter((n) => !kit.has(n));
    assert.deepEqual(extra, [], `${mode}: names the kit does not have`);
  }
  assert.deepEqual(wrong, []);
});
