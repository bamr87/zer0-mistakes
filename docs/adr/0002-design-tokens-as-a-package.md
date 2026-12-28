---
title: "ADR 0002: The design tokens as a framework-neutral package"
description: "Why the theme's design tokens also live in packages/tokens in the W3C Design Tokens format, built by a dependency-free tool into files any platform can read, while the Jekyll theme stays at the repository root."
date: 2026-11-20T00:00:00.000Z
lastmod: 2026-12-28T00:00:00.000Z
categories: [docs]
tags: [architecture, adr, design-system, tokens]
author: bamr87
---

# ADR 0002 — The design tokens as a framework-neutral package

- **Status**: proposed
- **Date**: 2026-11-20
- **Deciders**: the maintainer, who asked on 2026-11-20 for zer0-mistakes to become the design system every repo can install, and for it to be implemented locally. Drafted by an agent; accepted when the maintainer merges it.
- **Related**: `packages/tokens/README.md`; bamr87/bamr87 constitution § 38 (this repository owns the fleet's design system) and § 18, `specs/FRONTEND.md` UPS-FE-01 to 09, `docs/FRONTEND-PLATFORM.md`, epic bamr87/bamr87#1450, issue bamr87/bamr87#705; issue #588

## Context

The theme's design tokens are 100 `--zer0-*` custom properties in `_sass/tokens/`, with seven skins in `_sass/theme/_skins.scss`. Only a Jekyll site can consume them, and three things follow from that.

- **Other surfaces copied the values or made their own.** A review on 2026-11-20 found at least ten token vocabularies in the fleet for the same concepts: the Rails panels' `zer0-ui-tokens` kit, zer0-CMS's `@zer0/tokens`, the hub console's `fleetcore` palette, hand-written `--fleet-*` files in three repos, and more.
- **The tokens depend on Bootstrap.** `--zer0-color-primary` is `var(--bs-primary, #007bff)`. A surface without Bootstrap cannot use the token layer as it stands.
- **The same values are written several times here.** Skin colours are declared in `_skins.scss`, `_data/theme_backgrounds.yml`, `_design-system/tokens/skins.css` and a list in `_includes/core/tokens-inline.html`. `scripts/design-system-check.rb` exists to catch the copies drifting.

The hub's constitution § 18 asks every fleet front-end to use shared design tokens, and its platform document proposes a token source in the W3C Design Tokens format, seeded from this repository. That package was never built. Since this record was drafted, the hub ratified § 38, which makes this repository the one home of the fleet's tokens, skins, app shell and component primitives, with the W3C format as the source of truth. This package is the first part of that.

## Decision

1. **One portable source.** The tokens, both colour modes and the skins are written in the W3C Design Tokens format (2025.10) under `packages/tokens/src/`. What the format cannot express (a `clamp()`, a colour mix, an `r, g, b` companion) sits under one `$extensions` key, `com.zer0-mistakes`, so other tools can ignore it.
2. **A builder with no dependencies.** `packages/tokens/lib/` is plain ES modules with no Node APIs. It runs in Node and in a browser, so a design UI can rebuild a theme as a person edits it. Because the source is standard, a different build tool can replace it later without touching the source.
3. **Built files are committed and stamped.** `packages/tokens/dist/` holds the CSS custom properties (default prefix `zer0`), the same source as `--fleet-*`, a Bootstrap bridge, a Tailwind theme, JSON, resolved token files and compatibility files for the older vocabularies. Each generated stylesheet and script starts with a line naming the kit, version and a checksum. An edited copy is a fork, and `zer0-design check` reports it.
4. **The prefix is a build option.** `--zer0-*` stays the default, so no consumer renames anything. The fleet's `--fleet-*` prefix is a second build of the same source.
5. **The Jekyll theme stays at the repository root and does not change in this step.** `remote_theme` and the gem read `_layouts/`, `_includes/`, `_sass/` and `assets/` from the root. The theme still compiles from `_sass/tokens/`. Tests in `packages/tokens/test/` compare the new source with the design-system mirror, the skin mirror and the `zer0-ui-tokens` kit, and the core suite runs them.
6. **Bootstrap becomes a consumer of the tokens.** In the package, tokens hold concrete values and the bridge sets `--bs-*` from them. Bootstrap remains the Jekyll theme's framework. The package does not require it.
7. **Consumers choose how to install.** A repo vendors stamped files, or writes a `zer0.design.json` and builds its own token file with `zer0-design`. Publishing to a package registry is a separate decision.

## Consequences

### Positive

- A surface in any framework can carry the theme's design language from one file, with its own skin and its own prefix.
- A brand skin is five colours: the builder derives borders, surface tints and the focus ring, and checks contrast in both modes.
- The Rails panels' kit and zer0-CMS's token file can be generated from the `primer` skin with no visual change. The parity test for the kit already passes.
- Nothing a Jekyll consumer renders changes, so the sites that float on `main` are not at risk from this step.

### Negative

- Until the Sass is generated from the new source, the values exist in one more place. The parity tests are what keeps them equal.
- `dist/` is committed, so a token change is two steps: edit the source, then build.
- The package does not model two things the theme gained after it was written: the design axis in `_data/theme_designs.yml` (`classic`, `marketing`, `desktop`), and the `--zer0-color-link-on-dark` and `--zer0-color-link-on-dark-hover` values the skins publish. The parity tests read the skin mirror, which does not carry those two names either, so they do not report the gap.
- The package adds two public tokens the theme does not have yet: `--zer0-color-primary-hover` and `--zer0-color-primary-active`.
- The un-skinned base fails WCAG AA for text on the primary fill (3.98:1), as it does today. The theme always renders under a skin, and all seven palette skins pass in both modes.

## Alternatives considered

- **Style Dictionary as the builder.** The hub's platform document names it. It would add an install step and a lockfile change to a repository whose package manifests need human review, and on 2026-12-28 its documentation still listed support for the 2025.10 format as in progress for version 5. It does run in a browser, which an earlier draft of this record denied. The source is in the standard format, so replacing this builder later needs no change to the source, and a trial of it is planned before the Sass is generated from here.
- **Generate `_sass/tokens/` from the new source now.** This is the next step. Doing it at once would change the files every floating consumer compiles, before the new source had been proven equal.
- **A separate repository for the tokens.** The tokens, their tests, the skins and the consumer registry are already here, and a second repository would need its own release and propagation.
- **Move the Jekyll theme into a subfolder.** `remote_theme` reads the root, so every floating consumer would break on the day of the merge.

## Supersedes / Superseded by

None.
