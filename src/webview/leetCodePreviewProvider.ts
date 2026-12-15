// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { commands, env, ViewColumn, Webview } from "vscode";
import { getLeetCodeEndpoint } from "../commands/plugin";
import { IGraphQLQuestionData } from "../services/problemMetaService";
import { ratingService } from "../services/ratingService";
import { Endpoint, IProblem } from "../shared";
import { ILeetCodeWebviewOption, LeetCodeWebview } from "./LeetCodeWebview";
import { markdownEngine } from "./markdownEngine";

class LeetCodePreviewProvider extends LeetCodeWebview {
    protected readonly viewType: string = "leetcodepp.preview";
    private node: IProblem;
    private description: IDescription;
    private sideMode: boolean = false;

    public isSideMode(): boolean {
        return this.sideMode;
    }

    public show(descString: string, node: IProblem, isSideMode: boolean = false): void {
        this.description = this.parseDescription(descString, node);
        this.node = node;
        this.sideMode = isSideMode;
        this.showWebviewInternal();
    }

    public showFromGraphQL(q: IGraphQLQuestionData, node: IProblem, isSideMode: boolean = false, useTranslation: boolean = true): void {
        const rawBody: string = (useTranslation && q.translatedContent) ? q.translatedContent : (q.content || q.translatedContent || "");
        const title: string = (useTranslation && q.translatedTitle) ? q.translatedTitle : (q.title || node.name);
        const url: string = `https://leetcode.cn/problems/${q.titleSlug}/description/`;
        this.description = {
            title,
            url,
            tags: (q.topicTags || []).map((t) => t.slug || t.name),
            companies: node.companies || [],
            category: q.categoryTitle || "Algorithms",
            difficulty: q.difficulty || node.difficulty || "",
            likes: String(q.likes ?? "-"),
            dislikes: String(q.dislikes ?? "-"),
            body: rawBody.replace(/<pre>[\r\n]*([^]+?)[\r\n]*<\/pre>/g, "<pre><code>$1</code></pre>"),
        };
        const plainNode: IProblem =
            typeof (node as any).toProblemData === "function"
                ? (node as any).toProblemData()
                : Object.assign({}, node);
        this.node = Object.assign({}, plainNode, {
            id: plainNode.id || q.questionFrontendId || "",
            backendId: plainNode.backendId || q.questionId,
            name: plainNode.name || title,
            difficulty: q.difficulty || plainNode.difficulty || "",
            slug: q.titleSlug || plainNode.slug,
        });
        this.sideMode = isSideMode;
        this.showWebviewInternal();
    }

    protected getWebviewOption(): ILeetCodeWebviewOption {
        if (!this.sideMode) {
            return {
                title: `${this.node.name}: Preview`,
                viewColumn: ViewColumn.One,
            };
        } else {
            return {
                title: "Description",
                viewColumn: ViewColumn.Two,
                preserveFocus: true,
            };
        }
    }

