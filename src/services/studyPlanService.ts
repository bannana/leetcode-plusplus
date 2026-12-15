// Copyright (c) Leetcode++ Contributors.
// Licensed under the MIT license.

import axios from "axios";
import * as fse from "fs-extra";
import * as path from "path";
import * as vscode from "vscode";
import { leetCodeChannel } from "../leetCodeChannel";
import {
    I0x3FTopicLink,
    IStudyPlan,
    parseDiscussMarkdown,
    parseIndexPostFor0x3FLinks,
    parseLocalJsonStudyPlan,
    STUDY_PLAN_SCHEMA_VERSION,
} from "./studyPlanParser";

export const OX3F_INDEX_URL: string =
    "https://leetcode.cn/discuss/post/3141566/ru-he-ke-xue-shua-ti-by-endlesscheng-q3yd/";

interface IDiscussPostResult {
    title: string;
    content: string;
    canonicalUrl: string;
}

class StudyPlanService {
    private context: vscode.ExtensionContext | undefined;
    private ox3fPlans: IStudyPlan[] = [];
    private customPlans: IStudyPlan[] = [];

    public async initialize(context: vscode.ExtensionContext): Promise<void> {
        this.context = context;
        await this.load0x3FPlans();
        await this.loadCustomPlans();
    }

    public get0x3FPlans(): IStudyPlan[] {
        return this.ox3fPlans;
    }

    public getCustomPlans(): IStudyPlan[] {
        return this.customPlans;
    }

    public getAllPlans(): IStudyPlan[] {
        return [...this.ox3fPlans, ...this.customPlans];
    }

    public getPlanById(planId: string): IStudyPlan | undefined {
        return this.ox3fPlans.find((p) => p.id === planId) || this.customPlans.find((p) => p.id === planId);
    }

    /**
     * Fetches a LeetCode CN discussion post by URL.
     * Supports both:
     *   - https://leetcode.cn/circle/discuss/<uuid>/
     *   - https://leetcode.cn/discuss/post/<topicId>/<slug>/
     */
    public async fetchDiscussPost(rawUrl: string): Promise<IDiscussPostResult> {
        const url: string = rawUrl.trim();
        const circleMatch: RegExpMatchArray | null = url.match(/leetcode\.cn\/circle\/discuss\/([a-zA-Z0-9]+)/);
        if (circleMatch) {
            return await this.fetchByQaUuid(circleMatch[1], url);
        }

        const postMatch: RegExpMatchArray | null = url.match(/leetcode\.cn\/discuss\/post\/(\d+)/);
        if (postMatch) {
            return await this.fetchByNextDataHtml(url);
        }

        throw new Error("不支持的链接格式，请粘贴力扣中国站讨论区链接（leetcode.cn/discuss/post/... 或 leetcode.cn/circle/discuss/...）");
    }

    /**
     * Syncs all 0x3F study plans live from the index post (3141566) and all its topic sub-posts.
     */
    public async refresh0x3FPlans(
        progress?: vscode.Progress<{ message?: string; increment?: number }>
    ): Promise<number> {
        progress?.report({ message: "正在获取灵神总题单索引..." });
        const indexPost: IDiscussPostResult = await this.fetchDiscussPost(OX3F_INDEX_URL);
        const topicLinks: I0x3FTopicLink[] = parseIndexPostFor0x3FLinks(indexPost.content);

        if (topicLinks.length === 0) {
            throw new Error("未能从灵神索引帖中解析到专题链接。");
        }

        const parsedPlans: IStudyPlan[] = [];
        const step: number = Math.floor(80 / topicLinks.length);

        for (const topic of topicLinks) {
            progress?.report({ message: `正在同步: ${topic.shortTitle}`, increment: step });
            try {
                const post: IDiscussPostResult = topic.uuid
                    ? await this.fetchByQaUuid(topic.uuid, topic.url)
                    : await this.fetchDiscussPost(topic.url);
                const plan: IStudyPlan = parseDiscussMarkdown(post.content, {
                    id: `0x3f-${topic.index}`,
                    title: topic.shortTitle,
                    sourceType: "builtin-0x3f",
                    sourceUrl: topic.url,
                });
                if (plan.sections.length > 0 || plan.problems.length > 0) {
                    parsedPlans.push(plan);
                }
            } catch (err: any) {
                leetCodeChannel.appendLine(`[StudyPlan] Failed to sync ${topic.shortTitle}: ${err?.message || err}`);
                // Keep previous cached version of this topic if available
                const prev: IStudyPlan | undefined = this.ox3fPlans.find(
                    (p) => p.sourceUrl === topic.url || p.id === `0x3f-${topic.index}`
                );
                if (prev) {
                    parsedPlans.push(prev);
                }
            }
        }

        if (parsedPlans.length > 0) {
            this.ox3fPlans = parsedPlans;
            await this.save0x3FCache();
        }

        return parsedPlans.length;
    }

