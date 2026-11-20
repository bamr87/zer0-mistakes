// Node-only helpers around the pure library: read the token source from disk,
// stamp generated files with a checksum, and build every file in dist/.
// The CLI, the build script and the tests share them.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  emitCss, emitBootstrapBridge, emitTailwind, emitDtcg, flatValues, catalog, resolveTheme, COMPAT,
} from "../lib/index.mjs";

export const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const json = (file) => JSON.parse(readFileSync(file, "utf8"));

/** Read src/manifest.json and the token files it names into one source object. */
export function loadSource(dir = join(PACKAGE_DIR, "src")) {
  const manifest = json(join(dir, "manifest.json"));
  const read = (rel) => json(join(dir, rel));
  const mapValues = (obj, fn) => Object.fromEntries(Object.entries(obj ?? {}).map(([k, v]) => [k, fn(v)]));
  return {
    name: manifest.name,
    version: json(join(PACKAGE_DIR, "package.json")).version,
    base: read(manifest.base),
    modes: mapValues(manifest.modes, read),
    shared: mapValues(manifest.shared, read),
    skins: mapValues(manifest.skins, (s) => ({
      label: s.label,
      description: s.description,
      ...(s.jekyll ? { jekyll: true } : {}),
      ...(s.extends ? { extends: s.extends } : {}),
      ...(s.light ? { light: read(s.light) } : {}),
      ...(s.dark ? { dark: read(s.dark) } : {}),
    })),
  };
}

export const sha256 = (text) => createHash("sha256").update(text).digest("hex");

const STAMP = /^\/\*! ((?:zer0|fleet)-[a-z-]+) v(\d+\.\d+\.\d+) \| ([^|]+) \| sha256:([0-9a-f]{64}) \| [^*]*\*\/\n/;

/** Prefix generated CSS or JS with one line naming the kit, version, file and a checksum of the rest. */
export function stamp(body, { kit = "zer0-tokens", version, file }) {
  return `/*! ${kit} v${version} | ${file} | sha256:${sha256(body)} | generated: change the token source, not this file */\n${body}`;
}

/** Read a stamp back. Returns { kit, version, file, ok } or null when the text has none. */
export function readStamp(text) {
  const m = STAMP.exec(text);
  if (!m) return null;
  return { kit: m[1], version: m[2], file: m[3].trim(), ok: sha256(text.slice(m[0].length)) === m[4] };
}

/** Every generated file as { relativePath: content }. */
export function buildAll(source) {
  const version = source.version;
  const css = (file, body, kit) => stamp(body, { kit, version, file });
  const files = {};

  files["source.json"] = JSON.stringify(source, null, 2) + "\n";
  files["zer0-tokens.css"] = css("zer0-tokens.css", emitCss(source, { skins: "all" }));
  files["fleet-tokens.css"] = css(
    "fleet-tokens.css",
    emitCss(source, { prefix: "fleet", skins: "all", layer: "fleet.tokens" }),
    "fleet-tokens",
  );
  files["bootstrap-bridge.css"] = css("bootstrap-bridge.css", emitBootstrapBridge(source, { skins: "all" }));
  files["tailwind.css"] = css("tailwind.css", emitTailwind(source));
  for (const compat of Object.values(COMPAT)) {
    files[compat.file] = css(compat.file, emitCss(source, compat.options));
  }

  const themes = { base: null, ...Object.fromEntries(Object.keys(source.skins).map((id) => [id, id])) };
  const values = {};
  for (const [id, skin] of Object.entries(themes)) {
    values[id] = {};
    for (const mode of ["light", "dark"]) {
      const theme = resolveTheme(source, { skin, mode });
      values[id][mode] = flatValues(theme);
      files[`dtcg/${id}.${mode}.tokens.json`] = JSON.stringify(emitDtcg(theme), null, 2) + "\n";
    }
  }
  files["tokens.json"] = JSON.stringify({ name: source.name, version, prefix: "zer0", themes: values }, null, 2) + "\n";
  files["catalog.json"] = JSON.stringify(catalog(source), null, 2) + "\n";

  // The whole library as one module, for consumers that vendor it or load it
  // in a browser: the modules joined in dependency order, their imports removed.
  const modules = ["color.mjs", "resolve.mjs", "emit.mjs", "skin.mjs", "compat.mjs"];
  const bundle = modules
    .map((m) => readFileSync(join(PACKAGE_DIR, "lib", m), "utf8").replace(/^import\s[\s\S]*?from\s+"\.\/[\w-]+\.mjs";\n/gm, ""))
    .join("\n");
  files["zer0-tokens.mjs"] = css("zer0-tokens.mjs", bundle);
  // The same types twice: `.d.mts` is the name TypeScript pairs with `.mjs`.
  const types = readFileSync(join(PACKAGE_DIR, "lib", "index.d.ts"), "utf8");
  files["zer0-tokens.d.mts"] = types;
  files["zer0-tokens.d.ts"] = types;

  const sums = Object.fromEntries(Object.entries(files).map(([f, c]) => [f, sha256(c)]));
  files["manifest.json"] = JSON.stringify({ name: source.name, version, files: sums }, null, 2) + "\n";
  return files;
}
