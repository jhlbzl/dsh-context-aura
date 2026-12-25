# DSH Context Aura — Phase 2 开发与视觉迭代日志

## 2026-12-24 — 审查基线与 Git 阶段存档
- 审查 Phase 1 成果，确认 `dsh-context-aura@0.0.1-alpha` 构建、测试与本地 `desktop` profile 安装均完整有效。
- 初始化 Git 仓库并创建 Phase 1 基线提交 `e58fbab`。
- 代码审查发现两处隐患：
  1. `src/animation/interpolation.ts` 与 `src/animation/mapping.ts` 中 `ambientSpeedFactor` 公式反转（`animationSpeed = 100` 反而比 `0` 更慢）。
  2. `src/effects/geometry.ts` 仅做边界采样与 `|nx|*dx + |ny|*dy` 估算，缺少精确 SDF 距离场与 2D fBm / Domain Warping 噪声。

## 2026-12-24 — 统一视觉引擎与独立视觉实验室首版搭建
- 实现精确圆角矩形 SDF（`roundedRectSdf`、`sampleRoundedRectSdf`）与确定性 2D 噪声/fBm/Domain-Warping/Curl 流场。
- 修复 `ambientSpeedFactor` 反转缺陷，升级 `DisplayRatioAnimator` 支持按主题差异化缓动与中途平滑重定向。
- 建立 `src/visual/` 标准化接口（`VisualState`、`UnifiedVisualRenderer`、`VISUAL_PRESETS`、严格 JSON 导入导出）。
- 构建零多余依赖的独立实验室 `src/lab/`（`npm run lab`），支持主实验室、四主题并行对比、五档生长梯度对比及真实浏览器自动化基准桥接。

## 2026-12-24 — 视觉迭代 Round 1（无头 Chrome 实拍审查）
- 首次采集 7 张 2x DPR 真实截图与 `compaction-demo.webm` 并逐张审查，发现严重几何缺陷：
  1. **宽扁输入框 45° 中轴线 V 型缺口**：因 `bandX (158px)` 约为 `bandY (30px)` 的 5.3 倍，单 SDF 法线在四角 45° 中轴线发生跳变，导致墨染左右边缘被切出三角形缺口。
  2. **潮汐左右角部自相交**：同样由于 `bandX` 远大于 `height/2`，潮汐内缘曲线在左右角交叉成环。
  3. **晶化横纵失衡**：左右分支过长、上下分支过短。
  4. **引力场浅色对比偏弱**；基准测试中 `ambientAnimation: false` 尚未等待最后一帧结算即计数，导致 `idleDraws` 误记为 1。

## 2026-12-24 — 视觉迭代 Round 2（双 SDF 调和深度场与全主题重构）
- 引入**双 SDF 调和深度场** `normalizedBandDepth = dOut / (dOut + dIn)`，使外边界恒为 `0`、受保护中央安全区恒为 `1`，彻底消除 45° 中轴线跳变。
- 收紧 `mapVisual` 的 `bandX / bandY` 比例约束（`bandX <= 1.55 * bandY`），并为潮汐加入中心线安全钳制 `safeInwardPoint`。
- 增强引力场核心光子对比度与边缘微场光晕；修正基准测试静止帧等待逻辑。
- 重新实拍审查：墨染 V 型缺口与潮汐角部自相交 100% 消失，四主题静止重绘均实测为 `0`。

## 2026-12-24 — 视觉迭代 Round 3（晶化自然聚簇与宽角打磨）
- 审查 Round 2 `crystal-progression.png`，发现晶化顶部与底部的枝晶核分布略偏均匀、主干偏垂直。
- 优化 `src/effects/crystal.ts`：引入周期微聚簇分布、更大尺幅差异、宽斜角主晶脉（`±1.12 rad`）及成对斜交晶刃。
- 重新实拍确认四主题在浅色、深色、五档梯度与多行展开输入框下均达到预期视觉区分度与文字可读性，并完成全套自动化测试与文档收口。

---

