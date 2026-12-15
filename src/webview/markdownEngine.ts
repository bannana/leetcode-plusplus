// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as hljs from "highlight.js";
import * as katex from "katex";
import MarkdownIt = require("markdown-it");
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { leetCodeChannel } from "../leetCodeChannel";
import { isWindows } from "../utils/osUtils";

interface ICodeTabItem {
    langRaw: string;
    label: string;
    code: string;
}

class MarkdownEngine implements vscode.Disposable {

    private engine: MarkdownIt;
    private config: MarkdownConfiguration;
    private listener: vscode.Disposable;
    private extensionRoot: string = path.join(__dirname, "..", "..");

    public constructor() {
        this.reload();
        this.listener = vscode.workspace.onDidChangeConfiguration((event: vscode.ConfigurationChangeEvent) => {
            if (event.affectsConfiguration("markdown")) {
                this.reload();
            }
        }, this);
    }

    public setExtensionRoot(extPath: string): void {
        this.extensionRoot = extPath;
    }

    public get localResourceRoots(): vscode.Uri[] {
        return [
            vscode.Uri.file(path.join(this.config.extRoot, "media")),
            vscode.Uri.file(path.join(this.extensionRoot, "node_modules", "katex", "dist")),
        ];
    }

    public dispose(): void {
        this.listener.dispose();
    }

    public reload(): void {
        this.engine = this.initEngine();
        this.config = new MarkdownConfiguration();
    }

    public render(md: string, env?: any): string {
        return this.engine.render(md, env);
    }

