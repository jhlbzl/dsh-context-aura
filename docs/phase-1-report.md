# DSH Context Aura — Phase 1 阶段报告

> **项目**：Context Aura（上下文光晕 / `dsh-context-aura`）  
> **版本**：`0.0.1-alpha`  
> **日期**：2026-12-24  
> **目标**：完成 Windows Desktop 版 DeepSeek Harness 插件开发、真实上下文数据绑定、原生输入框渲染与本地安装技术链路验证。

---

## 1. 既有成果审查与修正摘要

接手时发现前序 Agent 已在 `dsh-context-aura/` 下创建了插件骨架、esbuild 构建脚本、上下文适配与状态机、Canvas 2D 渲染引擎及部分超出 Phase 1 范围的正式视觉主题与设置页代码。经逐项审查与官方源码核对后采取了以下策略：

- **审查确认并复用**：
  - `package.json`（`dsh.bundle.patch` + `dsh.client`）、`cordis.patch.yml`、`scripts/build.mjs`（ESM Host + `window.__ModuleLoader__.load` Client）与 DSH `0.3.0-rc.5` 规范完全一致。
  - `src/context/adapter.ts`、`src/context/signals.ts`、`src/context/state.ts` 准确对接了官方 `contextPressure` 投影与 `request/context`、`compaction/start|end` 元数据事件。
  - `src/renderer/AuraEngine.ts` 与 `src/effects/` 复用性高，保留并作为 Phase 2 视觉实验室的渲染基础。
- **发现并修正的问题**：
  1. **补齐缺失的 Phase 1 最小调试面板（任务 E）**：新增 `src/debug/debugStore.ts` 和 `src/ui/DebugPanel.tsx`，实时展示活动会话的 `sessionId`、当前上下文使用量、模型上下文容量、占用率、数据来源、是否为估算值、提供方/模型、压缩状态以及累计计费/缓存 Token 对照，并提供真实模式与模拟模式隔离切换（支持 `0% / 25% / 50% / 75% / 100%` 及 `85% → 25%` 模拟下降，直接驱动原生输入框验证且零污染真实会话数据）。
  2. **修复 `plugins.bundle.config` 表单禁用问题**：核验 DSH 源码确认 `plugins.bundle.config` 不传入 `form`（仅 `plugins.row.config` 传入 `form`），调整设置页使两个入口的调试台均完整可用，并明确引导持久化配置位置。
  3. **修复 Node 24 原生测试运行兼容性**：将 `src/context/state.ts` 中 `BoundedDisplayRegistry` 构造函数的 TypeScript parameter property 改为标准类属性初始化，使 `node --test tests/*.test.ts` 零转译直接通过。
  4. **对齐 Phase 1 版本号与默认渐变梯度**：将版本调整为 `0.0.1-alpha`，并将默认 `startThreshold` 从 `10` 调为 `0`（`intensity: 75`、`maxPenetration: 55`，默认红色 `#D75155`），保证 `0%` 严格无效果，而 `25% / 50% / 75% / 100%` 呈现清晰递增的红色四向渗透梯度且中央文本清晰。
  5. **补齐缺失的自动化测试、安装链路实测与全套文档**：新增 `tests/*.test.ts`、`README.md`、`docs/technical-research.md` 与本报告，并完成本地 `desktop` profile 官方 CLI 安装实测。
  6. **修复前序代码 slot `inject` 协议错误**：核验 DSH `@deepseek-ai/dsh-client-ui-renderer/src/client/scoped-slots.tsx:206` 发现 `entry.inject` 必须为函数 `(...args) => ({ ... })`，前序代码误写为普通对象导致渲染时抛出 `TypeError: inject is not a function` 并被 ErrorBoundary 静默吞掉；已将三个注册插槽全部修正为函数形式，并补充回归测试。

---

## 2. 功能状态清单

### 2.1 已实现功能

- 独立插件工程 `dsh-context-aura@0.0.1-alpha`，包含 Host 配置入口（`src/index.ts`）与 Client 渲染/订阅入口（`src/client.ts`）。
- 官方 `conversation.input.overlay` 非侵入式输入框覆盖层（Canvas 2D，适配四方向、圆角与动态宽高，`pointer-events: none`，不拦截任何输入事件）。
- 真实上下文数据绑定（`contextPressure` 投影 + `sessions.retain` 增量元数据事件），明确区分 `projectedTokens`（估算）、`pressureTokens`（Provider 实报）、`tokenUsage`（累计计费）与 `unknown` 未知状态。
- 独立 `ContextStateEngine`：按 `sessionId` 隔离状态，切换会话与切换模型不会串联或误触发压缩动画；确认压缩事件触发平滑回退。
- Phase 1 最小调试面板（`DebugPanel`）：展示完整真实上下文诊断字段，并支持与真实数据完全隔离的模拟模式（`0% / 25% / 50% / 75% / 100%` 与 `85% → 25%` 下降）。

### 2.2 已实际验证功能（自动化 + CLI 实测）

