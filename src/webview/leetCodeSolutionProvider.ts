// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { ViewColumn, Webview } from "vscode";
import { ISolutionArticle, SolutionSourceKind } from "../services/solutionService";
import { getWorkspaceConfiguration } from "../utils/settingUtils";
import { leetCodePreviewProvider } from "./leetCodePreviewProvider";
import { ILeetCodeWebviewOption, LeetCodeWebview } from "./LeetCodeWebview";
import { markdownEngine } from "./markdownEngine";

class LeetCodeSolutionProvider extends LeetCodeWebview {

    protected readonly viewType: string = "leetcodepp.solution";
    private article: ISolutionArticle | undefined;

    public showArticle(article: ISolutionArticle): void {
        this.article = article;
        this.showWebviewInternal();
    }

    public closeIfDifferentProblem(problemId: string): void {
        if (this.panel && this.article && this.article.problemId !== problemId) {
            this.panel.dispose();
        }
    }

    protected getWebviewOption(): ILeetCodeWebviewOption {
        const title: string = this.article
            ? `题解: [${this.article.problemId}] ${this.article.problemTitle}`
            : "题解";
        if (leetCodePreviewProvider.isSideMode()) {
            return {
                title,
                viewColumn: ViewColumn.Two,
                preserveFocus: true,
            };
        } else {
            return {
                title,
                viewColumn: ViewColumn.One,
            };
        }
    }

    protected getWebviewContent(webview?: Webview): string {
        if (!this.article) {
            return "<html><body><p>暂无题解内容</p></body></html>";
        }

        const cspSource: string = webview ? webview.cspSource : "vscode-resource:";
        const styles: string = markdownEngine.getStyles(webview);
        const katexCss: string = markdownEngine.getKatexStylesheetTag(webview);
        const defaultLang: string | undefined = getWorkspaceConfiguration().get<string>("defaultLanguage");

        const badgeInfo: { text: string; cls: string } = this.getBadgeInfo(this.article.sourceKind);
        const bodyHtml: string = markdownEngine.renderSolutionMarkdown(this.article.content, defaultLang, {
            host: "https://leetcode.cn",
        });

        const safeTitle: string = this.escapeHtml(this.article.title);
        const safeAuthor: string = this.escapeHtml(this.article.author);
        const safeUrl: string = this.escapeHtml(this.article.url);

        return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; font-src ${cspSource} data:; script-src ${cspSource} 'unsafe-inline'; style-src ${cspSource} 'unsafe-inline';"/>
    ${styles}
    ${katexCss}
    <style>
        .lcpp-solution-header {
            padding-bottom: 12px;
            margin-bottom: 16px;
            border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.25));
        }
        .lcpp-solution-title {
            margin: 0 0 8px 0;
            font-size: 1.5em;
            line-height: 1.3;
        }
        .lcpp-solution-title a {
            color: inherit;
            text-decoration: none;
        }
        .lcpp-solution-title a:hover {
            text-decoration: underline;
        }
        .lcpp-solution-meta {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 10px;
            font-size: 0.9em;
            opacity: 0.9;
        }
        .lcpp-badge {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 0.85em;
            font-weight: 600;
        }
        .lcpp-badge-official {
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
        }
        .lcpp-badge-0x3f {
            background-color: #2e7d32;
            color: #ffffff;
        }
        .lcpp-badge-top {
            background-color: var(--vscode-badge-background);
            color: var(--vscode-badge-foreground);
        }
        .lcpp-code-tabs {
            margin: 14px 0;
            border: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.3));
            border-radius: 6px;
            overflow: hidden;
        }
        .lcpp-tab-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 6px 8px;
            background-color: var(--vscode-editorGroupHeader-tabsBackground, rgba(128,128,128,0.12));
            border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.25));
            flex-wrap: wrap;
        }
        .lcpp-tab-buttons {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
        }
        .lcpp-lang-btn {
            border: 1px solid transparent;
            border-radius: 4px;
            padding: 3px 10px;
            cursor: pointer;
            font-size: 0.85em;
            background: transparent;
            color: var(--vscode-foreground);
            opacity: 0.78;
        }
        .lcpp-lang-btn:hover {
            opacity: 1;
            background-color: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,0.2));
        }
        .lcpp-lang-btn.active {
            opacity: 1;
            font-weight: 600;
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
        }
        .lcpp-single-lang {
            font-size: 0.85em;
            opacity: 0.8;
            padding: 0 4px;
        }
        .lcpp-copy-btn {
            border: 1px solid var(--vscode-button-border, transparent);
            border-radius: 4px;
            padding: 2px 10px;
            cursor: pointer;
            font-size: 0.82em;
            background-color: var(--vscode-button-secondaryBackground, rgba(128,128,128,0.2));
            color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
        }
        .lcpp-copy-btn:hover {
            background-color: var(--vscode-button-secondaryHoverBackground, rgba(128,128,128,0.35));
        }
        .lcpp-code-panel {
            display: none;
        }
        .lcpp-code-panel.active {
            display: block;
        }
        .lcpp-code-panel pre {
            margin: 0 !important;
            border-radius: 0 !important;
            border: none !important;
            padding: 12px 14px !important;
            overflow-x: auto;
        }
        img {
            max-width: 100%;
            height: auto;
        }
        .katex-display {
            overflow-x: auto;
            overflow-y: hidden;
            padding: 4px 0;
        }
    </style>
