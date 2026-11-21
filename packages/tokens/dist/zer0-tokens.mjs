/*! zer0-tokens v0.2.0 | zer0-tokens.mjs | sha256:2ae47b38b82280947866c4d2d707aa2bcd5f61fdd01114828f7c6695444a3b30 | generated: change the token source, not this file */
// Colour maths for the token builder: parsing, CSS output, mixing and WCAG
// contrast. Pure functions, no Node APIs, so the same file runs in a browser
// (the zer0-CMS design workspace previews edits with it).

/** @typedef {{r:number,g:number,b:number,a:number,hex?:string}} Rgba */

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const hex2 = (n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0");

/**
 * Parse a colour into 8-bit sRGB channels plus alpha.
 * Accepts `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()`/`rgba()` with comma or
 * space syntax, `transparent`, and the Design Tokens object form
 * `{ colorSpace: "srgb", components: [r, g, b], alpha?, hex? }`.
 * @returns {Rgba}
 */
export function parseColor(input) {
  if (input && typeof input === "object") {
    if (typeof input.r === "number") return { a: 1, ...input };
    if (input.colorSpace && input.colorSpace !== "srgb") {
      throw new Error(`unsupported colorSpace "${input.colorSpace}" (only srgb)`);
    }
    if (!Array.isArray(input.components) || input.components.length !== 3) {
      throw new Error("color needs components: [r, g, b]");
    }
    const [r, g, b] = input.components.map((c) => Math.round(clamp(c, 0, 1) * 255));
    const out = { r, g, b, a: input.alpha ?? 1 };
    if (typeof input.hex === "string") {
      const fromHex = parseColor(input.hex);
      if (fromHex.r !== r || fromHex.g !== g || fromHex.b !== b) {
        throw new Error(`color hex ${input.hex} disagrees with its components`);
      }
      out.hex = input.hex;
    }
    return out;
  }
  if (typeof input !== "string") throw new Error(`not a colour: ${JSON.stringify(input)}`);
  const s = input.trim().toLowerCase();
  if (s === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) throw new Error(`bad hex colour: ${input}`);
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    const out = { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
    if (out.a === 1) out.hex = input.trim();
    return out;
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) throw new Error(`bad rgb colour: ${input}`);
    const ch = (p) => (p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p));
    const al = (p) => (p === undefined ? 1 : p.endsWith("%") ? parseFloat(p) / 100 : parseFloat(p));
    return { r: Math.round(ch(parts[0])), g: Math.round(ch(parts[1])), b: Math.round(ch(parts[2])), a: al(parts[3]) };
  }
  throw new Error(`not a colour: ${input}`);
}

/** `#rrggbb`, ignoring alpha. */
export function toHex(c) {
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
}

const trimNum = (n) => String(Math.round(n * 1000) / 1000);

