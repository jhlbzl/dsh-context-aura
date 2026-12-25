# DSH Context Aura — 统一视觉渲染引擎架构（Phase 2）

## 1. 整体渲染流水线

Context Aura 的渲染引擎完全与 DSH 会话对象解耦，真实插件与独立的 Context Aura Lab 复用同一套代码：

```text
Context State / Lab Simulator
  → DisplayRatioAnimator (连续增长 / 压缩插值，维护 targetRatio 与 displayedRatio)
  → mapVisual() (多曲线非线性视觉映射)
  → Dual-SDF / RoundedPerimeter (统一圆角矩形距离场与边界几何)
  → UnifiedVisualRenderer (标准化 VisualState 调度器)
  → Theme Renderer (ink / crystal / gravity / tide)
  → Canvas 2D Output (带 DPR 上限、ResizeObserver 与离屏缓存)
```

---

## 2. 标准化渲染接口（`VisualState`）

定义位于 `src/visual/types.ts`，通过 `UnifiedVisualRenderer`（`src/visual/renderer.ts`）驱动：

- **输入字段**：`usageRatio`、`displayedRatio`、`width`、`height`、`borderRadius`、`theme`、`color`、`intensity`、`penetration`、`textureDensity`、`animationSpeed`、`startThreshold`、`ambientAnimation`、`compactionAnimation`、`adaptiveTheme`、`darkMode`、`seed`、`reducedMotion`、`time`。
- **宿主无关性**：不依赖任何 DSH Cordis 上下文、`Session` 对象或 React 组件，因此第三阶段 DSH 插件只需把真实会话上下文投影映射到 `AuraEngine` / `UnifiedVisualRenderer` 即可零改动复用。

---

## 3. 统一圆角矩形距离场与核心几何修复

定义位于 `src/effects/geometry.ts`：

1. **精确圆角矩形 SDF (`roundedRectSdf`)**：采用四象限独立圆角半径的 IQ 有符号距离函数，保证四条直边与四个圆角构成单一 $C^1$ 连续场。
2. **双 SDF 调和深度场 (`normalizedBandDepth`)**：
   - 在 Phase 2 第一轮真实浏览器截图验收中发现：对于宽扁输入框（如 `680×102`），如果直接用单 SDF 法线方向映射不等宽的 `bandX / bandY`，会在四角 45° 中轴线处发生法线突变，导致墨染左右两侧出现明显三角 V 型缺口。
   - 通过引入**外边界圆角矩形 SDF (`dOut`)** 与 **受保护中央安全区圆角矩形 SDF (`dIn`)** 的调和比值 `dn = dOut / (dOut + dIn)`，实现了：
     - 外边界（含四角）严格为 `0.0`；
     - 受保护的中央输入区域严格为 `≥ 1.0`；
     - 整个边缘带宽内部处处 $C^1$ 光滑、零中轴 V 型缺口、零角落高亮叠加。
3. **平滑安全带宽比例 (`mapVisual`)**：
   - 保持 `bandX <= bandY * 1.55` 且设定像素上限，避免超宽输入框产生畸形拉伸或潮汐角部自相交；同时用 `reachAlongNormal(nx, ny, dx, dy) = hypot(nx*dx, ny*dy)` 消除 45° 角落的 $\sqrt{2}$ 凸起。

---

## 4. 程序化噪声与确定性种子

定义位于 `src/effects/noise.ts`：

- 全部算法禁用 `Math.random()`，均由整数 `seed` 驱动：
  - `mulberry32` 确定性伪随机数生成器；
  - `valueNoise2D` 与 12 方向 `gradientNoise2D`（五次方 $C^2$ 平滑曲线）；
  - `fbm2D`（每倍频旋转 37° 消除轴对齐条纹）；
  - `warpedFbm2D`（Domain Warping 域扭曲分形噪声，用于墨染宣纸有机羽翼）；
  - `flowVector2D`（二维无散度类 Curl 流场，用于引力场缓流微粒）。
- 同一输入框内上下文增长或压缩时，所有纹理结构保持空间位置稳定，绝不逐帧随机重生。

---

## 5. 多曲线非线性视觉映射

定义位于 `src/animation/mapping.ts`：

不同视觉属性独立映射，避免“单一透明度滑块”的廉价感：
- `visibility = progress^0.92`（低占用克制、整体层次平滑）
- `penetration = progress^1.18`（渗透深度在中高占用逐步发力）
- `contrast = 0.25 * progress + 0.75 * smoothstep(0.08, 0.92, progress)`（湿边与细节对比度）
- `particleAmount = progress^1.15 * (0.15 + 0.85 * density) * (0.65 + 0.35 * intensity)`（引力场粒子数）
- 当 `intensity === 0` 或 `maxPenetration === 0` 或 `progress === 0` 时，`isVisibleFrame()` 返回 `false`，直接跳过绘制。

---

## 6. 连续动画控制器与资源治理

定义位于 `src/animation/interpolation.ts`、`src/animation/lifecycle.ts` 与 `src/renderer/AuraEngine.ts`：

- **独立双值**：`targetRatio` 与 `displayedRatio` 分离，任意中途变化（增长中继续增长、增长中突然压缩、压缩中收到新数据）都从**当前 `displayedRatio`** 平滑重定向，永不跳回 0 或闪烁。
- **差异化时长与缓动**：增长 400–1000ms，确认压缩 800–1600ms，并按主题微调缓动曲线（墨染/潮汐偏柔和退潮，晶化偏先缓后融）。
- **省电与清理**：
  - DPR 上限设为 `2`；
  - 关闭持续动画且过渡完成后自动停止 `requestAnimationFrame`（实测静止重绘数为 `0`）；
  - 页面隐藏 (`visibilitychange`) 立即停止 rAF 循环；
  - 支持系统 `prefers-reduced-motion` 及实验室手动开关；
  - `dispose()` 彻底断开 `ResizeObserver`、事件监听、离屏缓存与渲染器。

---

## 7. 第三阶段 DSH 集成预留入口

`AuraEngine`（`src/renderer/AuraEngine.ts`）与 `AuraCanvas`（`src/ui/AuraCanvas.tsx`）已经保持向后兼容。第三阶段只需：
1. 在 DSH 设置面板接入 Phase 2 的推荐预设、种子与调参体验；
2. 将 `ContextOverlay` 的实时 `contextPressure` 与 `compaction/start|end` 事件继续送入 `AuraEngine.setVisual()`，无需改写任何渲染主题代码。