## 2026-12-24 — Phase 3 正式集成与 v0.3.0 部署收口
- 核验 DSH `dsh-client-ui-settings/src/client/config-form.ts` 确认 `ctx.configForms.get('context-aura')` 可在 `plugins.bundle.config` 提供可写共享表单，解决 Phase 1 中包详情页无法直接保存配置的限制；采用响应式 `sharedFormRef` 接入，确保输入框 Overlay 启动零阻塞。
- 核验本机 `dsh-connect-workbuddy` 通过标准模型目录注册 `contextWindow`，确认第三方供应商可由 DSH 统一 `contextPressure` 与 `request/context` 驱动，并预留 `ProviderReferenceThreshold` 扩展接口。
- 升级 `ContextStateEngine`：增加同会话短暂投影缺失时的 `stale: true` 保留机制、数据源切换 `source-change` 防误判与 48 会话 LRU 上限。
- 升级 `SettingsPanel`（v0.3.0）：内置 5 套 Phase 2 推荐预设、160ms 防抖实时保存（无需重启 DSH 即改即生效）、默认关闭的可折叠 `showDiagnostics` 开关与全量诊断字段（含实时 `displayedRatio`、`stale`、Overlay 挂载状态与压缩记录）。
- 为 `AuraEngine` 的 `ResizeObserver` 增加 55ms 防抖，并补齐 6 套件共 24 项自动化测试与 Host/Client 模块契约校验，全部通过后构建 `v0.3.0` 产物并验证 `npm run lab` 回归正常。

---

## 2026-12-24 — Phase 4 产品级优化、视觉打磨与 v0.4.0 交付
- 完成 Phase 3 真实上下文数据链路复核，新增可选「自定义供应商/模型视觉参考阈值」（`customThresholdsEnabled` 默认关闭，`provider/model=tokens` 精确匹配优先于 `provider=tokens` 通配），严格保护真实 `contextWindow` 与统计读数不被污染；明确记录 DSH `0.3.0-rc.5` 尚未向客户端暴露自动压缩阈值，不伪造该指标。
- 升级 `src/animation/mapping.ts` 引入可调非线性视觉响应曲线 `responseGamma`（默认 `1.25`），使可见度、渗透深度、纹理对比度、周长覆盖与粒子量具备差异化响应曲线；精调墨染、晶化、引力场与潮汐在 0/10/25/50/75/90/100% 及深浅色下的视觉表现。
- 新增 6 色精选色板（玫瑰红/深海蓝/雾紫/翡翠青/琥珀金/石墨灰）与按主题独立校准的 3 档视觉强度预设（极简 Minimal / 均衡 Balanced / 沉浸 Immersive + 手动微调自动标记“自定义”）。
- 重构正式 DSH 设置面板（`src/ui/SettingsPanel.tsx` + 新增 `src/ui/ThemeThumbnail.tsx`）：紧凑头部 + 总开关、顶部实时交互预览（含浅/深色切换与压缩模拟）、2×2 真实渲染静态缩略图卡片（零持续 rAF）、折叠式高级设置、可选上下文百分比角标（含已确认压缩瞬时提示）以及脱敏 Schema v2 配置 JSON 导入导出。
- 同步升级 Context Aura Lab（七档生长梯度、三档预设对比、设置页预览及扩展性能基准），修复 `ComposerPreview.applyConfig` 强制 `forceActive=true` 导致禁用基线仍绘制的缺陷。
- 运行无头 Chrome 2x DPR 实拍并逐张审查全部 9 张高清截图与 30fps `compaction-demo.webm`，实测禁用基线 `0.000ms`、四主题 85% 帧耗时 `0.53~2.06ms`、关闭环境动画静止重绘 `0`、50 次主题切换 `128.3ms`、堆内存 `7.57 MB`。
- 新增 `tests/phase4-product.test.ts`，全部 7 套件 29 项单元测试与 `v0.4.0` 构建全部通过，补齐 Phase 4 全套技术与配置文档。

---

## 2026-12-25 — 真机验证修复与开源发布准备
- 真机验证发现并修复两处关键宿主集成问题：
  1. **Cordis 严格 Proxy 注入守卫**：移除根 `ctx` 上对未声明 `ctx.configForms` 的直接读取，仅在 `ctx.inject(['configForms'], ...)` 回调内访问，新增严格 Proxy 回归测试（`18370ee`）。
  2. **DSH `SlotOutlet` `display: contents` 画布对齐**：DSH 插槽在 `[data-composer-overlay]` 与 `<canvas>` 之间包裹双层 `display: contents` 节点（其 `getBoundingClientRect()` 返回全零导致画布被双倍偏移）；在 `AuraEngine.ts` 新增 `resolveContainingBlock()` 直接对齐 `offsetParent`，新增回归测试并真机验收通过（`c8ecd77`）。
- 开源发布准备：全仓清理个人本机用户名与绝对盘符路径，补齐 `package.json` 开源/npm/DSH 市场字段与 `prepublishOnly`，重写面向外部用户的中英文 `README.md` / `README_EN.md`，新增 `CHANGELOG.md` 与 `docs/PUBLISHING.md`。
