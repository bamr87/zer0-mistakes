# GitHub Actions Workflows

This directory contains the CI/CD workflows for the zer0-mistakes Jekyll theme.

## Workflow Overview

```
┌───────────────────────────────────────────────────────────────────────┐
│                          WORKFLOW TRIGGERS                            │
├───────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  Pull request ──────► ci.yml, evidence-gate.yml, secret-scan.yml,    │
│                       governance.yml, site-diff.yml,                 │
│                       visual-evidence-autogen.yml (same-repo UI PRs),│
│                       ai-content-review.yml*, codeql.yml*,           │
│                       install-matrix.yml*, sync.yml* (path-filtered*)│
│                                                                       │
│  Push to main ──────► release.yml (release-please) ─► release PR     │
│                       merge of release PR ─► tag + gem publish       │
│                       ci.yml, governance.yml, test-latest.yml,       │
│                       sync.yml, …                                    │
│                                                                       │
│  Schedules ─────────► test-latest.yml (daily canary),                │
│                       update-dependencies.yml, install-matrix.yml,   │
│                       codeql.yml, issue-autopilot.yml,               │
│                       giscus-digest.yml, zer0-doctor.yml (weekly)    │
│                                                                       │
└───────────────────────────────────────────────────────────────────────┘
```

## CI & Quality Gates

### `ci.yml` — Comprehensive CI Pipeline

**Triggers:** Push to `main`, Pull Requests, Manual dispatch

Validates code quality, runs the full test suite, builds the gem, and performs Docker integration testing. Uses `dorny/paths-filter` (job `detect-changes`) to skip heavy jobs on docs-only changes.

| Job | Description | Condition | Timeout |
|-----|-------------|-----------|---------|
| `detect-changes` | Identifies code/docker/content/styling changes | Always | 3 min |
| `quality-checks` | version.rb ↔ Gemfile.lock guard, linting, markdown checks, quick preflight validation (code changes) | Always — the single required check | 15 min |
| `test` | Full gate-parity suite: all non-Playwright theme suites + canonical script suites (`./scripts/bin/test`) + Playwright smoke tier | Code changes only | 25 min |
| `snapshots` | Playwright pixel-snapshot gate (9 theme skins, rendered in the jammy Playwright image) | Styling changes only | 30 min |
| `build` | Gem build, validation, and install test | Code changes only | 10 min |
| `integration` | Docker build + critical page accessibility | Code or Docker changes | 12 min |

Job dependency graph:

```
detect-changes → quality-checks → test → build
              → snapshots       → integration
```

Manual dispatch options: **test_scope** (`fast` skips the snapshot tier) and **fix_markdown** (auto-fix markdown formatting).

The `quality-checks` job must ALWAYS run (`if: always() && …`) — it is the single required status check on `main`, and a required-but-skipped check would deadlock docs-only PRs. `lint-workflows.yml` pins that invariant.

### `evidence-gate.yml` — Visual evidence gate

**Triggers:** Pull Requests (all)

Requires any PR that touches UI paths (`_sass/`, `_includes/`, `_layouts/`,
`assets/css|js/`) to also ship a regression test (`test/visual/*.spec.js`) and
**generated** before/after evidence (`metrics.json` or montage PNGs under `test/visual/evidence/<slug>/` — a README alone does not pass). Opt out with the `skip-evidence` / `no-visual-change` label. Always reports a status so it can be a required check. See `.github/skills/visual-evidence/SKILL.md`. It only verifies; `visual-evidence-autogen.yml` (below) is what produces the evidence.

### `visual-evidence-autogen.yml` — Visual evidence autogen

**Triggers:** Pull Requests from this repo (never forks) — `opened`, `synchronize`, `reopened`, `ready_for_review`, and `unlabeled` (only when the label removed is `skip-evidence` / `no-visual-change`). Deliberately **not** `labeled`: adding a label can only suppress this lane, so a `labeled` event has no work to do, and each one used to start a run that cancelled the render already in flight.

