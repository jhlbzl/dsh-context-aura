# DSH Context Aura v0.4.0 — Phase 4 Real Browser Performance Report

- **Measured At**: 2026-12-24T10:17:04.658Z
- **Environment**: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36
- **Device Pixel Ratio**: 2x
- **JS Heap Used (Post-Benchmark)**: 7.57 MB

> **Scope Notice**: All numbers below are real measurements captured via Chromium CDP `performance.now()` running the exact production `AuraEngine` / `UnifiedVisualRenderer` bundle inside `dist/lab`. Electron/DSH desktop host CPU/GPU usage is not directly measurable from headless Chromium and must be observed via DSH DevTools if needed.

## 1. Baseline vs Four Themes (Standard 680×122 & Expanded 680×224 @ 2x DPR)

| Scenario / Theme | Standard 25% Avg (ms) | Standard 85% Avg (ms) | Standard 85% P95 (ms) | Expanded 85% Avg (ms) | Primitives (Std 85%) | Cache Rebuilds | Idle Draws (Ambient OFF, 260ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Baseline (Plugin Disabled)** | — | 0 | 0 | — | 33944 | 0 | 0 |
| **墨染 (Ink Diffusion)** | 0.265 | 2.057 | 3.1 | 0.255 | 33948 | 0 | 0 |
| **晶化 (Crystallization)** | 0.535 | 1.247 | 2.7 | 2.86 | 103 | 0 | 0 |
| **引力场 (Gravity Field)** | 0.44 | 0.69 | 1.2 | 1.225 | 31 | 0 | 0 |
| **潮汐 (Tidal Flow)** | 0.52 | 0.533 | 0.6 | 0.555 | 10 | 0 | 0 |

## 2. Lifecycle & Stress Benchmarks

- **50× Rapid Theme Switches** (re-rendering all 4 themes sequentially): **128.3 ms** total (~2.57 ms/switch)
- **10× Settings Showcase Mount / Unmount** (including 4 static real-canvas theme thumbnails each time): **194 ms** total (~19.40 ms/toggle)
- **Idle Zero-Redraw Gate**: Every theme recorded `0` redundant canvas draws over 260ms once settled with `ambientAnimation: false`.
