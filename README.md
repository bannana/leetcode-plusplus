<p align="center">
  <img src="resources/LeetcodePP.png" alt="Leetcode++ Icon" width="120" height="120" />
</p>

<h1 align="center">Leetcode++</h1>

<p align="center">
  <strong>专为 VS Code 打造的下一代力扣刷题工作台</strong><br/>
  零 CLI 纯原生架构 · 灵神全套题单与无损讲解 · 周赛难度分 · 官方题解阅读器
</p>

<p align="center">
  <a href="https://github.com/bannana/leetcode-plusplus/releases/latest"><img src="https://img.shields.io/github/v/release/bannana/leetcode-plusplus?color=007ACC&label=release" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/VS%20Code-%5E1.57.0-007ACC.svg" alt="VS Code ^1.57.0" />
  <img src="https://img.shields.io/badge/architecture-Zero%20CLI%20%C2%B7%20Pure%20TS-22C55E.svg" alt="Zero CLI Pure TypeScript" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-64748B.svg" alt="Cross Platform" />
  <a href="https://github.com/bannana/leetcode-plusplus/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="#核心特性">核心特性</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#常用配置参考">配置参考</a> ·
  <a href="#架构与隐私安全">隐私安全</a> ·
  <a href="#常见问题">常见问题</a> ·
  <a href="#本地开发与测试">开发与测试</a>
</p>

---

