// Test helpers: a small CSS reader and a value normaliser, so generated output
// can be compared with the hand-written files it has to match.

/** Top-level and nested rule blocks as [{ at: ["@media …"], selector, decls: Map }]. */
export function parseCss(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks = [];
  const walk = (start, end, at) => {
    let i = start;
    while (i < end) {
      const open = src.indexOf("{", i);
      if (open === -1 || open >= end) break;
      let depth = 1;
      let close = open + 1;
      while (close < end && depth > 0) {
        if (src[close] === "{") depth++;
        else if (src[close] === "}") depth--;
        close++;
      }
      const head = src.slice(i, open).trim().replace(/\s+/g, " ");
      const bodyStart = open + 1;
      const bodyEnd = close - 1;
      if (head.startsWith("@")) {
        walk(bodyStart, bodyEnd, [...at, head]);
      } else {
        const decls = new Map();
        for (const part of src.slice(bodyStart, bodyEnd).split(";")) {
          const colon = part.indexOf(":");
          if (colon === -1) continue;
          const name = part.slice(0, colon).trim();
          if (name) decls.set(name, part.slice(colon + 1).trim().replace(/\s+/g, " "));
        }
        blocks.push({ at, selector: head, decls });
      }
      i = close;
    }
  };
  walk(0, src.length, []);
  return blocks;
}

/** Replace var(--x) and var(--x, fallback) from `vars` until nothing changes. */
export function resolveVars(value, vars) {
  let out = value;
  for (let pass = 0; pass < 12; pass++) {
    const next = out.replace(/var\((--[\w-]+)(?:\s*,\s*((?:[^()]|\([^()]*\))*))?\)/g, (all, name, fallback) =>
      vars.has(name) ? vars.get(name) : fallback !== undefined ? fallback.trim() : all,
    );
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Make two spellings of the same CSS value compare equal. */
export function normalize(value) {
  return value
    .toLowerCase()
    .replace(/'/g, '"')
    .replace(/#([0-9a-f])([0-9a-f])([0-9a-f])\b/g, "#$1$1$2$2$3$3")
    .replace(/(^|[^\d.])\.(\d)/g, "$10.$2")
    .replace(/\s*,\s*/g, ",")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s+/g, " ")
    .trim();
}

/** Merge the declarations of every block whose selector passes `match`, in order. */
export function collect(blocks, match) {
  const out = new Map();
  for (const b of blocks) if (match(b)) for (const [k, v] of b.decls) out.set(k, v);
  return out;
}
