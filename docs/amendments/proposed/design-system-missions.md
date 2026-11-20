---
title: "Proposed: Missions that include the design system"
description: "Proposed amendment that widens constitution §1 from Jekyll themes and GitHub Pages to the design system those themes share with every other platform."
date: 2026-11-20T00:00:00.000Z
lastmod: 2026-11-20T00:00:00.000Z
categories: [docs]
tags: [governance, amendments, design-system]
author: bamr87
---

# NEW — Missions that include the design system

- **Status:** proposed
- **Number:** NEW
- **Date:** 2026-11-20
- **Proposed by:** Claude Code (agent), at the maintainer's request of 2026-11-20
- **Ratified by:** (blank until merged)
- **Affects:** constitution § 1; `docs/architecture/prd-requirements.md` § 1.1; feature ZER0-089
- **Supersedes:** none (amends the text adopted by 0003)
- **Related:** [ADR 0002](../../adr/0002-design-tokens-as-a-package.md); bamr87/bamr87 constitution § 18 and issue bamr87/bamr87#705; issue #588

## Context

Constitution § 1 sets the direction as "the ultimate open home for all things Jekyll themes and GitHub Pages craft". On 2026-11-20 the maintainer asked for zer0-mistakes to become the design system that every repo in the fleet can install, whatever its language or framework, with the Jekyll theme as one consumer of it. ADR 0002 adds the first piece: the design tokens as a framework-neutral package.

Under § 1 as written, that work has no mission to trace to: "every feature must trace to them", and all three missions name Jekyll themes or GitHub Pages only.

The hub's constitution § 18.3 says the hub owns the fleet's design tokens. This amendment does not change the hub's rule. It needs its own amendment there, and until that is ratified the package in this repository is a proposal the hub may adopt.

## Amendment

Section 1 keeps its form: one direction statement and exactly three numbered missions. Mission 1 is unchanged. The direction statement and missions 2 and 3 become:

> zer0-mistakes's direction is to become the ultimate open home for all things Jekyll themes and GitHub Pages craft, and for the design system those themes share with every other platform — data, tools, resources and transparency, gathered in one place that anyone can inspect and reuse.
>
> 2. **Eliminate setup friction through intelligent automation, Docker-first development and zero-configuration deployment, while delivering enterprise-grade features with privacy-first principles.** Consent-based analytics, no surprise telemetry, and a theme that works immediately on GitHub Pages are part of that path. The theme is published as a Ruby gem and a remote theme, built on Bootstrap 5. Its design tokens are also published in a framework-neutral form, so a surface that is not a Jekyll site can carry the same design language.
> 3. **Empower both human developers and AI agents to build beautiful, functional sites and apps without configuration complexity, on GitHub Pages and on the platform they already use.** Serve the theme, the design tokens, the install path and the agent-friendly docs so anyone can adopt them — an open toolkit for working with all things Jekyll themes, GitHub Pages craft and the design system behind them.

The closing paragraph of § 1 is unchanged: the missions set the course and do not claim the work is finished.

## Consequences

- The token package (`packages/tokens`, ZER0-089) and later design-system work trace to missions 2 and 3.
- `docs/architecture/prd-requirements.md` § 1.1 takes the same wording, and a requirement id is assigned for the token package in place of `TBD`.
- The edit to `docs/constitution.md` lands in the pull request that ratifies this record. No agent merges it.
- Whether the hub's § 18.3 changes so that this repository owns the fleet's tokens is decided in the hub, not here.