The **producer** behind the evidence gate and the pixel tier. A Python orchestrator (`scripts/ci/visual_evidence_autogen.py`) plans from the PR's diff, brings Jekyll up with `docker compose`, runs the PR's own `test/visual/<slug>-evidence.mjs` generators — or the generic base-vs-head generator `test/visual/pr-evidence.mjs`, which renders the base branch and the head side by side — and verifies the 9-skin baselines, all inside the same jammy Playwright image `ci.yml` compares with. The `visual-evidence-reviewer` agent then views the expected | actual | diff montage and writes a verdict; **only an `intentional` verdict lets code regenerate the baselines** (#417: a blessed regression and a green check are indistinguishable). Generated folders and, when blessed, `test/visual/snapshots/` are committed to the PR branch with a `[visual-autogen]` marker; one sticky comment shows the images. Loop guard + three-commit budget per PR; kill switch `VISUAL_EVIDENCE_AUTOGEN_ENABLED=false`; per-PR opt-out via the gate's labels. Born from PR #454, which sat red with nine legitimately stale baselines that no Docker-less agent could refresh. `ci-self-repair.yml` stands down when `Visual Snapshots` is the only red job.

### `site-diff.yml` — Site diff (report-only, reusable)

**Triggers:** Pull Requests (all); `workflow_call` for fleet sites.

Builds the site at the PR's base (the merge commit's first parent) and at its head, compares the two output trees with `scripts/ci/site_diff.py`, and reports which pages changed (`text`, `markup`, `metadata`, `added`, `removed`), which other files changed, and the evidence a reviewer needs (`none`, `pages`, or `global` with one page per template). Build noise (timestamps, cache busters, build stamps) is normalised away. Report in the job summary, a `site-diff-report` artifact, and one sticky PR comment posted by a separate job that holds the only write token. Never fails on what it finds; fails only when a build fails. Fleet sites call it with their own `build-command`. See [`docs/systems/site-diff.md`](../../docs/systems/site-diff.md).

### `secret-scan.yml` — Secret scan

**Triggers:** Pull Requests (all)

Fails a PR if credential shapes (Anthropic/GitHub tokens, private keys) appear in the merge-base diff or PR body. Fork-safe (read-only `pull_request` event).

### `lint-workflows.yml` — Workflow lint

**Triggers:** PR/push touching `.github/workflows/**` or `.github/actions/**`

Runs `actionlint` over the workflow definitions, plus a guard that the `quality-checks` job in `ci.yml` keeps its always-runs invariant.

### `governance.yml` — Governance check

**Triggers:** Pull Requests (all), push to `main`, Manual dispatch

