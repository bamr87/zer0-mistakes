#!/usr/bin/env node
// zer0-design — build, vendor and check the zer0-mistakes design tokens in any
// repo. No dependencies beyond Node.
//
//   zer0-design init                      write a starter zer0.design.json
//   zer0-design build [--config f]        build this repo's token files from its config
//   zer0-design vendor <dir> [files…]     copy stamped, ready-made files into <dir>
//   zer0-design check [paths…]            verify stamps, the config's contrast, and
//                                         (with --literals <dir>) stray colour literals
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
  return flat ? treeFromFlat(value) : value;
}

/** Turn a config file into the options the emitters take. */
function loadConfig(file) {
  if (!existsSync(file)) fail(`no ${file} here. Run: zer0-design init`);
  const config = readJson(file);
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
    },
  };
}

const OUTPUTS = {
  css: { file: "zer0-tokens.css", build: (source, o) => emitCss(source, o) },
  bootstrap: { file: "bootstrap-bridge.css", build: (source, o) => emitBootstrapBridge(source, o) },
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

function contrastReport(source, options) {
  const rows = [];
  for (const mode of options.modes ?? ["light", "dark"]) {
    for (const pair of checkContrast(resolveTheme(source, { ...options, mode }))) rows.push({ mode, ...pair });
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
    outputs: { css: "assets/css/zer0-tokens.css" },
  };
  writeFileSync(CONFIG, JSON.stringify(starter, null, 2) + "\n");
  console.log(`wrote ${CONFIG}. Edit it, then run: zer0-design build`);
}

function build() {
  const file = flag("config") ?? CONFIG;
  const { config, baseDir, options } = loadConfig(file);
  const source = loadSource();
  const outputs = config.outputs ?? { css: OUTPUTS.css.file };
  for (const [kind, target] of Object.entries(outputs)) {
    const output = OUTPUTS[kind];
    if (!output) fail(`unknown output "${kind}" (have: ${Object.keys(OUTPUTS).join(", ")})`);
    const dest = resolve(baseDir, target);
    const body = output.build(source, options);
    const stamped = /\.(css|js|mjs)$/.test(dest)
      ? stamp(body, { version: source.version, file: relative(baseDir, dest) })
      : body;
    writeFile(dest, stamped);
    console.log(`wrote ${relative(process.cwd(), dest)}`);
  }
  const failing = contrastReport(source, options).filter((r) => !r.pass);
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
  if (existsSync(CONFIG)) {
    const { options } = loadConfig(CONFIG);
    for (const r of contrastReport(loadSource(), options)) {
      if (!r.pass) problem(`contrast: ${r.mode} ${r.id} is ${r.ratio}:1, below ${r.min}:1`);
    }
  }

  // 3. Colour literals belong in token files only.
  if (literals) {
    const hexColor = /#(?:[0-9a-fA-F]{3,4}){1,2}\b/g;
    for (const file of walk(literals)) {
      if (![".css", ".scss"].includes(extname(file))) continue;
      const rel = relative(process.cwd(), file);
      const text = readFileSync(file, "utf8");
      if (readStamp(text) || allow.some((a) => rel.includes(a))) continue;
      const lines = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).split("\n");
      lines.forEach((line, i) => {
        // A fallback inside var(--token, #hex) names the token, so it is not a stray literal.
        const bare = line.replace(/var\([^()]*\)/g, "");
        for (const hit of bare.match(hexColor) ?? []) problem(`${rel}:${i + 1} colour literal ${hit}`);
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
commands[command]();
