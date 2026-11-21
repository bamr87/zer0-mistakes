// Unit tests for the resolver and the emitters, on small hand-made sources.

import test from "node:test";
import assert from "node:assert/strict";
import {
  flatten, mergeSets, resolveAll, resolveTheme, emitCss, declarations, treeFromFlat, skinFromRecipe,
  checkContrast, parseColor, mix, contrast, colorToCss, catalog, emitDtcg, validateOverride,
} from "../lib/index.mjs";
import { loadSource, stamp, readStamp, buildAll } from "../scripts/node.mjs";
import { parseCss, collect } from "./helpers.mjs";

const hex = (h) => ({ $value: h });
const tiny = {
  name: "tiny",
  version: "0.0.0",
  base: {
    color: { $type: "color", primary: hex("#336699"), bg: hex("#ffffff"), ink: hex("#111111"), link: { $value: "{color.primary}" } },
    radius: { $type: "dimension", $root: { $value: "4px" }, lg: { $value: { value: 8, unit: "px" } } },
  },
  modes: { dark: { color: { bg: hex("#000000"), ink: hex("#eeeeee") } } },
  skins: { red: { label: "Red", light: { color: { primary: hex("#cc0000") } } } },
};
const decls = (opts) => new Map(declarations(resolveTheme(tiny, opts)).map(([n, v]) => [n, v]));

test("types are inherited from the group, and $root names the group itself", () => {
  const d = decls({});
  assert.equal(d.get("--zer0-color-primary"), "#336699");
  assert.equal(d.get("--zer0-radius"), "4px");
  assert.equal(d.get("--zer0-radius-lg"), "8px");
});

test("an alias prints as a reference and follows its target", () => {
  assert.equal(decls({}).get("--zer0-color-link"), "var(--zer0-color-primary)");
  assert.equal(resolveTheme(tiny, { skin: "red" }).get("color.link").value.r, 204);
});

test("a token with no type anywhere is an error, as the format requires", () => {
  assert.throws(() => resolveAll(flatten({ x: { $value: 1 } })), /no \$type/);
});

test("unknown and circular references are reported with the path", () => {
  assert.throws(() => resolveAll(flatten({ a: { $type: "color", $value: "{b}" } })), /unknown token \{b\}/);
  const loop = { $type: "color", a: { $value: "{b}" }, b: { $value: "{a}" } };
  assert.throws(() => resolveAll(flatten(loop)), /circular reference: a -> b -> a/);
});

test("token names may not contain the characters references use", () => {
  assert.throws(() => flatten({ "a.b": { $type: "number", $value: 1 } }), /may not contain/);
});

test("an override keeps the type and the role flags of the token it replaces", () => {
  const base = flatten({ color: { $type: "color", brand: { $value: "#000000", $extensions: { "com.zer0-mistakes": { rgb: true } } } } });
  const over = flatten({ color: { brand: { $value: "#ff0000" } } });
  const t = resolveAll(mergeSets(base, over)).get("color.brand");
  assert.equal(t.type, "color");
  assert.equal(t.rgb, true);
  assert.equal(colorToCss(t.value), "#ff0000");
});

test("colour maths matches CSS: color-mix in srgb, and WCAG contrast", () => {
  // 10% of #6fa8dc over white: 240.6, 246.3, 251.5 -> f1 f6 fc.
  assert.equal(colorToCss(mix(parseColor("#6fa8dc"), 0.1, parseColor("#ffffff"))), "#f1f6fc");
  assert.equal(Math.round(contrast(parseColor("#000"), parseColor("#fff"))), 21);
  assert.equal(colorToCss(mix(parseColor("#dee2e6"), 0.42, parseColor("transparent"))), "rgba(222, 226, 230, 0.42)");
});

test("modes: a dark block restates only what changes, and auto follows the system", () => {
  const blocks = parseCss(emitCss(tiny, { layer: false }));
  const dark = collect(blocks, (b) => b.at.length === 0 && b.selector.startsWith('[data-theme="dark"]'));
  assert.deepEqual([...dark.keys()], ["color-scheme", "--zer0-color-bg", "--zer0-color-ink"]);
  assert.ok(blocks.some((b) => b.at[0] === "@media (prefers-color-scheme: dark)" && b.selector.startsWith(":root:not(")));
});