| 验证项 | 验证方式 | 结果 |
| --- | --- | --- |
| DSH 真实接口与源码契约 | 只读核验 `app.asar` 内 `@deepseek-ai/dsh`、`dsh-client-ui-conversation`、`dsh-client-ui-plugin-manager`、`dsh-token-meter`、`dsh-session`、`dsh-compaction-basic` | 通过（全部接口实证存在且与本插件匹配） |
| TypeScript 严格类型检查 | `npm run typecheck` (`tsc --noEmit`) | 通过（exit code 0） |
| 自动化单元测试（12 项） | `npm test` (`node --test tests/*.test.ts`) | 12/12 全部通过（覆盖数据归一化、未知状态、累计 Token 隔离、会话切换无串联、模型切换、官方压缩回退、模拟模式隔离、0–100% 视觉梯度与中心安全区） |
| 产物构建与语法检查 | `npm run build` (`esbuild` + `node:vm` Script 校验) | 通过，生成 `lib/index.js` + `lib/client.js` (166,069 bytes) |
| Host ESM 加载校验 | `node -e "import('./lib/index.js')..."` | 通过，正常导出 `Config`、`apply` |
| DSH Desktop 本地安装链路 | `dsh.cmd plugin --profile desktop add "link:<repo-dir>\dsh-context-aura"` | 通过（4.2s 完成，自动写入 `desktop/package.json` 的 `dependencies` 与 `dsh.profile.bundles`，未破坏原有已安装插件） |

### 2.3 尚需用户在 DSH Desktop GUI 中亲自验证的功能

受限于当前自动化环境不直接操作桌面端 Electron GUI，且遵循不主动消耗大量 DeepSeek API Token 的原则，以下项需用户重启/打开 DSH Desktop 后亲自确认：

1. 重启 DSH Desktop 后，插件列表正常显示「上下文光晕」且无运行报错。
2. 在调试面板开启模拟模式，依次点击 `0% / 25% / 50% / 75% / 100%` 与 `85% → 25%`，确认聊天输入框四周红色渗透清晰显示、圆角与高度变化自动贴合、且 `100%` 时输入框内文字与按钮清晰可读。
3. 在原生输入框进行中文输入法录入、换行、拖拽/添加附件、选择模型、点击发送，确认完全不被装饰层拦截。
4. 在日常正常对话中观察真实上下文增长、会话切换（新建空会话 vs 历史会话）、模型切换及上下文压缩后，光晕与调试面板读数是否同步变化。
5. 关闭插件开关或禁用/卸载插件后，确认装饰层立即消失且无残留样式。

---

## 3. 技术限制与已知问题

1. **自动压缩阈值无公开客户端 Projection**：`@deepseek-ai/dsh-compaction-basic` 的默认阈值为 `80%`（并结合 `headroomTokens` 与预留输出计算），但该阈值目前仅在 Host 端计算，未暴露标准客户端会话投影；目前通过监听官方 `compaction/start` / `compaction/end` 事件感知压缩。
2. **新会话首次请求前无压力读数**：DSH `contextPressure` 仅在至少一次 Provider 上报用量后才包含 `pressureTokens` / `projectedTokens`。本插件在此期间显式显示为 `unknown`（未知），不做伪造，渲染层保持静默。
3. **模型切换瞬间的短暂异步窗口**：DSH 官方文档明确说明 `contextPressure` 的 `contextWindow` 与 `pressureTokens` 并非原子快照，切换模型后可能短暂将新窗口与旧请求的压力配对，直到下一次请求上报；`ContextStateEngine` 已将此场景标记为 `model-change`，避免误判为压缩。
4. **插件设置页两个入口的权限差异**：DSH `PluginManagerPage` 在包详情页（`plugins.bundle.config`）不传入 `form`，仅在组件行配置页（`plugins.row.config`）传入 `form`。目前调试面板在两处均可直接使用，持久化配置保存需进入 `context-aura` 行配置页。
5. **保留的早期临时文件**：前序 Agent 在 `dsh-context-aura/tools/` 留下的调研脚本和 `session-types.txt` 未被 `package.json` 的 `files` 收录，不影响打包与安装；如需彻底清理，可在确认不需要后手动删除。

---

## 4. 第二阶段建议（Context Aura Lab 与正式视觉打磨）

**结论：已完全具备进入第二阶段的条件**（待用户完成上述 5 分钟 GUI 冒烟确认后即可启动）。

第二阶段建议重点：
1. **建立独立的 Context Aura Lab 视觉实验室**：直接复用本阶段已抽离的 `src/renderer/AuraEngine.ts`、`src/animation/`、`src/effects/` 与 `src/ui/AuraCanvas.tsx`，支持多尺寸输入框、深浅色主题并行对比、实时参数滑块与压缩/增长曲线回放。
2. **精细化打磨四大视觉主题**：对前序已搭建雏形的墨染（Ink）、晶化（Crystal）、引力场（Gravity）、潮汐（Tidal）逐一做美学迭代、边缘质感提升与高/低帧率功耗压测。
3. **补充浏览器/Playwright 视觉截图回归**：针对 `0% / 25% / 50% / 75% / 100%` 和深浅色模式建立自动化截图基线，确保每次主题调优不破坏文字可读性。