    public async addCustomDiscussPlan(url: string, customTitle?: string): Promise<IStudyPlan> {
        const post: IDiscussPostResult = await this.fetchDiscussPost(url);
        const id: string = `custom-url-${Date.now()}`;
        const plan: IStudyPlan = parseDiscussMarkdown(post.content, {
            id,
            title: customTitle?.trim() || post.title || "自定义讨论区题单",
            sourceType: "discuss-url",
            sourceUrl: post.canonicalUrl,
        });
        if (plan.sections.length === 0 && plan.problems.length === 0) {
            throw new Error("未能从该讨论区帖子中解析到任何力扣题目链接。");
        }
        this.customPlans.push(plan);
        await this.saveCustomPlans();
        return plan;
    }

    public async refreshCustomPlan(planId: string): Promise<IStudyPlan | undefined> {
        const idx: number = this.customPlans.findIndex((p) => p.id === planId);
        if (idx < 0) {
            return undefined;
        }
        const existing: IStudyPlan = this.customPlans[idx];
        if (!existing.sourceUrl) {
            throw new Error("本地导入的题单不支持在线刷新，请重新导入文件。");
        }
        const post: IDiscussPostResult = await this.fetchDiscussPost(existing.sourceUrl);
        const updated: IStudyPlan = parseDiscussMarkdown(post.content, {
            id: existing.id,
            title: existing.title,
            sourceType: "discuss-url",
            sourceUrl: existing.sourceUrl,
        });
        if (updated.sections.length === 0 && updated.problems.length === 0) {
            throw new Error("刷新失败：未能从原链接中解析到题目。");
        }
        this.customPlans[idx] = updated;
        await this.saveCustomPlans();
        return updated;
    }

    public async importLocalStudyPlan(filePath: string): Promise<IStudyPlan[]> {
        const ext: string = path.extname(filePath).toLowerCase();
        const baseName: string = path.basename(filePath, ext);
        const rawText: string = await fse.readFile(filePath, "utf8");
        const baseId: string = `custom-local-${Date.now()}`;

        let imported: IStudyPlan[] = [];
        if (ext === ".json") {
            const parsedJson: any = JSON.parse(rawText);
            imported = parseLocalJsonStudyPlan(parsedJson, baseName, baseId);
        } else {
            // Markdown or plain text
            const plan: IStudyPlan = parseDiscussMarkdown(rawText, {
                id: baseId,
                title: baseName,
                sourceType: "local-file",
                sourceUrl: filePath,
            });
            if (plan.sections.length > 0 || plan.problems.length > 0) {
                imported = [plan];
            }
        }

        if (imported.length === 0) {
            throw new Error("未能从该文件中解析到有效题单内容。");
        }

        this.customPlans.push(...imported);
        await this.saveCustomPlans();
        return imported;
    }

    public async removeCustomPlan(planId: string): Promise<void> {
        this.customPlans = this.customPlans.filter((p) => p.id !== planId);
        await this.saveCustomPlans();
    }

    public exportPlanToMarkdown(plan: IStudyPlan): string {
        const lines: string[] = [`# ${plan.title}`, ""];
        if (plan.sourceUrl) {
            lines.push(`> Source: ${plan.sourceUrl}`, "");
        }
        if (plan.introMarkdown) {
            lines.push(plan.introMarkdown, "");
        }

        const formatProblem = (p: { id: string; slug: string; title: string; parsedRating?: number; note?: string; isPremiumHint?: boolean }): string => {
            const label: string = p.id ? `${p.id}. ${p.title}` : p.title;
            const url: string = p.slug ? `https://leetcode.cn/problems/${p.slug}/` : "";
            const link: string = url ? `[${label}](${url})` : label;
            const extras: string[] = [];
            if (p.parsedRating !== undefined) {
                extras.push(String(p.parsedRating));
            }
            if (p.note) {
                extras.push(`（${p.note}）`);
            } else if (p.isPremiumHint) {
                extras.push("（会员题）");
            }
            return `- ${link}${extras.length ? " " + extras.join(" ") : ""}`;
        };

        for (const p of plan.problems || []) {
            lines.push(formatProblem(p));
        }
        if ((plan.problems || []).length > 0) {
            lines.push("");
        }

        const walkSections = (sections: IStudyPlan["sections"], depth: number): void => {
            const hashes: string = "#".repeat(Math.min(6, depth));
            for (const sec of sections || []) {
                lines.push(`${hashes} ${sec.title}`, "");
                if (sec.introMarkdown) {
                    lines.push(sec.introMarkdown, "");
                }
                for (const p of sec.problems || []) {
                    lines.push(formatProblem(p));
                }
                if ((sec.problems || []).length > 0) {
                    lines.push("");
                }
                walkSections(sec.sections, depth + 1);
            }
        };

        walkSections(plan.sections, 2);
        return lines.join("\n");
    }