    protected getWebviewContent(webview?: Webview): string {
        const cspSource: string = webview ? webview.cspSource : "vscode-resource:";
        const rating: number | undefined = this.node.rating ?? ratingService.getRatingById(this.node.id);

        const isZh: boolean = (env.language || "").toLowerCase().startsWith("zh");
        const solveLabel: string = isZh ? "打开代码" : "Code Now";
        const solutionLabel: string = isZh ? "查看题解" : "View Solution";
        const solveButtonHtml: string = `<button id="solve" type="button" class="lcpp-action-btn">${solveLabel}</button>`;

        const topActionBar: string = `
            <div class="lcpp-top-bar">
                <button id="view-solution" type="button" class="lcpp-solution-btn">${solutionLabel}</button>
                ${solveButtonHtml}
            </div>
        `;

        const { title, url, category, difficulty, likes, dislikes, body } = this.description;
        const head: string = markdownEngine.render(`# [${title}](${url})`);
        const ratingColHeader: string = rating !== undefined ? " Rating |" : "";
        const ratingColSep: string = rating !== undefined ? " :----: |" : "";
        const ratingColVal: string = rating !== undefined ? ` ${Math.round(rating)} |` : "";
        const info: string = markdownEngine.render(
            [
                `| Category | Difficulty |${ratingColHeader} Likes | Dislikes |`,
                `| :------: | :--------: |${ratingColSep} :---: | :------: |`,
                `| ${category} | ${difficulty} |${ratingColVal} ${likes} | ${dislikes} |`,
            ].join("\n")
        );
        const tags: string = [
            `<details>`,
            `<summary><strong>Tags</strong></summary>`,
            markdownEngine.render(this.description.tags.map((t: string) => `[\`${t}\`](${this.getTagLink(t)})`).join(" | ")),
            `</details>`,
        ].join("\n");
        const companies: string = [
            `<details>`,
            `<summary><strong>Companies</strong></summary>`,
            markdownEngine.render(this.description.companies.map((c: string) => `\`${c}\``).join(" | ")),
            `</details>`,
        ].join("\n");
        // No discussion links per user requirement; keep Submissions link only
        const links: string = markdownEngine.render(`[Submissions](${this.getSubmissionsLink(url)})`);

        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; script-src ${cspSource} 'unsafe-inline'; style-src ${cspSource} 'unsafe-inline';"/>
                ${markdownEngine.getStyles(webview)}
                <style>
                    code { white-space: pre-wrap; }
                    .lcpp-top-bar {
                        display: flex;
                        align-items: center;
                        justify-content: flex-end;
                        gap: 8px;
                        margin-bottom: 8px;
                        padding-bottom: 8px;
                        border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.2));
                    }
                    .lcpp-solution-btn, .lcpp-action-btn {
                        border: 0;
                        border-radius: 4px;
                        padding: 5px 14px;
                        cursor: pointer;
                        font-size: 0.9em;
                        color: var(--vscode-button-foreground);
                        background-color: var(--vscode-button-background);
                    }
                    .lcpp-solution-btn:hover, .lcpp-action-btn:hover {
                        background-color: var(--vscode-button-hoverBackground);
                    }
                </style>
            </head>
            <body>
                ${topActionBar}
                ${head}
                ${info}
                ${tags}
                ${companies}
                ${body}
                <hr />
                ${links}
                <script>
                    const vscode = acquireVsCodeApi();
                    const solutionBtn = document.getElementById('view-solution');
                    if (solutionBtn) {
                        solutionBtn.onclick = () => vscode.postMessage({ command: 'ShowSolution' });
                    }
                    const solveBtn = document.getElementById('solve');
                    if (solveBtn) {
                        solveBtn.onclick = () => vscode.postMessage({ command: 'ShowProblem' });
                    }
                </script>
            </body>
            </html>
        `;
    }

    protected onDidDisposeWebview(): void {
        super.onDidDisposeWebview();
        this.sideMode = false;
    }

    protected async onDidReceiveMessage(message: IWebViewMessage): Promise<void> {
        switch (message.command) {
            case "ShowProblem": {
                await commands.executeCommand("leetcodepp.showProblem", this.node);
                break;
            }
            case "ShowSolution": {
                await commands.executeCommand("leetcodepp.showSolution", this.node);
                break;
            }
        }
    }

    private parseDescription(descString: string, problem: IProblem): IDescription {
        const [
            ,
            ,
            /* title */ url,
            ,
            ,
            ,
            ,
            ,
            /* tags */ /* langs */ category,
            difficulty,
            likes,
            dislikes,
            ,
            ,
            ,
            ,
            /* accepted */ /* submissions */ /* testcase */ ...body
        ] = descString.split("\n");
        return {
            title: problem.name,
            url: url || "",
            tags: problem.tags || [],
            companies: problem.companies || [],
            category: category ? category.slice(2) : "",
            difficulty: difficulty ? difficulty.slice(2) : problem.difficulty || "",
            likes: likes && likes.includes(": ") ? likes.split(": ")[1].trim() : "-",
            dislikes: dislikes && dislikes.includes(": ") ? dislikes.split(": ")[1].trim() : "-",
            body: body.join("\n").replace(/<pre>[\r\n]*([^]+?)[\r\n]*<\/pre>/g, "<pre><code>$1</code></pre>"),
        };
    }

    private getTagLink(tag: string): string {
        const endPoint: string = getLeetCodeEndpoint();
        if (endPoint === Endpoint.LeetCodeCN) {
            return `https://leetcode.cn/tag/${tag}?source=vscode`;
        } else if (endPoint === Endpoint.LeetCode) {
            return `https://leetcode.com/tag/${tag}?source=vscode`;
        }

        return "https://leetcode.com?source=vscode";
    }

    private getSubmissionsLink(url: string): string {
        return url.replace("/description/", "/submissions/") + "?source=vscode";
    }
}

interface IDescription {
    title: string;
    url: string;
    tags: string[];
    companies: string[];
    category: string;
    difficulty: string;
    likes: string;
    dislikes: string;
    body: string;
}

interface IWebViewMessage {
    command: string;
}

export const leetCodePreviewProvider: LeetCodePreviewProvider = new LeetCodePreviewProvider();
