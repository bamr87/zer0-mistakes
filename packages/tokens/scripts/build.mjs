#!/usr/bin/env node
// Feature: ZER0-094
// Builds packages/tokens/dist/ from packages/tokens/src/.
//   node packages/tokens/scripts/build.mjs           write dist/
//   node packages/tokens/scripts/build.mjs --check   exit 1 if dist/ is stale
// dist/ is committed, like assets/vendor/: GitHub Pages runs no build step, and
// consumers without Node vendor these files as they are.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { PACKAGE_DIR, buildAll, loadSource } from "./node.mjs";

const dist = join(PACKAGE_DIR, "dist");
const files = buildAll(loadSource());
const check = process.argv.includes("--check");

const existing = [];
const walk = (dir) => {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else existing.push(relative(dist, full));
  }
};
walk(dist);

if (check) {
  const stale = Object.entries(files)
    .filter(([rel, content]) => !existsSync(join(dist, rel)) || readFileSync(join(dist, rel), "utf8") !== content)
    .map(([rel]) => rel);
  const extra = existing.filter((rel) => !(rel in files));
  if (stale.length || extra.length) {
    for (const rel of stale) console.error(`stale:   dist/${rel}`);
    for (const rel of extra) console.error(`unknown: dist/${rel}`);
    console.error("Run: node packages/tokens/scripts/build.mjs");
    process.exit(1);
  }
  console.log(`dist/ is current (${Object.keys(files).length} files)`);
} else {
  for (const rel of existing) if (!(rel in files)) rmSync(join(dist, rel));
  for (const [rel, content] of Object.entries(files)) {
    const file = join(dist, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  console.log(`wrote ${Object.keys(files).length} files to ${relative(process.cwd(), dist) || "dist"}`);
}
