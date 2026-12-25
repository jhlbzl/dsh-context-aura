# DSH Context Aura v0.4.0 — 配置结构与管理规范

本文档说明 `dsh-context-aura@0.4.0` 的全部持久化配置项、Schema v2 视觉配置导入导出格式、旧版本迁移策略，以及可选的自定义供应商视觉参考阈值机制。

---

## 1. DSH 插件持久化配置项（18 个 Volatile 字段）

所有配置项由 Host 端 `src/index.ts` 通过 Schemastery 声明为 `.volatile()` 字段，通过 DSH 官方 `ctx.configForms.get('context-aura')` 与客户端实时双向同步，修改即预览并可持久化保存。

| 字段名 | 类型 | 默认值 | 范围 / 枚举 | 作用说明 |
| --- | --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | `true \| false` | 总开关；关闭后立即停止 rAF 循环并清空 Canvas |
| `theme` | `string` | `'ink'` | `'ink' \| 'crystal' \| 'gravity' \| 'tide'` | 四种程序化视觉主题（与颜色独立） |
| `color` | `string` | `'#C94456'` | 合法 6 位 HEX（如 `#3574B8`） | 光晕主色，所有主题共用 |
| `intensity` | `number` | `76` | `0 ~ 100` | 特效总体强度（`0` 时完全静默） |
| `maxPenetration` | `number` | `60` | `0 ~ 100` | 最大向内渗透深度比例（受中央安全区硬约束） |
| `textureDensity` | `number` | `64` | `0 ~ 100` | 纹理细节 / 分支数 / 粒子密度 |
| `animationSpeed` | `number` | `46` | `0 ~ 100` | 环境缓慢流动与过渡动画速度 |
| `startThreshold` | `number` | `5` | `0 ~ 90` | 特效开始出现的上下文占用百分比阈值 |
| `responseGamma` | `number` | `1.25` | `0.60 ~ 2.40` | 非线性视觉响应曲线指数 $\gamma$（越高则低占用越克制） |
| `compactionAnimation` | `boolean` | `true` | `true \| false` | 上下文压缩 / 显著下降时的平滑消退动画开关 |
| `ambientAnimation` | `boolean` | `true` | `true \| false` | 静止状态下的低频环境微动开关（关闭后静止 0 重绘） |
| `adaptiveTheme` | `boolean` | `true` | `true \| false` | 深浅色主题色相/明度/混合自适应 |
| `reducedMotion` | `boolean` | `false` | `true \| false` | 手动启用减少动态效果（始终同时尊重系统 `prefers-reduced-motion`） |
| `showContextBadge` | `boolean` | `false` | `true \| false` | 可选在输入框右上角显示非交互式上下文百分比角标（辅助无障碍识别） |
| `showDiagnostics` | `boolean` | `false` | `true \| false` | 在设置页高级区域展开实时诊断与隔离模拟台 |
| `customThresholdsEnabled` | `boolean` | `false` | `true \| false` | 是否启用个人供应商/模型视觉参考阈值（默认关闭） |
| `customThresholds` | `string` | `''` | 多行文本规则（最多 2000 字符） | 自定义参考阈值规则，每行一条 |
| `seed` | `number` | `202604` | `1 ~ 999999999` | 稳定程序化噪声与结构随机种子 |

---

## 2. 视觉配置导入 / 导出（Schema v2）

### 脱敏安全边界

`exportVisualConfig()` 严格**只导出视觉参数与 Schema 版本**，绝不包含：
- API Key、OAuth Token、登录凭据
- 会话 ID 列表或对话原文
- 本机目录路径或设备标识
- `customThresholds` 规则文本与其他插件配置

### 导出 JSON 示例

```json
{
  "schema": "dsh-context-aura/visual-config",
  "version": 2,
  "seed": 202604,
  "config": {
    "enabled": true,
    "theme": "ink",
    "color": "#C94456",
    "intensity": 76,
    "maxPenetration": 60,
    "textureDensity": 64,
    "animationSpeed": 46,
    "startThreshold": 5,
    "responseGamma": 1.25,
    "compactionAnimation": true,
    "ambientAnimation": true,
    "adaptiveTheme": true,
    "reducedMotion": false,
    "showContextBadge": false
  }
}
```

### 导入校验与版本兼容

- 兼容导入 **v1**（Phase 2/3）与 **v2**（Phase 4）信封格式，以及裸配置对象。
- 若遇到高于当前支持的未来版本（例如 `version: 99`），`parseVisualConfig()` 明确返回版本不兼容错误，不静默忽略。
- 严格校验 `theme` 枚举、HEX 色值正则、全部数值范围（含 `responseGamma` 在 `[0.6, 2.4]`）与布尔类型；绝不执行任意代码。

---

## 3. 旧版本配置迁移（v0.0.1-alpha / v0.3.0 → v0.4.0）

`migrateLegacyConfig()` 与 `resolveAuraConfig()` 共同负责向前迁移：
- 自动保留用户在旧版本中已保存的 `enabled`、`theme`、`color`、`intensity`、`maxPenetration`、`textureDensity`、`animationSpeed`、`startThreshold` 等设置。
- 新增字段（`responseGamma`、`reducedMotion`、`showContextBadge`、`customThresholdsEnabled`、`customThresholds`）自动填充安全默认值。
- 若本地配置存在损坏或非法值（如非法色值、越界数值、未知主题），单项回退到对应默认值，不影响其他有效字段，更不会导致插件崩溃。

---

## 4. 上下文驱动指标模式与自定义参考阈值

### 4.1 模型窗口模式（默认）

使用 DSH 提供的可信 `usedTokens / contextWindow` 计算占用率，作为默认且最可靠的模式。

### 4.2 自动压缩阈值模式（当前版本明确说明不支持）

经 Phase 1–4 源码核验，DSH `0.3.0-rc.5` 的自动压缩阈值配置（`@deepseek-ai/dsh-compaction-basic`，默认 `0.8`）仅存在于 Host 内部，未作为客户端 Session Projection 暴露。本插件遵守真实性原则：**不伪造该阈值，也不将该模式展示为可用选项**，并在设置页高级区域明确告知当前 DSH 版本限制。

### 4.3 可选自定义供应商参考阈值（默认关闭）

面向使用 WorkBuddy 等第三方供应商、且希望按个人舒适窗口获得更早视觉提醒的用户：

- 语法（每行一条，`#` 开头为注释）：
  ```text
  # 针对指定供应商/模型精确匹配（优先级更高）
  workbuddy/claude-sonnet-4 = 32000
  # 针对该供应商下其余模型生效
  workbuddy = 25000
  ```
- 校验规则：Token 数值须为 `1,000 ~ 10,000,000` 之间的整数；错误行会在设置页实时高亮提示，不阻断其他合法行。
- **不污染真实数据**：该规则仅缩放渲染器的视觉压力比例，绝不修改 DSH 的真实 `contextWindow`、真实统计读数或自动触发压缩；未命中规则的供应商/模型自动回退至模型窗口模式。
