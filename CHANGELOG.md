# Changelog

All notable changes to **Leetcode++** will be documented in this file.

## [2.0.1] - 2026-12-16

### Documentation
- Rewrote `README.md` into a comprehensive v2.0 feature guide, comparison table, configuration reference, and FAQ for GitHub and VS Code Marketplace.

## [2.0.0] - 2026-12-15

### Breaking / Architecture Upgrade
- **Zero-CLI Pure TypeScript Architecture**: Completely removed the unmaintained `vsc-leetcode-cli` child process dependency and external Node.js requirement. All operations (problem listing, descriptions, templates, Test, Submit, Favorites, Sessions) now talk directly to LeetCode GraphQL / REST APIs.
- **Full `LCCI / LCP / LCR` End-to-End Support**: Interview problems (`面试题`), `LCP`, `LCR`, and newly released contest problems now support preview, code generation, Test, and Submit seamlessly.
- **Encrypted Credential Storage**: Login credentials are now stored securely in VS Code `SecretStorage` with automatic `Set-Cookie` token refresh (legacy v1.0.0 cookies are migrated automatically).
- **Ultra-Lean VSIX Package**: Eliminated all packaged `node_modules` via `esbuild` bundling and local KaTeX assets (~40 files total, < 2 MB).

### Added & Improved
- **Study Plan Section Guides (`专题导读` / `本节讲解`)**: Automatically extracts prose explanations, diagrams, offline KaTeX math formulas, and interactive multi-language algorithm templates from 0x3F and custom discussion study plans, placed at position 0 of each topic/section with in-editor problem-link preview.
- **First-Time Code Archive Layout Wizard**: On first workspace setup, prompts once to lock in the local folder organization (recommending `${studyPlan}` by study plan by default).
- **Unified Official Sorting & Filter Center**: Merged official-list sorting (including Contest Rating asc/desc and Acceptance Rate asc/desc) into the View Title Bar filter menu while keeping study plans strictly in webpage order.
- **Hardened Direct API & Proxy Support**: Full CLI-parity edge-case handling (expired session detection, Special Judge `compare_result`, `enableRunCode` & empty-testcase guards, GraphQL error propagation, rate-limit backoff retries, and VS Code `http.proxy` HTTPS CONNECT tunneling), backed by 25 automated unit & HTTP mock parity tests.
- **cURL Login Support**: Paste `LEETCODE_SESSION` value, full Cookie, or browser "Copy as cURL" command directly into the login box.
- **Rich Judge Result UI**: Color-coded status banner (`Accepted` / `Wrong Answer` / `TLE` / `Error`), runtime/memory percentiles, and side-by-side multi-case Output vs Expected comparison.
- **Reset Default Code**: Added `重置默认代码` (`Reset Default Code`) command in editor context menu.
- **Customizable CodeLens Order**: CodeLens actions (`Submit`, `Test`, `Answer`, `Star`, `Description`) now strictly follow the order configured in `leetcodepp.editor.shortcuts`.
- **Stale Panel Auto-Cleanup**: Switching to a new problem automatically closes old solution/submission panels from the previous problem.
- **Cross-Platform Settings Sync Safety**: Changed `workspaceFolder`, `defaultLanguage`, `filePath`, etc. to `machine-overridable` scope so Windows and macOS paths no longer overwrite each other.

## [1.0.0] - 2026-12-15

### Added
- **Independent Extension (`Leetcode++`)**: Independent extension ID, `leetcodepp.*` command/configuration namespace, and bespoke icons — zero conflicts with official `LeetCode.vscode-leetcode`.
- **0x3F (灵茶山艾府) Built-in Study Plans**: Full 12-topic native sidebar tree strictly preserving original webpage sections and problem order, bundled with offline snapshots and one-click live sync from `leetcode.cn`.
- **Custom Study Plans**: Paste any `leetcode.cn/discuss/post/...` or `leetcode.cn/circle/discuss/...` URL to parse directly into a native directory tree, plus local `.json` / `.md` import and JSON cache export.
- **Contest Rating Prefix & Full Metadata**: Shows concise `zerotrac` contest Rating prefixes (`1650 [209] ...`) across both official categories and study plans, with hover Tooltip remarks and full 4,500+ problem difficulty coverage (`LCCI` / `LCP` / `LCR` supported).
- **Unified Filter & Display Center**: Single View Title Bar filter icon managing VIP problem toggle, hide solved (AC) toggle, Rating range filter, and Rating prefix visibility, with active filter summary in the view header.
- **Official Solution Reader (No Discussion Tab)**: Fetches `leetcode.cn` official solutions (falling back cleanly to 0x3F / top-voted solutions), featuring pure click-based multi-language code tabs, one-click copy, and offline KaTeX math rendering.
- **GraphQL Fallback for Special Problems**: Seamless GraphQL fallback for previewing and scaffolding `LCCI` / `LCP` / `LCR` and newly released problems missing from `vsc-leetcode-cli` cache.
- **Native Bilingual i18n**: Full `package.nls.json` (English) and `package.nls.zh-cn.json` (Simplified Chinese) localization.
- **Simplified Token Login**: Paste raw `LEETCODE_SESSION` value directly (auto-fetches `csrftoken`) or full Cookie header.

---

*Built upon [LeetCode-OpenSource/vscode-leetcode](https://github.com/LeetCode-OpenSource/vscode-leetcode) v0.18.4 (MIT License).*
