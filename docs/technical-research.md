# DSH Context Aura — 技术调研与接口核验文档（Phase 1）

> 核验时间：2026-12-24  
> 核验方式：只读检查本机 Windows DSH Desktop 安装包（`app.asar` 内部源码与类型声明）、本机 Desktop Profile 结构及已安装社区插件元数据（不读取任何凭据、Token 或隐私数据）。

---

## 1. 本地运行与开发环境

| 项目 | 实测结果 | 路径 / 来源 |
| --- | --- | --- |
| DSH Desktop 应用版本 | `44.11.5` | `<DSH_INSTALL_DIR>\version` |
| DSH 核心包与 CLI 版本 | `0.3.0-rc.5` | `<DSH_INSTALL_DIR>\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\package.json` |
| DSH CLI 可执行入口 | 可用（`dsh --version` 返回 `0.3.0-rc.5`） | `<DSH_INSTALL_DIR>\resources\runtime\cli\bin\dsh.cmd` |
| DSH 内置运行时 | Node `24.22.3` / pnpm `11.28.5` | `<DSH_INSTALL_DIR>\resources\runtime\versions.json` |
| 系统开发工具 | Node `v24.11.1` / npm `11.6.2` / Git `2.56.1`（全局 PATH 无 `pnpm`/`dsh`） | 系统环境 |
| Desktop Profile 目录 | `%USERPROFILE%\.dsh\profiles\desktop` | `package.json`、`cordis.yml`、`cordis.patch.yml` |
| 本地参考插件 | `dsh-context@0.99.1`、`dsh-whale-widget@0.4.3`、`dsh-better-sidebar@0.36.0`、`dsh-connect-workbuddy@5.43.1` | `desktop/node_modules/*/package.json` |

---

## 2. 插件架构与生命周期接口（已核验）

### 2.1 插件声明（`package.json` + `cordis.patch.yml`）

DSH `0.3.0-rc.5` 采用 **Host + Client 双端 Cordis 插件模型**：

- **`package.json` 关键字段**：
  - `"main": "lib/index.js"`：Host 端入口（ESM，Node 22+），导出 `Config`（`@deepseek-ai/schemastery`）和 `apply(ctx, config)`。
  - `"exports": { "./client": "./lib/client.js", "./locale/*.json": "./locale/*.json", "./icon": "./icon.svg" }`。
  - `"dsh.bundle.patch": "./cordis.patch.yml"`：安装插件时，DSH CLI 自动将该包加入 Profile 的 `dsh.profile.bundles`，并在启动时按层合并该 patch。
  - `"dsh.client"`：
    ```json
    {
      "platform": "web",
      "immediately": true,
      "inject": [
        "@deepseek-ai/dsh-client-ui-conversation",
        "@deepseek-ai/dsh-client-ui-plugin-manager"
      ]
    }
    ```
- **Client Bundle 协议（实证自官方包 `lib/client.js`）**：
  - 浏览器内核通过 `window.__ModuleLoader__.load({ id, factory(require) { ... } })` 注册延迟执行的 CommonJS 模块，运行时 `react` 与 `react/jsx-runtime` 从宿主共享模块表解析。
- **Host 配置同步**：
  - Host `Config` 中标记 `.volatile()` 的字段会以 `SyncedConfigRef<T>`（`getSnapshot()` + `subscribe()`）形式实时同步至 Client `apply(ctx, config)`。
- **生命周期清理**：
  - Client 通过 `ctx.effect(setup)` 注册副作用（注入 `<style>`、注册 locale 词典、创建内存缓存/调试 Store）；插槽通过 `ctx.slots.inject(slotName, () => ctx.slots.register(...))` 注册。插件停用或卸载时，Cordis 自动执行全部清理回调，移除样式、插槽和内存状态。

### 2.2 本地插件安装与 Profile 机制（已实测）

- 官方 CLI 命令：
  ```powershell
  & "<DSH_INSTALL_DIR>\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "link:<repo-dir>\dsh-context-aura"
  ```
- 底层机制：`dsh plugin --profile desktop ...` 将参数转发给 DSH 内置 pnpm（`v11.28.5`）在 `%USERPROFILE%\.dsh\profiles\desktop` 中执行，并自动维护 `package.json` 的 `dependencies` 与 `dsh.profile.bundles`。
- 卸载命令：
  ```powershell
  & "<DSH_INSTALL_DIR>\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop remove dsh-context-aura
  ```
- 重要约束：直接运行 `dsh --profile desktop --dump-config` 会返回 `error: profile "desktop" is managed exclusively by the Electron application`——`desktop` profile 的引导由 Electron 应用独占管理，但 `dsh plugin --profile desktop` 可正常管理其插件集合。

---

## 3. 原生聊天输入框 Overlay 接口（已核验）

来源：`@deepseek-ai/dsh-client-ui-conversation`

- **插槽契约**（`src/client/contract/slots.ts:314`）：
  ```ts
  'conversation.input.overlay': { kind: 'list'; scope: 'session' }
  ```
- **挂载位置与 DOM 结构**（`src/client/skeleton/InputBar.tsx:461-472`）：
  ```tsx
  <div ref={cardRef} className={clsx(css.card, ...)} data-composer-card ...>
    {sessionId !== undefined && (
      <div className={css.overlayAnchor} data-composer-overlay>
        {renderSlot('conversation.input.overlay', {})}
      </div>
    )}
    ...
  ```
