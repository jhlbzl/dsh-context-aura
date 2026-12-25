# DSH Context Aura — DSH 正式集成架构与部署说明（v0.3.0）

## 1. 统一架构：DSH 插件与视觉实验室零分叉复用

```text
[DSH 真实会话]                                  [Context Aura Lab]
useProjection('contextPressure')                本地上下文模拟器
useProjection('tokenUsage') (仅诊断对照)         (0–100% / 压缩 / 循环)
ctx.sessions.retain(sessionId) 元数据事件
         │                                               │
         ▼                                               ▼
normalizeContextPressure() + buildContextSnapshot()      │
         │                                               │
         ▼                                               │
ContextStateEngine (按 sessionId 隔离 / 过时保留 / 压缩判定)
         │                                               │
         └───────────────► VisualTarget ◄────────────────┘
                                │
                                ▼
                   AuraEngine (src/renderer/AuraEngine.ts)
                   ├─ DisplayRatioAnimator (连续增长 / 压缩插值)
                   ├─ UnifiedVisualRenderer (标准化 VisualState)
                   ├─ Dual-SDF / RoundedPerimeter + 2D fBm/Curl
                   └─ 4 Themes (ink / crystal / gravity / tide)
                                │
                 ┌──────────────┴──────────────┐
                 ▼                             ▼
       DSH Composer Overlay           Lab ComposerPreview
   (conversation.input.overlay)       (http://127.0.0.1:4173)
```

真实 DSH 插件与 Context Aura Lab 共享**完全同一份** `AuraEngine`、`UnifiedVisualRenderer`、四大主题算法与 5 套推荐预设，不存在双份渲染代码。

---

## 2. 真实上下文数据源与数据真实性边界

### 2.1 官方数据源（核验自本机 DSH `0.3.0-rc.5`）

| 维度 | DSH 官方来源 | 性质与口径 |
| --- | --- | --- |
| 当前上下文使用量（优先） | `useProjection('contextPressure').projectedTokens` | **DSH 估算值**（`source: 'dsh-projected'`, `estimated: true`）：基于最近一次 Provider 实报的 `pressureTokens`，叠加表面增量与压缩扣减，压缩后可立即回退。 |
| 当前上下文使用量（回退） | `useProjection('contextPressure').pressureTokens` | **Provider 实报值**（`source: 'provider-reported'`, `estimated: false`）：最近一次请求的 `inputTokens + cacheReadTokens + cacheWriteTokens`（不含 `outputTokens`）。 |
| 模型上下文容量 | `useProjection('contextPressure').contextWindow` | 来自最新 `request/context` 事件记录的路由窗口容量；不写死任何默认窗口。 |
| 供应商与模型标识 | `ctx.sessions.retain(sessionId)` 增量事件 `request/context`、`request/header` | 仅读取 `provider`、`model`、`contextWindow` 元数据，不读取对话正文、附件或凭据。 |
| 压缩生命周期事件 | `compaction/start`、`compaction/end` | 仅当 `compaction/end` 无 `error` 时标记为已确认压缩（`confirmedCompaction: true`）。 |
| 累计计费与缓存（仅对照） | `useProjection('tokenUsage')` | 跨会话累计账单；仅在诊断面板单列展示，**绝不作为上下文占用率分子**。 |

### 2.2 过时状态（Stale）与未知状态（Unknown）处理

- **无历史可信数据时**（如新建空会话、尚无模型请求、或 `contextWindow` 缺失）：返回 `status: 'unknown' | 'unavailable'`、`usageRatio: null`，渲染层保持静默，绝不伪造 `0%` 或自动切到模拟数据。
- **已有可信读数后遭遇短暂投影缺失**（例如网络重连或刷新瞬间的 `missing-projection`）：在同一会话、同一模型下保留该会话上次可信读数并显式标记 `stale: true`，避免画面闪烁归零；切换到其他会话时绝不跨会话复用。

### 2.3 压缩识别与防误判机制

`ContextStateEngine` 严格区分以下下降原因，仅对**同会话、同模型、同数据源**触发压缩回退：

