# DSH Context Aura v0.4.0 — 性能架构与实测报告

本文档记录 `dsh-context-aura@0.4.0` 的渲染调度策略、资源生命周期保障，以及 Phase 4 在真实 Chromium 2x DPR 环境下的完整性能测量数据。

---

## 1. 核心性能与资源生命周期策略

1. **按需单循环动画调度（Zero Idle Redraw）**
   - `AuraEngine` 内部仅维护最多一个 `requestAnimationFrame` 句柄，严禁多循环并存。
   - 当 `ambientAnimation` 关闭、或启用了系统/插件 `reducedMotion`、或 `enabled === false`、或文档不可见（`document.hidden`）时，过渡动画完成后立即停止 rAF 循环，静止期间保持 **0 次重绘**。
2. **渲染资源缓存与复用**
   - **墨染**：静态 Domain-Warped fBm 场与离屏 Canvas 缓存仅在几何尺寸或种子变化时重建；占用率连续变化期间缓存重建次数为 `0`。
   - **晶化**：完整枝晶骨架按稳定种子缓存，帧内只按生长进度截取线段绘制。
   - **引力场**：固定对象池复用粒子实例，避免每帧大规模垃圾回收。
   - **潮汐**：限制为 5 层参数化闭环路径，单帧仅 ~10 个绘制图元。
3. **2×2 主题卡片零持续动画**
   - 设置面板中的 `ThemeThumbnail` 组件调用 `UnifiedVisualRenderer` 仅执行**单帧静态渲染**即释放临时渲染器，彻底避免四个缩略图同时运行四个 rAF 循环。
4. **DPR 上限与监听器清理**
   - Canvas 设备像素比限制在 `min(2, devicePixelRatio)`，在 4K 高分屏下平衡锐利度与显存占用。
   - `ResizeObserver`、`visibilitychange`、`prefers-reduced-motion`、DSH 会话事件订阅与样式注入均在组件卸载/插件停用时完整释放。

---

## 2. Phase 4 实测基准数据（Headless Chrome 159 @ 2x DPR）

> **测量说明与边界**：以下数据由 [`scripts/capture-phase4.mjs`](../scripts/capture-phase4.mjs) 在真实 Chromium 浏览器中直接运行生产级 `AuraEngine` / `UnifiedVisualRenderer` 测得（原始 JSON 见 [`artifacts/phase-4/benchmark.json`](../artifacts/phase-4/benchmark.json)）。由于自动化环境未直接挂接 Electron 宿主 DSH Desktop 的原生任务管理器，DSH 整机 CPU/GPU 占用需用户在真实 DSH 中结合开发者工具补充观察；本文不虚构任何未实测数据。

- **测试环境**：Windows x64 / HeadlessChrome 159 / `devicePixelRatio = 2`
- **基准后 JS Heap 占用**：`7.57 MB`

| 场景 / 主题 | 标准框 25% 平均耗时 | 标准框 85% 动画平均耗时 | 标准框 85% P95 耗时 | 展开框 (680×224) 85% 平均耗时 | 85% 阶段缓存重建次数 | 关闭环境动画静止重绘 (260ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **基线（插件关闭 `enabled=false`）** | — | `0.000 ms` | `0.000 ms` | — | `0` | `0` |
| **墨染（Ink Diffusion）** | `0.265 ms` | `2.057 ms` | `3.100 ms` | `0.255 ms` | `0` | `0` |
| **晶化（Crystallization）** | `0.535 ms` | `1.247 ms` | `2.700 ms` | `2.860 ms` | `0` | `0` |
| **引力场（Gravity Field）** | `0.440 ms` | `0.690 ms` | `1.200 ms` | `1.225 ms` | `0` | `0` |
| **潮汐（Tidal Flow）** | `0.520 ms` | `0.533 ms` | `0.600 ms` | `0.555 ms` | `0` | `0` |

### 生命周期与切换压力实测

- **连续 50 次快速主题切换**：总耗时 `128.3 ms`（约 `2.57 ms / 次`），无内存异常攀升。
- **连续 10 次设置页挂载 / 卸载**（含每次重建 4 张真实渲染静态 Canvas 缩略图）：总耗时 `194.0 ms`（约 `19.4 ms / 次`）。
- **帧预算余量**：在 60fps（`16.67 ms/帧`）标准下，全部四种主题最重展开场景 P95 均低于 `3.5 ms`（占帧预算 `< 21%`），日常稳态更是低至 `0.25 ~ 1.25 ms`。

---

## 3. 低性能 / 极简使用建议

对于老旧核显设备或超长编码专注场景，用户无需额外插件即可通过内置选项达到近零开销：
1. 选择 **「极简 Minimal」** 预设（自动关闭 `ambientAnimation`，仅在上下文数值实际变化时短暂播放过渡动画，其余时间 0 重绘）；或
2. 在高级设置中开启 **「减少动态效果」**（`reducedMotion`），所有状态切换立即单帧落定，彻底关闭连续动画。
