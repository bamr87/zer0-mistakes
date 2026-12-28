#!/usr/bin/env node
// Feature: ZER0-094
// zer0-design — build, vendor and check the zer0-mistakes design tokens in any
// repo. No dependencies beyond Node.
//
//   zer0-design init                      write a starter zer0.design.json
//   zer0-design build [--config f]        build this repo's token files from its config
//                     [--check]           write nothing; exit 1 if the files are out of date
//   zer0-design vendor <dir> [files…]     copy stamped, ready-made files into <dir>
//   zer0-design check [paths…]            verify stamps, the config's contrast (skip with
//                                         --no-contrast), and stray colour literals with
//                                         --literals <dir> [--allow a,b] [--strict-literals]
//   zer0-design skins                     list the built-in skins
//
// The command is `zer0-design`, not `zer0`: zer0-CMS already owns `zer0 doctor`.

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import {
  emitCss, emitBootstrapBridge, emitTailwind, emitDtcg, flatValues, resolveTheme, checkContrast, treeFromFlat,
} from "../tokens/lib/index.mjs";
import { PACKAGE_DIR, loadSource, readStamp, sha256, stamp } from "../tokens/scripts/node.mjs";

const CONFIG = "zer0.design.json";
const LOCK = "zer0-design.lock.json";
const args = process.argv.slice(2);
const command = args.shift();
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const fail = (message) => {
  console.error(`zer0-design: ${message}`);
  process.exit(1);
};
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const writeFile = (file, content) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

/** A token tree from config: already nested, a flat { "a.b": value } map, or a path to a file. */
function tree(value, baseDir) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return readJson(resolve(baseDir, value));
  const flat = Object.keys(value).some((k) => k.includes(".")) ||
    Object.values(value).every((v) => typeof v !== "object" || v === null);
  if (!flat) return value;
  // A token of the site's own has no type to inherit, so a flat entry may say
  // one: "bash.band.start": { "type": "color", "value": "#10294a" }.
  const typed = {};
  const plain = {};
  for (const [path, v] of Object.entries(value)) {
    if (v && typeof v === "object" && typeof v.type === "string" && "value" in v) typed[path] = v;
    else plain[path] = v;
  }
  const out = treeFromFlat({ ...plain, ...Object.fromEntries(Object.entries(typed).map(([p, v]) => [p, v.value])) });
  for (const [path, v] of Object.entries(typed)) {
    let node = out;
    for (const part of path.split(".")) node = node[part];
    (node.$root ?? node).$type = v.type;
  }
  return out;
}

const CONFIG_KEYS = [
  "$schema", "skin", "skins", "modes", "defaultMode", "prefix", "layer", "tokens", "darkTokens",
  "emit", "against", "literal", "colorScheme", "bootstrap", "contrast", "outputs",
];

const BRIDGE_KEYS = ["components", "variables", "map", "literal"];
// An output is a file path, or { "file": …, plus any of these to override the config for that one file }.
const OUTPUT_KEYS = ["file", "emit", "against", "literal", "colorScheme", "layer", "prefix", ...BRIDGE_KEYS];

/** Turn a config file into the options the emitters take. */
function loadConfig(file) {
  if (!existsSync(file)) fail(`no ${file} here. Run: zer0-design init`);
  const config = readJson(file);
  // A key this version does not know would be silently ignored, and the build
  // would quietly differ from what the config asks for.
  const unknown = [
    ...Object.keys(config).filter((k) => !CONFIG_KEYS.includes(k)),
    ...Object.keys(config.bootstrap ?? {}).filter((k) => !BRIDGE_KEYS.includes(k)).map((k) => `bootstrap.${k}`),
    ...Object.keys(config.contrast ?? {}).filter((k) => k !== "accept").map((k) => `contrast.${k}`),
    ...Object.entries(config.outputs ?? {}).flatMap(([kind, spec]) =>
      spec && typeof spec === "object"
        ? Object.keys(spec).filter((k) => !OUTPUT_KEYS.includes(k)).map((k) => `outputs.${kind}.${k}`)
        : [],
    ),
  ];
  if (unknown.length) {
    fail(`${file} has ${unknown.length === 1 ? "a key" : "keys"} this version does not know: ${unknown.join(", ")}. ` +
      `Known keys: ${CONFIG_KEYS.slice(1).join(", ")}. Is this zer0-design older than the config?`);
  }
  const baseDir = dirname(resolve(file));
  let skin = config.skin ?? null;
  if (skin && typeof skin === "object") {
    skin = { ...skin, light: tree(skin.light, baseDir), dark: tree(skin.dark, baseDir) };
  }
  return {
    config,
    baseDir,
    options: {
      skin,
      skins: config.skins,
      modes: config.modes,
      defaultMode: config.defaultMode,
      prefix: config.prefix,
      layer: config.layer,
      tokens: tree(config.tokens, baseDir),
      darkTokens: tree(config.darkTokens, baseDir),
      emit: config.emit,
      against: config.against,
      literal: config.literal,
      colorScheme: config.colorScheme,
    },
  };
}

