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

import { parseColor, colorToCss, colorToDtcg, mix, withAlpha } from "./color.mjs";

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
