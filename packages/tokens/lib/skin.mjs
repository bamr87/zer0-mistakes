// Builds a skin from the handful of colours a person actually chooses. This is
// the token-format twin of the `zer0-skin-palette` Sass mixin: a brand, an
// accent, and link colours for each mode. Tints, borders and the focus ring
// follow from the shared "tint" set the skin extends.

import { parseColor, colorToDtcg, readableOn, colorToCss } from "./color.mjs";

/** A colour `$value` in the Design Tokens object form, keeping an authored hex as written. */
export function dtcgColor(value) {
  const parsed = parseColor(value);
  const out = colorToDtcg(parsed);
  if (typeof value === "string" && value.trim().startsWith("#") && parsed.a >= 1) out.hex = value.trim().toLowerCase();
  return out;
}

const token = (value) => ({ $value: dtcgColor(value) });

/**
 * recipe: {
 *   label?, description?,
 *   brand, accent,
 *   onBrand?,                      text on a brand fill; black or white by contrast when omitted
 *   link?:      { light?, dark? }, defaults: brand in light, accent in dark
 *   linkHover?: { light?, dark? }, defaults: the link colour
 *   brandShade?                    what hover and active states mix toward; the accent when omitted
 * }
 * Returns a skin: { label, description, extends: ["tint"], light, dark }.
 */
export function skinFromRecipe(recipe) {
  if (!recipe?.brand || !recipe?.accent) throw new Error("a skin recipe needs a brand and an accent colour");
  const linkLight = recipe.link?.light ?? recipe.brand;
  const linkDark = recipe.link?.dark ?? recipe.accent;
  const onBrand = recipe.onBrand ?? colorToCss(readableOn(parseColor(recipe.brand)));
  const light = {
    color: {
      $type: "color",
      primary: token(recipe.brand),
      accent: token(recipe.accent),
      "on-primary": token(onBrand),
      link: token(linkLight),
      "link-hover": token(recipe.linkHover?.light ?? linkLight),
    },
  };
  if (recipe.brandShade) light.color["primary-shade"] = token(recipe.brandShade);
  const dark = {
    color: {
      $type: "color",
      link: token(linkDark),
      "link-hover": token(recipe.linkHover?.dark ?? linkDark),
    },
  };
  return {
    label: recipe.label ?? "Custom",
    description: recipe.description ?? "",
    extends: ["tint"],
    light,
    dark,
  };
}
