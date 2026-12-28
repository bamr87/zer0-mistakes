# @bamr87/zer0-tokens

The zer0-mistakes design tokens, written once in the [W3C Design Tokens format](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/) and built into what each platform reads. The Jekyll theme is one consumer of these values. A React app, a Rails panel, a VS Code webview or a static page is another.

Nothing here needs an install: the builder has no dependencies and runs on Node 20 or later. The same library runs in a browser.

> **Status.** The theme still compiles its tokens from `_sass/tokens/`. This package is the same values in a portable form, and `test/parity.test.mjs` fails the moment the two disagree. Generating the Sass from this source is the next step, not this one.

## Use it in a repo

Pick the row that fits. Every file in `dist/` is ready to use as it is.

| You have | Do this |
| --- | --- |
| A page with no build step | Copy or link `dist/zer0-tokens.css`. Set `data-theme-skin="aqua"` on `<html>` to pick a skin. |
| Your own brand colours | Write a `zer0.design.json` and run `zer0-design build`. You get a token file with your values at `:root`. |
| Bootstrap 5.3 | Also load `dist/bootstrap-bridge.css` after Bootstrap. It sets `--bs-*` from the tokens. |
| Tailwind 4 | Import `dist/tailwind.css` after the token CSS. Not yet adopted by a real consumer. |
| A build that reads JSON | `dist/tokens.json` (every theme, computed values) or `dist/dtcg/<skin>.<mode>.tokens.json` (standard format, no aliases). |
| A UI that edits themes | Import `dist/zer0-tokens.mjs` (types in `zer0-tokens.d.mts`) with `dist/source.json`, and read `dist/catalog.json`. `validateOverride` checks one value as a person types it; each catalogue skin says whether the Jekyll theme ships it (`jekyll`). |
| The fleet prefix | `dist/fleet-tokens.css` is the same source as `--fleet-*`, stamped `fleet-tokens vX.Y.Z`. |

The command-line tool lives beside this package:

```bash
node packages/cli/zer0-design.mjs init                 # write a starter zer0.design.json
node packages/cli/zer0-design.mjs build                # build this repo's token files
node packages/cli/zer0-design.mjs build --check        # exit 1 if they are out of date
node packages/cli/zer0-design.mjs vendor vendor/zer0 zer0-tokens.css source.json
node packages/cli/zer0-design.mjs check                # forks, contrast, and --literals <dir>
node packages/cli/zer0-design.mjs check --no-contrast  # stamps only
node packages/cli/zer0-design.mjs check --literals assets/css --strict-literals   # hex, and rgb()/hsl() written with numbers
node packages/cli/zer0-design.mjs skins                # list the built-in skins
```

## The model

- **Tokens** are named design values. Their names are the theme's: `color.primary` is `--zer0-color-primary`, `radius` is `--zer0-radius`, `space.3` is `--zer0-space-3`.
- **Modes** are `light` and `dark`. A dark value replaces a light one only where it differs.
- **Skins** are sets of values for the colour roles. Seven palette skins come from the theme (`air`, `aqua`, `dirt`, `neon`, `mint`, `plum`, `sunrise`). `primer` holds the Rails panels' palette and `bashos` the fleet console's.
- **A theme** is the base, then the mode, then the skin, then your overrides. Each replaces what came before.

