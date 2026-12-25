# 开源发布与 DSH 插件市场上架指南

本文档提供将 `dsh-context-aura` 推送到 GitHub、发布到 npm 以及提交至 DeepSeek Harness 插件市场索引源的完整检查清单与操作命令。

---

## 1. 发布前最终核对清单

- [x] 本机个人路径与用户名已全仓脱敏（无 `C:\Users\<用户名>` 或私有盘符路径）。
- [x] 无 API Key、凭据、会话内容或隐私数据。
- [x] `package.json` 已补全 `author`、`repository`、`homepage`、`bugs`、`keywords`、`publishConfig`、`dsh.compatibility`、`dsh.manifestVersion` 与 `prepublishOnly`。
- [x] `npm run verify`（TypeScript + 31 项自动化测试 + Host/Client 构建 + Lab 构建）全部通过。
- [x] `npm pack --dry-run` 打包清单确认包含 `lib/index.js`、`lib/client.js`、`locale/*.json`、`cordis.patch.yml`、`icon.svg`、`README.md`、`LICENSE` 及 README 引用的截图。

> **关于 Git 提交历史的隐私提示**：如果你希望公开仓库中完全不保留早期开发提交里的历史路径记录，可在推送到新 GitHub 仓库前创建一个单提交的 orphan 发布分支（例如 `git checkout --orphan main && git commit -m "chore: initial open-source release v0.4.0"`），再推送 `main` 到 GitHub。

---

## 2. 上传到 GitHub 仓库

### 2.1 创建公开仓库并推送

1. 在 GitHub 上新建公开仓库 `dsh-context-aura`（保持空仓库，不勾选自动生成 README/License）。
2. 在本地仓库目录执行：

```powershell
# 可选：若想隐藏早期开发历史中的旧路径，先创建干净的 main 分支
# git checkout --orphan main
# git commit -m "feat: initial open-source release v0.4.0"

git remote add origin https://github.com/lianmengmu697-source/dsh-context-aura.git
git branch -M main
git push -u origin main

# 打版本标签并推送（用于 GitHub Release）
git tag -a v0.4.0 -m "DSH Context Aura v0.4.0"
git push origin v0.4.0
```

3. 在 GitHub 仓库的 **Releases → Draft a new release** 中选择 `v0.4.0`，粘贴 `CHANGELOG.md` 的更新说明并附上精选截图即可。

---

## 3. 发布到 npm（支持 DSH 一键安装）

```powershell
# 1. 检查包名是否未被占用
npm view dsh-context-aura

# 2. 登录 npm（若尚未登录）
npm login

# 3. 预览最终发布包文件列表与体积
npm pack --dry-run

# 4. 正式发布（prepublishOnly 会自动执行 npm run verify 并构建 lib/）
npm publish --access public
```

发布成功后，任意 DSH 用户即可通过以下命令安装：

```bash
dsh plugin --profile desktop add dsh-context-aura
```

---

## 4. 提交到 DSH 插件市场（发现页索引源）

DSH 客户端「插件 → 发现」页面通过 **JSON / Git 插件市场索引源** 展示插件卡片、版本号、兼容信息与详情页 Markdown。

向目标社区或官方 DSH 插件市场索引仓库提交 PR 时，可参考以下插件元数据：

- **包名**：`dsh-context-aura`
- **中文名称**：上下文光晕
- **英文名称**：Context Aura
- **仓库地址**：`https://github.com/lianmengmu697-source/dsh-context-aura`
- **图标路径**：`icon.svg`
- **详情文档**：`README.md`（中文）/ `README_EN.md`（英文）
- **兼容 DSH 版本**：`>=0.3.0-rc.2`（已实测 `0.3.0-rc.5` / Desktop `44.11.5`）
- **分类建议**：`ui` / `appearance` / `context`
- **简介（中文）**：根据当前会话真实上下文占用率，在聊天输入框四周呈现墨染、晶化、引力场、潮汐四种自然生长与压缩消退的程序化光晕。
- **简介（英文）**：Data-driven procedural context aura around the DSH chat composer with Ink, Crystal, Gravity, and Tide themes.
