// Turns resolved themes into files: CSS custom properties (any prefix, any
// skin, light and dark), the Bootstrap bridge, a Tailwind theme, flat JSON,
// resolved Design Tokens files, and the catalogue a design UI reads.
//
// Pure functions, no Node APIs. Stamping with a checksum is the build script's
// job (scripts/build.mjs), because hashing needs Node or Web Crypto.

import { resolveTheme, formatCss, toDtcgValue, findSkin, flatten, EXT } from "./resolve.mjs";
import { colorToCss, rgbTriplet, contrast } from "./color.mjs";

export const DEFAULT_PREFIX = "zer0";

const OTHER = { light: "dark", dark: "light" };

/** Naming rules for one output: prefix, optional renames, optional allow-list. */
function context(theme, opts) {
  const prefix = opts.prefix ?? DEFAULT_PREFIX;
  const names = opts.names ?? {};
  const head = prefix ? `--${prefix}-` : "--";
  const declared = (path) => {
    const t = theme.get(path);
    return Boolean(t) && !t.private && (!opts.only || names[path] !== undefined);
  };
  return {
    name: (path) => (names[path] !== undefined ? `--${names[path]}` : `${head}${path.replaceAll(".", "-")}`),
    declared,
    // `literal` prints every reference as its value, for a file that must not
    // follow whatever else on the page redefines a token.
    emitted: opts.literal ? () => false : declared,
  };
}

/** [name, value, type] for every custom property a theme emits, in authored order. */
export function declarations(theme, opts = {}) {
  const ctx = context(theme, opts);
  // `r, g, b` companions belong to the token vocabulary, not to a renamed
  // subset of it, so a compatibility output leaves them out unless asked.
  const companions = opts.rgb ?? !opts.only;
  const out = [];
  for (const t of theme.values()) {
    if (!ctx.declared(t.path)) continue;
    const name = ctx.name(t.path);
    out.push([name, t.css(ctx), t.type]);
    if (companions && t.rgb && t.type === "color") out.push([`${name}-rgb`, rgbTriplet(t.value), "rgb"]);
  }
  return out;
}

const toMap = (decls) => new Map(decls.map(([n, v]) => [n, v]));
const diff = (decls, against) => decls.filter(([n, v]) => against.get(n) !== v);

