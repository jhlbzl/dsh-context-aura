# DSH Context Aura v0.4.0 — 视觉设计与非线性映射规范

本文档记录 Phase 4 的视觉打磨思路、非线性映射公式、六色精选色板、三档视觉强度预设以及四种程序化主题的结构与可读性设计。

---

## 1. 非线性视觉响应曲线（`responseGamma`）

为了避免线性透明度映射在低占用时“过早刺眼”或中高占用时“缺乏层次”，Phase 4 引入以 `startThreshold` 与 `responseGamma` ($\gamma \in [0.60, 2.40]$，默认 `1.25`) 为核心的多通道分化映射（见 `src/animation/mapping.ts`）：

$$
p = \operatorname{clamp}_{[0, 1]}\!\left(\frac{r - t}{1 - t}\right), \qquad s = p^{\gamma}
$$

其中 $r$ 为上下文占用率，$t = \text{startThreshold}/100$。不同视觉属性使用差异化指数，而不是绑定到同一个线性数值：

- **总体可见度**：$\text{visibility} = p^{0.80\gamma}$
- **向内渗透深度**：$\text{penetration} = p^{1.04\gamma}$（低占用贴边克制，高占用逐步深入）
- **纹理对比度**：$\text{contrast} = 0.22 s + 0.78 \operatorname{smoothstep}(0.06, 0.94, s)$
- **周长覆盖度**：$\text{coverage} = \operatorname{smoothstep}(0, 0.52, p)$
- **细节密度与粒子显现**：$\text{texture} = p^{0.78\gamma} \cdot d$，$\text{particleAmount} = p^{0.96\gamma}(0.18 + 0.82 d)(0.65 + 0.35 I)$
- **中央文字安全区硬约束**：垂直单侧最大渗透带宽不超过 `min(0.34 * height, 92px)`，水平单侧不超过 `min(0.22 * width, max(1.55 * bandY, 24px), 132px)`，确保即使在 `100%` 满载下中央输入区域与工具栏始终保持完整高对比度。

---

## 2. 六色精选色板（颜色与主题完全独立）

六组预设色值均经过浅色与深色 DSH 卡片背景实测校准（见 `src/config/defaults.ts`）：

| 预设名称 | ID | HEX | 视觉气质 |
| --- | --- | --- | --- |
| 玫瑰红 | `rose` | `#C94456` | 温润宣纸朱砂感，默认推荐色 |
| 深海蓝 | `ocean` | `#3574B8` | 冷冽矿物与玻璃折射感 |
| 雾紫 | `mist` | `#7C5CC8` | 柔和星云与微粒光晕感 |
| 翡翠青 | `jade` | `#1D9699` | 通透液态与潮汐层次感 |
| 琥珀金 | `amber` | `#C4842D` | 暖色警示提示，深浅模式均不刺眼 |
| 石墨灰 | `graphite` | `#5A6472` | 极致克制，适合长时间专注阅读 |

任意颜色均可自由搭配任意主题（如红色晶化、青色墨染、石墨潮汐等），同时支持系统拾色器与手动 HEX 输入。

---

## 3. 三档视觉强度预设（按主题独立校准）

为降低参数调节门槛，Phase 4 提供三档针对四种主题分别微调的预设（`src/visual/presets.ts`），用户手动拖动任意滑块后自动标记为「自定义」：

| 预设 | 适用场景 | 墨染默认参数（强/渗/密/阈/γ/环境动） |
| --- | --- | --- |
| **极简 Minimal** | 长期科研、编码与高专注阅读 | `50% / 40% / 46% / 15% / γ=1.45 / 关` |
| **均衡 Balanced**（推荐） | 日常使用，清晰感知且不喧宾夺主 | `76% / 60% / 64% / 5% / γ=1.25 / 开` |
| **沉浸 Immersive** | 更强的上下文张力与丰富纹理层次 | `94% / 82% / 84% / 0% / γ=1.05 / 开` |

其余三种主题（晶化 / 引力场 / 潮汐）在 `INTENSITY_PRESETS` 中同样拥有各自的独立校准参数。实测对比截图见 [`artifacts/phase-4/preset-comparison.png`](../artifacts/phase-4/preset-comparison.png)。

---

## 4. 四种主题 Phase 4 精细化打磨要点

所有主题均在 `0% / 10% / 25% / 50% / 75% / 90% / 100%` 七档占用率、浅色与深色模式、以及标准与多行展开输入框下完成了实测视觉检查：

1. **墨染（Ink Diffusion）** — 见 [`ink-refined.png`](../artifacts/phase-4/ink-refined.png)
   - 算法：双边界调和距离场 `dOut / (dOut + dIn)` + 离屏缓存 Domain-Warped 2D fBm 场 + 宣纸纤维微颗粒 + 湿边毛细沉淀。
   - Phase 4 精调：强化 10%–25% 低占用阶段的边缘微痕自然度与浅/深色基底强度平衡，避免像规则圆形模糊带；压缩时墨晕沿外沿平滑收回。
2. **晶化（Crystallization）** — 见 [`crystal-refined.png`](../artifacts/phase-4/crystal-refined.png)
   - 算法：稳定随机种子预生成三级非对称矿物枝晶骨架、半透明晶面与边缘微裂纹，渲染期按生长进度逐段绘制。
   - Phase 4 精调：保持既有枝晶位置稳定不闪烁，高占用时次级分叉与微裂纹依次展开，压缩时从尖端逐段消融。
3. **引力场（Gravity Field）** — 见 [`gravity-refined.png`](../artifacts/phase-4/gravity-refined.png)
   - 算法：距离场约束的稳定微粒池 + 低频 Curl 流场轨道漂移 + 极细低透明等势场线。
   - Phase 4 精调：细化微粒半径分布（`0.52 ~ 1.9px` 细腻微尘感），优化浅色背景下的微粒核清晰度，杜绝粗糙圆点或高速乱飞。
4. **潮汐（Tidal Flow）** — 见 [`tide-refined.png`](../artifacts/phase-4/tide-refined.png)
   - 算法：五层多尺度连续噪声调制液态丝带 + `safeInwardPoint()` 防止圆角处内缩自交 + 柔光前沿弯月。
   - Phase 4 精调：加深相邻液态色带的透明度层次对比，使 25%–50% 呈现柔和重叠的半透明液面推进与退潮感。

---

## 5. 视觉验收截图索引（真实 Headless Chrome 2x DPR 捕获）

- 设置页总览：[`artifacts/phase-4/settings-overview.png`](../artifacts/phase-4/settings-overview.png)
- 2×2 真实渲染静态主题卡片：[`artifacts/phase-4/theme-cards.png`](../artifacts/phase-4/theme-cards.png)
- 三档预设对比（极简/均衡/沉浸）：[`artifacts/phase-4/preset-comparison.png`](../artifacts/phase-4/preset-comparison.png)
- 深色模式四主题同屏对比：[`artifacts/phase-4/dark-mode.png`](../artifacts/phase-4/dark-mode.png)
- 多行展开输入框（680×224）：[`artifacts/phase-4/expanded-composer.png`](../artifacts/phase-4/expanded-composer.png)
- 四主题七档生长梯度：[`ink-refined.png`](../artifacts/phase-4/ink-refined.png)、[`crystal-refined.png`](../artifacts/phase-4/crystal-refined.png)、[`gravity-refined.png`](../artifacts/phase-4/gravity-refined.png)、[`tide-refined.png`](../artifacts/phase-4/tide-refined.png)
- 压缩回退录屏（85% → 25%）：[`artifacts/phase-4/compaction-demo.webm`](../artifacts/phase-4/compaction-demo.webm)
