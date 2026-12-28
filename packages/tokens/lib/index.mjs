// Feature: ZER0-094
// @bamr87/zer0-tokens — the zer0-mistakes design tokens and the builder that
// turns them into what each platform reads. Everything exported here is a pure
// function over a `source` object (dist/source.json), so it runs unchanged in
// Node and in a browser.
//
//   import source from "@bamr87/zer0-tokens/source" with { type: "json" };
//   import { emitCss } from "@bamr87/zer0-tokens";
//   const css = emitCss(source, { skin: "aqua" });

export { EXT, flatten, mergeSets, resolveAll, resolveTheme, findSkin, formatCss, toDtcgValue } from "./resolve.mjs";
export {
  DEFAULT_PREFIX, declarations, emitCss, emitBootstrapBridge, emitTailwind, emitDtcg,
  flatValues, treeFromFlat, checkContrast, catalog, validateOverride,
} from "./emit.mjs";
export { skinFromRecipe, dtcgColor } from "./skin.mjs";
export {
  parseColor, toHex, colorToCss, colorToDtcg, rgbTriplet, mix, withAlpha, composite,
  luminance, contrast, readableOn,
} from "./color.mjs";
export { COMPAT } from "./compat.mjs";