test("a single mode, a default of dark, a prefix and a layer are all options", () => {
  const only = parseCss(emitCss(tiny, { modes: ["dark"], layer: false }));
  assert.equal(only.length, 1);
  assert.equal(only[0].decls.get("--zer0-color-bg"), "#000000");

  const darkFirst = parseCss(emitCss(tiny, { defaultMode: "dark", layer: false }));
  assert.equal(darkFirst[0].decls.get("--zer0-color-bg"), "#000000");
  assert.equal(darkFirst[1].selector, '[data-theme="light"], [data-bs-theme="light"]');
  assert.ok(!darkFirst.some((b) => b.at.length));

  const css = emitCss(tiny, { prefix: "fleet", layer: "fleet.tokens" });
  assert.match(css, /^@layer fleet\.tokens \{/);
  assert.match(css, /--fleet-color-primary: #336699;/);
});

test("a skin can be baked into :root or switched with data-theme-skin", () => {
  const baked = parseCss(emitCss(tiny, { skin: "red", layer: false }));
  assert.equal(baked[0].decls.get("--zer0-color-primary"), "#cc0000");
  const switched = parseCss(emitCss(tiny, { skins: "all", layer: false }));
  const red = switched.find((b) => b.selector.startsWith('[data-theme-skin="red"]'));
  // The link is an alias of the primary, so the skin block restates it too.
  assert.deepEqual([...red.decls.keys()], ["--zer0-color-primary", "--zer0-color-link"]);
});

test("overrides arrive as a flat map and merge over the skin", () => {
  const tokens = treeFromFlat({ "color.primary": "#00aa00", radius: "6px", "radius.lg": "12px" });
  const d = new Map(declarations(resolveTheme(tiny, { skin: "red", tokens })).map(([n, v]) => [n, v]));
  assert.equal(d.get("--zer0-color-primary"), "#00aa00");
  assert.equal(d.get("--zer0-radius"), "6px");
  assert.equal(d.get("--zer0-radius-lg"), "12px");
});

test("a recipe of five colours makes a full skin on the real source", () => {
  const source = loadSource();
  const skin = skinFromRecipe({ brand: "#0e304f", accent: "#6fb4d6", link: { light: "#0e304f", dark: "#a9d8ef" } });
  const light = resolveTheme(source, { skin, mode: "light" });
  assert.equal(colorToCss(light.get("color.on-primary").value), "#fff");
  assert.equal(colorToCss(light.get("color.border").value), "rgba(14, 48, 79, 0.28)");
  const failing = (mode) => checkContrast(resolveTheme(source, { skin, mode })).filter((p) => !p.pass).map((p) => p.id);
  assert.deepEqual(failing("light"), []);
  assert.deepEqual(failing("dark"), []);
});

test("every palette skin passes WCAG AA in both modes; the known exceptions are listed", () => {
  const cat = catalog(loadSource());
  const failing = {};
  for (const [id, report] of [["base", cat.base.contrast], ...cat.skins.map((s) => [s.id, s.contrast])]) {
    for (const mode of ["light", "dark"]) {
      const bad = report[mode].filter((p) => !p.pass).map((p) => p.id);
      if (bad.length) failing[`${id} ${mode}`] = bad;
    }
  }
  // The theme never renders un-skinned (its default skin is air), so the bare
  // base keeps Bootstrap's white-on-blue. bashos carries the fleet console's
  // values as they are. Anything else failing is a regression.
  assert.deepEqual(failing, {
    "base light": ["on-primary on primary", "on-primary on primary-hover", "on-primary on primary-active"],
    "base dark": ["link on bg", "link on bg-elevated", "on-primary on primary", "on-primary on primary-hover", "on-primary on primary-active"],
    "bashos light": ["link on bg", "link on bg-elevated", "link-hover on bg"],
  });
});

test("a resolved Design Tokens export has concrete values and no aliases", () => {
  const tree = emitDtcg(resolveTheme(loadSource(), { skin: "aqua", mode: "dark" }));
  assert.equal(tree.color.primary.$value.hex, "#00b4d8");
  assert.equal(tree.radius.$root.$value.value, 0.375);
  assert.ok(!JSON.stringify(tree).includes('"{'));
});

test("a stamp names the kit and version and detects an edited file", () => {
  const text = stamp(":root { --x: 1; }\n", { version: "1.2.3", file: "x.css" });
  assert.deepEqual(readStamp(text), { kit: "zer0-tokens", version: "1.2.3", file: "x.css", ok: true });
  assert.equal(readStamp(text.replace("--x: 1", "--x: 2")).ok, false);
  assert.equal(readStamp(":root {}"), null);
  const fleet = buildAll(loadSource())["fleet-tokens.css"];
  assert.match(fleet.slice(0, 200), /fleet-tokens v\d+\.\d+\.\d+/);
});

test("a block that restates a token also restates the tokens built from it", () => {
  // Custom properties are computed where they are declared. Without this, a dark
  // section inside a light page would keep the light page's derived values.
  const source = {
    name: "t", version: "0.0.0",
    base: { color: { $type: "color", bg: { $value: "#ffffff" }, ink: { $value: "#111111" },
      wash: { $value: "{color.bg}", $extensions: { "com.zer0-mistakes": { mix: { color: "{color.ink}", weight: 0.1, with: "{color.bg}" } } } } } },
    modes: { dark: { color: { bg: { $value: "#000000" } } } },
    skins: {},
  };
  const blocks = parseCss(emitCss(source, { layer: false }));
  const dark = collect(blocks, (b) => b.at.length === 0 && b.selector.startsWith('[data-theme="dark"]'));
  assert.equal(dark.get("--zer0-color-wash"), "color-mix(in srgb, var(--zer0-color-ink) 10%, var(--zer0-color-bg))");
  assert.ok(!dark.has("--zer0-color-ink"), "an unchanged token with no changed dependency is not restated");
});

test("overrides typed into a form are read as text where that is unambiguous", () => {
  const source = loadSource();
  const tokens = treeFromFlat({
    "layer.modal": "2000",
    "font.sans": 'Inter, "Segoe UI", sans-serif',
    "motion.ease.standard": "cubic-bezier(0.3, 0, 0, 1)",
    "text.h1": { value: "4rem", css: "clamp(2.5rem, 5vw + 1rem, 4rem)" },
    "radius.circle": { value: "9999px", css: "50%" },
  });
  const d = new Map(declarations(resolveTheme(source, { tokens })).map(([n, v]) => [n, v]));
  assert.equal(d.get("--zer0-layer-modal"), "2000");
  assert.equal(d.get("--zer0-font-sans"), 'Inter, "Segoe UI", sans-serif');
  assert.equal(d.get("--zer0-motion-ease-standard"), "cubic-bezier(0.3, 0, 0, 1)");
  assert.equal(d.get("--zer0-text-h1"), "clamp(2.5rem, 5vw + 1rem, 4rem)");
});

test("one override can be validated on its own, with an error a form can show", () => {
  const source = loadSource();
  assert.deepEqual(validateOverride(source, "color.primary", "#0e304f"), { ok: true, css: "#0e304f" });
  assert.equal(validateOverride(source, "space.3", "12px").css, "12px");
  assert.match(validateOverride(source, "space.3", "wide").error, /not a dimension/);
  assert.match(validateOverride(source, "color.primary", "blurple").error, /not a colour/);
  assert.match(validateOverride(source, "color.nope", "#fff").error, /no token named color\.nope/);
});

test("on a page that already has a skin, dark values outrank that skin's own dark rules", () => {
  const css = emitCss(loadSource(), {
    skin: "aqua", against: "aqua", emit: "changes", layer: false, colorScheme: false,
    darkTokens: treeFromFlat({ "color.link": "#ffd166" }),
  });
  const dark = parseCss(css).find((b) => b.at.length === 0 && b.decls.get("--zer0-color-link") === "#ffd166");
  assert.ok(dark, "the dark link override is written");
  assert.match(dark.selector, /\[data-theme-skin="aqua"\]\[data-bs-theme="dark"\]/);
});

test("the catalogue says which skins the Jekyll theme ships", () => {
  const skins = Object.fromEntries(catalog(loadSource()).skins.map((s) => [s.id, s.jekyll]));
  assert.equal(skins.aqua, true);
  assert.equal(skins.primer, false);
  assert.equal(skins.bashos, false);
});

test("with emit: changes, a dark-only override is written in the dark block only", () => {
  const css = emitCss(loadSource(), {
    skin: "aqua", against: "aqua", emit: "changes", layer: false, colorScheme: false,
    darkTokens: treeFromFlat({ "color.bg": "#0b0a1e" }),
  });
  const blocks = parseCss(css).filter((b) => b.at.length === 0);
  const light = blocks.find((b) => b.selector.startsWith(":root"));
  assert.ok(!light?.decls.has("--zer0-color-bg"), "the light block leaves the page colour to the theme");
  assert.ok(blocks.some((b) => b.decls.get("--zer0-color-bg") === "#0b0a1e"));
});
