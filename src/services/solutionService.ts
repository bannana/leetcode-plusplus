// Copyright (c) Leetcode++ Contributors.
// Licensed under the MIT license.

import axios from "axios";
import { getLeetCodeEndpoint } from "../commands/plugin";
import { globalState } from "../globalState";
import { leetCodeChannel } from "../leetCodeChannel";
import { Endpoint } from "../shared";
import { extractCsrfToken, getAxiosProxyConfig, throwIfGraphQLError } from "../utils/httpUtils";
import { ratingService } from "./ratingService";

export type SolutionSourceKind = "official" | "0x3f" | "top-voted";

export interface ISolutionArticle {
    problemId: string;
    problemTitle: string;
    questionSlug: string;
    articleSlug: string;
    title: string;
    author: string;
    authorUsername: string;
    sourceKind: SolutionSourceKind;
    content: string;
    url: string;
    updationDate?: string;
}

const GRAPHQL_CN_URL: string = "https://leetcode.cn/graphql/";
const PROBLEMS_ALL_CN_URL: string = "https://leetcode.cn/api/problems/all/";

const DEFAULT_HEADERS: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    Referer: "https://leetcode.cn/",
};

class SolutionService {
    private idToSlugMap: Map<string, string> = new Map();
    private slugToIdMap: Map<string, string> = new Map();
    private problemMapLoaded: boolean = false;

    public async resolveSlug(problemId: string, knownSlug?: string): Promise<string | undefined> {
        if (knownSlug) {
            return knownSlug.trim().toLowerCase();
        }
        const trimmedId: string = String(problemId).trim();

        // 1. Check ratingService cache (fast, already in memory)
        const ratingSlug: string | undefined = ratingService.getSlugById(trimmedId);
        if (ratingSlug) {
            return ratingSlug;
        }

        // 2. Check our full leetcode.cn problem map
        if (!this.problemMapLoaded) {
            await this.loadProblemSlugMap();
        }
        const mapped: string | undefined = this.idToSlugMap.get(trimmedId);
        if (mapped) {
            return mapped;
        }

        // 3. Fallback: GraphQL search by frontendQuestionId
        try {
            const res = await axios.post(
                GRAPHQL_CN_URL,
                {
                    query: `query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
                        problemsetQuestionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
                            questions { frontendQuestionId titleSlug }
                        }
                    }`,
                    variables: {
                        categorySlug: "",
                        limit: 50,
                        skip: 0,
                        filters: { searchKeywords: trimmedId },
                    },
                },
                { timeout: 15000, headers: DEFAULT_HEADERS, ...getAxiosProxyConfig(GRAPHQL_CN_URL) }
            );
            const questions: any[] = res.data?.data?.problemsetQuestionList?.questions || [];
            const exact = questions.find((q: any) => String(q.frontendQuestionId).trim() === trimmedId);
            if (exact?.titleSlug) {
                this.idToSlugMap.set(trimmedId, exact.titleSlug);
                return exact.titleSlug;
            }
        } catch (err: any) {
            leetCodeChannel.appendLine(`[Solution] GraphQL slug lookup failed for ${trimmedId}: ${err?.message || err}`);
        }

        return undefined;
    }

    /**
     * Fetches the best solution for a problem from leetcode.cn:
     *   1. Official Solution (byLeetcode === true)
     *   2. Fallback (13b): 0x3F (endlesscheng) solution if available
     *   3. Fallback (13b): Top-voted visible Chinese solution
     */
    public async fetchBestSolution(
        problemId: string,
        problemTitle: string,
        knownSlug?: string
    ): Promise<ISolutionArticle> {
        const questionSlug: string | undefined = await this.resolveSlug(problemId, knownSlug);
        if (!questionSlug) {
            throw new Error(`无法解析题目 [${problemId}] 对应的力扣题目标识 (slug)。`);
        }

        // Query DEFAULT order first (official & pinned solutions appear at the top)
        const defaultEdges: any[] = await this.querySolutionList(questionSlug, "DEFAULT", 20);

        let selected: any = defaultEdges.find((n: any) => n && n.byLeetcode && n.canSee !== false);
        let sourceKind: SolutionSourceKind = "official";

        if (!selected) {
            // Try 0x3F (endlesscheng) in default list
            selected = defaultEdges.find(
                (n: any) => n && n.canSee !== false && String(n.author?.username || "").toLowerCase() === "endlesscheng"
            );
            sourceKind = "0x3f";
        }

        if (!selected) {
            // Query MOST_UPVOTE for best community fallback
            const topEdges: any[] = await this.querySolutionList(questionSlug, "MOST_UPVOTE", 15);
            const ox3fInTop = topEdges.find(
                (n: any) => n && n.canSee !== false && String(n.author?.username || "").toLowerCase() === "endlesscheng"
            );
            if (ox3fInTop) {
                selected = ox3fInTop;
                sourceKind = "0x3f";
            } else {
                selected =
                    topEdges.find((n: any) => n && n.canSee !== false) ||
                    defaultEdges.find((n: any) => n && n.canSee !== false);
                sourceKind = "top-voted";
            }
        }

        if (!selected || !selected.slug) {
            throw new Error(`题目 [${problemId}] ${problemTitle} 暂无可用的中文题解。`);
        }

        const article = await this.querySolutionArticle(selected.slug);
        if (!article || !article.content) {
            throw new Error(`未能加载题解正文 (${selected.slug})。`);
        }

        const authorUsername: string = article.author?.username || selected.author?.username || "";
        const authorDisplay: string =
            article.byLeetcode || sourceKind === "official"
                ? "力扣官方题解"
                : article.author?.profile?.realName || authorUsername || "力扣用户";

        return {
            problemId,
            problemTitle,
            questionSlug,
            articleSlug: article.slug || selected.slug,
            title: article.title || selected.title || problemTitle,
            author: authorDisplay,
            authorUsername,
            sourceKind: article.byLeetcode ? "official" : sourceKind,
            content: article.content,
            url: `https://leetcode.cn/problems/${questionSlug}/solutions/${article.slug || selected.slug}/`,
        };
    }