const OUTPUTS = {
  css: { file: "zer0-tokens.css", build: (source, o) => emitCss(source, o) },
  // "bootstrap": { "components": false, "variables": ["--bs-primary", …] } in the config narrows the bridge.
  bootstrap: { file: "bootstrap-bridge.css", build: (source, o, c) => emitBootstrapBridge(source, { ...(c.bootstrap ?? {}), ...o }) },
  tailwind: { file: "tailwind.css", build: (source, o) => emitTailwind(source, o) },
  json: {
    file: "tokens.json",
    build: (source, o) => {
      const modes = o.modes ?? ["light", "dark"];
      const themes = Object.fromEntries(
        modes.map((mode) => [mode, flatValues(resolveTheme(source, { ...o, mode }), o)]),
      );
      return JSON.stringify({ name: source.name, version: source.version, prefix: o.prefix ?? "zer0", themes }, null, 2) + "\n";
    },
  },
  dtcg: {
    file: "tokens.dtcg.json",
    build: (source, o) =>
      JSON.stringify(emitDtcg(resolveTheme(source, { ...o, mode: (o.modes ?? ["light"])[0] })), null, 2) + "\n",
  },
};

/**
 * Contrast for the repo's own theme. A pair listed under "contrast": { "accept": [...] }
 * in the config, as "on-primary on primary" or "dark on-primary on primary", is
 * reported as accepted instead of failing.
 */
function contrastReport(source, options, config = {}) {
  const accept = new Set(config.contrast?.accept ?? []);
  const rows = [];
  for (const mode of options.modes ?? ["light", "dark"]) {
    for (const pair of checkContrast(resolveTheme(source, { ...options, mode }))) {
      const accepted = !pair.pass && (accept.has(pair.id) || accept.has(`${mode} ${pair.id}`));
      rows.push({ mode, ...pair, accepted });
    }
  }
  return rows;
}

function init() {
  if (existsSync(CONFIG)) fail(`${CONFIG} already exists`);
  const starter = {
    skin: "air",
    modes: ["light", "dark"],
    defaultMode: "auto",
    prefix: "zer0",
    tokens: {},
    outputs: { css: "assets/css/site-tokens.css" },
  };
  writeFileSync(CONFIG, JSON.stringify(starter, null, 2) + "\n");
  console.log(`wrote ${CONFIG}. Edit it, then run: zer0-design build`);
}

function build() {
  const file = flag("config") ?? CONFIG;
  const checkOnly = args.includes("--check");
  const { config, baseDir, options } = loadConfig(file);
  const source = loadSource();
  const outputs = config.outputs ?? { css: "site-tokens.css" };
  const stale = [];
  for (const [kind, target] of Object.entries(outputs)) {
    const output = OUTPUTS[kind];
    if (!output) fail(`unknown output "${kind}" (have: ${Object.keys(OUTPUTS).join(", ")})`);
    const { file: path, ...overrides } = typeof target === "string" ? { file: target } : target;
    if (!path) fail(`output "${kind}" needs a file`);
    const dest = resolve(baseDir, path);
    const body = output.build(source, { ...options, ...overrides }, config);
    // Name the file as the repo sees it, not as a path that climbs out of the config's folder.
    const fromCwd = relative(process.cwd(), dest);
    const stamped = /\.(css|js|mjs)$/.test(dest)
      ? stamp(body, { version: source.version, file: fromCwd.startsWith("..") ? relative(baseDir, dest) : fromCwd })
      : body;
    if (checkOnly) {
      if (!existsSync(dest) || readFileSync(dest, "utf8") !== stamped) stale.push(relative(process.cwd(), dest));
      continue;
    }
    writeFile(dest, stamped);
    console.log(`wrote ${relative(process.cwd(), dest)}`);
  }
  if (checkOnly) {
    const again = file === CONFIG ? "zer0-design build" : `zer0-design build --config ${file}`;
    for (const rel of stale) console.error(`✗ ${rel} is out of date: run ${again}`);
    if (stale.length) process.exit(1);
    console.log("built files are current");
    return;
  }
  const failing = contrastReport(source, options, config).filter((r) => !r.pass && !r.accepted);
  for (const r of failing) console.warn(`contrast: ${r.mode} ${r.id} is ${r.ratio}:1, below ${r.min}:1`);
  if (failing.length && args.includes("--strict")) process.exit(1);
}

function vendor() {
  const dir = args.shift();
  if (!dir) fail("usage: zer0-design vendor <dir> [files…]");
  const dist = join(PACKAGE_DIR, "dist");
  const manifest = readJson(join(dist, "manifest.json"));
  const wanted = args.length ? args : ["zer0-tokens.css"];
  const lockFile = join(dir, LOCK);
  const lock = existsSync(lockFile) ? readJson(lockFile) : { kit: "zer0-tokens", files: {} };
  for (const rel of wanted) {
    if (!(rel in manifest.files)) fail(`no such file in the package: ${rel}`);
    const content = readFileSync(join(dist, rel), "utf8");
    writeFile(join(dir, rel), content);
    lock.files[rel] = manifest.files[rel];
    console.log(`vendored ${rel}`);
  }
  lock.version = manifest.version;
  writeFileSync(lockFile, JSON.stringify(lock, null, 2) + "\n");
  console.log(`wrote ${relative(process.cwd(), lockFile)} (zer0-tokens v${manifest.version})`);
}

