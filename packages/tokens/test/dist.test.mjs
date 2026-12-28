// dist/ is committed, so it must always be what the source builds.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_DIR, buildAll, loadSource, readStamp } from "../scripts/node.mjs";

const files = buildAll(loadSource());

test("every committed file in dist/ is current", () => {
  const stale = Object.entries(files)
    .filter(([rel, content]) => {
      const file = join(PACKAGE_DIR, "dist", rel);
      return !existsSync(file) || readFileSync(file, "utf8") !== content;
    })
    .map(([rel]) => rel);
  assert.deepEqual(stale, [], "run: node packages/tokens/scripts/build.mjs");
});

test("every generated stylesheet carries a stamp that verifies", () => {
  for (const [rel, content] of Object.entries(files)) {
    if (!/\.(css|mjs)$/.test(rel)) continue;
    const s = readStamp(content);
    assert.ok(s?.ok, `${rel} has no valid stamp`);
    assert.equal(s.file, rel);
  }
});

test("the single-file bundle exports the same functions as the library", async () => {
  const bundle = await import(join(PACKAGE_DIR, "dist", "zer0-tokens.mjs"));
  const lib = await import("../lib/index.mjs");
  assert.deepEqual(Object.keys(bundle).sort(), Object.keys(lib).sort());
  const source = loadSource();
  assert.equal(bundle.emitCss(source, { skin: "mint" }), lib.emitCss(source, { skin: "mint" }));
});