Runs the fleet governance check, `tools/governance_lint.py check .` from the [bamr87/bamr87](https://github.com/bamr87/bamr87) hub, fetched at its `v2` tag. The generated "Feature catalog" block in `docs/architecture/prd-requirements.md` must equal what `prd-sync` renders from `_data/features.yml`. Every catalog `status:` must be a fleet status, every `prd:` ref must resolve in the PRD, and `docs/constitution.md` and `docs/amendments/` must be well formed. Errors fail the job and show as annotations; warnings, such as a feature that names no PRD requirement, do not. A stale block is regenerated, never hand-edited: `python3 <bamr87/bamr87>/tools/governance_lint.py prd-sync . --write`, using a hub checkout at `v2` if the hub's `main` renders differently. The job has no path filter, because the rendering also depends on which `link`/`docs` paths exist in the repo. Added for [#591](https://github.com/bamr87/zer0-mistakes/issues/591), after the block had drifted from the catalog with nothing to catch it.

### `codeql.yml` — CodeQL Security Scanning

**Triggers:** Push/PR to `main` (code paths only), Weekly schedule

CodeQL analysis for Actions, JS/TS, Python, and Ruby. Path-filtered to files those analyzers can actually read (not data/content YAML).

### `install-matrix.yml` — Installer matrix

**Triggers:** PRs touching installer paths, Weekly schedule, Manual dispatch

Validates the modular installer across OS × Ruby (`matrix`), the README
`curl | bash` one-liner (`curl-bash-bootstrap`), and `install doctor`. No push
trigger: `main` is protected, so every change already ran this on its PR.

### `test-latest.yml` — Latest-dependency canary + Docker image publish

**Triggers:** Push to `main` (code/docker paths), Daily schedule, Manual dispatch

Zero-pin strategy: builds the Docker image with the latest resolved dependencies (no lockfile), runs validation + Jekyll build + RSpec + HTMLProofer, and on success publishes an immutable image tag (`date-sha`) plus `:latest` to Docker Hub. Intended to **fail** when an upstream gem breaks (canary behavior). Deliberately not run on PRs — PR validation happens in `ci.yml` against the pinned lockfile. Build, tests and publish run in one job (`build-test-publish`), so the image never leaves the runner's Docker daemon; the publish steps run only on `main` or with the `force_publish` dispatch input, and `debug-failure` lists the latest Ruby and Bundler versions when the build or a test fails.

## Release & Dependencies

### `release.yml` — release-please pipeline

**Triggers:** Push to `main`

The canonical release flow. Conventional Commits drive [release-please](https://github.com/googleapis/release-please) (reusable workflows in `bamr87/.github`): it opens/updates a "chore(main): release X.Y.Z" PR that bumps `lib/jekyll-theme-zer0/version.rb`, `package.json`, and `CHANGELOG.md`. Merging that PR tags `vX.Y.Z`, creates the GitHub Release, and the `publish` job builds the gem and pushes it to RubyGems. `./scripts/bin/release` remains a manual fallback.

Requires: `RUBYGEMS_API_KEY` secret (publish), shared workflow definitions in `bamr87/.github`, config in `release-please-config.json`.

### `update-dependencies.yml` — Automated Gemfile.lock updates

**Triggers:** Weekly schedule, Manual dispatch

Runs `bundle update` and opens an automated PR for review. Complements `.github/dependabot.yml`, which only manages GitHub Actions versions.

Requires: `FLEET_TOKEN` secret. The PR is pushed and opened with it, because a PR opened with `GITHUB_TOKEN` runs no CI. The job probes the token with `gh api user` first and fails before pushing if it is missing or rejected.

### `sync.yml` — Data-file mirrors

**Triggers:** Push to `main` / PRs touching `_data/backlog.yml`, `_data/roadmap.yml`, or their scripts

- `backlog`: `_data/backlog.yml` → GitHub Issues (`scripts/sync-backlog.rb`);
  PRs validate the schema only.
- `roadmap`: `_data/roadmap.yml` → README roadmap section; PRs fail if stale,
  pushes regenerate via an automated PR.

### `convert-notebooks.yml` — Notebook conversion

**Triggers:** `.ipynb` changes under `pages/_notebooks/` (push/PR), Manual dispatch

Converts notebooks to Jekyll-friendly Markdown. PRs get a dry-run preview; pushes to `main` open a `chore/convert-notebooks` PR with the converted files (CI on that PR validates them).

### `deploy-chat-proxy.yml` — AI chat proxy deploy

**Triggers:** Push to `main` touching `templates/deploy/chat-proxy/`, Manual dispatch

Deploys the AI-chat Cloudflare Worker via `wrangler-action`. Requires `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. It no longer uploads `ANTHROPIC_API_KEY` to the Worker (the key is disabled for now, 2026-11-15); the Worker keeps whatever Anthropic credential is already set on the Cloudflare side.

## Automation & AI Pipeline

### `ai-content-review.yml` — Content & Docs Review

**Triggers:** PRs touching `pages/**/*.md` or `docs/**`, Manual dispatch

Two tiers plus docs validation: (1) deterministic SEO/quality checks (`scripts/content-review.rb`, fork-safe, posts a sticky comment); (2) the Claude Code content-reviewer agent (only when a Claude credential is set and content actually changed), run through the fleet's `claude-run` step: the credential in this repo's `CLAUDE_AUTH_ORDER`, `claude-sonnet-5-5`, 30 turns, a $10 cap, metered; (3) front-matter, internal-link, and markdownlint jobs (formerly `docs-validate.yml`). Kill switch for tier 2 only: `AI_CONTENT_REVIEW_ENABLED=false`.

**The credential gate checks presence, not validity** — a revoked token is still a non-empty string, so it cannot tell a live credential from a dead one. Validity is established by the API call itself: `scripts/ci/agent_review_result.py` classifies the agent's result and **fails the job** with a `::error::` annotation when the review did not actually run, instead of posting the CLI's error as if it were the review. That swallow (issue #418) hid a week-long outage behind five green checks — a non-zero exit alone would not have caught it, because the CLI reports auth failures on stdout. The sticky comment still posts (`if: always()`), carrying an explicit failure notice. The guard also treats an answer from the runner's single-shot API fallback as no review: that call has no tools, so it cannot have read the diff.

### `issue-autopilot.yml` — Issue autopilot

**Triggers:** Weekly schedule, Manual dispatch, `autopilot:go` label

One bounded pass of the autonomous issue pipeline: gate → triage (label/route open issues) → verify-close (close human issues already fixed on `main`, CI-gated) → resolve (one docs batch → one `auto:issue` PR). OFF by default behind `ISSUE_AUTOPILOT_ENABLED` (+ per-lane vars). An `autopilot:go` label starts a run only when the repository owner applied it. Each agent step is turn-capped (triage 20, verify 20, resolve 60) under the `claude-run` default $10 cap, and each job that runs one has a timeout. See `docs/systems/continuous-evolution.md`.

### `issue-pr-auto-merge.yml` — Issue PR auto-merge

**Triggers:** `pull_request_target` on labeled/updated PRs

Squash-merges same-repo `auto:issue` PRs once all checks are green, with a merge-time diff re-classification (docs/pages only — the smuggle guard). OFF by default behind `ISSUE_AUTOMERGE_ENABLED`.

### `auto-merge.yml` — Auto-merge low-risk PRs

**Triggers:** `pull_request` on labeled/updated same-repo PRs (GitHub blocks `pull_request_target` by default in public repos since 2026-12-02)

Enables GitHub native auto-merge for PRs labeled `auto-merge`, after a denylist check that blocks version/release/CI/plugin/script files. Required checks (including `evidence-gate`) remain the actual gate.

### `ci-self-repair.yml` — CI self-repair

**Triggers:** `workflow_run` completion of the Comprehensive CI Pipeline

For failed PR runs where the PR opted in via the `auto-fix` label: runs Claude Code headless (the fleet's `claude-run` step: `claude-sonnet-5-5`, 40 turns, a $10 cap, metered) to diagnose and push a fix, bounded by a retry budget; otherwise drafts the PR with `agent-hold`. Never touches CODEOWNERS-protected paths. Stands down when the only red job is `Visual Snapshots` — stale baselines are producible artifacts that `visual-evidence-autogen.yml` owns. Kill switch: `CI_SELF_REPAIR_ENABLED=false`.

### `milestone-assign.yml` — Milestone assignment

**Triggers:** `pull_request` (closed), same-repo PRs only

Assigns merged PRs to the milestone when exactly one is open; otherwise no-op.

### `ui-audit.yml` — Weekly UI/UX audit

**Triggers:** Weekly schedule (Mon 07:23 UTC), Manual dispatch

Two tiers: (1) a deterministic Playwright sweep (`test/ui-audit/sweep.mjs`) over 6 routes × 3 viewports capturing screenshots, axe violations, console errors, overflow and broken internal links; (2) the read-only Claude Code `ui-auditor` agent, gated on a Claude credential and run through the fleet's `claude-run` step (`claude-sonnet-5-5`, 40 turns, a $10 cap, metered; read tools only, in the `default` permission mode, so a tool outside that grant is refused). Findings land in one sticky issue labeled `source:ui-audit`. Kill switch for the scheduled audit: `UI_AUDIT_ENABLED=false` (a manual dispatch always runs).

**The serve step must not use `--detach`.** It disables Jekyll's watch thread, which the LiveReload reactor rides on — leaving `livereload_port: 35729` bound but silent while pages still load `livereload.js`. The hanging subresource blocks `load`, so every `page.goto(..., waitUntil: 'load')` times out. The `curl -sf` readiness gate cannot detect this (it never requests a subresource), which is how the audit captured **zero** evidence for six weeks while reporting success ([#321](https://github.com/bamr87/zer0-mistakes/issues/321)). Keep the invocation in step with `test/test_playwright.sh:69-74`: background it with `&`, and stop it in an `always()` step.

The job goes **red** when the sweep captures nothing — enforced twice, by `sweep.mjs`'s own exit code and by the `Assert the sweep captured evidence` step — and the sticky issue says "captured nothing" rather than presenting timeouts as UI findings. Guarded by `test/ui-audit/check-audit-serve.sh`.

### `giscus-digest.yml` — Giscus comment digest

**Triggers:** Weekly schedule, Manual dispatch

Read-only digest of Giscus-backed GitHub Discussions to the job summary.

### `zer0-doctor.yml` — zer0 stack contract check (report-only)

**Triggers:** Weekly schedule (Wed 05:43 UTC), Manual dispatch

A thin caller of the reusable `bamr87/zer0-CMS/.github/workflows/zer0-doctor.yml@main` with `fail-on-error: false`: it reports whether the docs site is aligned with the zer0 stack (theme, image generator gem + `preview_images:`, `zer0.json`, `fleet.manifest.yml`, front-matter required keys) and never fails. It is deliberately not on `pull_request`/`push`, so it cannot redden a PR — it stays inert until zer0-CMS ships the reusable workflow. No model, no secrets, `contents: read`; the job has no `timeout-minutes` because GitHub does not allow the key on a job that calls a reusable workflow (the called workflow bounds itself). The same file is shipped to consumer sites as `templates/consumer/zer0-doctor.yml`.

## Gate Coverage — What Enforces What

Every quality gate a contributor can run locally must be enforced somewhere in CI; warn-only gates must be temporary and tracked in the backlog.

| Quality gate | Local command | CI enforcement | Trigger |
|---|---|---|---|
| version.rb ↔ Gemfile.lock consistency | `./scripts/bin/validate --quick` | `ci.yml` → `quality-checks` | PR + push (always) |
| Quick preflight (files, versions, YAML, config contract) | `./scripts/bin/validate --quick` | `ci.yml` → `quality-checks` | PR + push (code changes) |
| Lint (markdown, YAML), frontmatter | `markdownlint` / `yamllint` | `ci.yml` → `quality-checks` | PR + push (always) |
| Theme suites (core, deployment, quality, installation, installer, site_generation, obsidian, features) | `./test/test_runner.sh --suites <list>` | `ci.yml` → `test` | PR + push (code changes) |
| Script suites (lib unit, theme validate, integration, installer e2e) | `./scripts/bin/test` | `ci.yml` → `test` | PR + push (code changes) |
| Playwright smoke tier | `./test/test_runner.sh --suites playwright` | `ci.yml` → `test` | PR + push (code changes) |
| Playwright snapshot tier | `./test/test_runner.sh --suites playwright_snapshots` | `ci.yml` → `snapshots` | PR + push (styling changes) |
| Visual evidence for UI changes | `.github/skills/visual-evidence/` | `evidence-gate.yml` | PR (always; self-scoping) |
| Visual evidence + pixel baselines — **produced**, not just checked | `python3 scripts/ci/visual_evidence_autogen.py all` (any Docker host) | `visual-evidence-autogen.yml` | PR (same-repo; UI/styling changes) |
| Gem build + install | `./scripts/build` | `ci.yml` → `build` | PR + push (code changes) |
| Docker boot + critical pages | `docker compose up` | `ci.yml` → `integration` | PR + push (code or docker changes) |
| Roadmap ↔ README ↔ version consistency | `ruby scripts/generate-roadmap.rb --check` | `sync.yml` → `roadmap` | PR (check) + push to main (regenerate) |
| Backlog schema | `ruby scripts/sync-backlog.rb --check` | `sync.yml` → `backlog` | PR (check) + push to main (sync issues) |
| Docs front matter + internal links + markdownlint | `scripts/docs/lint-frontmatter.sh` / `check-links.sh` / `markdownlint` | `ai-content-review.yml` | PR (docs/content changes) |
| Claude review actually ran (no silent-green non-review) | `python3 scripts/ci/test_agent_review_result.py` | `ai-content-review.yml` (guard) · `ci.yml` → `test` (its tests) | PR (docs/content changes) |
| Secret shapes in diff/PR body | — | `secret-scan.yml` | PR (always) |
| Workflow definitions (actionlint + invariants) | `actionlint` | `lint-workflows.yml` | PR + push (workflow changes) |
| PRD feature block ↔ `_data/features.yml`, catalog statuses and `prd:` refs, constitution + amendments | `python3 <bamr87/bamr87>/tools/governance_lint.py check .` | `governance.yml` | PR + push (always) |
| Latest-dependency canary (unpinned build + HTMLProofer) | — | `test-latest.yml` | Daily schedule + push to main |
| Security scanning (CodeQL) | — | `codeql.yml` | PR + push (code paths) + weekly |
| Installer cross-platform matrix | `./scripts/bin/test install` | `install-matrix.yml` | PR (installer paths) + weekly |

## Workflow Dependencies

```yaml
# Required Secrets
GITHUB_TOKEN            # Automatically provided
FLEET_TOKEN             # update-dependencies.yml — opens the gem-update PR so its CI runs
RUBYGEMS_API_KEY        # Gem publishing (release.yml → bamr87/.github publish)
DOCKER_USERNAME/TOKEN   # Docker Hub publish (test-latest.yml)
CLAUDE_CODE_OAUTH_TOKEN # Claude credential `oauth` — all AI tiers (claude.yml,
                        # ai-content-review, ci-self-repair, ui-audit, autopilot,
                        # visual-evidence-autogen)
ANTHROPIC_API_KEY       # DISABLED for now (2026-11-15): Claude auth is OAuth only;
                        # no workflow reads it. Re-add the references to restore.
CLOUDFLARE_API_TOKEN    # Chat proxy deploy
CLOUDFLARE_ACCOUNT_ID   # Chat proxy deploy

# Opt-in repository variables (autonomous pipeline, all default OFF)
ISSUE_AUTOPILOT_ENABLED / ISSUE_RESOLVE_ENABLED / ISSUE_AUTOCLOSE_ENABLED /
ISSUE_VERIFY_CLOSE_ENABLED / ISSUE_AUTOMERGE_ENABLED

# Kill switches (default ON — set to `false` to stop the lane)
VISUAL_EVIDENCE_AUTOGEN_ENABLED   # visual-evidence-autogen.yml
AI_CONTENT_REVIEW_ENABLED         # ai-content-review.yml (the Claude tier only)
CI_SELF_REPAIR_ENABLED            # ci-self-repair.yml
UI_AUDIT_ENABLED                  # ui-audit.yml (scheduled runs; dispatch bypasses)
```

## Composite Actions Used

Shared composite actions live in `.github/actions/`:

- `setup-ruby` — Ruby + non-frozen bundle install with caching (path-gem safe)
- `quality-checks` — linting, markdown, and structure validation
- `test-suite` — theme test suite execution
- `playwright-tests` — Playwright tier runner with artifact upload
- `configure-git` — git identity for automated commits
- `claude-run` — the universal Claude Code step (consumed from the hub) behind every AI lane here except the `@claude` handler: issue autopilot, visual-evidence autogen, content review, CI self-repair, UI audit

See [`.github/actions/README.md`](../actions/README.md).

## Local Development

```bash
# Canonical preflight validation
./scripts/bin/validate --quick

# Run tests
./scripts/bin/test

# Build gem locally
./scripts/bin/build

# Preview a manual release (fallback; release-please is canonical)
./scripts/bin/release patch --dry-run

# Lint the workflows themselves
actionlint
yamllint -c .github/config/.yamllint.yml .github/workflows/
```

## Troubleshooting

### Release PR not appearing
- release-please only reacts to Conventional Commits (`feat:`, `fix:`, …) on `main`
- Check the `release.yml` run for errors from the shared `bamr87/.github` workflows

### Gem publish failing
- Verify `RUBYGEMS_API_KEY` secret is set
- A `version.rb` bump must re-lock `Gemfile.lock` and `package-lock.json` in the
same change — the frozen `bundle install` in the publish job fails otherwise (the `quality-checks` guard should have caught this on the release PR)

### CI failures
- Run quick validation locally: `./scripts/bin/validate --quick`
- Run tests locally: `./scripts/bin/test`
- For snapshot failures, refresh baselines with `./test/update-snapshots.sh`
