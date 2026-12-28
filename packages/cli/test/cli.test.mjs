// Drives the real command in a temporary repo, the way a consumer would.

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "zer0-design.mjs");
const repo = () => mkdtempSync(join(tmpdir(), "zer0-design-"));
const run = (cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });

test("init, build and check: a repo gets a stamped token file for its own skin", () => {
  const cwd = repo();
  assert.equal(run(cwd, "init").status, 0);
  const config = JSON.parse(readFileSync(join(cwd, "zer0.design.json"), "utf8"));
  config.skin = "aqua";
  config.tokens = { "radius": "8px" };
  config.outputs = { css: "assets/zer0-tokens.css", bootstrap: "assets/bootstrap-bridge.css", json: "assets/tokens.json" };
  writeFileSync(join(cwd, "zer0.design.json"), JSON.stringify(config));

  const built = run(cwd, "build");
  assert.equal(built.status, 0, built.stderr);
  const css = readFileSync(join(cwd, "assets/zer0-tokens.css"), "utf8");
  assert.match(css, /^\/\*! zer0-tokens v\d+\.\d+\.\d+ \| assets\/zer0-tokens\.css \| sha256:/);
  assert.match(css, /--zer0-color-primary: #00b4d8;/);
  assert.match(css, /--zer0-radius: 8px;/);
  assert.match(readFileSync(join(cwd, "assets/bootstrap-bridge.css"), "utf8"), /--bs-primary: var\(--zer0-color-primary\);/);
  assert.equal(JSON.parse(readFileSync(join(cwd, "assets/tokens.json"), "utf8")).themes.dark["color.link"].value, "#67d7ec");

  const ok = run(cwd, "check");
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
});

test("check calls an edited generated file a fork", () => {
  const cwd = repo();
  run(cwd, "init");
  run(cwd, "build");
  const file = join(cwd, "assets/css/site-tokens.css");
  writeFileSync(file, readFileSync(file, "utf8").replace("#6fa8dc", "#ff0000"));
  const res = run(cwd, "check");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /edited after it was generated/);
});

test("a custom skin in the repo's own files, locked to dark mode", () => {
  const cwd = repo();
  mkdirSync(join(cwd, "design"));
  const color = (hex) => ({ $value: hex });
  writeFileSync(
    join(cwd, "design/night.tokens.json"),
    JSON.stringify({ color: { primary: color("#a855f7"), bg: color("#0b0a1e"), ink: color("#e7e9ff"), link: color("#38d6f0"), "link-hover": color("#c084fc"), "on-primary": color("#000") } }),
  );
  writeFileSync(
    join(cwd, "zer0.design.json"),
    JSON.stringify({ skin: { id: "night", dark: "design/night.tokens.json" }, modes: ["dark"], outputs: { css: "tokens.css" } }),
  );
  const built = run(cwd, "build");
  assert.equal(built.status, 0, built.stderr);
  const css = readFileSync(join(cwd, "tokens.css"), "utf8");
  assert.match(css, /:root \{\n\s+color-scheme: dark;/);
  assert.match(css, /--zer0-color-bg: #0b0a1e;/);
  assert.ok(!css.includes("prefers-color-scheme"));
});

test("vendor copies ready-made files and records them in a lock file", () => {
  const cwd = repo();
  const res = run(cwd, "vendor", "vendor/zer0", "zer0-tokens.css", "fleet-tokens.css", "source.json");
  assert.equal(res.status, 0, res.stderr);
  assert.ok(existsSync(join(cwd, "vendor/zer0/fleet-tokens.css")));
  const lock = JSON.parse(readFileSync(join(cwd, "vendor/zer0/zer0-design.lock.json"), "utf8"));
  assert.deepEqual(Object.keys(lock.files).sort(), ["fleet-tokens.css", "source.json", "zer0-tokens.css"]);
  assert.equal(run(cwd, "check", "vendor/zer0").status, 0);
  writeFileSync(join(cwd, "vendor/zer0/source.json"), "{}");
  assert.match(run(cwd, "check", "vendor/zer0").stderr, /source\.json no longer matches/);
});

test("check --literals finds colours written outside the token files", () => {
  const cwd = repo();
  mkdirSync(join(cwd, "css"));
  writeFileSync(join(cwd, "css/ok.css"), ".a { color: var(--zer0-color-ink, #212529); }\n/* #ffffff in a comment */\n");
  writeFileSync(join(cwd, "css/bad.css"), ".b { color: #ff00aa; }\n");
  const res = run(cwd, "check", "--literals", "css");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /bad\.css:1 colour literal #ff00aa/);
  assert.ok(!res.stderr.includes("ok.css"));
  assert.equal(run(cwd, "check", "--literals", "css", "--allow", "bad.css").status, 0);
});

test("emit: changes writes only what the site adds on top of the skin the page already has", () => {
  const cwd = repo();
  writeFileSync(
    join(cwd, "site.tokens.json"),
    JSON.stringify({ bash: { band: { $type: "color", top: { $value: "#10294a" }, bottom: { $value: "#030811" } } }, radius: { xl: { $value: "1rem" } } }),
  );
  writeFileSync(
    join(cwd, "zer0.design.json"),
    JSON.stringify({ skin: "aqua", against: "aqua", emit: "changes", layer: false, colorScheme: false, tokens: "site.tokens.json", outputs: { css: "site-tokens.css" } }),
  );
  const built = run(cwd, "build");
  assert.equal(built.status, 0, built.stderr);
  const css = readFileSync(join(cwd, "site-tokens.css"), "utf8");
  const names = [...css.matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]);
  assert.deepEqual([...new Set(names)].sort(), ["--zer0-bash-band-bottom", "--zer0-bash-band-top", "--zer0-radius-xl"]);
  assert.ok(!css.includes("color-scheme"));
});

test("build --check notices a source change that was not rebuilt", () => {
  const cwd = repo();
  run(cwd, "init");
  run(cwd, "build");
  assert.equal(run(cwd, "build", "--check").status, 0);
  const file = join(cwd, "zer0.design.json");
  writeFileSync(file, readFileSync(file, "utf8").replace('"air"', '"mint"'));
  const res = run(cwd, "build", "--check");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /out of date/);
});

