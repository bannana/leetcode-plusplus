# Leetcode++

<p align="center">
  <img src="resources/LeetcodePP.png" alt="Leetcode++ Icon" width="128" height="128" />
</p>

<p align="center">
  <strong>在 VS Code 中无缝刷力扣：周赛难度分 · 灵神全套题单 · 自定义讨论区题单 · 官方题解阅读器</strong>
</p>

<p align="center">
  <a href="https://github.com/bannana/leetcode-plusplus/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/VS%20Code-%5E1.57.0-007ACC.svg" alt="VS Code ^1.57.0" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg" alt="Cross Platform" />
</p>

---

**Leetcode++** 是一款面向算法训练与面试刷题的独立 VS Code 插件，基于官方开源项目 [`LeetCode-OpenSource/vscode-leetcode`](https://github.com/LeetCode-OpenSource/vscode-leetcode) (v0.18.4, MIT) 深度增强开发，专注**贴合 VS Code 原生体验**，让你全程无需切换浏览器。

## 核心特性

### 1. 内置灵神全套算法题单（严格保留原网页顺序）
- 保留原官方题库目录（`全部题目 / 难度 / 标签 / 公司 / 收藏`），在最下方新增 **`灵神题单`** 与 **`自定义题单`**。
- 内置灵茶山艾府《[如何科学刷题？](https://leetcode.cn/discuss/post/3141566/ru-he-ke-xue-shua-ti-by-endlesscheng-q3yd/)》12 大专题、**3,769** 道题的离线快照，按原帖多级章节与原网页顺序展示，打开即用；支持随时一键从力扣网页实时同步最新题单。
- 原帖括号提示（如“模板题”、“非暴力做法”等）收纳在鼠标悬停 Tooltip 中，目录树清爽简洁。

### 2. 自定义网页/本地题单与缓存导出
- **讨论区网页题单**：粘贴任意 `leetcode.cn/discuss/post/...` 或 `leetcode.cn/circle/discuss/...` 链接，自动解析成原生多级目录树，支持右键刷新与删除。
- **本地导入与导出**：支持导入本地 `.json` / `.md` 题单，并支持通过顶部 `...` 菜单一键导出自定义题单、灵神题单缓存与 Rating 缓存（JSON）。

### 3. 全题库周赛 Rating 前缀 & 全量难度覆盖
- 在全部官方目录与题单的题号前简洁显示周赛难度分（如 `1650 [209] 长度最小的子数组`，无周赛分则简洁显示 `[1] 两数之和`）。
- **全题库零 CLI 直连架构**：彻底移除老旧 `vsc-leetcode-cli` 与外部 Node.js 依赖，Windows / macOS / Linux 装完即用，安装包仅 **45 个文件 / 1.28 MB**。
- **全量题目打通（含 `面试题 / LCP / LCR`）**：预览、生成代码、运行测试、提交判题全链路直连力扣 GraphQL / REST 接口，不再出现 `Problem not found!`。
- **加密存储与多格式登录**：使用 VS Code 原生 `SecretStorage` 加密存储登录凭证并自动刷新 `Set-Cookie`，支持粘贴 `LEETCODE_SESSION` 值、完整 Cookie 或浏览器复制的 `cURL`。

### 4. 统一筛选与显示中心
点击侧边栏标题栏的筛选图标即可在一处集中管理：
- **会员题开关**：关闭时隐藏全部会员题，开启时显示并附带会员标记。
- **隐藏已通过 (AC) 题目**。
- **Rating 难度分区间筛选**：支持预设分段与自定义区间（如 `1400-1800`、`<=1700`），筛选后题单仍严格保持网页原顺序。
- **题目前缀显示/隐藏 Rating**。

### 5. 力扣中文站官方题解阅读器（无讨论区干扰）
- 题目描述页顶部常驻 **`查看题解`** 与 **`打开代码`** 按钮；代码区内支持简洁的 **`Submit | Test | Answer`** CodeLens。
- 优先展示**力扣官方题解**；若题目暂无官方题解，自动回退展示**灵神题解**或**最高赞中文题解**。
- 多语言代码提供纯点击式语言切换按钮（不绑定默认快捷键）、一键复制代码以及本地离线 **KaTeX** 数学公式渲染。

### 6. 双语原生支持 & 独立命名空间
- 内置 `package.nls.json`（English）与 `package.nls.zh-cn.json`（简体中文），自动跟随 VS Code 界面语言切换。
- 独立插件 ID 与 `leetcodepp.*` 命名空间，不与官方插件冲突，且零遥测上报。

---

## 快速开始

### 1. 安装
- **VS Code Marketplace**：搜索 `Leetcode++` 安装（或从 GitHub Releases 下载 `.vsix` 安装）。
- **命令行安装本地 `.vsix`**：
  ```bash
  code --install-extension leetcode-plusplus-2.0.0.vsix
  ```

### 2. 登录力扣
1. 点击左侧活动栏 **Leetcode++** 图标 → 点击 **登录（Sign In）**。
2. 在浏览器登录 `leetcode.cn`，打开开发者工具（Windows `F12` / macOS `⌘ + ⌥ + I`）→ **Application / 应用** → **Cookies** → `https://leetcode.cn` → 复制 **`LEETCODE_SESSION`** 的值。
3. 直接粘贴进输入框回车即可（插件会自动获取 `csrftoken` 完成认证，也兼容直接粘贴完整 `Cookie`）。

### 3. 可选：按专题自动分目录保存代码
在 VS Code 设置中配置 `leetcodepp.filePath`：
```json
{
  "leetcodepp.filePath": {
    "default": {
      "folder": "${studyPlan}",
      "filename": "${id}.${kebab-case-name}.${ext}"
    }
  }
}
```

---

## 本地开发与构建

```bash
# 1. 安装依赖
npm install --legacy-peer-deps

# 2. 编译 TypeScript
npm run compile

# 3. 更新内置灵神题单 / Rating / 全量元数据快照
npm run update-snapshot

# 4. 打包 .vsix
npm run build
```

## 开源协议与致谢

本项目基于 **MIT License** 开源，详见 [LICENSE](LICENSE)。

- 基础框架：[LeetCode-OpenSource/vscode-leetcode](https://github.com/LeetCode-OpenSource/vscode-leetcode)（MIT License）
- 周赛难度分数据：[zerotrac/leetcode_problem_rating](https://github.com/zerotrac/leetcode_problem_rating)
- 算法题单作者：灵茶山艾府（EndlessCheng）《[如何科学刷题？](https://leetcode.cn/discuss/post/3141566/ru-he-ke-xue-shua-ti-by-endlesscheng-q3yd/)》
