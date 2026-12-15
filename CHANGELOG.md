# Changelog

All notable changes to **Leetcode++** will be documented in this file.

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
