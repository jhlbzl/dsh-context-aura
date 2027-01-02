# Changelog

All notable changes to `dsh-context-aura` are documented in this file.

## [0.4.2] - 2027-01-02

### Added
- Subtle GitHub Star and collapsible optional support footer in Settings and READMEs.

## [0.4.1] - 2027-01-01

### Fixed
- Corrected npm package repository metadata to `jhlbzl/dsh-context-aura` so plugin catalogs and npm-based detection associate the package with the renamed repository.

## [0.4.0] - 2026-12-25

### Added
- Nonlinear visual response curve (`responseGamma`, default `1.25`) with differentiated curves for visibility, penetration depth, contrast, coverage, and particle density.
- Three per-theme calibrated visual intensity presets: **Minimal**, **Balanced**, and **Immersive**, with automatic `Custom` state detection.
- Six light/dark-calibrated color presets (Rose, Ocean, Mist, Jade, Amber, Graphite), decoupled from theme selection.
- Refactored native DSH Settings Panel featuring top live preview (with light/dark toggle & compaction simulation), **2×2 real-canvas static theme cards** (zero continuous rAF), collapsible Advanced Settings, optional non-interactive context percentage badge (with brief confirmed compaction summary), and sanitized Schema v2 JSON config export/import.
- Optional per-provider / per-model custom visual reference thresholds (`customThresholdsEnabled`, default off) that never mutate real model capacity or session statistics.
- Upgraded Context Aura Lab with 7-stage progression (`0/10/25/50/75/90/100%`), 3-preset comparison, settings showcase, and expanded browser benchmarks.

### Fixed
- **Cordis strict Proxy compatibility**: avoided reading uninjected `ctx.configForms` on the root client context before `ctx.inject(['configForms'], ...)` resolves.
- **DSH `display: contents` slot wrapper alignment**: resolved the canvas's true CSS containing block (`offsetParent`) instead of `canvas.parentElement`, fixing offset misalignment inside DSH's `SlotOutlet` wrappers.
- Broadened `[data-composer-card]:has(...)` selector to survive intermediate slot anchor wrappers.

## [0.3.0] - 2026-12-24

### Added
- Full integration of all four procedural visual themes (`ink`, `crystal`, `gravity`, `tide`) into DSH's `conversation.input.overlay` slot.
- Reactive shared `ConfigForm` attachment for live writable settings from both `plugins.bundle.config` and `plugins.row.config`.
- Stale reading retention (`stale: true`) for transient missing projections, data-source transition guards, and WorkBuddy provider compatibility.

## [0.0.1-alpha] - 2026-12-24

### Added
- Initial Phase 1 proof-of-concept verifying DSH Host/Client Cordis plugin lifecycle, `contextPressure` projection binding, non-invasive `conversation.input.overlay` rendering, and isolated debug preview.