const walk = (path, out = []) => {
  if (!existsSync(path)) return out;
  if (statSync(path).isDirectory()) {
    for (const name of readdirSync(path)) {
      if (name === "node_modules" || name === ".git" || name === "_site" || name === "dist") continue;
      walk(join(path, name), out);
    }
  } else out.push(path);
  return out;
};

function check() {
  const literals = flag("literals");
  const allow = (flag("allow") ?? "").split(",").filter(Boolean);
  const skipContrast = args.includes("--no-contrast");
  if (skipContrast) args.splice(args.indexOf("--no-contrast"), 1);
  const strictLiterals = args.includes("--strict-literals");
  if (strictLiterals) args.splice(args.indexOf("--strict-literals"), 1);
  let problems = 0;
  const problem = (message) => {
    problems++;
    console.error(`✗ ${message}`);
  };

  // 1. Stamped files: unedited, and the lock file agrees.
  const targets = args.length ? args : ["."];
  for (const target of targets) {
    for (const file of walk(target)) {
      if (!/\.(css|js|mjs)$/.test(file)) continue;
      const s = readStamp(readFileSync(file, "utf8"));
      if (!s) continue;
      if (s.ok) console.log(`✓ ${relative(process.cwd(), file)}  ${s.kit} v${s.version}`);
      else problem(`${relative(process.cwd(), file)} was edited after it was generated (${s.kit} v${s.version}): a fork`);
    }
    const lockFile = statSync(target).isDirectory() ? join(target, LOCK) : null;
    if (lockFile && existsSync(lockFile)) {
      const lock = readJson(lockFile);
      for (const [rel, sum] of Object.entries(lock.files)) {
        const file = join(target, rel);
        if (!existsSync(file)) problem(`${rel} is in ${LOCK} but missing`);
        else if (sha256(readFileSync(file, "utf8")) !== sum) problem(`${rel} no longer matches ${LOCK}`);
      }
    }
  }

  // 2. This repo's own theme stays readable.
  if (existsSync(CONFIG) && !skipContrast) {
    const { config, options } = loadConfig(CONFIG);
    for (const r of contrastReport(loadSource(), options, config)) {
      if (r.accepted) console.log(`~ contrast: ${r.mode} ${r.id} is ${r.ratio}:1 (accepted in ${CONFIG})`);
      else if (!r.pass) problem(`contrast: ${r.mode} ${r.id} is ${r.ratio}:1, below ${r.min}:1`);
    }
  }

  // 3. Colour literals belong in token files only.
  if (literals) {
    const hexColor = /#(?:[0-9a-fA-F]{3,4}){1,2}\b/g;
    // --literals takes one folder or several, comma-separated.
    for (const file of literals.split(",").filter(Boolean).flatMap((dir) => walk(dir))) {
      if (![".css", ".scss"].includes(extname(file))) continue;
      const rel = relative(process.cwd(), file);
      const text = readFileSync(file, "utf8");
      if (readStamp(text) || allow.some((a) => rel.includes(a))) continue;
      const lines = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).split("\n");
      lines.forEach((line, i) => {
        // A fallback inside var(--token, #hex) names the token, so it is not a stray literal.
        const bare = line.replace(/var\([^()]*\)/g, "");
        for (const hit of bare.match(hexColor) ?? []) problem(`${rel}:${i + 1} colour literal ${hit}`);
        // --strict-literals also counts rgb(), rgba(), hsl() and hsla() written with numbers.
        if (strictLiterals) {
          for (const hit of bare.match(/\b(?:rgb|hsl)a?\(\s*[\d.]+[^()]*\)/g) ?? []) {
            problem(`${rel}:${i + 1} colour literal ${hit}`);
          }
        }
      });
    }
  }

  if (problems) {
    console.error(`${problems} problem${problems === 1 ? "" : "s"}`);
    process.exit(1);
  }
  console.log("ok");
}

function skins() {
  const source = loadSource();
  for (const [id, skin] of Object.entries(source.skins)) {
    console.log(`${id.padEnd(10)} ${skin.label.padEnd(10)} ${skin.description}`);
  }
}

const commands = { init, build, vendor, check, skins };
if (!command || command === "--help" || command === "-h" || !commands[command]) {
  console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 13).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(command && !["--help", "-h"].includes(command) ? 1 : 0);
}
try {
  commands[command]();
} catch (err) {
  // A mistake in a config or a token file is the user's to fix: say what, not where in this tool.
  fail(err.message ?? String(err));
}
