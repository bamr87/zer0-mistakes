// Types for @bamr87/zer0-tokens. The implementation is plain ESM in this folder.

/** A token tree in the W3C Design Tokens format (2025.10). */
export type TokenTree = { [name: string]: unknown };

export interface Skin {
  id?: string;
  label?: string;
  description?: string;
  /** True for the skins the Jekyll theme ships. */
  jekyll?: boolean;
  /** Shared sets applied before the skin's own tokens, e.g. ["tint"]. */
  extends?: string[];
  light?: TokenTree;
  dark?: TokenTree;
}

/** The whole token source: dist/source.json. */
export interface Source {
  name: string;
  version: string;
  base: TokenTree;
  modes: Record<string, TokenTree>;
  shared?: Record<string, TokenTree>;
  skins: Record<string, Skin>;
}

export type Mode = "light" | "dark";
export interface Rgba { r: number; g: number; b: number; a: number; hex?: string }

export interface ThemeOptions {
  /** A built-in skin id, or an inline skin. */
  skin?: string | Skin | null;
  mode?: Mode;
  /** Overrides applied in every mode. */
  tokens?: TokenTree;
  /** Overrides applied in dark mode only. */
  darkTokens?: TokenTree;
}

export interface ResolvedToken {
  path: string;
  type: string;
  value: unknown;
  css(ctx: { name(path: string): string; emitted(path: string): boolean }): string;
  private: boolean;
  rgb: boolean;
  derived: boolean;
  description?: string;
}
export type Theme = Map<string, ResolvedToken>;

export interface EmitOptions extends Omit<ThemeOptions, "mode"> {
  prefix?: string;
  /** Skins switchable at runtime with data-theme-skin: ids, or "all". */
  skins?: string[] | "all";
  modes?: Mode[];
  defaultMode?: "auto" | Mode;
  /** Cascade layer name, or false for none. Default "zer0.tokens". */
  layer?: string | false;
  /** Rename tokens: path -> custom property name without the leading dashes. */
  names?: Record<string, string>;
  /** Emit only the renamed tokens. */
  only?: boolean;
  strategy?: "attribute" | "light-dark";
  colorScheme?: boolean;
  rgb?: boolean;
  /** Bootstrap bridge only: also re-wire the primary components. Default true. */
  components?: boolean;
  /** Bootstrap bridge only: emit just these `--bs-*` variables. */
  variables?: string[];
  /** Bootstrap bridge only: add or replace entries, `--bs-x` -> a token path or a literal value. */
  map?: Record<string, string>;
  /** "changes" emits only what differs from the reference theme. Default "all". */
  emit?: "all" | "changes";
  /** With emit "changes": the skin the page already has. Default: the bare base. */
  against?: string | null;
  /** Print every reference as its value instead of var(). */
  literal?: boolean;
}

export interface ContrastResult { id: string; fg: string; bg: string; ratio: number; min: number; pass: boolean }

export interface CatalogToken {
  path: string; name: string; type: string; description: string; light: string; dark: string; derived: boolean;
}
export interface CatalogSkin {
  id: string; label: string; description: string;
  /** True when the Jekyll theme ships this skin. */
  jekyll: boolean;
  light: Record<string, string>; dark: Record<string, string>;
  contrast: { light: ContrastResult[]; dark: ContrastResult[] };
}
export interface Catalog {
  name: string; version: string; prefix: string;
  base: { light: Record<string, string>; dark: Record<string, string>; contrast: { light: ContrastResult[]; dark: ContrastResult[] } };
  categories: { id: string; label: string; tokens: CatalogToken[] }[];
  skins: CatalogSkin[];
}

export interface SkinRecipe {
  label?: string;
  description?: string;
  brand: string;
  accent: string;
  onBrand?: string;
  link?: { light?: string; dark?: string };
  linkHover?: { light?: string; dark?: string };
  brandShade?: string;
}

export const EXT: string;
export const DEFAULT_PREFIX: string;
export const COMPAT: Record<string, { file: string; options: EmitOptions }>;

export function flatten(tree: TokenTree): Map<string, unknown>;
export function mergeSets(...sets: (Map<string, unknown> | undefined)[]): Map<string, unknown>;
export function resolveAll(flat: Map<string, unknown>): Theme;
export function resolveTheme(source: Source, opts?: ThemeOptions): Theme;
export function findSkin(source: Source, skin: string | Skin | null | undefined): (Skin & { id: string }) | null;
export function formatCss(type: string, value: unknown): string;
export function toDtcgValue(type: string, value: unknown): unknown;

export function declarations(theme: Theme, opts?: EmitOptions): [name: string, value: string, type: string][];
export function emitCss(source: Source, opts?: EmitOptions): string;
export function emitBootstrapBridge(source: Source, opts?: EmitOptions): string;
export function emitTailwind(source: Source, opts?: EmitOptions): string;
export function emitDtcg(theme: Theme): TokenTree;
export function flatValues(theme: Theme, opts?: EmitOptions): Record<string, { name: string; type: string; value: string; private?: boolean }>;
export function treeFromFlat(flat: Record<string, unknown>): TokenTree;
export function checkContrast(theme: Theme, min?: number): ContrastResult[];
export function catalog(source: Source, opts?: EmitOptions): Catalog;
export function validateOverride(
  source: Source, path: string, value: unknown, opts?: Pick<ThemeOptions, "skin" | "mode">,
): { ok: true; css: string } | { ok: false; error: string };

export function skinFromRecipe(recipe: SkinRecipe): Skin;
export function dtcgColor(value: string | Rgba): { colorSpace: "srgb"; components: number[]; alpha?: number; hex: string };

export function parseColor(input: unknown): Rgba;
export function toHex(c: Rgba): string;
export function colorToCss(c: Rgba): string;
export function colorToDtcg(c: Rgba): { colorSpace: "srgb"; components: number[]; alpha?: number; hex: string };
export function rgbTriplet(c: Rgba): string;
export function mix(a: Rgba, weight: number, b: Rgba): Rgba;
export function withAlpha(c: Rgba, alpha: number): Rgba;
export function composite(fg: Rgba, bg: Rgba): Rgba;
export function luminance(c: Rgba): number;
export function contrast(fg: Rgba, bg: Rgba): number;
export function readableOn(bg: Rgba): Rgba;