// A custom property that refers to another is computed on the element that
// declares it, and descendants inherit the result. So a block that restates a
// token for a nested section (a dark band on a light page) must also restate
// every token built from it, or those keep the outer section's value.
function withDependents(subset, full) {
  const names = new Set(subset.map(([n]) => n));
  for (let grew = true; grew; ) {
    grew = false;
    for (const [name, value] of full) {
      if (names.has(name)) continue;
      for (const m of value.matchAll(/var\((--[\w-]+)/g)) {
        if (names.has(m[1])) {
          names.add(name);
          grew = true;
          break;
        }
      }
    }
  }
  return full.filter(([n]) => names.has(n));
}
const block = (selector, decls, extra = []) =>
  decls.length + extra.length === 0
    ? ""
    : `${selector} {\n${[...extra, ...decls.map(([n, v]) => `  ${n}: ${v};`)].join("\n")}\n}\n`;
const indent = (css) => css.replace(/^(?=.)/gm, "  ");

const modeSelectors = (mode) => `[data-theme="${mode}"], [data-bs-theme="${mode}"]`;
const notMode = (mode) => `:not([data-theme="${mode}"]):not([data-bs-theme="${mode}"])`;

function skinSelectors(id, mode, sameElement) {
  const s = `[data-theme-skin="${id}"]`;
  const island = `${s} [data-theme="${mode}"], ${s} [data-bs-theme="${mode}"]`;
  return sameElement ? `${s}[data-theme="${mode}"], ${s}[data-bs-theme="${mode}"], ${island}` : `${s}, ${island}`;
}

/**
 * The shared shape of every CSS output: a root block for the first mode, a
 * block for the other mode, one pair of blocks per switchable skin, and the
 * same dark values again under `prefers-color-scheme` when the mode is auto.
 * `declsFor(theme)` supplies the declarations, so tokens and the Bootstrap
 * bridge share the cascade logic.
 */
function emitBlocks(source, opts, declsFor, nameFor) {
  const modes = opts.modes ?? ["light", "dark"];
  const defaultMode = opts.defaultMode ?? "auto";
  const first = modes.length === 1 ? modes[0] : defaultMode === "dark" ? "dark" : "light";
  const second = modes.length === 2 ? OTHER[first] : null;
  const auto = Boolean(second) && defaultMode === "auto";
  const scheme = opts.colorScheme === false ? () => [] : (mode) => [`  color-scheme: ${mode};`];
  const themeFor = (skin, mode) =>
    resolveTheme(source, { skin, mode, tokens: opts.tokens, darkTokens: opts.darkTokens });
  // emit: "changes" keeps only what differs from a reference theme (the bare
  // base, or the skin named by `against`). A site that already loads the
  // theme's stylesheet then declares its own values and nothing else.
  const changesOnly = opts.emit === "changes";
  const reference = new Map();
  // What the caller states itself is always written, even where it happens to
  // equal the reference: its overrides, and a skin given inline. A built-in
  // skin named by id is the reference's business, not the caller's.
  // Dark-only statements count in dark mode only.
  const stated = (skin, mode) => {
    const paths = new Set();
    const add = (tree) => {
      if (tree) for (const path of flatten(tree).keys()) paths.add(path);
    };
    const dark = mode !== "light";
    add(opts.tokens);
    if (dark) add(opts.darkTokens);
    if (skin && typeof skin === "object") {
      add(skin.light);
      if (dark) add(skin.dark);
    }
    return paths;
  };
  const declsOf = (skin, mode) => {
    const theme = themeFor(skin, mode);
    const decls = declsFor(theme);
    if (!changesOnly) return decls;
    if (!reference.has(mode)) {
      reference.set(mode, toMap(declsFor(resolveTheme(source, { skin: opts.against ?? null, mode }))));
    }
    const ref = reference.get(mode);
    const keep = new Set();
    if (nameFor) {
      const name = nameFor(theme);
      for (const path of stated(skin, mode)) keep.add(name(path)).add(`${name(path)}-rgb`);
    }
    return decls.filter(([n, v]) => keep.has(n) || ref.get(n) !== v);
  };

  const a = declsOf(opts.skin, first);
  const aMap = toMap(a);
  let css = block(second ? `:root, ${modeSelectors(first)}` : ":root", a, scheme(first));

  let bDiff = [];
  if (second) {
    const b = declsOf(opts.skin, second);
    bDiff = withDependents(diff(b, aMap), b);
    // When the page already has a skin (`against`), its own stylesheet sets
    // that skin's second-mode values under [data-theme-skin][mode], which
    // outranks a plain [mode] selector. Match it, so this file still decides.
    const pageSkin = typeof opts.against === "string" ? `[data-theme-skin="${opts.against}"]` : "";
    const selectors = pageSkin
      ? `${modeSelectors(second)}, ${pageSkin}[data-theme="${second}"], ${pageSkin}[data-bs-theme="${second}"]`
      : modeSelectors(second);
    css += block(selectors, bDiff, scheme(second));
  }
  const bMap = toMap(bDiff);
  let autoCss = auto ? block(`:root${notMode("light")}`, bDiff, scheme("dark")) : "";

  const skinIds = opts.skins === "all" ? Object.keys(source.skins ?? {}) : opts.skins ?? [];
  for (const id of skinIds) {
    const sa = declsOf(id, first);
    const saDiff = withDependents(diff(sa, aMap), sa);
    css += block(skinSelectors(id, first, false), saDiff);
    if (!second) continue;
    // What the second-mode skin block has to restate depends on where the mode
    // attribute sits. On the skinned element the skin's first-mode block wins
    // ties; on a descendant, or in the auto media query, the plain second-mode
    // block wins. Restate anything that differs in either case.
    const saMap = toMap(saDiff);
    const sameElement = new Map([...aMap, ...bMap, ...saMap]);
    const descendant = new Map([...aMap, ...saMap, ...bMap]);
    const sb = declsOf(id, second);
    const sbDiff = withDependents(
      sb.filter(([n, v]) => sameElement.get(n) !== v || descendant.get(n) !== v),
      sb,
    );
    css += block(skinSelectors(id, second, true), sbDiff);
    if (auto) autoCss += block(`[data-theme-skin="${id}"]${notMode("light")}`, sbDiff);
  }

  if (autoCss) css += `@media (prefers-color-scheme: dark) {\n${indent(autoCss)}}\n`;
  return css;
}

function reducedMotion(source, opts) {
  if (opts.emit === "changes") return "";
  const theme = resolveTheme(source, { skin: opts.skin, tokens: opts.tokens });
  const ctx = context(theme, opts);
  const decls = [...theme.values()]
    .filter((t) => t.reducedMotion !== undefined && ctx.emitted(t.path))
    .map((t) => [ctx.name(t.path), formatCss(t.type, t.reducedMotion)]);
  return decls.length
    ? `@media (prefers-reduced-motion: reduce) {\n${indent(block(":root", decls))}}\n`
    : "";
}

const layered = (css, layer) => (layer ? `@layer ${layer} {\n${indent(css)}}\n` : css);

/**
 * Tokens as CSS custom properties.
 * opts: prefix, skin (built into :root), skins (switchable with
 * data-theme-skin: a list of ids, or "all"), modes, defaultMode
 * ("auto" | "light" | "dark"), layer (cascade layer name, or false), tokens and
 * darkTokens (overrides), names + only (rename, and emit only renamed tokens),
 * strategy ("attribute" | "light-dark"), emit ("all" | "changes") with against
 * (the skin to compare with), literal (print values, never references),
 * colorScheme (false omits the color-scheme declarations).
 */
export function emitCss(source, opts = {}) {
  const layer = opts.layer === undefined ? "zer0.tokens" : opts.layer;
  if (opts.strategy === "light-dark") return layered(emitLightDark(source, opts), layer);
  const css =
    emitBlocks(source, opts, (theme) => declarations(theme, opts), (theme) => context(theme, opts).name) +
    reducedMotion(source, opts);
  return layered(css, layer);
}

/** One :root block using CSS light-dark(), for hosts that drive `color-scheme` themselves. */
function emitLightDark(source, opts) {
  const themeFor = (mode) =>
    resolveTheme(source, { skin: opts.skin, mode, tokens: opts.tokens, darkTokens: opts.darkTokens });
  const light = declarations(themeFor("light"), opts);
  const dark = toMap(declarations(themeFor("dark"), opts));
  const lines = ["  color-scheme: light dark;"];
  const media = [];
  for (const [name, value, type] of light) {
    const d = dark.get(name);
    if (d === value) lines.push(`  ${name}: ${value};`);
    else if (type === "color") lines.push(`  ${name}: light-dark(${value}, ${d});`);
    else {
      lines.push(`  ${name}: ${value};`);
      media.push([name, d]);
    }
  }
  let css = `:root {\n${lines.join("\n")}\n}\n`;
  if (media.length) css += `@media (prefers-color-scheme: dark) {\n${indent(block(":root", media))}}\n`;
  return css + reducedMotion(source, opts);
}

// Bootstrap 5.3 root variable <- token. "rgb" asks for the `r, g, b` form.
const BRIDGE = [
  ["--bs-primary", "color.primary"], ["--bs-primary-rgb", "color.primary", "rgb"],
  ["--bs-secondary", "color.secondary"], ["--bs-secondary-rgb", "color.secondary", "rgb"],
  ["--bs-success", "color.success"], ["--bs-success-rgb", "color.success", "rgb"],
  ["--bs-info", "color.info"], ["--bs-info-rgb", "color.info", "rgb"],
  ["--bs-warning", "color.warning"], ["--bs-warning-rgb", "color.warning", "rgb"],
  ["--bs-danger", "color.danger"], ["--bs-danger-rgb", "color.danger", "rgb"],
  ["--bs-body-bg", "color.bg"], ["--bs-body-bg-rgb", "color.bg", "rgb"],
  ["--bs-body-color", "color.ink"], ["--bs-body-color-rgb", "color.ink", "rgb"],
  ["--bs-secondary-color", "color.ink-muted"],
  ["--bs-tertiary-bg", "neutral.tertiary"],
  ["--bs-secondary-bg", "neutral.secondary"],
  ["--bs-border-color", "neutral.border"],
  ["--bs-link-color", "color.link"], ["--bs-link-color-rgb", "color.link", "rgb"],
  ["--bs-link-hover-color", "color.link-hover"], ["--bs-link-hover-color-rgb", "color.link-hover", "rgb"],
  ["--bs-code-color", "color.code-ink"],
  ["--bs-font-sans-serif", "font.sans"],
  ["--bs-font-monospace", "font.mono"],
  ["--bs-border-radius", "radius"],
  ["--bs-border-radius-sm", "radius.sm"],
  ["--bs-border-radius-lg", "radius.lg"],
  ["--bs-border-radius-xl", "radius.xl"],
  ["--bs-border-radius-pill", "radius.pill"],
];

function bridgeDeclarations(theme, opts) {
  const ctx = context(theme, opts);
  const out = [];
  const wanted = opts.variables ? new Set(opts.variables) : null;
  for (const [bs, path, form] of BRIDGE) {
    const t = theme.get(path);
    if (!t || (wanted && !wanted.has(bs))) continue;
    if (form === "rgb") {
      out.push([bs, t.rgb && ctx.emitted(path) ? `var(${ctx.name(path)}-rgb)` : rgbTriplet(t.value), "rgb"]);
    } else {
      out.push([bs, ctx.emitted(path) ? `var(${ctx.name(path)})` : t.css(ctx), t.type]);
    }
  }
  // `map` adds or replaces entries: a token path, or a literal value.
  for (const [bs, target] of Object.entries(opts.map ?? {})) {
    const t = theme.get(target);
    const value = !t ? String(target) : ctx.emitted(target) ? `var(${ctx.name(target)})` : t.css(ctx);
    const at = out.findIndex(([n]) => n === bs);
    if (at === -1) out.push([bs, value, t?.type ?? "literal"]);
    else out[at] = [bs, value, t?.type ?? "literal"];
  }
  return out;
}

// The component wiring that today lives inside each skin's Sass mixin call,
// written once in terms of tokens. Bootstrap compiles its button colours, so
// setting --bs-primary alone does not repaint `.btn-primary`.
function bridgeComponents(p) {
  const v = (name) => `var(--${p}-color-${name})`;
  const fill = `color: ${v("on-primary")} !important;\n  background-color: ${v("primary")};\n  border-color: ${v("primary")};`;
  return `
.btn-primary {
  --bs-btn-color: ${v("on-primary")};
  --bs-btn-bg: ${v("primary")};
  --bs-btn-border-color: ${v("primary")};
  --bs-btn-hover-color: ${v("on-primary")};
  --bs-btn-hover-bg: ${v("primary-hover")};
  --bs-btn-hover-border-color: ${v("primary-hover")};
  --bs-btn-active-color: ${v("on-primary")};
  --bs-btn-active-bg: ${v("primary-active")};
  --bs-btn-active-border-color: ${v("primary-active")};
  --bs-btn-disabled-color: ${v("on-primary")};
  --bs-btn-disabled-bg: ${v("primary")};
  --bs-btn-disabled-border-color: ${v("primary")};
}
.btn-outline-primary {
  --bs-btn-color: ${v("link")};
  --bs-btn-border-color: ${v("primary")};
  --bs-btn-hover-color: ${v("on-primary")};
  --bs-btn-hover-bg: ${v("primary")};
  --bs-btn-hover-border-color: ${v("primary")};
  --bs-btn-active-color: ${v("on-primary")};
  --bs-btn-active-bg: ${v("primary")};
  --bs-btn-active-border-color: ${v("primary")};
}
.badge.bg-primary {
  --bs-badge-color: ${v("on-primary")};
}
.text-bg-primary {
  color: ${v("on-primary")} !important;
}
.text-primary,
.link-primary {
  color: ${v("link")} !important;
}
.border-primary {
  border-color: ${v("primary")} !important;
}
.form-control:focus,
.form-select:focus,
.form-check-input:focus {
  border-color: ${v("primary")};
  box-shadow: var(--${p}-shadow-focus);
}
.form-check-input:checked {
  background-color: ${v("primary")};
  border-color: ${v("primary")};
}
.list-group-item.active,
.page-item.active .page-link,
.page-link.active {
  ${fill}
}
.progress-bar {
  background-color: ${v("primary")};
}
`.trimStart();
}

/**
 * Bootstrap 5.3 driven by the tokens: sets `--bs-*` from them, and (unless
 * components is false) re-wires the primary components. `variables` limits it
 * to the listed `--bs-*` names; `map` adds or replaces entries with a token
 * path or a literal. Load it after Bootstrap's CSS; it is never layered,
 * because Bootstrap's own rules are not.
 */
export function emitBootstrapBridge(source, opts = {}) {
  // Always the whole bridge: a page has no "base bridge" to compare with, so
  // emit: "changes" does not apply here.
  const vars = emitBlocks(source, { ...opts, colorScheme: false, emit: "all" }, (theme) => bridgeDeclarations(theme, opts));
  return opts.components === false ? vars : `${vars}\n${bridgeComponents(opts.prefix ?? DEFAULT_PREFIX)}`;
}

/** A Tailwind 4 `@theme inline` block that points Tailwind's theme at the tokens. */
export function emitTailwind(source, opts = {}) {
  const theme = resolveTheme(source, { skin: opts.skin, tokens: opts.tokens });
  const ctx = context(theme, opts);
  const lines = [];
  for (const t of theme.values()) {
    if (!ctx.emitted(t.path)) continue;
    const [group, ...rest] = t.path.split(".");
    const tail = rest.join("-");
    const ref = `var(${ctx.name(t.path)})`;
    if (group === "color") lines.push(`  --color-${tail}: ${ref};`);
    else if (group === "font" && rest.length === 1) lines.push(`  --font-${tail}: ${ref};`);
    else if (group === "radius") lines.push(`  --radius-${tail || "base"}: ${ref};`);
    else if (group === "shadow") lines.push(`  --shadow-${tail}: ${ref};`);
    else if (group === "bp") lines.push(`  --breakpoint-${tail}: ${formatCss(t.type, t.value)};`);
  }
  return `@theme inline {\n${lines.join("\n")}\n}\n`;
}

const inlineCtx = { name: () => "", emitted: () => false };
const literal = (t) => (t.type === "color" ? colorToCss(t.value) : t.css(inlineCtx));

/** Every token of one theme as computed text: { path: { name, type, value } }. */
export function flatValues(theme, opts = {}) {
  const ctx = context(theme, opts);
  const out = {};
  for (const t of theme.values()) {
    out[t.path] = { name: ctx.name(t.path), type: t.type, value: literal(t), ...(t.private ? { private: true } : {}) };
  }
  return out;
}

/** One theme as a fully resolved Design Tokens tree: no aliases, no derivations. */
export function emitDtcg(theme) {
  const tree = {};
  const children = new Set();
  for (const path of theme.keys()) {
    const parts = path.split(".");
    for (let i = 1; i < parts.length; i++) children.add(parts.slice(0, i).join("."));
  }
  for (const t of theme.values()) {
    const parts = t.path.split(".");
    let node = tree;
    for (const part of parts.slice(0, -1)) node = node[part] ??= {};
    const token = { $type: t.type, $value: toDtcgValue(t.type, t.value) };
    if (t.description) token.$description = t.description;
    const css = literal(t);
    if (t.type !== "color" && css !== formatCss(t.type, t.value)) token.$extensions = { [EXT]: { css } };
    const leaf = parts.at(-1);
    if (children.has(t.path)) (node[leaf] ??= {}).$root = token;
    else node[leaf] = token;
  }
  return tree;
}

/** A nested token tree from a flat { "color.primary": value } map, as a site or a UI stores overrides. */
export function treeFromFlat(flat) {
  const tree = {};
  const paths = Object.keys(flat);
  for (const path of paths) {
    const parts = path.split(".");
    let node = tree;
    for (const part of parts.slice(0, -1)) node = node[part] ??= {};
    const leaf = parts.at(-1);
    // { value, css } carries CSS-only text (clamp(), %) beside the portable value.
    const given = flat[path];
    const token =
      given && typeof given === "object" && typeof given.css === "string" && "value" in given
        ? { $value: given.value, $extensions: { [EXT]: { css: given.css } } }
        : { $value: given };
    if (paths.some((other) => other.startsWith(`${path}.`))) (node[leaf] ??= {}).$root = token;
    else node[leaf] = { ...(node[leaf] ?? {}), ...token };
  }
  return tree;
}

const PAIRS = [
  ["ink on bg", "color.ink", "color.bg"],
  ["ink on bg-elevated", "color.ink", "color.bg-elevated"],
  ["ink-muted on bg", "color.ink-muted", "color.bg"],
  ["link on bg", "color.link", "color.bg"],
  ["link on bg-elevated", "color.link", "color.bg-elevated"],
  ["link-hover on bg", "color.link-hover", "color.bg"],
  ["on-primary on primary", "color.on-primary", "color.primary"],
  ["on-primary on primary-hover", "color.on-primary", "color.primary-hover"],
  ["on-primary on primary-active", "color.on-primary", "color.primary-active"],
  ["code-ink on code-bg", "color.code-ink", "color.code-bg"],
];

/** WCAG AA (4.5:1) for the text and surface pairs every theme has to keep readable. */
export function checkContrast(theme, min = 4.5) {
  return PAIRS.filter(([, fg, bg]) => theme.has(fg) && theme.has(bg)).map(([id, fg, bg]) => {
    const page = theme.get("color.bg").value;
    const surface = theme.get(bg).value;
    const solid = surface.a >= 1 ? surface : { ...surface, ...compositeOver(surface, page) };
    const ratio = Math.round(contrast(theme.get(fg).value, solid) * 100) / 100;
    return { id, fg, bg, ratio, min, pass: ratio >= min };
  });
}

function compositeOver(fg, bg) {
  const ch = (k) => Math.round(fg[k] * fg.a + bg[k] * (1 - fg.a));
  return { r: ch("r"), g: ch("g"), b: ch("b"), a: 1 };
}

const CATEGORY_LABELS = {
  color: "Colour", logo: "Logo palette", font: "Fonts", text: "Type sizes", leading: "Line heights",
  space: "Spacing", sidebar: "Sidebars", layout: "Layout widths", radius: "Corner radii",
  shadow: "Shadows", motion: "Motion", layer: "Layers", bp: "Breakpoints",
};
const SWATCHES = ["primary", "accent", "link", "link-hover", "on-primary", "bg", "bg-elevated", "bg-muted", "ink", "ink-muted", "border"];

/**
 * What a design UI needs to list tokens and skins without resolving anything
 * itself: every public token with its light and dark value, and every skin
 * with swatches and its contrast report.
 */
export function catalog(source, opts = {}) {
  const light = resolveTheme(source, { mode: "light" });
  const dark = resolveTheme(source, { mode: "dark" });
  const ctx = context(light, opts);
  const categories = new Map();
  for (const t of light.values()) {
    if (t.private) continue;
    const id = t.path.split(".")[0];
    if (!categories.has(id)) categories.set(id, { id, label: CATEGORY_LABELS[id] ?? id, tokens: [] });
    categories.get(id).tokens.push({
      path: t.path,
      name: ctx.name(t.path),
      type: t.type,
      description: t.description ?? "",
      light: literal(t),
      dark: literal(dark.get(t.path)),
      derived: t.derived,
    });
  }
  const swatches = (theme) =>
    Object.fromEntries(SWATCHES.map((k) => [k, colorToCss(theme.get(`color.${k}`).value)]));
  const skins = Object.keys(source.skins ?? {}).map((id) => {
    const skin = findSkin(source, id);
    const l = resolveTheme(source, { skin: id, mode: "light" });
    const d = resolveTheme(source, { skin: id, mode: "dark" });
    return {
      id,
      label: skin.label ?? id,
      description: skin.description ?? "",
      // true when the Jekyll theme ships this skin, so `theme_skin: <id>` works there.
      jekyll: Boolean(skin.jekyll),
      light: swatches(l),
      dark: swatches(d),
      contrast: { light: checkContrast(l), dark: checkContrast(d) },
    };
  });
  return {
    name: source.name,
    version: source.version,
    prefix: opts.prefix ?? DEFAULT_PREFIX,
    base: { light: swatches(light), dark: swatches(dark), contrast: { light: checkContrast(light), dark: checkContrast(dark) } },
    categories: [...categories.values()],
    skins,
  };
}

/**
 * Would this one override build? Returns { ok: true, css } with the value as it
 * would be written, or { ok: false, error } in words a form can show.
 */
export function validateOverride(source, path, value, opts = {}) {
  try {
    const base = resolveTheme(source, { skin: opts.skin, mode: opts.mode });
    if (!base.has(path)) return { ok: false, error: `there is no token named ${path}` };
    const theme = resolveTheme(source, { skin: opts.skin, mode: opts.mode, tokens: treeFromFlat({ [path]: value }) });
    return { ok: true, css: literal(theme.get(path)) };
  } catch (err) {
    return { ok: false, error: String(err.message ?? err).replace(`${path}: `, "") };
  }
}