    private async loadProblemSlugMap(): Promise<void> {
        try {
            const res = await axios.get(PROBLEMS_ALL_CN_URL, {
                timeout: 15000,
                headers: { "User-Agent": DEFAULT_HEADERS["User-Agent"] },
                ...getAxiosProxyConfig(PROBLEMS_ALL_CN_URL),
            });
            const pairs: any[] = res.data?.stat_status_pairs || [];
            for (const pair of pairs) {
                const stat = pair?.stat;
                if (stat?.frontend_question_id && stat?.question__title_slug) {
                    const fid: string = String(stat.frontend_question_id).trim();
                    const slug: string = String(stat.question__title_slug).trim().toLowerCase();
                    this.idToSlugMap.set(fid, slug);
                    this.slugToIdMap.set(slug, fid);
                }
            }
            this.problemMapLoaded = true;
            leetCodeChannel.appendLine(`[Solution] Loaded ${this.idToSlugMap.size} leetcode.cn problem slugs.`);
        } catch (err: any) {
            leetCodeChannel.appendLine(`[Solution] Failed to load problems/all map: ${err?.message || err}`);
        }
    }

    private getCnHeaders(): Record<string, string> {
        const headers: Record<string, string> = { ...DEFAULT_HEADERS };
        if (getLeetCodeEndpoint() === Endpoint.LeetCodeCN) {
            const cookie: string | undefined = globalState.getCookie();
            if (cookie) {
                headers.Cookie = cookie;
                const csrf: string | undefined = extractCsrfToken(cookie);
                if (csrf) {
                    headers["x-csrftoken"] = csrf;
                }
            }
        }
        return headers;
    }

    private async querySolutionList(questionSlug: string, orderBy: string, first: number): Promise<any[]> {
        const res = await axios.post(
            GRAPHQL_CN_URL,
            {
                query: `query questionSolutionArticles($questionSlug: String!, $skip: Int, $first: Int, $orderBy: SolutionArticleOrderBy) {
                    questionSolutionArticles(questionSlug: $questionSlug, skip: $skip, first: $first, orderBy: $orderBy) {
                        edges {
                            node {
                                title
                                slug
                                byLeetcode
                                canSee
                                hitCount
                                author {
                                    username
                                    profile { realName }
                                }
                            }
                        }
                    }
                }`,
                variables: { questionSlug, skip: 0, first, orderBy },
            },
            { timeout: 15000, headers: this.getCnHeaders(), ...getAxiosProxyConfig(GRAPHQL_CN_URL) }
        );
        const edges: any[] = res.data?.data?.questionSolutionArticles?.edges || [];
        if (edges.length === 0) {
            throwIfGraphQLError(res.data, "查询题解列表失败");
        }
        return edges.map((e: any) => e?.node).filter(Boolean);
    }

    private async querySolutionArticle(articleSlug: string): Promise<any> {
        const res = await axios.post(
            GRAPHQL_CN_URL,
            {
                query: `query solutionArticle($slug: String!) {
                    solutionArticle(slug: $slug) {
                        title
                        slug
                        content
                        byLeetcode
                        author {
                            username
                            profile { realName }
                        }
                    }
                }`,
                variables: { slug: articleSlug },
            },
            { timeout: 15000, headers: this.getCnHeaders(), ...getAxiosProxyConfig(GRAPHQL_CN_URL) }
        );
        if (!res.data?.data?.solutionArticle) {
            throwIfGraphQLError(res.data, "加载题解正文失败");
        }
        return res.data?.data?.solutionArticle;
    }
}

export const solutionService: SolutionService = new SolutionService();
