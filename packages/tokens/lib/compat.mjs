// Name maps for the token vocabularies that existed before this package. Each
// lets a surface swap its hand-written token file for a generated one with the
// same names and the same values, then rename at its own pace.
//
// Use with emitCss: { ...COMPAT["zer0-ui-tokens"].options } builds the file.

const UI_KIT = {
  "color.bg": "bg",
  "color.bg-elevated": "bg-raised",
  "color.bg-muted": "bg-inset",
  "color.border": "border",
  "primer.border-strong": "border-strong",
  "color.ink": "text",
  "color.ink-muted": "text-dim",
  "primer.text-faint": "text-faint",
  "color.link": "accent",
  "color.accent": "accent-warm",
  "color.success": "ok",
  "color.warning": "warn",
  "color.danger": "err",
  radius: "radius",
  "radius.sm": "radius-sm",
  "primer.gap": "gap",
  "primer.maxw": "maxw",
  "primer.shadow": "shadow",
  "font.mono": "mono",
  "font.sans": "sans",
};

const CMS = {
  "color.bg": "zer0-bg",
  "color.bg-elevated": "zer0-bg-raised",
  "color.bg-muted": "zer0-bg-inset",
  "color.border": "zer0-border",
  "primer.border-strong": "zer0-border-strong",
  "color.ink": "zer0-text",
  "color.ink-muted": "zer0-text-dim",
  "primer.text-faint": "zer0-text-faint",
  "color.link": "zer0-accent",
  "color.primary": "zer0-accent-strong",
  "color.accent": "zer0-accent-warm",
  "color.success": "zer0-ok",
  "color.warning": "zer0-warn",
  "color.danger": "zer0-err",
  "primer.shadow-near": "zer0-shadow-near",
  "primer.shadow-far": "zer0-shadow-far",
  "primer.shadow": "zer0-shadow",
  radius: "zer0-radius",
  "radius.sm": "zer0-radius-sm",
  "primer.gap": "zer0-gap",
  "primer.maxw": "zer0-maxw",
  "font.mono": "zer0-mono",
  "font.sans": "zer0-sans",
};

export const COMPAT = {
  // The `zer0-ui-tokens` kit 1.0.1: unprefixed names, used by the Rails panels.
  "zer0-ui-tokens": {
    file: "compat/zer0-ui-tokens.css",
    options: { skin: "primer", names: UI_KIT, only: true, prefix: "", layer: "zer0-tokens" },
  },
  // zer0-CMS `@zer0/tokens`: `--zer0-bg` and friends, one light-dark() pair per colour.
  "zer0-cms": {
    file: "compat/zer0-cms-tokens.css",
    options: { skin: "primer", names: CMS, only: true, prefix: "", layer: false, strategy: "light-dark" },
  },
};