**Leetcode++** 是一款独立开源的 VS Code 力扣（LeetCode）刷题插件，基于 [`LeetCode-OpenSource/vscode-leetcode`](https://github.com/LeetCode-OpenSource/vscode-leetcode) (v0.18.4, MIT) 彻底重构并深度增强。在 `v2.0` 中，插件完全移除了老旧的 `vsc-leetcode-cli` 与外部 Node.js 依赖，采用**纯 TypeScript 直连力扣 API 架构**，结合**灵茶山艾府全套算法题单（含原帖讲解与模板）**、**zerotrac 周赛难度分**与**中文站官方题解阅读器**，让你在 VS Code 内一站式完成科学刷题闭环。

## 为什么选择 Leetcode++？

| 维度 | 传统力扣插件 (`vscode-leetcode`) | **Leetcode++ v2.0** |
| :--- | :--- | :--- |
| **底层架构** | 依赖外部 `Node.js` 与停更的 `vsc-leetcode-cli` | **零 CLI 纯 TypeScript 直连**，装完即用，安装包仅 ~1.36 MB |
| **全题库兼容性** | `面试题 (LCCI) / LCP / LCR` 与新题常报 `Problem not found!` | **全链路 GraphQL / REST 打通**，预览、生成、测试、提交零障碍 |
| **系统化刷题路径** | 仅提供官方分类目录，缺少专题顺序与讲解 | **内置灵神 12 大专题（3,770+ 题）+ 无损「专题导读 / 本节讲解」** |
| **难度评估与筛选** | 仅有 Easy / Medium / Hard 三档粗粒度分类 | **全题库周赛 Rating 前缀** + 统一筛选/排序中心（会员、AC、分数段） |
| **题解与公式渲染** | 跳转外链或展示杂乱英文讨论区 | **内置中文站官方题解阅读器** + 离线 **KaTeX** 公式 + 多语言代码切换 |
| **判题反馈体验** | 纯文本日志输出，多用例难以比对 | **可视化判题面板**（状态横幅、百分位、多用例左右对照、Special Judge） |
| **凭证安全** | 本地明文文件保存 Cookie | **VS Code 原生 `SecretStorage` 加密存储** + 自动刷新 `Set-Cookie` |

---

## 核心特性

### 1. 零 CLI 纯原生架构与全题库直连
- **开箱即用，零外部依赖**：无需本机安装 Node.js 或配置 `nodePath`，Windows / macOS / Linux 全平台一致体验，经 `esbuild` 打包后仅包含约 45 个文件（~1.36 MB）。
- **全量题目无死角打通**：完整支持常规题库、**程序员面试金典（`面试题 / LCCI`）**、**力扣杯（`LCP`）**、**剑指 Offer（`LCR`）** 及最新周赛题目的预览、代码模板生成、自定义测试与提交判题。
- **网络与代理友好**：自动继承 VS Code `http.proxy` 配置（支持 HTTPS `CONNECT` 隧道）；遇到接口限流或网络抖动时自动指数退避重试，并在登录态失效时给出精准重登引导。

### 2. 灵神全套算法题单 + 无损「专题导读 / 本节讲解」
- **12 大专题全收录**：在官方题库目录（`全部题目 / 难度 / 标签 / 公司 / 收藏`）下方原生集成 **`灵神题单`** 与 **`自定义题单`**，内置灵茶山艾府《[如何科学刷题？](https://leetcode.cn/discuss/post/3141566/ru-he-ke-xue-shua-ti-by-endlesscheng-q3yd/)》12 大专题、**3,770+ 道题 / 366 个章节**离线快照，严格保留原网页顺序与多级章节结构，并支持随时一键实时同步最新更新。
- **原帖正文讲解无损内嵌**：每个专题与章节的首位自动展示 **`专题导读`** / **`本节讲解`** 节点，完整保留原帖的**方法论讲解、算法原理图解、480+ 处离线 KaTeX 数学公式、以及 187 组可切换多语言算法代码模板**（含一键复制），正文中的题目链接点击后可直接在 VS Code 内打开题目预览，无需跳回浏览器。
- **清爽目录树**：原帖中的括号备注（如“模板题”“非暴力做法”“推荐”等）统一收纳在鼠标悬停 Tooltip 中，兼顾信息密度与侧边栏整洁度。

### 3. 自定义网页 / 本地题单与缓存管理
- **讨论区网页直连解析**：粘贴任意 `leetcode.cn/discuss/post/...` 或 `leetcode.cn/circle/discuss/...` 链接即可自动解析为原生多级目录树（同步提取对应章节的导读讲解与代码模板），支持右键一键刷新或移除。
- **本地导入与 JSON 导出**：支持导入本地 `.json` / `.md` 题单文件，并通过顶部 `...` 菜单随时导出自定义题单、灵神题单缓存与 Rating 缓存。

### 4. 周赛难度分（Rating）与统一筛选排序中心
- **一目了然的周赛难度分**：在官方目录与全部题单的题号前简洁展示 [`zerotrac`](https://github.com/zerotrac/leetcode_problem_rating) 周赛难度分（例如 `1650 [209] 长度最小的子数组`，无周赛分的题目简洁显示 `[1] 两数之和`）。
- **一处掌控全部筛选与排序**：点击侧边栏顶部**筛选图标**即可集中配置：
  - **会员题显示开关**：关闭时隐藏全部 VIP 题目，开启时附带锁形标识。
  - **隐藏已通过（AC）题目**：专注未攻克题单。
  - **Rating 难度分区间筛选**：支持预设分数段或自定义区间（如 `1400-1800`、`<=1700`、`>=2100`）。
  - **Rating 前缀显示/隐藏开关**。
  - **官方目录排序**：支持默认题号、周赛 Rating 升/降序、通过率升/降序；**题单目录始终严格保持原帖循序渐进的顺序**，不被全局排序打乱。

### 5. 力扣中文站官方题解阅读器（零讨论区干扰）
- 题目预览页顶部常驻 **`查看题解`** 与 **`打开代码`** 操作按钮；代码编辑器内提供 **`Submit | Test | Answer`** CodeLens（顺序与显示项可自由配置）。
- 智能回退策略：优先加载**力扣官方题解**；若题目暂无官方题解，自动平滑回退至**灵神题解**或**高赞中文题解**。
- 提供纯点击式多语言代码切换标签（不抢占任何编辑器快捷键）、一键复制代码、以及全离线 **KaTeX** 公式渲染。

### 6. 沉浸式编码与现代化判题体验
- **可视化判题面板**：以彩色状态横幅直观区分 `Accepted` / `Wrong Answer` / `Time Limit Exceeded` / `Compile Error` / `Runtime Error`，展示执行用时/内存消耗击败百分比，并提供多测试用例输入、输出与预期结果的并排对照（完整兼容 Special Judge 逐用例 `compare_result` 判定）。
- **首次代码归档向导**：首次打开题目时引导选择代码根目录与归档结构，**默认推荐按题单分目录（`${studyPlan}`）**，让每个算法专题的代码自然沉淀在同一文件夹下。
- **顺手的编辑细节**：编辑器右键菜单支持 **`重置默认代码`**；切换新题目时自动关闭旧题的题解与判题面板避免标签页堆积；路径与语言配置采用 `machine-overridable` 作用域，多端开启 VS Code Settings Sync 不冲突；原生中英双语界面自动跟随 VS Code 语言切换。

---

## 快速开始

### 1. 安装插件
- **方式一（推荐）**：在 VS Code 扩展商店中搜索 **`Leetcode++`**（ID: `bannana.leetcode-plusplus`）点击安装。
- **方式二（手动安装 `.vsix`）**：从 [GitHub Releases](https://github.com/bannana/leetcode-plusplus/releases) 下载最新 `.vsix` 安装包，执行：
  ```bash
  code --install-extension leetcode-plusplus-2.0.0.vsix
  ```

### 2. 登录力扣（三合一极简认证）
1. 点击左侧活动栏 **Leetcode++** 图标，点击顶部 **登录（Sign In）** 按钮（默认连接中文站 `leetcode.cn`，点击地球图标可切换国际站 `leetcode.com`）。
2. 在浏览器登录 `leetcode.cn`，按 `F12`（macOS `⌘ + ⌥ + I`）打开开发者工具，任选以下**任意一种格式**复制并直接粘贴到输入框回车即可：
   - **仅 `LEETCODE_SESSION` 值（最快捷）**：打开 **Application / 应用 → Cookies → `https://leetcode.cn`**，复制 `LEETCODE_SESSION` 的 Value（插件会自动请求并补全 `csrftoken`）。
   - **完整 `Cookie` 请求头**：在 **Network / 网络** 面板任意请求中复制 `Cookie` 字段值。
   - **浏览器 `Copy as cURL`**：右键任意发往 `leetcode.cn` 的网络请求 → **Copy → Copy as cURL (bash/cmd)**，整段粘贴即可自动提取。

### 3. 首次配置代码目录
首次点击任意题目生成代码时，插件会弹出两步轻量引导：
1. 选择本地刷题代码存放根目录（如 `~/leetcode`）。
2. 确定本地文件归档目录方式（**推荐默认选项：按题单分目录 `${studyPlan}`**，也可选择按难度、按标签或扁平存放）。

---

## 常用配置参考

所有配置均位于独立的 `leetcodepp.*` 命名空间下，可在 VS Code 设置面板搜索 `leetcodepp` 调整：

| 配置项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `leetcodepp.endpoint` | `"leetcode-cn"` | 站点切换：`leetcode-cn`（中文站）或 `leetcode`（国际站） |
| `leetcodepp.defaultLanguage` | — | 默认编程语言（支持 `cpp` / `python3` / `java` / `golang` / `typescript` / `rust` 等 17 种语言） |
| `leetcodepp.workspaceFolder` | `""` | 本地代码存放根目录（`machine-overridable`，多端同步互不覆盖） |
| `leetcodepp.filePath` | `folder: "${studyPlan}"`<br/>`filename: "${id}.${kebab-case-name}.${ext}"` | 本地子目录与文件命名规则（详见下方占位符说明） |
| `leetcodepp.showDescription` | `"In Webview"` | 题目描述展示方式：`In Webview` / `In File Comment` / `Both` / `None` |
| `leetcodepp.editor.shortcuts` | `["submit", "test", "solution"]` | 编辑器 CodeLens 显示项与顺序（可选：`submit`, `test`, `solution`, `star`, `description`） |
| `leetcodepp.showPremiumProblems` | `true` | 是否在列表中显示力扣会员（VIP）题目 |
| `leetcodepp.hideSolved` | `false` | 是否隐藏已通过（AC）的题目 |
| `leetcodepp.ratingRange` | `""` | 周赛难度分过滤区间（如 `"1400-1800"`、`">=2000"`、`""` 表示不限） |
| `leetcodepp.showRating` | `true` | 是否在题号前显示周赛 Rating 前缀 |
| `leetcodepp.problems.sortStrategy` | `"None"` | 官方题库目录排序方式（默认题号、Rating 升/降序、通过率升/降序） |
| `leetcodepp.enableSideMode` | `true` | 是否自动分栏并排展示题目描述与代码文件 |

### `leetcodepp.filePath` 支持的占位符
- **目录 / 文件名通用变量**：`${studyPlan}`（所属题单名称，非题单打开时归入 `general`）、`${difficulty}`、`${tag}`、`${company}`、`${language}`
- **题目与扩展名变量**：`${id}`、`${name}`、`${kebab-case-name}`、`${snake_case_name}`、`${camelCaseName}`、`${PascalCaseName}`、`${ext}`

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

## 架构与隐私安全

- **零遥测、零中转服务**：插件不包含任何统计上报或第三方中转服务器。除在手动同步 Rating 时请求 GitHub 公开仓库数据外，所有题库、题解与判题请求均直接发往官方 `leetcode.cn` / `leetcode.com`。
- **系统级凭证加密**：登录 Cookie 统一持久化于 VS Code 原生 `SecretStorage`（底层调用操作系统凭据管理器 / Keychain），不以明文写入工作区或用户主目录。
- **独立命名空间共存**：命令、配置与视图 ID 全部使用独立 `leetcodepp.*` 前缀，可与官方 `vscode-leetcode` 插件和平共存，互不干扰。

---

## 常见问题

<details>
<summary><strong>Q1: 提示登录态失效，或无法同步 AC 记录 / 提交代码？</strong></summary>

力扣网页端 Cookie 具有有效期，或在浏览器主动退出登录后会失效。当插件检测到 `401/403`、登录页跳转或匿名响应时会自动弹窗提醒，点击「重新登录」并重新粘贴最新的 `LEETCODE_SESSION` 或 `cURL` 即可恢复。
</details>

<details>
<summary><strong>Q2: 如何获取最新的灵神题单更新与最新一场周赛 Rating？</strong></summary>

点击侧边栏右上角 `...` 更多菜单 → **同步灵神题单与 Rating**，插件将直接从力扣讨论区与 `zerotrac` 实时拉取最新数据并刷新本地缓存；若网络受限，默认内置的离线快照依然可完整离线浏览。
</details>

<details>
<summary><strong>Q3: 为什么开启「按 Rating 排序」后，灵神题单里的题目顺序没有改变？</strong></summary>

这是刻意设计。灵神题单与自定义题单的核心价值在于**循序渐进的知识点编排与原帖推荐顺序**，因此全局排序仅作用于官方目录（`全部题目 / 难度 / 标签 / 公司 / 收藏`），题单内部始终严格保持网页原序（筛选条件如“隐藏已 AC”“Rating 区间”则会正常生效）。
</details>

<details>
<summary><strong>Q4: 公司内网或代理环境下无法连接力扣怎么办？</strong></summary>

在 VS Code 设置中配置标准的 `http.proxy`（例如 `http://127.0.0.1:7890`），Leetcode++ 会自动读取并建立直连或 HTTPS `CONNECT` 隧道，无需额外配置系统环境变量。
</details>

<details>
<summary><strong>Q5: 在 Windows 和 macOS 之间开启 VS Code Settings Sync 会导致本地路径冲突吗？</strong></summary>

不会。`leetcodepp.workspaceFolder`、`leetcodepp.filePath`、`leetcodepp.defaultLanguage` 等与本机环境强相关的设置均标记为 `machine-overridable` 作用域，各设备独立保存互不覆盖。
</details>

---

## 本地开发与测试

```bash
# 1. 安装依赖
npm install --legacy-peer-deps

# 2. 编译 TypeScript 与 esbuild 打包
npm run compile
npm run bundle

# 3. 运行自动化测试套件（25 项本地 HTTP Mock 协议测试 + 核心回归测试）
npm test

# 4. 从线上实时抓取并更新内置灵神题单 / Rating / 全量元数据快照
npm run update-snapshot

# 5. 构建可安装的 .vsix 插件包
npm run build
```

---

## 开源协议与致谢

本项目基于 **[MIT License](LICENSE)** 开源，欢迎提交 Issue 与 Pull Request。

- 基础框架与灵感来源：[LeetCode-OpenSource/vscode-leetcode](https://github.com/LeetCode-OpenSource/vscode-leetcode)（MIT License）
- 算法题单与方法论作者：灵茶山艾府（EndlessCheng）《[如何科学刷题？](https://leetcode.cn/discuss/post/3141566/ru-he-ke-xue-shua-ti-by-endlesscheng-q3yd/)》
- 周赛难度分开源数据集：[zerotrac/leetcode_problem_rating](https://github.com/zerotrac/leetcode_problem_rating)