- **官方 CSS 结构**（`src/client/skeleton/InputBar.module.css:54-86, 136-140`）：
  - `.card` (`[data-composer-card]`): `position: relative; border-radius: var(--dsw-radius-panel); background: var(--dsw-specific-input-major);`
  - `.overlayAnchor` (`[data-composer-overlay]`): `position: absolute; inset: 0 0 auto; height: 0;`（**无 `z-index`**，不会截断层叠上下文）。
  - `InputBar.tsx:341` 会在 `onCardMouseDown` 中忽略 `[data-composer-overlay]` 内部点击，确保 overlay 不会误触发输入框卡片焦点逻辑。
- **本插件的非侵入式层叠方案**：
  - 仅在包含本插件 Canvas 的输入框卡片上应用 `[data-composer-card]:has(> [data-composer-overlay] > [data-dsh-context-aura]) { isolation: isolate; }`。
  - Canvas 设置 `position: absolute; z-index: -1; pointer-events: none; user-select: none;`，使其绘制在卡片背景色之上、所有原生文本编辑器与工具栏按钮之下。
  - 通过 `ResizeObserver` 监听 `[data-composer-card]`，实时同步宽高、DPR 及四角 `borderRadius`。

---

## 4. 真实上下文数据与事件接口（已核验）

### 4.1 上下文占用核心投影：`contextPressure`

来源：`@deepseek-ai/dsh-token-meter/src/projection.ts`、`src/usage-projection.ts` 及 `@deepseek-ai/dsh-client-ui-conversation/src/client/context-occupancy.ts`

`conversation.input.overlay` 为 `scope: 'session'` 插槽，自动获得当前会话的 `sessionId`、`useProjection`、`useSession`、`useTheme`。

调用 `useProjection('contextPressure')` 返回 `ContextPressureProjection | undefined`：

```ts
export interface ContextPressureProjection {
  /** 最近一次请求 Provider 实报的 prompt 大小：inputTokens + cacheReadTokens + cacheWriteTokens（不含 outputTokens） */
  pressureTokens?: number
  /** 下一次请求的预期 prompt 大小：pressureTokens + 自上次采样后的表面启发式增量（含压缩扣减） */
  projectedTokens?: number
  /** 最新 request/context 事件记录的模型上下文窗口容量 */
  contextWindow?: number
}
```

官方 `ContextMeter` 遵循的计算规则（`context-occupancy.ts:18`）：
```ts
const usedTokens = pressure?.projectedTokens ?? pressure?.pressureTokens
```

**字段语义与性质明确区分（任务 C 核心要求）**：

| 指标 | DSH 来源 | 性质 | 是否用于占用率计算 |
| --- | --- | --- | --- |
| 当前上下文占用（优先） | `contextPressure.projectedTokens` | **估算值（Provider 锚点 + 表面启发式增量）**；能在压缩发生后立即回退 | 是（标注 `source: 'dsh-projected'`, `estimated: true`） |
| 当前上下文占用（回退） | `contextPressure.pressureTokens` | **Provider 实报**最近一次请求的 prompt 大小（输入 + 缓存读/写，不含输出） | 是（标注 `source: 'provider-reported'`, `estimated: false`） |
| 模型上下文容量 | `contextPressure.contextWindow` | 来自最新 `request/context` 路由事件 | 是（分母） |
| 整个会话累计计费 Token | `tokenUsage` 投影 (`uncachedInputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens`) | 跨整个会话日志的累计账单总量 | **否**（仅在调试面板单独展示作对照） |
| 缓存命中 / 写入 Token | `tokenUsage.cacheReadTokens` / `cacheWriteTokens`（且单次请求的缓存流量已含在 `pressureTokens` 中） | 累计缓存流量 | 仅作对照，不单独替代上下文占用 |
| 自动压缩阈值 | `@deepseek-ai/dsh-compaction-basic/src/config.ts` | Host 端配置，默认 `DEFAULT_THRESHOLD_RATIO = 0.8`（80%），结合 `headroomTokens` (65,536) 与预留输出计算 | 当前版本未暴露客户端 session projection，仅作文档与参考说明 |

### 4.2 会话元数据与压缩生命周期事件

来源：`@deepseek-ai/dsh-session/src/types.ts`、`@deepseek-ai/dsh-api-session-controller/src/client/index.ts`

通过 `ctx.sessions.retain(sessionId, { source: 'contextAura', connection: true })` 获取 `binding.eventSource`，增量订阅会话事件窗口（`change.kind === 'append' | 'replace'`），仅读取以下元数据事件：

- `request/context`：`data.provider`、`data.model`、`data.contextWindow`
- `request/header`：`data.header.config.provider`、`data.header.config.model`
- `compaction/start`：`event.seq`、`event.time`、`data.compactionId`
- `compaction/end`：`event.seq`、`event.time`、`data.compactionId`、`data.error`

组件卸载或切换 `sessionId` 时立即 `unsubscribe()` 并 `reference.release()`，不泄漏会话连接。

---

## 5. 插件设置页插槽核验与发现的关键差异

来源：`@deepseek-ai/dsh-client-ui-plugin-manager/src/client/PluginManagerPage.tsx`

| 插槽名 | 键格式 | DSH 传入的 Props | 发现的问题与处理 |
| --- | --- | --- | --- |
| `plugins.bundle.config` | `<package name>` (`dsh-context-aura`) | `{ view: 'page' }`（**不传 `form`**） | 此前遗留代码在无 `form` 时将整个面板禁用；现已修正：顶部 `DebugPanel` 始终完整可交互，并提示在下方 `context-aura` 行修改持久化配置 |
| `plugins.row.config` | `<package name>#<row id>` (`dsh-context-aura#context-aura`) | `{ view: 'page', form }` / `{ view: 'summary' }` | 同时渲染顶部 `DebugPanel` 与可保存的持久化配置表单 |