    private async fetchByQaUuid(uuid: string, originalUrl: string): Promise<IDiscussPostResult> {
        const res = await axios.post(
            "https://leetcode.cn/graphql/",
            {
                query: "query qaQuestion($uuid: ID!) { qaQuestion(uuid: $uuid) { uuid topicId title content slug } }",
                variables: { uuid },
            },
            {
                timeout: 20000,
                headers: {
                    "Content-Type": "application/json",
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                    Referer: "https://leetcode.cn/",
                },
            }
        );

        const qa = res.data?.data?.qaQuestion;
        if (!qa || !qa.content) {
            // Fallback to HTML fetch (handles redirect from /circle/discuss/<uuid> to /discuss/post/...)
            return await this.fetchByNextDataHtml(originalUrl);
        }
        return {
            title: qa.title || uuid,
            content: qa.content,
            canonicalUrl: originalUrl,
        };
    }

    private async fetchByNextDataHtml(url: string): Promise<IDiscussPostResult> {
        const res = await axios.get<string>(url, {
            timeout: 20000,
            responseType: "text",
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                Accept: "text/html,application/xhtml+xml",
                Referer: "https://leetcode.cn/",
            },
        });
        const html: string = res.data;
        const nextDataMatch: RegExpMatchArray | null = html.match(
            /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/
        );
        if (!nextDataMatch) {
            throw new Error(`无法从页面中提取讨论区数据: ${url}`);
        }
        const nextData: any = JSON.parse(nextDataMatch[1]);
        const queries: any[] = nextData?.props?.pageProps?.dehydratedState?.queries || [];
        for (const q of queries) {
            const qa = q?.state?.data?.qaQuestion;
            if (qa && typeof qa.content === "string" && qa.content.length > 0) {
                return {
                    title: qa.title || "讨论区题单",
                    content: qa.content,
                    canonicalUrl: url,
                };
            }
        }
        throw new Error(`未在页面数据中找到讨论区正文: ${url}`);
    }

    private get0x3FCachePath(): string | undefined {
        return this.context ? path.join(this.context.globalStorageUri.fsPath, "0x3f-cache.json") : undefined;
    }

    private getCustomPlansPath(): string | undefined {
        return this.context ? path.join(this.context.globalStorageUri.fsPath, "custom-studyplans.json") : undefined;
    }

    private getBundledSnapshotPath(): string | undefined {
        return this.context
            ? this.context.asAbsolutePath(path.join("resources", "studyplans", "0x3f-snapshot.json"))
            : undefined;
    }

    private async load0x3FPlans(): Promise<void> {
        const cachePath: string | undefined = this.get0x3FCachePath();
        if (cachePath && (await fse.pathExists(cachePath))) {
            try {
                const cached: IStudyPlan[] = await fse.readJson(cachePath);
                const hasLatestSchema: boolean =
                    Array.isArray(cached) &&
                    cached.length > 0 &&
                    cached.every((p: IStudyPlan) => (p.schemaVersion || 0) >= STUDY_PLAN_SCHEMA_VERSION);
                if (hasLatestSchema) {
                    this.ox3fPlans = cached;
                    return;
                }
                leetCodeChannel.appendLine("[StudyPlan] Upgrading legacy 0x3f cache to schema v2 (with section intros).");
            } catch (err: any) {
                leetCodeChannel.appendLine(`[StudyPlan] Failed to read 0x3f cache: ${err?.message || err}`);
            }
        }
        const snapshotPath: string | undefined = this.getBundledSnapshotPath();
        if (snapshotPath && (await fse.pathExists(snapshotPath))) {
            try {
                const bundled: IStudyPlan[] = await fse.readJson(snapshotPath);
                if (Array.isArray(bundled) && bundled.length > 0) {
                    this.ox3fPlans = bundled;
                }
            } catch (err: any) {
                leetCodeChannel.appendLine(`[StudyPlan] Failed to read bundled 0x3f snapshot: ${err?.message || err}`);
            }
        }
    }

    private async save0x3FCache(): Promise<void> {
        const cachePath: string | undefined = this.get0x3FCachePath();
        if (!cachePath) {
            return;
        }
        await fse.ensureDir(path.dirname(cachePath));
        await fse.writeJson(cachePath, this.ox3fPlans, { spaces: 2 });
    }

    private async loadCustomPlans(): Promise<void> {
        const filePath: string | undefined = this.getCustomPlansPath();
        if (filePath && (await fse.pathExists(filePath))) {
            try {
                const data: IStudyPlan[] = await fse.readJson(filePath);
                if (Array.isArray(data)) {
                    this.customPlans = data;
                }
            } catch (err: any) {
                leetCodeChannel.appendLine(`[StudyPlan] Failed to read custom study plans: ${err?.message || err}`);
            }
        }
    }

    private async saveCustomPlans(): Promise<void> {
        const filePath: string | undefined = this.getCustomPlansPath();
        if (!filePath) {
            return;
        }
        await fse.ensureDir(path.dirname(filePath));
        await fse.writeJson(filePath, this.customPlans, { spaces: 2 });
    }
}

export const studyPlanService: StudyPlanService = new StudyPlanService();
