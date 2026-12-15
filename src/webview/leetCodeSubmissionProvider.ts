// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import { ViewColumn, Webview } from "vscode";
import { IJudgeResult } from "../services/leetCodeApiClient";
import { openKeybindingsEditor, promptHintMessage } from "../utils/uiUtils";
import { ILeetCodeWebviewOption, LeetCodeWebview } from "./LeetCodeWebview";
import { markdownEngine } from "./markdownEngine";

class LeetCodeSubmissionProvider extends LeetCodeWebview {

    protected readonly viewType: string = "leetcodepp.submission";
    private judgeResult: IJudgeResult | undefined;

    public showJudgeResult(result: IJudgeResult): void {
        this.judgeResult = result;
        this.showWebviewInternal();
        this.showKeybindingsHint();
    }

    public closeIfDifferentProblem(problemId: string): void {
        if (this.panel && this.judgeResult && this.judgeResult.problemId !== problemId) {
            this.panel.dispose();
        }
    }

    protected getWebviewOption(): ILeetCodeWebviewOption {
        const prefix: string = this.judgeResult?.isSubmit ? "提交结果" : "测试结果";
        const title: string = this.judgeResult ? `${prefix}: [${this.judgeResult.problemId}]` : "Submission";
        return {
            title,
            viewColumn: ViewColumn.Two,
            preserveFocus: true,
        };
    }

