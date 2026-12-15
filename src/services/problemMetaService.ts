// Copyright (c) Leetcode++ Contributors.
// Licensed under the MIT license.

import axios from "axios";
import * as fse from "fs-extra";
import * as path from "path";
import * as vscode from "vscode";
import { leetCodeChannel } from "../leetCodeChannel";

export interface IProblemMeta {
    id: string; // frontend_question_id, e.g. "1", "LCP 68", "面试题 17.05"
    slug: string;
    title: string;
    difficulty: "Easy" | "Medium" | "Hard" | "";
    locked: boolean;
}

export interface IGraphQLQuestionData {
    questionId: string;
    questionFrontendId: string;
    title: string;
    titleSlug: string;
    translatedTitle?: string;
    content?: string;
    translatedContent?: string;
    difficulty: string;
    likes: number;
    dislikes: number;
    isPaidOnly: boolean;
    categoryTitle?: string;
    sampleTestCase?: string;
    exampleTestcases?: string;
    enableRunCode?: boolean;
    topicTags: Array<{ name: string; slug: string; translatedName?: string }>;
    codeSnippets: Array<{ lang: string; langSlug: string; code: string }>;
}

const PROBLEMS_ALL_CN_URL: string = "https://leetcode.cn/api/problems/all/";
const GRAPHQL_CN_URL: string = "https://leetcode.cn/graphql/";

const LEVEL_TO_DIFFICULTY: Record<number, "Easy" | "Medium" | "Hard"> = {
    1: "Easy",
    2: "Medium",
    3: "Hard",
};

class ProblemMetaService {
    private context: vscode.ExtensionContext | undefined;
    private idToMeta: Map<string, IProblemMeta> = new Map();
    private slugToMeta: Map<string, IProblemMeta> = new Map();

    public async initialize(context: vscode.ExtensionContext): Promise<void> {
        this.context = context;
        await this.loadFromCache();
        if (this.idToMeta.size === 0) {
            await this.fetchRemoteAndCache().catch((err: any) => {
                leetCodeChannel.appendLine(`[ProblemMeta] Initial fetch failed: ${err?.message || err}`);
            });
        } else {
            // Refresh silently in background to pick up newly released problems
            this.fetchRemoteAndCache().catch(() => { /* ignore background refresh errors */ });
        }
    }

    public async refresh(forceRemote: boolean = false): Promise<boolean> {
        if (forceRemote || this.idToMeta.size === 0) {
            return await this.fetchRemoteAndCache();
        }
        return true;
    }

    public getById(id: string): IProblemMeta | undefined {
        return this.idToMeta.get(String(id || "").trim());
    }

    public getBySlug(slug: string): IProblemMeta | undefined {
        return this.slugToMeta.get(String(slug || "").trim().toLowerCase());
    }

    public getCount(): number {
        return this.idToMeta.size;
    }

    public async fetchQuestionDataBySlug(titleSlug: string): Promise<IGraphQLQuestionData> {
        const res = await axios.post(
            GRAPHQL_CN_URL,
            {
                query: `query questionData($titleSlug: String!) {
                    question(titleSlug: $titleSlug) {
                        questionId
                        questionFrontendId
                        title
                        titleSlug
                        translatedTitle
                        content
                        translatedContent
                        difficulty
                        likes
                        dislikes
                        isPaidOnly
                        categoryTitle
                        topicTags { name slug translatedName }
                        codeSnippets { lang langSlug code }
                    }
                }`,
                variables: { titleSlug },
            },
            {
                timeout: 15000,
                headers: {
                    "Content-Type": "application/json",
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                    Referer: "https://leetcode.cn/",
                },
            }
        );

        const q: IGraphQLQuestionData | undefined = res.data?.data?.question;
        if (!q || !q.titleSlug) {
            throw new Error(`无法从力扣获取题目详情 (${titleSlug})`);
        }
        return q;
    }

    private getCacheFilePath(): string | undefined {
        return this.context ? path.join(this.context.globalStorageUri.fsPath, "problems-meta-cache.json") : undefined;
    }

    private populate(list: IProblemMeta[]): void {
        this.idToMeta.clear();
        this.slugToMeta.clear();
        for (const item of list) {
            if (!item) {
                continue;
            }
            if (item.id) {
                this.idToMeta.set(item.id, item);
            }
            if (item.slug) {
                this.slugToMeta.set(item.slug.toLowerCase(), item);
            }
        }
    }

    private getBundledSnapshotPath(): string | undefined {
        return this.context
            ? this.context.asAbsolutePath(path.join("resources", "studyplans", "problems-meta-snapshot.json"))
            : undefined;
    }

    private async loadFromCache(): Promise<void> {
        const cachePath: string | undefined = this.getCacheFilePath();
        if (cachePath && (await fse.pathExists(cachePath))) {
            try {
                const raw: IProblemMeta[] = await fse.readJson(cachePath);
                if (Array.isArray(raw) && raw.length > 0) {
                    this.populate(raw);
                    return;
                }
            } catch (err: any) {
                leetCodeChannel.appendLine(`[ProblemMeta] Failed to read cache: ${err?.message || err}`);
            }
        }
        const bundledPath: string | undefined = this.getBundledSnapshotPath();
        if (bundledPath && (await fse.pathExists(bundledPath))) {
            try {
                const raw: IProblemMeta[] = await fse.readJson(bundledPath);
                if (Array.isArray(raw) && raw.length > 0) {
                    this.populate(raw);
                }
            } catch (err: any) {
                leetCodeChannel.appendLine(`[ProblemMeta] Failed to read bundled snapshot: ${err?.message || err}`);
            }
        }
    }

    private async fetchRemoteAndCache(): Promise<boolean> {
        try {
            const res = await axios.get(PROBLEMS_ALL_CN_URL, {
                timeout: 20000,
                headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
            });
            const pairs: any[] = res.data?.stat_status_pairs || [];
            if (pairs.length === 0) {
                return false;
            }

            const list: IProblemMeta[] = [];
            for (const pair of pairs) {
                const stat = pair?.stat;
                if (!stat) {
                    continue;
                }
                const id: string = stat.frontend_question_id !== undefined ? String(stat.frontend_question_id).trim() : "";
                const slug: string = String(stat.question__title_slug || "").trim().toLowerCase();
                if (!id && !slug) {
                    continue;
                }
                const level: number = pair?.difficulty?.level;
                list.push({
                    id,
                    slug,
                    title: String(stat.question__title || slug || id).trim(),
                    difficulty: LEVEL_TO_DIFFICULTY[level] || "",
                    locked: Boolean(pair?.paid_only),
                });
            }

            this.populate(list);
            const cachePath: string | undefined = this.getCacheFilePath();
            if (cachePath) {
                await fse.ensureDir(path.dirname(cachePath));
                await fse.writeJson(cachePath, list);
            }
            leetCodeChannel.appendLine(`[ProblemMeta] Synced metadata for ${list.length} problems.`);
            return true;
        } catch (err: any) {
            leetCodeChannel.appendLine(`[ProblemMeta] Failed to fetch problems/all: ${err?.message || err}`);
            return false;
        }
    }
}

export const problemMetaService: ProblemMetaService = new ProblemMetaService();