- `compaction`（已确认压缩）：存在近期官方 `compaction/start` + 无错 `compaction/end`。
- `suspected-compaction`（大幅下降）：无官方事件但同会话/同模型/同数据源下占用率下降 ≥ 15% 且 ≥ 2,048 tokens（或窗口 5%），明确标注 `confirmedCompaction: false`。
- **不会误判为压缩的场景**：会话切换（`session-change`）、模型/容量/供应商切换（`model-change`）、数据源切换（`source-change`）、插件重载（`initial`）与读取失败（`stale` / `unknown`）。

---

## 3. WorkBuddy 等第三方模型供应商兼容性

- 经只读核验本机已安装的 `dsh-connect-workbuddy`，其模型注册通过 DSH 标准模型目录写入 `contextWindow`（并已折算其预算窗口）。
- Context Aura 完全通过 DSH 统一的 `contextPressure` 与 `request/context` 接口读取 `provider`、`model` 与 `contextWindow`，**不触碰 WorkBuddy 登录凭据、账号池或隐私文件**。
- 在 `src/context/types.ts` 中预留了可选的 `ProviderReferenceThreshold` 扩展接口，本阶段不硬编码未经证实的供应商隐式体积限制。

---

## 4. 配置结构、即时生效与持久化（v0.3.0）

Host 端（`src/index.ts`）通过 `@deepseek-ai/schemastery` 声明了 13 个 `.volatile()` 配置字段：

- `enabled`、`theme`、`color`、`intensity`、`maxPenetration`、`textureDensity`、`animationSpeed`、`startThreshold`、`compactionAnimation`、`ambientAnimation`、`adaptiveTheme`、`showDiagnostics`（默认 `false`）、`seed`（默认 `202604`）。
- **双入口统一可写**：
  - `plugins.row.config`（`dsh-context-aura#context-aura`）接收 DSH 传入的 `form`；
  - `plugins.bundle.config`（`dsh-context-aura`）通过 DSH 官方 `ctx.configForms.get('context-aura')` 共享同一配置表单（通过响应式 `sharedFormRef` 延迟绑定，不阻塞输入框 Overlay 启动）。
- **即时生效**：切换主题、预设、颜色或开关立即写入 Host volatile 配置；滑块采用 160ms 防抖自动保存，实时同步至原生输入框而无需重启 DSH。
- **旧版本迁移**：`resolveAuraConfig()` / `migrateLegacyConfig()` 自动兼容 `v0.0.1-alpha` 已保存配置及 `penetration` 别名，并为新增的 `showDiagnostics`、`seed` 填充安全默认值，不会影响其他插件。

---

## 5. Windows Desktop 本地构建、安装、升级、卸载与回退

- **源码目录**：`<repo-dir>/dsh-context-aura`
- **实际构建产物**：
  - Host 入口：`<repo-dir>/dsh-context-aura/lib/index.js`
  - Client 包：`<repo-dir>/dsh-context-aura/lib/client.js`
- **DSH Desktop Profile 目录**：`%USERPROFILE%\.dsh\profiles\desktop`
- **DSH 内置 CLI**：`<DSH_INSTALL_DIR>\resources\runtime\cli\bin\dsh.cmd`

### 构建与校验命令

```powershell
cd "<repo-dir>\dsh-context-aura"
npm run verify      # typecheck + 单元测试 + DSH 插件构建 + Lab 构建
```

### 首次安装（本地 link 模式）

```powershell
& "<DSH_INSTALL_DIR>\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "link:<repo-dir>\dsh-context-aura"
```

### 升级 / 本地开发更新

因为以 `link:` 方式安装：
1. 执行 `npm run build`（或开一个终端运行 `npm run dev` 监听 `src/` 自动重建 `lib/`）；
2. **完全退出并重新打开 DeepSeek Harness 桌面端**即可加载最新构建产物（无需重新执行 `dsh plugin add`）。

### 卸载

```powershell
& "<DSH_INSTALL_DIR>\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop remove dsh-context-aura
```

### 回退到上一稳定版本

仓库内保留了完整阶段 Git 提交：
- Phase 1 基线：`e58fbab`
- Phase 2 基线：`8828ef0`

如需回退，在插件目录执行 `git checkout <commit-hash>` 后运行 `npm run build`，再重启 DSH Desktop 即可。
