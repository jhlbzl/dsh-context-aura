# DSH Context Aura（上下文光晕）

[![GitHub stars](https://img.shields.io/github/stars/jhlbzl/dsh-context-aura?style=social)](https://github.com/jhlbzl/dsh-context-aura)

> [English README](./README_EN.md) · [更新日志](./CHANGELOG.md) · [发布与上架指南](./docs/PUBLISHING.md)

**DSH Context Aura（`dsh-context-aura`）** 是面向 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai) 的独立上下文感知式输入框视觉插件。

它将当前活动会话的**真实上下文占用率**转换为原生聊天输入框四周自然生长、平滑消退的程序化视觉光晕：上下文积累时由圆角边缘向内部克制渗透，上下文压缩后随新占用率自然退去，让你无需频繁盯数字即可直觉感知会话长度与上下文压力。

![DSH Context Aura 设置页与实时预览](./artifacts/phase-4/settings-overview.png)

---

## 四种内置程序化视觉主题

所有主题均共享统一的双边界调和距离场（Dual-SDF）与非线性响应引擎，**颜色与主题完全解耦**（任意颜色可自由搭配任意主题）：

| 主题 | 英文名 | 视觉特征与算法 |
| --- | --- | --- |
| **墨染**（默认） | Ink Diffusion | 双 SDF + Domain-Warped 2D fBm 宣纸扩散场、纤维微颗粒与湿边毛细沉淀 |
| **晶化** | Crystallization | 稳定随机种子预生成三级非对称矿物枝晶、半透明晶面与边缘微裂纹，压缩时从尖端逐段消融 |
| **引力场** | Gravity Field | 距离场约束轨道微粒池、低频 Curl 缓流与微弱等势场线 |
| **潮汐** | Tidal Flow | 五层半透明液态丝带、柔化羽边与前沿微光弯月，随上下文涨落推进与退潮 |

![四种主题真实渲染静态卡片](./artifacts/phase-4/theme-cards.png)

![深色模式四主题实拍对比](./artifacts/phase-4/dark-mode.png)

---

## 核心特性

- **真实上下文数据驱动**：直接读取 DSH 官方 `contextPressure` 投影与会话元数据事件（`request/context`、`request/header`、`compaction/start`、`compaction/end`），严格区分当前上下文占用与累计计费 `tokenUsage`，未知数据绝不伪造 `0%`，多会话完全隔离，支持模型/供应商切换（兼容 WorkBuddy 等第三方供应商插件）。
- **三档校准强度预设 + 6 色精选**：内置 **极简 Minimal / 均衡 Balanced / 沉浸 Immersive** 三档按主题独立校准的预设，以及玫瑰红、深海蓝、雾紫、翡翠青、琥珀金、石墨灰 6 色精选与自定义拾色器/HEX 输入。
- **1M 超大窗口友好（可选参考阈值）**：当使用 1M 上下文窗口模型时，可在「高级设置 → 自定义供应商参考阈值」按供应商或模型设置个人视觉参考值（例如 `workbuddy/deepseek-v4.1-flash = 100000`），仅缩放视觉压力感知，绝不修改真实模型容量或统计读数。
- **非侵入式与隐私安全**：通过 DSH 官方 `conversation.input.overlay` 插槽绘制于输入框背景与正文之间（`pointer-events: none`、`z-index: -1`），不修改 DSH 核心文件，不拦截中文输入法、光标、附件拖放或快捷键，**不读取对话正文、不读取任何凭据、不发送任何外部网络请求**。
- **轻量高性能**：支持系统与插件级「减少动态效果」，关闭环境动画后静止期保持 **0 次重绘**；680×122 @ 2x DPR 实测平均单帧耗时 `0.53–2.06 ms`（详见 [性能报告](./docs/performance.md)）。
- **脱敏配置导入导出**：支持 Schema v2 JSON 导出与导入分享视觉参数，自动剔除任何非视觉字段。

![三档视觉强度预设对比](./artifacts/phase-4/preset-comparison.png)

---

## 安装方式

> 兼容要求：DeepSeek Harness `>= 0.3.0-rc.2`（已在 Windows Desktop `44.11.5` / `@deepseek-ai/dsh@0.3.0-rc.5` 实机验证），Node.js `>= 22.19.0`。

### 方式一：通过 DSH CLI / npm 安装（推荐，发布到 npm 后可用）

```bash
dsh plugin --profile desktop add dsh-context-aura
```

或直接在 DeepSeek Harness 客户端 **「插件 → 发现 / 安装」** 中搜索并安装 `dsh-context-aura`。

### 方式二：从源码克隆并在本地链接安装

```bash
git clone https://github.com/jhlbzl/dsh-context-aura.git
cd dsh-context-aura
npm install
npm run build
```

然后通过 DSH CLI 以 `link:` 方式挂载到桌面端 Profile（Windows PowerShell 示例）：

```powershell
& "<DSH_INSTALL_DIR>\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "link:<repo-dir>\dsh-context-aura"
```

完成后**重启 DeepSeek Harness Desktop**，打开 **「插件 → 上下文光晕」** 即可即时调整主题、颜色、强度预设与高级参数。

### 卸载

```bash
dsh plugin --profile desktop remove dsh-context-aura
```

或在 DSH 客户端「插件 → 上下文光晕」直接点击停用或卸载，所有样式、Canvas、监听器与内存缓存会自动清理干净。

---

## 独立视觉实验室（Context Aura Lab）

本仓库内置离线浏览器视觉实验室，复用与 DSH 正式插件**完全同一套** `AuraEngine` 渲染引擎，无需调用任何模型 API 即可实时调试四主题、七档生长梯度（`0%–100%`）、三档预设与压缩回退动画：

```bash
npm install
npm run lab
# 浏览器打开 http://127.0.0.1:4173
```

---

## 开发与校验

```bash
npm run typecheck   # TypeScript 严格类型检查
npm test            # 运行全部自动化单元测试（31 项）
npm run build       # 构建 Host (lib/index.js) + Client (lib/client.js)
npm run verify      # 一次性运行 typecheck + test + build + lab:build
```

---

## 常见问题

- **为什么新建空会话或刚聊几句时看不到光晕？**  
  新建会话在首次请求前尚无上下文读数，插件保持纯原生输入框；默认起始阈值为 `5%`。如果你使用的是 1M 窗口模型（如 `DeepSeek-V4.1-Flash` / `DeepSeek-V4-Pro`），`5%` 对应 50,000 Tokens。可以在「插件 → 上下文光晕 → 高级设置」中将起始阈值调低至 `0%`，或开启「自定义供应商参考阈值」填写例如 `workbuddy/deepseek-v4.1-flash = 100000`。
- **为什么支持“模型窗口”和“自定义参考阈值”，暂不支持“自动压缩阈值模式”？**  
  DSH `0.3.0-rc.5` 尚未向客户端暴露自动压缩阈值投影。本插件坚持数据真实性原则，不伪造该阈值，待上游开放接口后即可接入。

---

## 文档导航

- [视觉设计与非线性映射说明](./docs/visual-design.md)
- [配置结构、预设、参考阈值与导入导出](./docs/configuration.md)
- [性能架构与实测基准](./docs/performance.md)
- [开源发布与 DSH 插件市场上架指南](./docs/PUBLISHING.md)
- [开发日志](./docs/development-log.md)

## 收录声明

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

## 支持作者

本插件由个人在课余时间维护，完全免费开源。如果它确实让你的 DSH 体验更顺手，欢迎给仓库点一个免费的 ⭐ **Star**；也欢迎自愿请作者喝杯咖啡支持后续维护：

<details>
<summary>☕ 展开微信赞赏码（请作者喝杯咖啡）</summary>
<p align="center">
  <img src="https://raw.githubusercontent.com/jhlbzl/dsh-context-aura/main/assets/sponsor.png" alt="微信赞赏码" width="220" />
</p>
</details>

## License

[MIT](./LICENSE)
