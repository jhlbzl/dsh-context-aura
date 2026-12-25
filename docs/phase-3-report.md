# DSH Context Aura — Phase 3 集成与部署报告（v0.3.0）

> **项目**：DSH Context Aura（上下文光晕 / `dsh-context-aura`）  
> **目标版本**：`v0.3.0`  
> **完成日期**：2026-12-24  
> **目标环境**：Windows Desktop 版 DeepSeek Harness（Desktop `44.11.5` / `@deepseek-ai/dsh@0.3.0-rc.5`）

---

## 1. 本阶段实际完成的功能

1. **四套视觉主题正式接入 DSH 插件**：
   - Phase 2 的 `UnifiedVisualRenderer`、双 SDF 调和深度场、确定性种子与四套主题（墨染 / 晶化 / 引力场 / 潮汐）已通过共享 `AuraEngine` 完整接入 DSH 原生 `conversation.input.overlay` 插槽。
   - 新增 `55ms` 防抖 `ResizeObserver`（初始挂载同步测量，窗口拖拽或连续换行防抖），降低墨染离屏场重建频次；卸载与隐藏页自动释放所有 rAF、定时器与监听。
2. **真实上下文数据与防误判状态机加固**：
   - 标准化 `ContextSnapshot`（`src/context/types.ts`、`src/context/adapter.ts`）。
   - `ContextStateEngine`（`src/context/state.ts`）补齐**同会话短暂缺失投影时的过时状态保留（`stale: true`）**、**数据源切换防误判（`source-change`）**、**会话 LRU 上限（48）**与**跨会话零串扰隔离**。
   - 核验本机 `dsh-connect-workbuddy` 兼容 DSH 标准 `contextWindow` 路由契约，并预留 `ProviderReferenceThreshold` 扩展接口。
3. **正式设置页双入口统一可写 + 即时生效 + 持久化**：
   - 在 `package.json` 声明 `@deepseek-ai/dsh-client-ui-settings` 依赖，在 `src/client.ts` 通过响应式 `sharedFormRef` 接入 `ctx.configForms.get('context-aura')`，彻底解决 Phase 1 中「插件详情页（`plugins.bundle.config`）无写权限、只能钻进组件行修改」的痛点。
   - 新增 5 套推荐视觉预设、160ms 防抖实时保存（改主题/颜色/强度/渗透/密度/速度无需重启 DSH 即刻生效）、`showDiagnostics` 开关（默认关闭）与 `seed` 字段持久化，并向后兼容迁移 `v0.0.1-alpha` 配置。
4. **可折叠诊断与隔离模拟面板**：
   - 默认收起，不打扰聊天界面；在设置页开启「显示诊断与调试面板」后，实时展示 `sessionId`、Overlay 挂载状态、供应商、模型、当前使用量、模型容量、真实目标占用率、动画显示占用率、数据来源、是否估算、是否过时、当前主题、最近更新时间、最近压缩事件、原始 `contextPressure` 字段与累计计费对照，以及隔离的模拟测试控件。
5. **保留并回归验证 Context Aura Lab**：
   - `npm run lab` 与 `npm run lab:build` 与 DSH 插件共用同一套渲染内核与默认配置，全部保持可用。

---

## 2. 测试证据清单（严格区分自动化/模拟测试与真实 GUI 验证）

### 2.1 已完成并全部通过的自动化与契约测试

| 测试类别 | 验证方式 | 实际结果 |
| --- | --- | --- |
| TypeScript 严格类型检查 | `npm run typecheck` (`tsc --noEmit`) | 通过（0 errors） |
| 单元测试（6 套件共 24 项） | `npm test` (`node --test tests/*.test.ts`) | **24/24 全通过**（覆盖 0–100%、未知/非法 Token、累计 Token 隔离、会话切换隔离、模型/容量/WorkBuddy 供应商切换、短暂投影缺失 `stale` 保留、数据源切换与压缩事件区分、旧版配置迁移、中途动画反转、4 主题×4 尺寸渲染与资源释放） |
| DSH Host 模块契约校验 | 动态导入 `lib/index.js` 验证 `Config` 与 `apply` | 通过，导出全部 13 个 `.volatile()` 字段 |
| DSH Client 懒加载与生命周期校验 | `node:vm` 模拟 `window.__ModuleLoader__.load` + Cordis `ctx` 执行 `lib/client.js` | 通过，注册 3 个插槽（`inject` 均为函数），卸载清理回调 4/4 执行无异常 |
| Phase 3 构建与 Lab 构建 | `npm run build` + `npm run lab:build` | 通过，`lib/index.js` + `lib/client.js` (210,755 bytes) 与 `dist/lab` 构建成功 |
| Context Aura Lab 服务回归 | 启动 `scripts/lab-server.mjs` 并实测 HTTP 请求 | `/`、`lab.js`、`lab.css` 均返回 `200` |
| 本地 DSH Desktop 链接检查 | 校验 `%USERPROFILE%\.dsh\profiles\desktop\package.json` | 已以 `link:<repo-dir>/dsh-context-aura` 链接并列入 `dsh.profile.bundles`，未改动其他任何插件 |

