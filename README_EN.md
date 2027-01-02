# DSH Context Aura

[![GitHub stars](https://img.shields.io/github/stars/jhlbzl/dsh-context-aura?style=social)](https://github.com/jhlbzl/dsh-context-aura)

> [中文文档](./README.md) · [Changelog](./CHANGELOG.md) · [Publishing Guide](./docs/PUBLISHING.md)

**DSH Context Aura (`dsh-context-aura`)** is a non-invasive, context-aware visual plugin for **DeepSeek Harness (DSH)**.

It turns your active session's **real context occupancy** into organic, procedural edge textures around the native chat composer—expanding smoothly inward as context accumulates and retreating naturally after context compaction—while keeping the typing area and controls completely readable and unobstructed.

![DSH Context Aura Settings & Live Preview](./artifacts/phase-4/settings-overview.png)

## Built-in Procedural Themes

All four themes share a unified Dual-SDF boundary distance field and nonlinear response curve (`responseGamma`), with **color completely decoupled from theme**:

- **Ink Diffusion** *(default)* — Dual-SDF + domain-warped 2D fBm rice-paper diffusion with capillary wet edges.
- **Crystallization** — Deterministic 3-level asymmetric mineral dendrites, facets, and micro-fractures that dissolve tip-first on compaction.
- **Gravity Field** — Distance-constrained orbital particle pool with slow curl drift and faint equipotential field lines.
- **Tidal Flow** — Five translucent liquid veils with feathered edges and luminous leading crescents.

![Four Built-in Themes](./artifacts/phase-4/theme-cards.png)

![Dark Mode Comparison](./artifacts/phase-4/dark-mode.png)

## Highlights

- **Real DSH Context Data**: Binds to DSH's official `contextPressure` projection and session metadata events (`request/context`, `request/header`, `compaction/start`, `compaction/end`). Strictly separates current context occupancy from cumulative billing `tokenUsage`, never fabricates `0%` for unknown sessions, isolates multi-session state, and works with third-party providers (such as WorkBuddy).
- **3 Calibrated Intensity Presets + 6 Curated Colors**: Minimal, Balanced, and Immersive presets calibrated per theme, plus 6 light/dark-balanced color swatches, custom color picker, and HEX input.
- **Optional Custom Reference Thresholds**: Handy for 1M-token models (e.g. `workbuddy/deepseek-v4.1-flash = 100000`) to scale visual pressure early without altering real model windows or statistics.
- **Privacy & Interaction Safe**: Mounted via `conversation.input.overlay` behind native composer content (`pointer-events: none`, `z-index: -1`). Never modifies DSH core files, never intercepts IME/keyboard/mouse/drag-drop events, never reads message text or credentials, and sends zero external network requests.
- **Lightweight**: `0` idle canvas redraws when ambient animation is off; `0.53–2.06 ms` average frame draw time at `680×122 @ 2x DPR` (see [Performance Report](./docs/performance.md)).

## Installation

Requires DeepSeek Harness `>= 0.3.0-rc.2` (verified on Windows Desktop `44.11.5` / `@deepseek-ai/dsh@0.3.0-rc.5`) and Node.js `>= 22.19.0`.

```bash
# Once published to npm:
dsh plugin --profile desktop add dsh-context-aura

# Or build locally from source:
git clone https://github.com/jhlbzl/dsh-context-aura.git
cd dsh-context-aura
npm install
npm run build
dsh plugin --profile desktop add "link:$(pwd)"
```

Restart DeepSeek Harness Desktop and configure everything live under **Plugins → Context Aura**.

## Standalone Visual Lab

Explore all 4 themes, 7-stage occupancy progressions (`0%–100%`), 3 presets, and compaction animations offline in your browser (zero API tokens):

```bash
npm run lab
# Open http://127.0.0.1:4173
```

## Support

Maintained in spare time as a free, open-source project. If this plugin makes DSH more enjoyable, a free ⭐ **Star** on GitHub is always appreciated—or you can optionally buy me a coffee:

<details>
<summary>☕ WeChat Appreciation Code (Optional)</summary>
<p align="center">
  <img src="https://raw.githubusercontent.com/jhlbzl/dsh-context-aura/main/assets/sponsor.png" alt="WeChat Appreciation Code" width="220" />
</p>
</details>

## License

[MIT](./LICENSE)