test("literal output never references another token, and the bridge can be narrowed", () => {
  const cwd = repo();
  writeFileSync(
    join(cwd, "zer0.design.json"),
    JSON.stringify({
      skin: "aqua", modes: ["light"], literal: true,
      bootstrap: { components: false, variables: ["--bs-primary", "--bs-link-color"] },
      outputs: { css: "t.css", bootstrap: "b.css" },
    }),
  );
  assert.equal(run(cwd, "build").status, 0);
  assert.ok(!/var\(/.test(readFileSync(join(cwd, "t.css"), "utf8")));
  const bridge = readFileSync(join(cwd, "b.css"), "utf8");
  assert.deepEqual([...bridge.matchAll(/^\s*(--bs-[\w-]+):/gm)].map((m) => m[1]), ["--bs-primary", "--bs-link-color"]);
  assert.ok(!bridge.includes(".btn-primary"));
});

test("an accepted contrast pair is reported but does not fail the check", () => {
  const cwd = repo();
  const config = { modes: ["light"], outputs: { css: "t.css" } };
  writeFileSync(join(cwd, "zer0.design.json"), JSON.stringify(config));
  run(cwd, "build");
  assert.equal(run(cwd, "check").status, 1, "the bare base fails on-primary contrast");
  assert.equal(run(cwd, "check", "--no-contrast").status, 0);
  config.contrast = { accept: ["on-primary on primary", "on-primary on primary-hover", "light on-primary on primary-active"] };
  writeFileSync(join(cwd, "zer0.design.json"), JSON.stringify(config));
  const res = run(cwd, "check");
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /accepted in zer0\.design\.json/);
});

test("a config key this version does not know is an error, not silently ignored", () => {
  const cwd = repo();
  writeFileSync(join(cwd, "zer0.design.json"), JSON.stringify({ skin: "air", emitt: "changes" }));
  const res = run(cwd, "build");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /does not know: emitt/);
});

test("--strict-literals also counts colour functions written with numbers", () => {
  const cwd = repo();
  mkdirSync(join(cwd, "css"));
  writeFileSync(join(cwd, "css/a.css"), ".a { box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35); color: rgba(var(--zer0-color-primary-rgb), 0.5); }\n");
  assert.equal(run(cwd, "check", "--literals", "css").status, 0);
  const strict = run(cwd, "check", "--literals", "css", "--strict-literals");
  assert.equal(strict.status, 1);
  assert.match(strict.stderr, /a\.css:1 colour literal rgba\(0, 0, 0, 0\.35\)/);
  assert.ok(!strict.stderr.includes("primary-rgb"));
});