/** CSS text: the authored hex when opaque, `rgba(r, g, b, a)` otherwise. */
export function colorToCss(c) {
  if (c.a >= 1) return c.hex ?? toHex(c);
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${trimNum(c.a)})`;
}

/** `r, g, b` for `rgba(var(--x-rgb), a)` consumers. */
export function rgbTriplet(c) {
  return `${c.r}, ${c.g}, ${c.b}`;
}

/** The Design Tokens object form of a colour. */
export function colorToDtcg(c) {
  const round = (n) => Math.round((n / 255) * 1000) / 1000;
  const out = { colorSpace: "srgb", components: [round(c.r), round(c.g), round(c.b)] };
  if (c.a < 1) out.alpha = Math.round(c.a * 1000) / 1000;
  out.hex = toHex(c);
  return out;
}

/**
 * `color-mix(in srgb, a weight, b)`: interpolate premultiplied sRGB channels.
 * `weight` is the share of `a`, 0 to 1.
 */
export function mix(a, weight, b) {
  const w = clamp(weight, 0, 1);
  const alpha = a.a * w + b.a * (1 - w);
  if (alpha === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const ch = (k) => (a[k] * a.a * w + b[k] * b.a * (1 - w)) / alpha;
  return { r: Math.round(ch("r")), g: Math.round(ch("g")), b: Math.round(ch("b")), a: alpha };
}

/** The same colour at a different alpha. */
export function withAlpha(c, alpha) {
  return { r: c.r, g: c.g, b: c.b, a: clamp(alpha, 0, 1) };
}

/** Paint `fg` over an opaque `bg`. */
export function composite(fg, bg) {
  if (fg.a >= 1) return fg;
  const ch = (k) => Math.round(fg[k] * fg.a + bg[k] * (1 - fg.a));
  return { r: ch("r"), g: ch("g"), b: ch("b"), a: 1 };
}

/** WCAG 2.x relative luminance of an opaque colour. */
export function luminance(c) {
  const lin = (v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** WCAG 2.x contrast ratio of text `fg` on `bg`; translucent text is composited first. */
export function contrast(fg, bg) {
  const solidBg = bg.a >= 1 ? bg : composite(bg, { r: 255, g: 255, b: 255, a: 1 });
  const l1 = luminance(composite(fg, solidBg));
  const l2 = luminance(solidBg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Black or white, whichever reads better on `bg`. */
export function readableOn(bg) {
  const black = { r: 0, g: 0, b: 0, a: 1, hex: "#000" };
  const white = { r: 255, g: 255, b: 255, a: 1, hex: "#fff" };
  return contrast(black, bg) >= contrast(white, bg) ? black : white;
}

// Reads token trees in the W3C Design Tokens format (2025.10), merges the
// sets that make up a theme (base, mode, skin, a site's overrides) and resolves
// every token to a concrete value plus a way to print it as CSS.
//
// Pure functions, no Node APIs: the CLI, the tests and a browser all use it.
//
// What this adds on top of the standard format lives under one `$extensions`
// key, EXT, so other tools can ignore it:
//   css            CSS-only text for the token (`clamp()`, `50%`). `{a.b}`
//                  inside it becomes a reference to that token; `{a.b|rgb}`
//                  becomes its `r, g, b` companion.
//   mix            { color, weight, with } -> color-mix(in srgb, color weight, with)
//   alpha          { color, alpha }        -> the colour at that alpha
//   rgb            true -> also emit `<name>-rgb` as `r, g, b`
//   private        true -> never emitted as a custom property; inlined where used
//   reducedMotion  the value under `prefers-reduced-motion: reduce`
//   layerColors    per-layer colour derivations for a shadow


export const EXT = "com.zer0-mistakes";

const ALIAS = /^\{([^{}]+)\}$/;
const WEIGHTS = {
  thin: 100, hairline: 100, "extra-light": 200, "ultra-light": 200, light: 300,
  normal: 400, regular: 400, book: 400, medium: 500, "semi-bold": 600, "demi-bold": 600,
  bold: 700, "extra-bold": 800, "ultra-bold": 800, black: 900, heavy: 900,
  "extra-black": 950, "ultra-black": 950,
};

/** Flatten a token tree into a Map of dotted path -> raw token. */
export function flatten(tree) {
  const out = new Map();
  const walk = (node, path, type) => {
    if (node === null || typeof node !== "object" || Array.isArray(node)) {
      throw new Error(`"${path.join(".")}" is not a token or a group`);
    }
    const here = node.$type ?? type;
    if ("$value" in node) {
      const key = path.join(".");
      if (!key) throw new Error("a token needs a name");
      out.set(key, {
        path: key,
        type: here,
        value: node.$value,
        description: node.$description,
        deprecated: node.$deprecated,
        ext: node.$extensions?.[EXT] ?? {},
      });
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === "$root") {
        walk(child, path, here);
      } else if (key.startsWith("$")) {
        continue;
      } else if (/[{}.]/.test(key)) {
        throw new Error(`token name "${key}" may not contain {, } or .`);
      } else {
        walk(child, [...path, key], here);
      }
    }
  };
  walk(tree ?? {}, [], undefined);
  return out;
}

// Facts about a token's role rather than its value: an override keeps them.
const STICKY = ["rgb", "private", "reducedMotion"];

/**
 * Merge flattened sets. A later set replaces a token's value and any
 * derivation, and keeps the earlier token's type, description and role flags
 * unless it states its own.
 */
export function mergeSets(...sets) {
  const out = new Map();
  for (const set of sets) {
    if (!set) continue;
    for (const [path, tok] of set) {
      const prev = out.get(path);
      const kept = {};
      for (const key of STICKY) if (prev?.ext[key] !== undefined) kept[key] = prev.ext[key];
      out.set(path, {
        ...tok,
        type: tok.type ?? prev?.type,
        description: tok.description ?? prev?.description,
        ext: { ...kept, ...tok.ext },
      });
    }
  }
  return out;
}

function parseDimension(v, path) {
  if (v && typeof v === "object" && typeof v.value === "number") {
    if (v.unit !== "px" && v.unit !== "rem") throw new Error(`${path}: dimension unit must be px or rem`);
    return { value: v.value, unit: v.unit };
  }
  if (v === 0 || v === "0") return { value: 0, unit: "rem" };
  const m = typeof v === "string" && /^(-?\d*\.?\d+)(px|rem)$/.exec(v.trim());
  if (m) return { value: parseFloat(m[1]), unit: m[2] };
  throw new Error(`${path}: not a dimension: ${JSON.stringify(v)}. Use px or rem; for clamp() or % give { "value": "3rem", "css": "clamp(…)" }`);
}

function parseDuration(v, path) {
  if (v && typeof v === "object" && typeof v.value === "number") {
    if (v.unit !== "ms" && v.unit !== "s") throw new Error(`${path}: duration unit must be ms or s`);
    return { value: v.value, unit: v.unit };
  }
  const m = typeof v === "string" && /^(\d*\.?\d+)(ms|s)$/.exec(v.trim());
  if (m) return { value: parseFloat(m[1]), unit: m[2] };
  throw new Error(`${path}: not a duration: ${JSON.stringify(v)}`);
}

const quoteFamily = (name) => (/^[a-zA-Z_-][\w-]*$/.test(name) ? name : `"${name}"`);
const dimCss = (d) => (d.value === 0 ? "0" : `${d.value}${d.unit}`);

/** Print a concrete value of a given type as CSS. */
export function formatCss(type, value) {
  switch (type) {
    case "color": return colorToCss(value);
    case "dimension": return dimCss(value);
    case "duration": return `${value.value}${value.unit}`;
    case "fontFamily": return value.map(quoteFamily).join(", ");
    case "cubicBezier": return `cubic-bezier(${value.join(", ")})`;
    case "shadow":
      return value
        .map((l) => {
          const lengths = [dimCss(l.offsetX), dimCss(l.offsetY), dimCss(l.blur)];
          if (l.spread.value !== 0) lengths.push(dimCss(l.spread));
          return `${l.inset ? "inset " : ""}${lengths.join(" ")} ${colorToCss(l.color)}`;
        })
        .join(", ");
    default: return String(value);
  }
}

/** A concrete value in the Design Tokens `$value` form. */
export function toDtcgValue(type, value) {
  switch (type) {
    case "color": return colorToDtcg(value);
    case "shadow": {
      const layers = value.map((l) => ({
        color: colorToDtcg(l.color), offsetX: l.offsetX, offsetY: l.offsetY, blur: l.blur, spread: l.spread,
        ...(l.inset ? { inset: true } : {}),
      }));
      return layers.length === 1 ? layers[0] : layers;
    }
    default: return value;
  }
}

/**
 * Resolve every token in a merged set.
 * Returns Map path -> { path, type, value, css(ctx), private, rgb, derived,
 * description, deprecated, reducedMotion }.
 * `ctx` is { name(path) -> "--prefix-a-b", emitted(path) -> boolean }.
 */
export function resolveAll(flat) {
  const cache = new Map();
  const stack = [];

  const get = (path) => {
    if (cache.has(path)) return cache.get(path);
    const tok = flat.get(path);
    if (!tok) {
      const from = stack.length ? ` (referenced by ${stack.at(-1)})` : "";
      throw new Error(`unknown token {${path}}${from}`);
    }
    if (stack.includes(path)) throw new Error(`circular reference: ${[...stack, path].join(" -> ")}`);
    stack.push(path);
    const resolved = resolveOne(tok);
    stack.pop();
    cache.set(path, resolved);
    return resolved;
  };

  // Text for a reference: var() when the target is a custom property in this
  // output, the target's own text otherwise.
  const refCss = (path, ctx) => (ctx.emitted(path) ? `var(${ctx.name(path)})` : get(path).css(ctx));

  const colorOf = (spec, path) => {
    const m = typeof spec === "string" && ALIAS.exec(spec);
    if (!m) return parseColor(spec);
    const target = get(m[1]);
    if (target.type !== "color") throw new Error(`${path}: {${m[1]}} is not a colour`);
    return target.value;
  };
  const colorCss = (spec, ctx) => {
    const m = typeof spec === "string" && ALIAS.exec(spec);
    return m ? refCss(m[1], ctx) : colorToCss(parseColor(spec));
  };

  const sub = (v, type, path) => {
    const m = typeof v === "string" && ALIAS.exec(v);
    if (m) return get(m[1]).value;
    if (type === "color") return parseColor(v);
    return parseDimension(v, path);
  };

  const concrete = (type, v, path) => {
    switch (type) {
      case "color": return parseColor(v);
      case "dimension": return parseDimension(v, path);
      case "duration": return parseDuration(v, path);
      // Text is accepted where it reads unambiguously, because overrides often
      // arrive as strings from a form or a flat map.
      case "number": {
        const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
        if (typeof n !== "number" || Number.isNaN(n)) throw new Error(`${path}: number expected, got ${JSON.stringify(v)}`);
        return n;
      }
      case "fontWeight": {
        const n = typeof v === "number" ? v : WEIGHTS[v] ?? Number(v);
        if (!(n >= 1 && n <= 1000)) throw new Error(`${path}: bad fontWeight ${JSON.stringify(v)}`);
        return n;
      }
      case "fontFamily":
        if (Array.isArray(v)) return v;
        if (typeof v !== "string" || !v.trim()) throw new Error(`${path}: a font family or a list of them expected`);
        return v.split(",").map((f) => f.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
      case "cubicBezier": {
        const list = Array.isArray(v) ? v : String(v).replace(/^cubic-bezier\(|\)$/g, "").split(",").map(Number);
        if (list.length !== 4 || list.some((n) => typeof n !== "number" || Number.isNaN(n))) {
          throw new Error(`${path}: cubicBezier needs four numbers`);
        }
        return list;
      }
      case "shadow":
        return (Array.isArray(v) ? v : [v]).map((l) => ({
          color: sub(l.color, "color", path),
          offsetX: sub(l.offsetX ?? 0, "dimension", path),
          offsetY: sub(l.offsetY ?? 0, "dimension", path),
          blur: sub(l.blur ?? 0, "dimension", path),
          spread: sub(l.spread ?? 0, "dimension", path),
          inset: Boolean(l.inset),
        }));
      default:
        return v;
    }
  };

  function resolveOne(tok) {
    const { path, ext } = tok;
    let type = tok.type;
    let value;
    let css;
    let derived = false;

    const alias = typeof tok.value === "string" && ALIAS.exec(tok.value);
    if (alias) {
      const target = get(alias[1]);
      type = type ?? target.type;
      value = target.value;
      css = (ctx) => refCss(alias[1], ctx);
    } else {
      if (!type) throw new Error(`${path}: no $type on the token or any parent group`);
      value = concrete(type, tok.value, path);
      css = () => formatCss(type, value);
    }

    if (ext.mix) {
      const { color, weight } = ext.mix;
      const other = ext.mix.with;
      const transparent = other === "transparent";
      value = mix(colorOf(color, path), weight, transparent ? { r: 0, g: 0, b: 0, a: 0 } : colorOf(other, path));
      const pct = Math.round(weight * 10000) / 100;
      css = (ctx) => `color-mix(in srgb, ${colorCss(color, ctx)} ${pct}%, ${transparent ? "transparent" : colorCss(other, ctx)})`;
      derived = true;
    } else if (ext.alpha) {
      const { color, alpha } = ext.alpha;
      value = withAlpha(colorOf(color, path), alpha);
      const m = typeof color === "string" && ALIAS.exec(color);
      css = (ctx) =>
        m && get(m[1]).rgb && ctx.emitted(m[1])
          ? `rgba(var(${ctx.name(m[1])}-rgb), ${alpha})`
          : colorToCss(value);
      derived = true;
    }

    if (ext.layerColors && type === "shadow") {
      value = value.map((layer, i) => {
        const spec = ext.layerColors[i];
        if (!spec) return layer;
        const base = colorOf(spec.alpha ? spec.alpha.color : spec, path);
        return { ...layer, color: spec.alpha ? withAlpha(base, spec.alpha.alpha) : base };
      });
      derived = true;
    }

    if (typeof ext.css === "string") {
      const text = ext.css;
      for (const m of text.matchAll(/\{([^{}|]+)(\|rgb)?\}/g)) get(m[1]);
      css = (ctx) =>
        text.replace(/\{([^{}|]+)(\|rgb)?\}/g, (_, ref, rgb) => {
          if (!rgb) return refCss(ref, ctx);
          const t = get(ref);
          if (t.type !== "color") throw new Error(`${path}: {${ref}|rgb} is not a colour`);
          return t.rgb && ctx.emitted(ref)
            ? `var(${ctx.name(ref)}-rgb)`
            : `${t.value.r}, ${t.value.g}, ${t.value.b}`;
        });
    }

    return {
      path, type, value, css, derived,
      private: Boolean(ext.private),
      rgb: Boolean(ext.rgb),
      description: tok.description,
      deprecated: tok.deprecated,
      reducedMotion: ext.reducedMotion ? concrete(type, ext.reducedMotion, path) : undefined,
    };
  }

  // Resolution visits dependencies first; hand the tokens back in authored order.
  const ordered = new Map();
  for (const path of flat.keys()) ordered.set(path, get(path));
  return ordered;
}

/** Look up a skin: a built-in id, or an inline { extends?, light?, dark? } object. */
export function findSkin(source, skin) {
  if (!skin) return null;
  if (typeof skin === "string") {
    const found = source.skins?.[skin];
    if (!found) throw new Error(`unknown skin "${skin}" (have: ${Object.keys(source.skins ?? {}).join(", ")})`);
    return { id: skin, ...found };
  }
  return { id: skin.id ?? "custom", ...skin };
}

/**
 * Resolve one theme: base, then the mode, then the skin's shared sets, the
 * skin, and the caller's overrides, each replacing what came before.
 * opts: { skin?, mode?: "light" | "dark", tokens?, darkTokens? }
 */
export function resolveTheme(source, opts = {}) {
  const mode = opts.mode ?? "light";
  if (mode !== "light" && !source.modes?.[mode]) throw new Error(`unknown mode "${mode}"`);
  const dark = mode !== "light";
  const skin = findSkin(source, opts.skin);
  const sets = [flatten(source.base)];
  if (dark) sets.push(flatten(source.modes[mode]));
  if (skin) {
    for (const name of skin.extends ?? []) {
      if (!source.shared?.[name]) throw new Error(`skin "${skin.id}" extends unknown set "${name}"`);
      sets.push(flatten(source.shared[name]));
    }
    if (skin.light) sets.push(flatten(skin.light));
    if (dark && skin.dark) sets.push(flatten(skin.dark));
  }
  if (opts.tokens) sets.push(flatten(opts.tokens));
  if (dark && opts.darkTokens) sets.push(flatten(opts.darkTokens));
  return resolveAll(mergeSets(...sets));
}

// Turns resolved themes into files: CSS custom properties (any prefix, any
// skin, light and dark), the Bootstrap bridge, a Tailwind theme, flat JSON,
// resolved Design Tokens files, and the catalogue a design UI reads.
//
// Pure functions, no Node APIs. Stamping with a checksum is the build script's
// job (scripts/build.mjs), because hashing needs Node or Web Crypto.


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

// Builds a skin from the handful of colours a person actually chooses. This is
// the token-format twin of the `zer0-skin-palette` Sass mixin: a brand, an
// accent, and link colours for each mode. Tints, borders and the focus ring
// follow from the shared "tint" set the skin extends.


/** A colour `$value` in the Design Tokens object form, keeping an authored hex as written. */
export function dtcgColor(value) {
  const parsed = parseColor(value);
  const out = colorToDtcg(parsed);
  if (typeof value === "string" && value.trim().startsWith("#") && parsed.a >= 1) out.hex = value.trim().toLowerCase();
  return out;
}

const token = (value) => ({ $value: dtcgColor(value) });

/**
 * recipe: {
 *   label?, description?,
 *   brand, accent,
 *   onBrand?,                      text on a brand fill; black or white by contrast when omitted
 *   link?:      { light?, dark? }, defaults: brand in light, accent in dark
 *   linkHover?: { light?, dark? }, defaults: the link colour
 *   brandShade?                    what hover and active states mix toward; the accent when omitted
 * }
 * Returns a skin: { label, description, extends: ["tint"], light, dark }.
 */
export function skinFromRecipe(recipe) {
  if (!recipe?.brand || !recipe?.accent) throw new Error("a skin recipe needs a brand and an accent colour");
  const linkLight = recipe.link?.light ?? recipe.brand;
  const linkDark = recipe.link?.dark ?? recipe.accent;
  const onBrand = recipe.onBrand ?? colorToCss(readableOn(parseColor(recipe.brand)));
  const light = {
    color: {
      $type: "color",
      primary: token(recipe.brand),
      accent: token(recipe.accent),
      "on-primary": token(onBrand),
      link: token(linkLight),
      "link-hover": token(recipe.linkHover?.light ?? linkLight),
    },
  };
  if (recipe.brandShade) light.color["primary-shade"] = token(recipe.brandShade);
  const dark = {
    color: {
      $type: "color",
      link: token(linkDark),
      "link-hover": token(recipe.linkHover?.dark ?? linkDark),
    },
  };
  return {
    label: recipe.label ?? "Custom",
    description: recipe.description ?? "",
    extends: ["tint"],
    light,
    dark,
  };
}

// Name maps for the token vocabularies that existed before this package. Each
// lets a surface swap its hand-written token file for a generated one with the
// same names and the same values, then rename at its own pace.
//
// Use with emitCss: { ...COMPAT["zer0-ui-tokens"].options } builds the file.

const UI_KIT = {
  "color.bg": "bg",
  "color.bg-elevated": "bg-raised",
  "color.bg-muted": "bg-inset",
  "color.border": "border",
  "primer.border-strong": "border-strong",
  "color.ink": "text",
  "color.ink-muted": "text-dim",
  "primer.text-faint": "text-faint",
  "color.link": "accent",
  "color.accent": "accent-warm",
  "color.success": "ok",
  "color.warning": "warn",
  "color.danger": "err",
  radius: "radius",
  "radius.sm": "radius-sm",
  "primer.gap": "gap",
  "primer.maxw": "maxw",
  "primer.shadow": "shadow",
  "font.mono": "mono",
  "font.sans": "sans",
};

const CMS = {
  "color.bg": "zer0-bg",
  "color.bg-elevated": "zer0-bg-raised",
  "color.bg-muted": "zer0-bg-inset",
  "color.border": "zer0-border",
  "primer.border-strong": "zer0-border-strong",
  "color.ink": "zer0-text",
  "color.ink-muted": "zer0-text-dim",
  "primer.text-faint": "zer0-text-faint",
  "color.link": "zer0-accent",
  "color.primary": "zer0-accent-strong",
  "color.accent": "zer0-accent-warm",
  "color.success": "zer0-ok",
  "color.warning": "zer0-warn",
  "color.danger": "zer0-err",
  "primer.shadow-near": "zer0-shadow-near",
  "primer.shadow-far": "zer0-shadow-far",
  "primer.shadow": "zer0-shadow",
  radius: "zer0-radius",
  "radius.sm": "zer0-radius-sm",
  "primer.gap": "zer0-gap",
  "primer.maxw": "zer0-maxw",
  "font.mono": "zer0-mono",
  "font.sans": "zer0-sans",
};

export const COMPAT = {
  // The `zer0-ui-tokens` kit 1.0.1: unprefixed names, used by the Rails panels.
  "zer0-ui-tokens": {
    file: "compat/zer0-ui-tokens.css",
    options: { skin: "primer", names: UI_KIT, only: true, prefix: "", layer: "zer0-tokens" },
  },
  // zer0-CMS `@zer0/tokens`: `--zer0-bg` and friends, one light-dark() pair per colour.
  "zer0-cms": {
    file: "compat/zer0-cms-tokens.css",
    options: { skin: "primer", names: CMS, only: true, prefix: "", layer: false, strategy: "light-dark" },
  },
};
