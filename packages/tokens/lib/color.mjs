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