### 2.2 真实 DSH Desktop GUI 运行截图与人工验收说明

- **环境限制说明**：当前 Antigravity 沙盒/终端环境不直接操控用户正在运行的 Windows Electron DSH 桌面端窗口，也不自动调用用户的 DeepSeek/WorkBuddy 模型额度，因此本阶段**未生成伪造的 `artifacts/phase-3/*.png` 截图**；所有 4 套主题的真实 Chromium 2x DPR 视觉渲染截图仍完整保留于 `artifacts/phase-2/` 供对照。
- **需用户亲自完成的 5 分钟实机验收清单**：
  1. **重启 DSH Desktop**：完全退出再重新打开 DeepSeek Harness，确认插件列表显示 **上下文光晕 `v0.3.0`** 且无红字报错。
  2. **验证设置页即改即生效与持久化**：直接打开 **插件 → 上下文光晕**（无需钻进子行），切换「朱砂墨染 / 霜蓝晶化 / 星尘引力场 / 青岚潮汐」预设或自定义颜色与滑块，切回聊天页确认原生输入框即时更新；再重启 DSH 一次，确认已保存的设置完整恢复。
  3. **验证真实对话、会话与模型切换**：
     - 切换一个已有对话的历史会话和一个新建空会话，确认历史会话按真实占用显示光晕、空会话保持静默且无跨会话串联。
     - 切换模型（包括切换至 WorkBuddy 模型）并在设置页临时开启 **「显示诊断与调试面板」**，核对 `当前供应商`、`当前模型`、`模型上下文容量` 与 `真实目标占用率` 是否重新计算且未误触发压缩。
  4. **验证输入框交互安全**：在 75%–100%（可通过诊断台模拟模式无消耗测试）下，验证中文输入法打字、多行换行增高、滚动、拖拽附件、`/` 命令、`@` 文件选择、模型/权限切换与发送按钮全部顺畅无遮挡。
  5. **验证真实压缩与停用清理**：在日常长会话触发压缩（或先用诊断台「模拟压缩 85% → 25%」）观察四主题平滑回退；关闭「启用上下文光晕」或禁用插件后确认原生输入框瞬间恢复且无残留。

---

## 3. 当前已知问题与技术限制

1. **实时性取决于 DSH `contextPressure` 上报时机**：DSH 在每次模型请求返回后更新 `pressureTokens`，并在事件流变化时通过启发式表面增量更新 `projectedTokens`；在单次回复流式输出过程中，提示词占用不会伪造逐字增长，而是在下一轮请求与表面变更时如实更新。
2. **首次进入新会话无占用读数**：DSH 在该会话首次产生模型请求前不提供 `pressureTokens`/`projectedTokens`，本插件显式标记为 `unknown` 并静默不绘制。
3. **自动压缩动态阈值未向客户端暴露**：客户端通过监听官方 `compaction/start` 与 `compaction/end` 感知压缩，不猜测阈值或主动触发压缩。
4. **与其他输入框美化插件共存**：本插件仅在自身挂载的 `[data-composer-card]` 上设置 `isolation: isolate` 与 `z-index: -1` Canvas，不修改全局 CSS；若同时启用其他同样重写 `[data-composer-card]` 背景为不透明的第三方插件，可能会遮挡本插件光晕（本机当前已安装的 6 个插件无此冲突）。

---

## 4. 第四阶段准备度评估

**结论：在完成上述 5 分钟真实 DSH Desktop GUI 实机验收后，即完全具备进入第四阶段（体验细节打磨、发布打包与可选进阶能力）的条件。**