    protected getWebviewContent(webview?: Webview): string {
        if (!this.judgeResult) {
            return "<html><body><p>暂无判题结果</p></body></html>";
        }

        const r: IJudgeResult = this.judgeResult;
        const cspSource: string = webview ? webview.cspSource : "vscode-resource:";
        const styles: string = markdownEngine.getStyles(webview);
        const statusInfo: { cls: string; icon: string; text: string } = this.getStatusStyle(r);

        const metrics: string[] = [];
        if (r.total > 0) {
            metrics.push(`<span>通过用例：<strong>${r.passed} / ${r.total}</strong></span>`);
        }
        if (r.runtime && r.runtime !== "N/A") {
            const pct: string = r.runtimePercentile !== undefined ? ` (击败 ${r.runtimePercentile.toFixed(1)}%)` : "";
            metrics.push(`<span>执行用时：<strong>${this.escapeHtml(r.runtime)}</strong>${pct}</span>`);
        }
        if (r.memory && r.memory !== "N/A") {
            const pct: string = r.memoryPercentile !== undefined ? ` (击败 ${r.memoryPercentile.toFixed(1)}%)` : "";
            metrics.push(`<span>内存消耗：<strong>${this.escapeHtml(r.memory)}</strong>${pct}</span>`);
        }
        if (r.lang) {
            metrics.push(`<span>语言：<strong>${this.escapeHtml(r.lang)}</strong></span>`);
        }

        const sections: string[] = [];
        if (r.errors.length > 0) {
            sections.push(this.renderSection("错误信息", r.errors.join("\n\n"), "lcpp-box-error"));
        }
        if (r.testcase) {
            sections.push(this.renderSection("测试用例 (Input)", r.testcase));
        }

        // For multi-case test runs, render per-case comparison if lengths match
        if (!r.isSubmit && r.answer.length > 1 && r.expectedAnswer.length === r.answer.length) {
            const rows: string = r.answer
                .map((ans: string, idx: number) => {
                    const exp: string = r.expectedAnswer[idx];
                    const pass: boolean =
                        r.compareResult && idx < r.compareResult.length
                            ? r.compareResult[idx] === "1"
                            : ans.trim() === exp.trim();
                    const rowCls: string = pass ? "lcpp-case-pass" : "lcpp-case-fail";
                    return `<div class="lcpp-case-row ${rowCls}">
                        <div class="lcpp-case-title">${pass ? "✔" : "✘"} Case ${idx + 1}</div>
                        <div class="lcpp-case-grid">
                            <div><span class="lcpp-label">输出</span><pre><code>${this.escapeHtml(ans)}</code></pre></div>
                            <div><span class="lcpp-label">预期</span><pre><code>${this.escapeHtml(exp)}</code></pre></div>
                        </div>
                    </div>`;
                })
                .join("");
            sections.push(`<div class="lcpp-section"><h3>多用例对比</h3>${rows}</div>`);
        } else {
            if (r.answer.length > 0) {
                sections.push(this.renderSection("输出 (Output)", r.answer.join("\n"), r.ok ? "lcpp-box-pass" : "lcpp-box-fail"));
            }
            if (r.expectedAnswer.length > 0) {
                sections.push(this.renderSection("预期结果 (Expected)", r.expectedAnswer.join("\n")));
            }
        }

        if (r.stdout.length > 0) {
            sections.push(this.renderSection("标准输出 (Stdout)", r.stdout.join("\n")));
        }

        return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; script-src ${cspSource}; style-src ${cspSource} 'unsafe-inline';"/>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    ${styles}
    <style>
        .lcpp-judge-banner {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 12px 16px;
            border-radius: 6px;
            margin-bottom: 14px;
            font-size: 1.25em;
            font-weight: 700;
        }
        .lcpp-status-pass {
            background-color: rgba(46, 160, 67, 0.18);
            color: #3fb950;
            border: 1px solid rgba(46, 160, 67, 0.45);
        }
        .lcpp-status-warn {
            background-color: rgba(210, 153, 34, 0.18);
            color: #e3b341;
            border: 1px solid rgba(210, 153, 34, 0.45);
        }
        .lcpp-status-fail {
            background-color: rgba(248, 81, 73, 0.18);
            color: #f85149;
            border: 1px solid rgba(248, 81, 73, 0.45);
        }
        .lcpp-metrics {
            display: flex;
            flex-wrap: wrap;
            gap: 14px;
            margin-bottom: 16px;
            padding: 8px 12px;
            border-radius: 6px;
            background-color: var(--vscode-editorWidget-background, rgba(128,128,128,0.1));
            font-size: 0.92em;
        }
        .lcpp-section {
            margin-bottom: 14px;
        }
        .lcpp-section h3 {
            margin: 0 0 6px 0;
            font-size: 0.95em;
            opacity: 0.85;
        }
        .lcpp-section pre {
            margin: 0;
            padding: 10px 12px;
            border-radius: 5px;
            overflow-x: auto;
        }
        .lcpp-box-error pre, .lcpp-box-fail pre {
            border-left: 3px solid #f85149;
        }
        .lcpp-box-pass pre {
            border-left: 3px solid #3fb950;
        }
        .lcpp-case-row {
            margin-bottom: 10px;
            padding: 8px 10px;
            border-radius: 5px;
            border: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.25));
        }
        .lcpp-case-pass {
            border-left: 3px solid #3fb950;
        }
        .lcpp-case-fail {
            border-left: 3px solid #f85149;
        }
        .lcpp-case-title {
            font-weight: 600;
            margin-bottom: 6px;
        }
        .lcpp-case-pass .lcpp-case-title { color: #3fb950; }
        .lcpp-case-fail .lcpp-case-title { color: #f85149; }
        .lcpp-case-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
        }
        .lcpp-label {
            display: block;
            font-size: 0.82em;
            opacity: 0.75;
            margin-bottom: 4px;
        }
    </style>
</head>
<body class="vscode-body" style="tab-size:4">
    <div class="lcpp-judge-banner ${statusInfo.cls}">
        <span>${statusInfo.icon}</span>
        <span>${this.escapeHtml(statusInfo.text)}</span>
    </div>
    ${metrics.length > 0 ? `<div class="lcpp-metrics">${metrics.join("")}</div>` : ""}
    ${sections.join("\n")}
</body>
</html>`;
    }

    protected onDidDisposeWebview(): void {
        super.onDidDisposeWebview();
    }

    private getStatusStyle(r: IJudgeResult): { cls: string; icon: string; text: string } {
        if (r.ok) {
            return {
                cls: "lcpp-status-pass",
                icon: "✔",
                text: r.isSubmit ? "Accepted (通过)" : "测试通过 (Accepted)",
            };
        }
        if (/Time Limit|Memory Limit|Output Limit/i.test(r.statusMsg)) {
            return {
                cls: "lcpp-status-warn",
                icon: "⚠",
                text: r.statusMsg,
            };
        }
        // On interpret_solution, LeetCode may report status_msg="Accepted" (code ran without crash)
        // even when output != expected (ok=false). Show clear Wrong Answer instead of "✘ Accepted".
        const failText: string =
            !r.isSubmit && (!r.statusMsg || r.statusMsg === "Accepted")
                ? "解答错误 (Wrong Answer)"
                : (r.statusMsg || "Wrong Answer");
        return {
            cls: "lcpp-status-fail",
            icon: "✘",
            text: failText,
        };
    }

    private renderSection(title: string, content: string, extraCls: string = ""): string {
        return `<div class="lcpp-section ${extraCls}"><h3>${this.escapeHtml(title)}</h3><pre><code>${this.escapeHtml(content)}</code></pre></div>`;
    }

    private escapeHtml(str: string): string {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    private async showKeybindingsHint(): Promise<void> {
        await promptHintMessage(
            "hint.commandShortcut",
            'You can customize shortcut key bindings in File > Preferences > Keyboard Shortcuts with query "leetcodepp".',
            "Open Keybindings",
            (): Promise<any> => openKeybindingsEditor("leetcodepp"),
        );
    }
}

export const leetCodeSubmissionProvider: LeetCodeSubmissionProvider = new LeetCodeSubmissionProvider();