    /**
     * Renders LeetCode CN solution Markdown with:
     *  - KaTeX inline ($...$) and block ($$...$$) math rendering (offline)
     *  - Multi-language grouped code tabs (e.g. ```C++ [sol1-C++] ... ```Java [sol1-Java])
     *    using clickable buttons (no default keyboard shortcuts) and Copy buttons.
     */
    public renderSolutionMarkdown(md: string, preferredLang?: string, env?: any): string {
        const placeholders: Map<string, string> = new Map();
        let placeholderSeq: number = 0;

        const stashHtml = (html: string): string => {
            const token: string = `LCPPPLACEHOLDER${placeholderSeq++}ENDTOKEN`;
            placeholders.set(token, html);
            return token;
        };

        // 1. Parse consecutive LeetCode grouped code fences into interactive tab widgets
        let processed: string = this.extractGroupedCodeTabs(md, preferredLang, stashHtml);

        // 2. Protect remaining fenced code blocks and inline code before math rendering
        processed = processed.replace(/```[^\n]*\r?\n[\s\S]*?```/g, (block: string) => {
            return stashHtml(this.renderSingleCodeBlockWithCopy(block));
        });

        const inlineCodeMap: Map<string, string> = new Map();
        let inlineSeq: number = 0;
        processed = processed.replace(/`[^`\n]+`/g, (codeSpan: string) => {
            const key: string = `LCPPINLINECODE${inlineSeq++}END`;
            inlineCodeMap.set(key, codeSpan);
            return key;
        });

        // 3. Render display math $$...$$ / \[...\] and inline math $...$ / \(...\) via offline KaTeX
        processed = processed.replace(/\$\$([\s\S]+?)\$\$/g, (_full: string, expr: string) => {
            return stashHtml(this.renderKatex(expr.trim(), true));
        });
        processed = processed.replace(/\\\[([\s\S]+?)\\\]/g, (_full: string, expr: string) => {
            return stashHtml(this.renderKatex(expr.trim(), true));
        });

        processed = processed.replace(/(?<!\\)\$(?!\$)((?:\\\$|[^$\r\n])+?)(?<!\\)\$/g, (_full: string, expr: string) => {
            const trimmed: string = expr.trim();
            if (!trimmed) {
                return _full;
            }
            return stashHtml(this.renderKatex(trimmed, false));
        });
        processed = processed.replace(/\\\(([^)\r\n]+?)\\\)/g, (_full: string, expr: string) => {
            const trimmed: string = expr.trim();
            if (!trimmed) {
                return _full;
            }
            return stashHtml(this.renderKatex(trimmed, false));
        });

        // Clean LeetCode-specific image attribute suffix like {:width=620}
        processed = processed.replace(/\{:[a-zA-Z0-9_%="'\s-]+\}/g, "");

        // Restore inline code spans so markdown-it renders them normally
        inlineCodeMap.forEach((orig: string, key: string) => {
            processed = processed.split(key).join(orig);
        });

        // 4. Render Markdown
        let html: string = this.engine.render(processed, env || {});

        // Fix protocol-relative image URLs (//assets.leetcode-cn.com/...) for VS Code webview
        html = html.replace(/(<img[^>]*\ssrc=["'])\/\//gi, "$1https://");

        // 5. Restore stashed HTML blocks (code tabs, single code blocks, KaTeX HTML)
        placeholders.forEach((rawHtml: string, token: string) => {
            html = html.split(`<p>${token}</p>`).join(rawHtml);
            html = html.split(token).join(rawHtml);
        });

        return html;
    }

    public getKatexStylesheetTag(webview?: vscode.Webview): string {
        const cssPath: string = path.join(this.extensionRoot, "node_modules", "katex", "dist", "katex.min.css");
        const uri: vscode.Uri = webview
            ? webview.asWebviewUri(vscode.Uri.file(cssPath))
            : vscode.Uri.file(cssPath).with({ scheme: "vscode-resource" });
        return `<link rel="stylesheet" type="text/css" href="${uri.toString()}">`;
    }

    public getStyles(webview?: vscode.Webview): string {
        return [
            this.getBuiltinStyles(webview),
            this.getSettingsStyles(),
        ].join(os.EOL);
    }

    private extractGroupedCodeTabs(
        md: string,
        preferredLang: string | undefined,
        stashHtml: (html: string) => string
    ): string {
        const lines: string[] = md.split(/\r?\n/);
        const outLines: string[] = [];
        let i: number = 0;

        while (i < lines.length) {
            const openMatch: RegExpMatchArray | null = lines[i].match(/^```([^\n[\]]*?)\s*\[([^\]-]+)-([^\]]+)\]\s*$/);
            if (!openMatch) {
                outLines.push(lines[i]);
                i++;
                continue;
            }

            const groupName: string = openMatch[2].trim();
            const tabs: ICodeTabItem[] = [];

            while (i < lines.length) {
                // Skip blank lines between sibling tabs in the same group
                let lookahead: number = i;
                while (lookahead < lines.length && lines[lookahead].trim() === "") {
                    lookahead++;
                }
                if (lookahead >= lines.length) {
                    break;
                }
                const nextMatch: RegExpMatchArray | null = lines[lookahead].match(
                    /^```([^\n[\]]*?)\s*\[([^\]-]+)-([^\]]+)\]\s*$/
                );
                if (!nextMatch || nextMatch[2].trim() !== groupName) {
                    break;
                }

                const langRaw: string = (nextMatch[1] || nextMatch[3] || "").trim();
                const label: string = nextMatch[3].trim();
                const codeLines: string[] = [];
                let j: number = lookahead + 1;
                while (j < lines.length && !lines[j].trim().startsWith("```")) {
                    codeLines.push(lines[j]);
                    j++;
                }
                tabs.push({
                    langRaw,
                    label,
                    code: codeLines.join("\n"),
                });
                i = j < lines.length ? j + 1 : j;
            }

            if (tabs.length > 0) {
                outLines.push(stashHtml(this.buildCodeTabGroupHtml(tabs, preferredLang)));
            }
        }

        return outLines.join("\n");
    }

    private buildCodeTabGroupHtml(tabs: ICodeTabItem[], preferredLang?: string): string {
        const preferredIdx: number = this.findPreferredTabIndex(tabs, preferredLang);
        const buttonsHtml: string = tabs
            .map((tab: ICodeTabItem, idx: number) => {
                const activeCls: string = idx === preferredIdx ? " active" : "";
                const langKey: string = this.normalizeLangKey(tab.label || tab.langRaw);
                return `<button type="button" class="lcpp-lang-btn${activeCls}" data-tab-idx="${idx}" data-lang-key="${this.escapeAttr(langKey)}">${this.escapeHtml(tab.label)}</button>`;
            })
            .join("");

        const panelsHtml: string = tabs
            .map((tab: ICodeTabItem, idx: number) => {
                const activeCls: string = idx === preferredIdx ? " active" : "";
                const highlighted: string = this.highlightCode(tab.code, tab.langRaw || tab.label);
                return `<div class="lcpp-code-panel${activeCls}" data-tab-idx="${idx}"><pre><code class="hljs">${highlighted}</code></pre></div>`;
            })
            .join("");

        return `<div class="lcpp-code-tabs"><div class="lcpp-tab-bar"><div class="lcpp-tab-buttons">${buttonsHtml}</div><button type="button" class="lcpp-copy-btn">复制代码</button></div>${panelsHtml}</div>`;
    }

    private renderSingleCodeBlockWithCopy(fencedBlock: string): string {
        const match: RegExpMatchArray | null = fencedBlock.match(/^```([^\n]*)\r?\n([\s\S]*?)```$/);
        if (!match) {
            return `<pre><code>${this.escapeHtml(fencedBlock)}</code></pre>`;
        }
        const info: string = match[1].trim();
        const lang: string = info.split(/\s+/)[0] || "";
        const code: string = match[2].replace(/\n$/, "");
        const highlighted: string = this.highlightCode(code, lang);
        const langBadge: string = lang ? `<span class="lcpp-single-lang">${this.escapeHtml(lang)}</span>` : `<span></span>`;
        return `<div class="lcpp-code-tabs lcpp-single-code"><div class="lcpp-tab-bar">${langBadge}<button type="button" class="lcpp-copy-btn">复制代码</button></div><div class="lcpp-code-panel active"><pre><code class="hljs">${highlighted}</code></pre></div></div>`;
    }

    private findPreferredTabIndex(tabs: ICodeTabItem[], preferredLang?: string): number {
        if (!preferredLang) {
            return 0;
        }
        const target: string = this.normalizeLangKey(preferredLang);
        const idx: number = tabs.findIndex(
            (t: ICodeTabItem) =>
                this.normalizeLangKey(t.label) === target || this.normalizeLangKey(t.langRaw) === target
        );
        return idx >= 0 ? idx : 0;
    }

    private normalizeLangKey(raw: string): string {
        const lower: string = (raw || "").trim().toLowerCase();
        if (lower === "c++" || lower === "cpp") { return "cpp"; }
        if (lower === "python3" || lower === "python" || lower === "py") { return "python"; }
        if (lower === "golang" || lower === "go") { return "go"; }
        if (lower === "c#" || lower === "csharp") { return "csharp"; }
        if (lower === "javascript" || lower === "js") { return "javascript"; }
        if (lower === "typescript" || lower === "ts") { return "typescript"; }
        return lower;
    }

    private highlightCode(code: string, rawLang?: string): string {
        let lang: string = (rawLang || "").trim().toLowerCase();
        if (lang === "c++") { lang = "cpp"; }
        if (lang === "c#") { lang = "csharp"; }
        if (lang === "golang") { lang = "go"; }
        if (lang === "python3") { lang = "python"; }
        if (lang === "mysql") { lang = "sql"; }
        if (lang && hljs.getLanguage(lang)) {
            try {
                return hljs.highlight(lang, code, true).value;
            } catch (_err) { /* fall through */ }
        }
        return this.escapeHtml(code);
    }

    private renderKatex(expr: string, displayMode: boolean): string {
        try {
            return katex.renderToString(expr, {
                displayMode,
                throwOnError: false,
                strict: false,
            });
        } catch (_err) {
            return displayMode ? `<pre>${this.escapeHtml(expr)}</pre>` : `<code>${this.escapeHtml(expr)}</code>`;
        }
    }

    private escapeHtml(str: string): string {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    private escapeAttr(str: string): string {
        return this.escapeHtml(str).replace(/'/g, "&#39;");
    }

    private getBuiltinStyles(webview?: vscode.Webview): string {
        let styles: vscode.Uri[] = [];
        try {
            const stylePaths: string[] = require(path.join(this.config.extRoot, "package.json"))["contributes"]["markdown.previewStyles"];
            styles = stylePaths.map((p: string) => {
                const fileUri: vscode.Uri = vscode.Uri.file(path.join(this.config.extRoot, p));
                return webview ? webview.asWebviewUri(fileUri) : fileUri.with({ scheme: "vscode-resource" });
            });
        } catch (error) {
            leetCodeChannel.appendLine("[Error] Fail to load built-in markdown style file.");
        }
        return styles.map((style: vscode.Uri) => `<link rel="stylesheet" type="text/css" href="${style.toString()}">`).join(os.EOL);
    }

    private getSettingsStyles(): string {
        return [
            `<style>`,
            `body {`,
            `    ${this.config.fontFamily ? `font-family: ${this.config.fontFamily};` : ``}`,
            `    ${isNaN(this.config.fontSize) ? `` : `font-size: ${this.config.fontSize}px;`}`,
            `    ${isNaN(this.config.lineHeight) ? `` : `line-height: ${this.config.lineHeight};`}`,
            `}`,
            `</style>`,
        ].join(os.EOL);
    }

    private initEngine(): MarkdownIt {
        const md: MarkdownIt = new MarkdownIt({
            html: true,
            linkify: true,
            typographer: true,
            highlight: (code: string, lang?: string): string => {
                return this.highlightCode(code, lang);
            },
        });

        this.addCodeBlockHighlight(md);
        this.addImageUrlCompletion(md);
        this.addLinkValidator(md);
        return md;
    }

    private addCodeBlockHighlight(md: MarkdownIt): void {
        const codeBlock: MarkdownIt.TokenRender = md.renderer.rules["code_block"];
        // tslint:disable-next-line:typedef
        md.renderer.rules["code_block"] = (tokens, idx, options, env, self) => {
            if (tokens.some((token: any) => token.type === "fence")) {
                return codeBlock(tokens, idx, options, env, self);
            }
            const highlighted: string = options.highlight(tokens[idx].content, env && env.lang);
            return [
                `<pre><code ${self.renderAttrs(tokens[idx])} >`,
                highlighted || md.utils.escapeHtml(tokens[idx].content),
                "</code></pre>",
            ].join(os.EOL);
        };
    }

    private addImageUrlCompletion(md: MarkdownIt): void {
        const image: MarkdownIt.TokenRender = md.renderer.rules["image"];
        // tslint:disable-next-line:typedef
        md.renderer.rules["image"] = (tokens, idx, options, env, self) => {
            const imageSrc: string[] | undefined = tokens[idx].attrs.find((value: string[]) => value[0] === "src");
            if (imageSrc && imageSrc[1].startsWith("//")) {
                imageSrc[1] = `https:${imageSrc[1]}`;
            } else if (env && env.host && imageSrc && imageSrc[1].startsWith("/")) {
                imageSrc[1] = `${env.host}${imageSrc[1]}`;
            }
            return image(tokens, idx, options, env, self);
        };
    }

    private addLinkValidator(md: MarkdownIt): void {
        const validateLink: (link: string) => boolean = md.validateLink;
        md.validateLink = (link: string): boolean => {
            return validateLink(link) || link.startsWith("file:");
        };
    }
}

// tslint:disable-next-line: max-classes-per-file
class MarkdownConfiguration {

    public readonly extRoot: string; // root path of vscode built-in markdown extension
    public readonly lineHeight: number;
    public readonly fontSize: number;
    public readonly fontFamily: string;

    public constructor() {
        const markdownConfig: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("markdown", null);
        this.extRoot = path.join(vscode.env.appRoot, "extensions", "markdown-language-features");
        this.lineHeight = Math.max(0.6, +markdownConfig.get<number>("preview.lineHeight", NaN));
        this.fontSize = Math.max(8, +markdownConfig.get<number>("preview.fontSize", NaN));
        this.fontFamily = this.resolveFontFamily(markdownConfig);
    }

    private resolveFontFamily(config: vscode.WorkspaceConfiguration): string {
        let fontFamily: string = config.get<string>("preview.fontFamily", "");
        if (isWindows() && fontFamily === config.inspect<string>("preview.fontFamily")!.defaultValue) {
            fontFamily = `${fontFamily}, 'Microsoft Yahei UI'`;
        }
        return fontFamily;
    }
}

export const markdownEngine: MarkdownEngine = new MarkdownEngine();
