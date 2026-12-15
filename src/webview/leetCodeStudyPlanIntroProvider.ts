// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as vscode from "vscode";
import { explorerNodeManager } from "../explorer/explorerNodeManager";
import { problemMetaService } from "../services/problemMetaService";
import { defaultProblem, IProblem } from "../shared";
import { getWorkspaceConfiguration } from "../utils/settingUtils";
import { openUrl } from "../utils/uiUtils";
import { ILeetCodeWebviewOption, LeetCodeWebview } from "./LeetCodeWebview";
import { markdownEngine } from "./markdownEngine";

export interface IStudyPlanIntroPayload {
    title: string;
    planTitle: string;
    markdown: string;
    sourceUrl?: string;
    isPlanRoot?: boolean;
}

class LeetCodeStudyPlanIntroProvider extends LeetCodeWebview {
    protected readonly viewType: string = "leetcodepp.studyPlanIntro";
    private payload: IStudyPlanIntroPayload | undefined;

    public showIntro(payload: IStudyPlanIntroPayload): void {
        this.payload = payload;
        this.showWebviewInternal();
    }

    protected getWebviewOption(): ILeetCodeWebviewOption {
        const prefix: string = this.payload?.isPlanRoot ? "专题导读" : "本节讲解";
        const title: string = this.payload ? `${prefix}: ${this.payload.title}` : prefix;
        return {
            title,
            viewColumn: vscode.ViewColumn.One,
        };
    }

    protected getWebviewContent(webview?: vscode.Webview): string {
        if (!this.payload) {
            return "<html><body><p>暂无讲解内容</p></body></html>";
        }

        const cspSource: string = webview ? webview.cspSource : "vscode-resource:";
        const styles: string = markdownEngine.getStyles(webview);
        const katexCss: string = markdownEngine.getKatexStylesheetTag(webview);
        const defaultLang: string | undefined = getWorkspaceConfiguration().get<string>("defaultLanguage");

        const bodyHtml: string = markdownEngine.renderSolutionMarkdown(this.payload.markdown, defaultLang, {
            host: "https://leetcode.cn",
        });

        const safeTitle: string = this.escapeHtml(this.payload.title);
        const safePlanTitle: string = this.escapeHtml(this.payload.planTitle);
        const badgeText: string = this.payload.isPlanRoot ? "专题导读" : "本节讲解";
        const sourceLinkHtml: string = this.payload.sourceUrl
            ? `<a href="${this.escapeHtml(this.payload.sourceUrl)}" class="lcpp-source-link">在浏览器中打开原帖</a>`
            : "";

        return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="referrer" content="no-referrer">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data:; font-src ${cspSource} data:; script-src ${cspSource} 'unsafe-inline'; style-src ${cspSource} 'unsafe-inline';"/>
    ${styles}
    ${katexCss}
    <style>
        .lcpp-intro-header {
            padding-bottom: 12px;
            margin-bottom: 16px;
            border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.25));
        }
        .lcpp-intro-title {
            margin: 0 0 8px 0;
            font-size: 1.45em;
            line-height: 1.35;
        }
        .lcpp-intro-meta {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 10px;
            font-size: 0.9em;
            opacity: 0.9;
        }
        .lcpp-intro-badge {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 0.85em;
            font-weight: 600;
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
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
            border-radius: 6px;
            margin: 8px 0;
        }
        blockquote {
            margin: 10px 0;
            padding: 8px 14px;
            border-left: 3px solid var(--vscode-textLink-foreground, #3794ff);
            background-color: var(--vscode-textBlockQuote-background, rgba(128,128,128,0.1));
            border-radius: 0 4px 4px 0;
        }
        .katex-display {
            overflow-x: auto;
            overflow-y: hidden;
            padding: 4px 0;
        }
    </style>
</head>
<body class="vscode-body" style="tab-size:4">
    <div class="lcpp-intro-header">
        <h1 class="lcpp-intro-title">${safeTitle}</h1>
        <div class="lcpp-intro-meta">
            <span class="lcpp-intro-badge">${badgeText}</span>
            <span>${safePlanTitle}</span>
            ${sourceLinkHtml}
        </div>
    </div>
    <div class="lcpp-intro-body">
        ${bodyHtml}
    </div>
    <script>
        (function() {
            var vscode = acquireVsCodeApi();
            document.addEventListener('click', function(ev) {
                var target = ev.target;
                if (!target) return;

                // Intercept problem links to open directly inside VS Code preview
                var anchor = target.closest ? target.closest('a[href]') : null;
                if (anchor) {
                    var href = anchor.getAttribute('href') || '';
                    var probMatch = href.match(/^https?:\\/\\/leetcode\\.(?:cn|com)\\/problems\\/([a-zA-Z0-9-]+)\\/?(?:description\\/?)?(?:#.*)?$/i);
                    if (probMatch && probMatch[1]) {
                        ev.preventDefault();
                        vscode.postMessage({ command: 'openProblem', slug: probMatch[1].toLowerCase() });
                        return;
                    }
                    if (/^https?:\\/\\//i.test(href)) {
                        ev.preventDefault();
                        vscode.postMessage({ command: 'openExternal', url: href });
                        return;
                    }
                }

                if (!target.classList) return;

                if (target.classList.contains('lcpp-lang-btn')) {
                    var group = target.closest('.lcpp-code-tabs');
                    if (!group) return;
                    var idx = target.getAttribute('data-tab-idx');
                    var langKey = target.getAttribute('data-lang-key');
                    switchGroupToIdx(group, idx);
                    if (langKey) {
                        document.querySelectorAll('.lcpp-code-tabs').forEach(function(g) {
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

    protected async onDidReceiveMessage(message: any): Promise<void> {
        if (!message) {
            return;
        }
        if (message.command === "openExternal" && typeof message.url === "string") {
            await openUrl(message.url);
            return;
        }
        if (message.command === "openProblem" && typeof message.slug === "string") {
            const slug: string = message.slug.trim().toLowerCase();
            const meta = problemMetaService.getBySlug(slug);
            const cachedNode = meta?.id ? explorerNodeManager.getNodeById(meta.id) : undefined;
            const target: IProblem = cachedNode
                ? Object.assign(cachedNode.toProblemData(), {
                      studyPlanTitle: this.payload?.planTitle,
                  })
                : Object.assign({}, defaultProblem, {
                      id: meta?.id || slug,
                      slug,
                      name: meta?.title || slug,
                      difficulty: meta?.difficulty || "",
                      locked: Boolean(meta?.locked),
                      studyPlanTitle: this.payload?.planTitle,
                  });
            await vscode.commands.executeCommand("leetcodepp.previewProblem", target);
        }
    }

    protected onDidDisposeWebview(): void {
        super.onDidDisposeWebview();
    }

    private escapeHtml(str: string): string {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }
}

export const leetCodeStudyPlanIntroProvider: LeetCodeStudyPlanIntroProvider = new LeetCodeStudyPlanIntroProvider();