</head>
<body class="vscode-body" style="tab-size:4">
    <div class="lcpp-solution-header">
        <h1 class="lcpp-solution-title"><a href="${safeUrl}">${safeTitle}</a></h1>
        <div class="lcpp-solution-meta">
            <span class="lcpp-badge ${badgeInfo.cls}">${badgeInfo.text}</span>
            <span>作者: ${safeAuthor}</span>
            <a href="${safeUrl}">在网页中打开</a>
        </div>
    </div>
    <div class="lcpp-solution-body">
        ${bodyHtml}
    </div>
    <script>
        (function() {
            // Pure click-based language switching (no keyboard shortcuts bound)
            document.addEventListener('click', function(ev) {
                var target = ev.target;
                if (!target || !target.classList) return;

                if (target.classList.contains('lcpp-lang-btn')) {
                    var group = target.closest('.lcpp-code-tabs');
                    if (!group) return;
                    var idx = target.getAttribute('data-tab-idx');
                    var langKey = target.getAttribute('data-lang-key');

                    // Switch clicked group
                    switchGroupToIdx(group, idx);

                    // Sync other multi-language groups on the page that have the same language
                    if (langKey) {
                        var allGroups = document.querySelectorAll('.lcpp-code-tabs');
                        allGroups.forEach(function(g) {
                            if (g === group) return;
                            var btns = g.querySelectorAll('.lcpp-lang-btn');
                            for (var k = 0; k < btns.length; k++) {
                                if (btns[k].getAttribute('data-lang-key') === langKey) {
                                    switchGroupToIdx(g, btns[k].getAttribute('data-tab-idx'));
                                    break;
                                }
                            }
                        });
                    }
                    return;
                }

                if (target.classList.contains('lcpp-copy-btn')) {
                    var container = target.closest('.lcpp-code-tabs');
                    if (!container) return;
                    var activeCode = container.querySelector('.lcpp-code-panel.active code');
                    if (!activeCode) return;
                    var text = activeCode.innerText || activeCode.textContent || '';
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(text).then(function() {
                            flashCopied(target);
                        }).catch(function() {
                            fallbackCopy(text, target);
                        });
                    } else {
                        fallbackCopy(text, target);
                    }
                }
            });

            function switchGroupToIdx(group, idx) {
                group.querySelectorAll('.lcpp-lang-btn').forEach(function(btn) {
                    btn.classList.toggle('active', btn.getAttribute('data-tab-idx') === idx);
                });
                group.querySelectorAll('.lcpp-code-panel').forEach(function(panel) {
                    panel.classList.toggle('active', panel.getAttribute('data-tab-idx') === idx);
                });
            }

            function flashCopied(btn) {
                var orig = btn.textContent;
                btn.textContent = '已复制';
                setTimeout(function() { btn.textContent = orig; }, 1200);
            }

            function fallbackCopy(text, btn) {
                var ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                try {
                    document.execCommand('copy');
                    flashCopied(btn);
                } catch (e) {}
                document.body.removeChild(ta);
            }
        })();
    </script>
</body>
</html>`;
    }

    protected onDidDisposeWebview(): void {
        super.onDidDisposeWebview();
    }

    private getBadgeInfo(kind: SolutionSourceKind): { text: string; cls: string } {
        switch (kind) {
            case "official":
                return { text: "官方题解", cls: "lcpp-badge-official" };
            case "0x3f":
                return { text: "灵神题解", cls: "lcpp-badge-0x3f" };
            case "top-voted":
            default:
                return { text: "高赞题解", cls: "lcpp-badge-top" };
        }
    }

    private escapeHtml(str: string): string {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }
}

export const leetCodeSolutionProvider: LeetCodeSolutionProvider = new LeetCodeSolutionProvider();