test("one config can give each output its own options, and the bridge can map extra variables", () => {
  const cwd = repo();
  mkdirSync(join(cwd, "design"));
  const color = (hex) => ({ $value: hex });
  writeFileSync(
    join(cwd, "design/night.tokens.json"),
    // bg equals the base dark value on purpose: a stated token is written even so.
    JSON.stringify({ color: { primary: color("#a855f7"), bg: color("#212529"), accent: color("#22d3ee"), "on-primary": color("#000") } }),
  );
  writeFileSync(
    join(cwd, "zer0.design.json"),
    JSON.stringify({
      skin: { id: "night", dark: "design/night.tokens.json" },
      modes: ["dark"], layer: false, colorScheme: false, emit: "changes",
      bootstrap: { components: false, variables: ["--bs-primary", "--bs-body-bg"], map: { "--bs-code-color": "color.accent", "--bs-heading-color": "#ffffff" } },
      outputs: { css: "assets/site-tokens.css", bootstrap: { file: "assets/site-bridge.css", literal: true } },
    }),
  );
  const built = run(cwd, "build");
  assert.equal(built.status, 0, built.stderr);
  const names = (file) => [...readFileSync(join(cwd, file), "utf8").matchAll(/^\s*(--[\w-]+): (.+);$/gm)].map((m) => [m[1], m[2]]);
  const tokens = new Map(names("assets/site-tokens.css"));
  assert.equal(tokens.get("--zer0-color-bg"), "#212529", "stated tokens are written even when they equal the base");
  assert.ok(!tokens.has("--zer0-color-ink"), "tokens the site does not state or change are left to the theme");
  assert.deepEqual(names("assets/site-bridge.css"), [
    ["--bs-primary", "#a855f7"],
    ["--bs-body-bg", "#212529"],
    ["--bs-code-color", "#22d3ee"],
    ["--bs-heading-color", "#ffffff"],
  ]);
  assert.match(readFileSync(join(cwd, "assets/site-bridge.css"), "utf8"), /\| assets\/site-bridge\.css \|/);
  assert.equal(run(cwd, "build", "--check").status, 0);
});

test("unknown keys inside bootstrap, contrast or an output are errors too", () => {
  const cwd = repo();
  writeFileSync(join(cwd, "zer0.design.json"), JSON.stringify({ bootstrap: { componets: false }, outputs: { css: { file: "t.css", emitt: "changes" } } }));
  const res = run(cwd, "build");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /bootstrap\.componets, outputs\.css\.emitt/);
});

test("a site adds a token of its own in the flat map by saying its type; a mistake reads as one line", () => {
  const cwd = repo();
  const config = {
    skin: "aqua", against: "aqua", emit: "changes", layer: false, colorScheme: false,
    tokens: { "bash.band.start": { type: "color", value: "#10294a" }, "radius.xl": "1rem" },
    outputs: { css: "t.css" },
  };
  writeFileSync(join(cwd, "zer0.design.json"), JSON.stringify(config));
  assert.equal(run(cwd, "build").status, 0);
  assert.match(readFileSync(join(cwd, "t.css"), "utf8"), /--zer0-bash-band-start: #10294a;/);

  config.tokens = { "bash.band.start": "#10294a" };
  writeFileSync(join(cwd, "zer0.design.json"), JSON.stringify(config));
  const res = run(cwd, "build");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /^zer0-design: bash\.band\.start: no \$type/);
  assert.ok(!res.stderr.includes("    at "), "no stack trace");
});

test("--literals scans several folders", () => {
  const cwd = repo();
  mkdirSync(join(cwd, "a"));
  mkdirSync(join(cwd, "b"));
  writeFileSync(join(cwd, "a/x.css"), ".a { color: var(--zer0-color-ink); }\n");
  writeFileSync(join(cwd, "b/y.css"), ".b { color: #123456; }\n");
  const res = run(cwd, "check", "--literals", "a,b");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /y\.css:1 colour literal #123456/);
});