At runtime the mode is `data-theme` (or Bootstrap's `data-bs-theme`) and the skin is `data-theme-skin`, both on `<html>`. With neither set, the mode follows the system.

## Configuration: `zer0.design.json`

```json
{
  "skin": "aqua",
  "modes": ["light", "dark"],
  "defaultMode": "auto",
  "prefix": "zer0",
  "tokens": { "radius": "8px", "color.accent": "#f0a742" },
  "darkTokens": { "color.bg": "#0b0a1e" },
  "outputs": { "css": "assets/css/site-tokens.css", "bootstrap": "assets/css/bootstrap-bridge.css" }
}
```

| Key | What it does |
| --- | --- |
| `skin` | A built-in id, or `{ "id", "extends": ["tint"], "light": "path.tokens.json", "dark": "path.tokens.json" }` for your own. `extends: ["tint"]` derives borders and surface tints from your brand colour, as the palette skins do. |
| `skins` | Skins to keep switchable at runtime: a list of ids, or `"all"`. |
| `modes` | Which modes to build. One mode alone locks the output to it. |
| `defaultMode` | `auto` follows the system; `light` or `dark` makes that mode the root. |
| `prefix` | The custom-property prefix. |
| `layer` | Cascade layer name, default `zer0.tokens`. Use `false` when the file must outrank unlayered CSS such as the theme's own stylesheet. |
| `tokens`, `darkTokens` | Overrides as a flat `"path": value` map, a token tree, or a path to a token file. In a flat map a value can be plain text (`"8px"`, `"#0e304f"`, `"Inter, sans-serif"`, `"2000"`), or `{ "value": "4rem", "css": "clamp(2.5rem, 5vw + 1rem, 4rem)" }` when the CSS text is something a plain value cannot express. |
| `emit` | `"all"` (default) writes every token. `"changes"` writes what your own skin file and overrides state, plus anything else that differs from the bare base, or from the skin named by `against`. |
| `against` | With `emit: "changes"`: the skin the page already has, for example the one the Jekyll theme applies. |
| `literal` | `true` prints every value in full, never as a `var()` reference. With `emit: "changes"` this also writes the tokens derived from the ones you changed, because nothing else links them. |
| `colorScheme` | `false` leaves out the `color-scheme` declarations. |
| `bootstrap` | Shapes the bridge: `{ "components": false, "variables": ["--bs-primary", "--bs-link-color"], "map": { "--bs-code-color": "color.accent", "--bs-heading-color": "#ffffff" } }`. `variables` limits it to those names; `map` adds or replaces entries with a token path or a literal. The bridge is always written whole: `emit` does not apply to it. |
| `contrast` | `{ "accept": ["on-primary on primary", "dark link on bg"] }` records pairs you have accepted, so `check` reports them without failing. |
| `outputs` | `css`, `bootstrap`, `tailwind`, `json`, `dtcg`, each with the file to write. An output can be an object instead, `{ "file": "…", "literal": true }`, to override `emit`, `against`, `literal`, `colorScheme`, `layer` or `prefix` for that one file. |

A key the tool does not know is an error, so an older tool cannot quietly ignore a newer config.

A token of your own has no type to inherit, so say one. In a token file, set `$type` on the token or its group. In the flat map, write `"bash.band.start": { "type": "color", "value": "#10294a" }`.

### On a site that already uses the Jekyll theme

The theme's stylesheet declares every token already, so a site's own file should carry only what the site changes:

```json
{
  "skin": "aqua",
  "against": "aqua",
  "emit": "changes",
  "layer": false,
  "colorScheme": false,
  "tokens": "design/site.tokens.json",
  "outputs": { "css": "assets/css/site-tokens.css" }
}
```

- `layer: false`, because the theme's stylesheet is unlayered and a layered file would lose to it.
- `against` names the skin the page has. The dark block is then also written under `[data-theme-skin="…"][data-bs-theme="dark"]`, the selector the theme's own skin uses, so your dark values are the ones that apply.
- Do not name the output `zer0-tokens.css` in a path the theme might ship one day: a site file at a theme path shadows the theme's.
- The theme's `_includes/core/tokens-inline.html` turns `_config.yml` `theme_color` into tokens. `main`, `blue` and `purple` are emitted only when no palette skin is active, under a selector with higher specificity than `:root`, where they win over a generated file for primary, link and accent. `secondary`, `red`, `yellow`, `green` and `teal` are emitted under every skin, as the secondary, danger, warning, success and info tokens. Remove a key from `_config.yml` when the token file should decide that value.
- The theme declares its tokens on `<html>` only. A token of yours that aliases a theme token (`"$value": "{color.link}"`) is written as `var(--zer0-color-link)` and computed there, so a dark section on a light page would inherit the light value. Build with `"literal": true` on a theme site, so each mode's value is written in full.
- The Bootstrap bridge repaints Bootstrap's own components. On a site already styled against Bootstrap's defaults, adopt it variable by variable with `bootstrap.variables`, and compare before and after.

## What the source adds to the standard format

Token files in `src/` are valid Design Tokens files. Everything extra sits under one `$extensions` key, `com.zer0-mistakes`, so other tools can ignore it:

| Key | Meaning |
| --- | --- |
| `css` | CSS-only text, such as `clamp(2rem, 6vw, 5rem)` or `50%`. `$value` holds the portable value. |
| `mix` | `{ color, weight, with }`: `color-mix(in srgb, …)`, computed for platforms without CSS. |
| `alpha` | `{ color, alpha }`: the colour at that alpha. |
| `rgb` | Also emit `<name>-rgb` as `r, g, b`. |
| `private` | Never a custom property. Used for the un-tinted surfaces the Bootstrap bridge needs. |
| `reducedMotion` | The value under `prefers-reduced-motion: reduce`. |

A tool that reads only `$value` should use `dist/dtcg/`, where every value is already computed.

## Generated files are stamped

Every generated stylesheet and script starts with one line naming the kit, the version, the file and a checksum of the rest:

```css
/*! zer0-tokens v0.1.0 | zer0-tokens.css | sha256:… | generated: change the token source, not this file */
```

`zer0-design check` reads it back. A file edited after it was generated is a fork, and the check says so. To change a value, change `src/` (or your own `zer0.design.json`) and build again.

The format is one first line: `/*! <kit> v<major.minor.patch> | <file> | sha256:<hex> | <note> */`, where the checksum covers everything after that line and the kit name starts with `zer0-` or `fleet-`. Another kit can write the same stamp and `check` will verify it; the app shell's `fleet-shell` files do. `stamp` and `readStamp` are exported from `scripts/node.mjs`.

### Known limits

- With no skin, the base palette fails WCAG AA for text on the primary fill (3.98:1) and for the dark-mode link (3.94:1). These are the theme's values; the theme always renders under a skin.
- Muted text on a raised, brand-tinted surface is between 4.0:1 and 4.45:1 in light mode in the base and in all seven palette skins, just under AA. `check` does not test that pair yet. Use full ink on raised surfaces.
- There is no gradient token type and no scrim token.

## Library

```js
import source from "./dist/source.json" with { type: "json" };
import { emitCss, resolveTheme, checkContrast, skinFromRecipe, treeFromFlat } from "./dist/zer0-tokens.mjs";

const skin = skinFromRecipe({ brand: "#0e304f", accent: "#6fb4d6", link: { light: "#0e304f", dark: "#a9d8ef" } });
const css = emitCss(source, { skin, tokens: treeFromFlat({ radius: "8px" }) });
const report = checkContrast(resolveTheme(source, { skin, mode: "dark" }));
```

`lib/index.d.ts` has the types.

## Changing the tokens

1. Edit a file in `src/`.
2. `node packages/tokens/scripts/build.mjs`
3. `node --test packages/tokens/test/*.test.mjs packages/cli/test/*.test.mjs`

A value change is a patch release, a new token is a minor, and a rename or removal is a major. `dist/` is committed, because GitHub Pages runs no build step and consumers without Node copy these files as they are.
