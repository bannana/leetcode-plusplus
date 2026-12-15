// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as fse from "fs-extra";
import * as path from "path";
import * as vscode from "vscode";
import { getLeetCodeEndpoint } from "../commands/plugin";
import { globalState } from "../globalState";
import { leetCodeChannel } from "../leetCodeChannel";
import { Endpoint, getUrl, IProblem, ProblemState } from "../shared";
import { LcAxios, SessionExpiredError, throwIfGraphQLError } from "../utils/httpUtils";
import { sleep } from "../utils/toolUtils";
import { IGraphQLQuestionData, problemMetaService } from "./problemMetaService";
import { ratingService } from "./ratingService";
import { solutionService } from "./solutionService";

export interface IJudgeResult {
    isSubmit: boolean;
    ok: boolean;
    statusMsg: string;
    lang: string;
    runtime: string;
    runtimePercentile?: number;
    memory: string;
    memoryPercentile?: number;
    passed: number;
    total: number;
    testcase: string;
    answer: string[];
    expectedAnswer: string[];
    stdout: string[];
    errors: string[];
    compareResult?: string;
    problemId: string;
    problemTitle?: string;
}

export interface ISessionInfo {
    id: number;
    name: string;
    is_active: boolean;
    ac_questions: number;
    submitted_questions: number;
    total_acs: number;
    total_submitted: number;
}

const LEVEL_TO_DIFFICULTY: Record<number, string> = {
    1: "Easy",
    2: "Medium",
    3: "Hard",
};

const STATUS_CODE_TO_NAME: Record<number, string> = {
    10: "Accepted",
    11: "Wrong Answer",
    12: "Memory Limit Exceeded",
    13: "Output Limit Exceeded",
    14: "Time Limit Exceeded",
    15: "Runtime Error",
    16: "Internal Error",
    20: "Compile Error",
    21: "Unknown Error",
};

const EXT_TO_LANG: Record<string, string> = {
    ".sh": "bash",
    ".c": "c",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".cxx": "cpp",
    ".cs": "csharp",
    ".go": "golang",
    ".java": "java",
    ".js": "javascript",
    ".kt": "kotlin",
    ".sql": "mysql",
    ".php": "php",
    ".py3": "python3",
    ".rb": "ruby",
    ".rs": "rust",
    ".scala": "scala",
    ".swift": "swift",
    ".ts": "typescript",
};

class LeetCodeApiClient {
    public pollInitialDelayMs: number = 700;
    public pollIntervalMs: number = 1000;
    public retryBaseDelayMs: number = 1500;
    private context: vscode.ExtensionContext | undefined;
    private companiesMap: Record<string, string[]> = {};
    private tagsMap: Record<string, string[]> = {};
    private companiesTagsLoaded: boolean = false;
    private cachedFavoriteHash: string | undefined;
    private questionDetailCache: Map<string, IGraphQLQuestionData> = new Map();

    public initialize(context: vscode.ExtensionContext): void {
        this.context = context;
    }

    public clearMemoryCache(): void {
        this.questionDetailCache.clear();
        this.cachedFavoriteHash = undefined;
    }

    /**
     * Fetches the full problem list directly from LeetCode REST + GraphQL (includes algorithms, LCCI, LCP, LCR, etc.).
     */
    public async listProblems(useTranslation: boolean): Promise<IProblem[]> {
        await this.ensureCompaniesAndTags();
        const baseUrl: string = getUrl("base");
        const isCn: boolean = getLeetCodeEndpoint() === Endpoint.LeetCodeCN;

        const [allRes, translations] = await Promise.all([
            LcAxios(`${baseUrl}/api/problems/all/`, { method: "GET" }),
            isCn && useTranslation ? this.fetchCnTranslations() : Promise.resolve(new Map<string, string>()),
        ]);

        if (!allRes.data || typeof allRes.data !== "object" || !Array.isArray(allRes.data.stat_status_pairs)) {
            throw new Error("获取题库接口返回数据格式异常，请检查网络或重新登录。");
        }
        // Parity with vsc-leetcode-cli (leetcode.js:93): empty user_name means cookie expired
        if (globalState.getCookie() && (!allRes.data.user_name || String(allRes.data.user_name).trim().length === 0)) {
            throw new SessionExpiredError("登录状态已过期，请重新登录 Leetcode++。");
        }

        const pairs: any[] = allRes.data.stat_status_pairs;
        const problems: IProblem[] = [];

        for (const pair of pairs) {
            const stat = pair?.stat;
            if (!stat || stat.question__hide) {
                continue;
            }
            const fid: string = stat.frontend_question_id !== undefined ? String(stat.frontend_question_id).trim() : "";
            const backendId: string = stat.question_id !== undefined ? String(stat.question_id).trim() : "";
            const slug: string = String(stat.question__title_slug || "").trim().toLowerCase();
            if (!fid && !slug) {
                continue;
            }

            const totalAcs: number = Number(stat.total_acs || 0);
            const totalSubmitted: number = Number(stat.total_submitted || 0);
            const passRate: string = totalSubmitted > 0 ? `${((totalAcs / totalSubmitted) * 100).toFixed(1)} %` : "0.0 %";

            const translatedName: string | undefined = translations.get(backendId);
            const name: string = (translatedName || stat.question__title || slug || fid).trim();

            problems.push({
                id: fid || slug,
                backendId,
                slug,
                name,
                isFavorite: Boolean(pair.is_favor),
                locked: Boolean(pair.paid_only),
                state: this.parseStatus(pair.status),
                difficulty: LEVEL_TO_DIFFICULTY[pair.difficulty?.level] || "Unknown",
                passRate,
                companies: this.companiesMap[fid] || ["Unknown"],
                tags: this.tagsMap[fid] || ["Unknown"],
                rating: ratingService.getRatingById(fid) ?? ratingService.getRatingBySlug(slug),
            });
        }

        // Order by numeric id ascending (classic LeetCode order), with non-numeric (LCP/LCR/面试题) after
        problems.sort((a: IProblem, b: IProblem) => {
            const na: number = Number(a.id);
            const nb: number = Number(b.id);
            const aNum: boolean = !isNaN(na) && /^\d+$/.test(a.id);
            const bNum: boolean = !isNaN(nb) && /^\d+$/.test(b.id);
            if (aNum && bNum) {
                return na - nb;
            }
            if (aNum) { return -1; }
            if (bNum) { return 1; }
            return a.id.localeCompare(b.id);
        });

        return problems;
    }

    /**
     * Fetches full question detail (statement, tags, code snippets, sample testcases) via GraphQL.
     */
    public async getQuestionDetail(problemId: string, knownSlug?: string): Promise<IGraphQLQuestionData> {
        const slug: string | undefined =
            knownSlug ||
            problemMetaService.getById(problemId)?.slug ||
            ratingService.getSlugById(problemId) ||
            (await solutionService.resolveSlug(problemId));

        if (!slug) {
            throw new Error(`无法解析题目 [${problemId}] 对应的题目标识 (slug)。`);
        }

        const cacheKey: string = `${getLeetCodeEndpoint()}:${slug}`;
        const cached: IGraphQLQuestionData | undefined = this.questionDetailCache.get(cacheKey);
        if (cached) {
            return cached;
        }

        const graphqlUrl: string = getUrl("userGraphql");
        const baseUrl: string = getUrl("base");
        const res = await LcAxios(
            graphqlUrl,
            {
                method: "POST",
                headers: { referer: `${baseUrl}/problems/${slug}/description/` },
                data: {
                    operationName: "questionData",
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
                            sampleTestCase
                            exampleTestcases
                            enableRunCode
                            topicTags { name slug translatedName }
                            codeSnippets { lang langSlug code }
                        }
                    }`,
                    variables: { titleSlug: slug },
                },
            },
            false
        );

        const q: IGraphQLQuestionData | undefined = res.data?.data?.question;
        if (!q || !q.titleSlug) {
            throwIfGraphQLError(res.data, `获取题目 [${problemId}] 详情失败`);
            throw new Error(`未能获取题目 [${problemId}] 详情 (${slug})。`);
        }
        if (q.isPaidOnly && !q.content && !q.translatedContent && (!q.codeSnippets || q.codeSnippets.length === 0)) {
            throw new Error(`题目 [${problemId}] 为力扣会员专享题，当前账号未开通会员或登录已过期。`);
        }
        this.questionDetailCache.set(cacheKey, q);
        return q;
    }

    /**
     * Generates a clean code file template from GraphQL question data.
     */
    public buildCodeFileContent(
        qData: IGraphQLQuestionData,
        problemId: string,
        language: string,
        includeDescriptionInComment: boolean,
        useTranslation: boolean
    ): string {
        const snippets = qData.codeSnippets || [];
        const match =
            snippets.find((s) => s.langSlug === language) ||
            snippets.find((s) => language === "golang" && s.langSlug === "go") ||
            snippets.find((s) => language === "python3" && s.langSlug === "python");

        if (!match) {
            const supported: string = snippets.map((s) => s.langSlug).join(", ");
            throw new Error(`本题暂不支持语言 "${language}"。可用语言: ${supported}`);
        }

        const c: string = this.getLineCommentPrefix(language);
        const appName: string = getLeetCodeEndpoint() === Endpoint.LeetCodeCN ? "leetcode.cn" : "leetcode";
        const fid: string = qData.questionFrontendId || problemId;
        const title: string = (useTranslation && qData.translatedTitle) ? qData.translatedTitle : (qData.title || fid);

        const lines: string[] = [
            `${c}`,
            `${c} @lc app=${appName} id=${fid} lang=${language}`,
            `${c}`,
            `${c} [${fid}] ${title}`,
        ];

        if (includeDescriptionInComment) {
            const rawHtml: string = (useTranslation && qData.translatedContent)
                ? qData.translatedContent
                : (qData.content || qData.translatedContent || "");
            const plainText: string = this.htmlToPlainText(rawHtml);
            lines.push(`${c}`);
            for (const textLine of plainText.split(/\r?\n/)) {
                lines.push(`${c} ${textLine}`);
            }
        }

        lines.push(`${c}`, "", `${c} @lc code=start`, match.code, `${c} @lc code=end`, "");
        return lines.join("\n");
    }

    /**
     * Runs test cases directly via LeetCode interpret_solution + check polling.
     */
    public async testSolution(filePath: string, customTestCase?: string): Promise<IJudgeResult> {
        const { problemId, language, code } = await this.parseCodeFile(filePath);
        const qData: IGraphQLQuestionData = await this.getQuestionDetail(problemId);
        // Parity with vsc-leetcode-cli (test.js:66): guard non-testable questions
        if (qData.enableRunCode === false) {
            throw new Error("本题不支持在线运行测试用例，请直接提交 (Submit)。");
        }
        const dataInput: string =
            customTestCase !== undefined
                ? customTestCase
                : (qData.exampleTestcases || qData.sampleTestCase || "");
        // Parity with vsc-leetcode-cli (test.js:72): never send empty data_input
        if (!dataInput || !dataInput.trim()) {
            throw new Error("未获取到可用测试用例，请选择手动输入测试用例后再试。");
        }

        const apiLang: string = this.resolveApiLanguageSlug(qData, language);
        const baseUrl: string = getUrl("base");
        const submitUrl: string = `${baseUrl}/problems/${qData.titleSlug}/interpret_solution/`;
        const referer: string = `${baseUrl}/problems/${qData.titleSlug}/description/`;

        const taskResp = await this.postWithRetry(submitUrl, {
            lang: apiLang,
            question_id: String(qData.questionId),
            typed_code: code,
            data_input: dataInput,
            test_mode: false,
        }, referer);

        const interpretId: string | undefined = taskResp.interpret_id;
        if (!interpretId) {
            throw new Error(taskResp.error || "未能启动测试判题任务。");
        }

        const actualRaw = await this.pollCheckResult(baseUrl, interpretId, referer);
        let expectedRaw: any;
        const hasExpectedInActual: boolean =
            Array.isArray(actualRaw.expected_code_answer) && actualRaw.expected_code_answer.length > 0;
        if (taskResp.interpret_expected_id && !hasExpectedInActual) {
            expectedRaw = await this.pollCheckResult(baseUrl, taskResp.interpret_expected_id, referer);
        }

        return this.formatJudgeResult(actualRaw, expectedRaw, {
            isSubmit: false,
            problemId: qData.questionFrontendId || problemId,
            problemTitle: qData.translatedTitle || qData.title,
            fallbackLang: apiLang,
            fallbackTestcase: dataInput,
        });
    }

    /**
     * Submits solution directly via LeetCode submit + check polling.
     */
    public async submitSolution(filePath: string): Promise<IJudgeResult> {
        const { problemId, language, code } = await this.parseCodeFile(filePath);
        const qData: IGraphQLQuestionData = await this.getQuestionDetail(problemId);

        const apiLang: string = this.resolveApiLanguageSlug(qData, language);
        const baseUrl: string = getUrl("base");
        const submitUrl: string = `${baseUrl}/problems/${qData.titleSlug}/submit/`;
        const referer: string = `${baseUrl}/problems/${qData.titleSlug}/description/`;

        const taskResp = await this.postWithRetry(submitUrl, {
            lang: apiLang,
            question_id: String(qData.questionId),
            typed_code: code,
            judge_type: "large",
            test_mode: false,
        }, referer);

        const submissionId: string | undefined = taskResp.submission_id ? String(taskResp.submission_id) : undefined;
        if (!submissionId) {
            throw new Error(taskResp.error || "提交失败，未返回 submission_id。");
        }

        const rawResult = await this.pollCheckResult(baseUrl, submissionId, referer);
        return this.formatJudgeResult(rawResult, undefined, {
            isSubmit: true,
            problemId: qData.questionFrontendId || problemId,
            problemTitle: qData.translatedTitle || qData.title,
            fallbackLang: apiLang,
            fallbackTestcase: "",
        });
    }

    /**
     * Adds or removes a problem from the user's default LeetCode favorite list.
     */
    public async toggleFavorite(node: IProblem, addToFavorite: boolean): Promise<void> {
        const favoriteIdHash: string = await this.getDefaultFavoriteHash();
        let backendId: string | undefined = node.backendId;
        if (!backendId) {
            const qData: IGraphQLQuestionData = await this.getQuestionDetail(node.id, node.slug);
            backendId = qData.questionId;
        }
        const graphqlUrl: string = getUrl("userGraphql");
        const operationName: string = addToFavorite ? "addQuestionToFavorite" : "removeQuestionFromFavorite";
        const res = await LcAxios(graphqlUrl, {
            method: "POST",
            data: {
                operationName,
                query: `mutation ${operationName}($favoriteIdHash: String!, $questionId: String!) {
                    ${operationName}(favoriteIdHash: $favoriteIdHash, questionId: $questionId) {
                        ok
                        error
                    }
                }`,
                variables: { favoriteIdHash, questionId: String(backendId) },
            },
        });
        const payload = res.data?.data?.[operationName];
        if (!payload?.ok) {
            this.cachedFavoriteHash = undefined;
            throwIfGraphQLError(res.data, "更新收藏状态失败");
            throw new Error(payload?.error || "更新收藏状态失败。");
        }
    }

    public async listSessions(): Promise<ISessionInfo[]> {
        const res = await LcAxios(`${getUrl("base")}/session/`, { method: "POST", data: {} });
        return this.extractSessionsOrThrow(res.data, "获取会话列表");
    }

    public async activateSession(sessionId: number): Promise<ISessionInfo[]> {
        const res = await LcAxios(`${getUrl("base")}/session/`, {
            method: "PUT",
            data: { func: "activate", target: sessionId },
        });
        return this.extractSessionsOrThrow(res.data, "切换会话");
    }

    public async createSession(name: string): Promise<ISessionInfo[]> {
        const res = await LcAxios(`${getUrl("base")}/session/`, {
            method: "PUT",
            data: { func: "create", name },
        });
        return this.extractSessionsOrThrow(res.data, "创建会话");
    }

    public async deleteSession(sessionId: number): Promise<ISessionInfo[]> {
        const res = await LcAxios(`${getUrl("base")}/session/`, {
            method: "DELETE",
            data: { target: sessionId },
        });
        return this.extractSessionsOrThrow(res.data, "删除会话");
    }

    private extractSessionsOrThrow(data: any, action: string): ISessionInfo[] {
        if (!data || typeof data !== "object" || !Array.isArray(data.sessions)) {
            throw new Error(`${action}失败（当前站点接口返回非预期数据或登录已过期）。`);
        }
        return data.sessions;
    }

    private resolveApiLanguageSlug(qData: IGraphQLQuestionData, language: string): string {
        const snippets = qData.codeSnippets || [];
        if (snippets.length === 0) {
            return language;
        }
        const exact = snippets.find((s) => s.langSlug === language);
        if (exact) {
            return exact.langSlug;
        }
        if (language === "golang") {
            const goMatch = snippets.find((s) => s.langSlug === "go");
            if (goMatch) { return goMatch.langSlug; }
        } else if (language === "go") {
            const golangMatch = snippets.find((s) => s.langSlug === "golang");
            if (golangMatch) { return golangMatch.langSlug; }
        } else if (language === "python3") {
            const pyMatch = snippets.find((s) => s.langSlug === "python");
            if (pyMatch) { return pyMatch.langSlug; }
        }
        return language;
    }

    private async getDefaultFavoriteHash(): Promise<string> {
        if (this.cachedFavoriteHash) {
            return this.cachedFavoriteHash;
        }

        // 1. Primary: GraphQL favoritesLists (works on both leetcode.cn and leetcode.com)
        try {
            const res = await LcAxios(getUrl("userGraphql"), {
                method: "POST",
                data: {
                    query: `query favoritesLists {
                        favoritesLists {
                            allFavorites {
                                idHash
                                name
                                isPublicFavorite
                            }
                        }
                    }`,
                    variables: {},
                },
            });
            const allFavs: any[] = res.data?.data?.favoritesLists?.allFavorites || [];
            if (allFavs.length > 0) {
                const preferred =
                    allFavs.find((f: any) => /^(favorite|收藏夹|默认收藏夹)$/i.test(String(f?.name || "").trim())) ||
                    allFavs[0];
                if (preferred?.idHash) {
                    this.cachedFavoriteHash = String(preferred.idHash);
                    return this.cachedFavoriteHash;
                }
            }
        } catch (err: any) {
            leetCodeChannel.appendLine(`[Favorite] GraphQL favoritesLists failed: ${err?.message || err}`);
        }

        // 2. Fallback: REST /list/api/questions (supports both array and { favorites: { private_favorites } })
        const baseUrl: string = getUrl("base");
        const restRes = await LcAxios(`${baseUrl}/list/api/questions`, { method: "GET" });
        const raw: any = restRes.data;
        let lists: any[] = [];
        if (Array.isArray(raw)) {
            lists = raw;
        } else if (raw?.favorites) {
            const priv: any[] = Array.isArray(raw.favorites.private_favorites) ? raw.favorites.private_favorites : [];
            const pub: any[] = Array.isArray(raw.favorites.public_favorites) ? raw.favorites.public_favorites : [];
            lists = [...priv, ...pub];
        }
        const defaultList = lists.find((x: any) => x?.is_default) || lists[0];
        const hash: string | undefined = defaultList?.id_hash || defaultList?.idHash;
        if (!hash) {
            throw new Error("未能获取力扣默认收藏夹（请先在力扣网页端确认至少存在一个收藏夹）。");
        }
        this.cachedFavoriteHash = String(hash);
        return this.cachedFavoriteHash;
    }

    private async postWithRetry(url: string, body: any, referer: string): Promise<any> {
        let delayMs: number = this.retryBaseDelayMs;
        for (let attempt: number = 0; attempt < 4; attempt++) {
            try {
                const res = await LcAxios(url, {
                    method: "POST",
                    headers: { referer },
                    data: body,
                    validateStatus: (s: number) => s < 500,
                });
                if (res.status === 401 || res.status === 403) {
                    throw new SessionExpiredError(`登录状态已过期或无权限（HTTP ${res.status}），请重新登录 Leetcode++。`);
                }
                if (
                    res.status === 429 ||
                    (typeof res.data?.error === "string" && /too soon|frequency|rate limit/i.test(res.data.error))
                ) {
                    if (attempt < 3) {
                        await sleep(delayMs);
                        delayMs += this.retryBaseDelayMs;
                        continue;
                    }
                    throw new Error("提交频率受限，请稍后重试。");
                }
                if (res.status >= 400) {
                    throw new Error(res.data?.error || `请求失败 (HTTP ${res.status})`);
                }
                if (res.data?.error) {
                    throw new Error(String(res.data.error));
                }
                return res.data;
            } catch (err: any) {
                if (attempt === 3 || !/too soon|429/i.test(err?.message || "")) {
                    throw err;
                }
                await sleep(delayMs);
                delayMs += this.retryBaseDelayMs;
            }
        }
        throw new Error("提交频率受限，请稍后重试。");
    }

    private async pollCheckResult(baseUrl: string, id: string, referer: string): Promise<any> {
        const checkUrl: string = `${baseUrl}/submissions/detail/${id}/check/`;
        let consecutiveTransientErrors: number = 0;

        for (let i: number = 0; i < 60; i++) {
            await sleep(i === 0 ? this.pollInitialDelayMs : this.pollIntervalMs);
            let res: any;
            try {
                res = await LcAxios(checkUrl, {
                    method: "GET",
                    headers: { referer },
                    validateStatus: (s: number) => s < 500,
                });
            } catch (err: any) {
                if (err instanceof SessionExpiredError || err?.isSessionExpired) {
                    throw err;
                }
                consecutiveTransientErrors++;
                if (consecutiveTransientErrors > 3) {
                    throw err;
                }
                continue;
            }

            if (res.status === 401 || res.status === 403) {
                throw new SessionExpiredError(`登录状态已过期（HTTP ${res.status}），请重新登录 Leetcode++。`);
            }
            if (res.status === 429 || res.status >= 400) {
                consecutiveTransientErrors++;
                if (consecutiveTransientErrors > 3) {
                    throw new Error(`轮询判题结果失败 (HTTP ${res.status})`);
                }
                continue;
            }
            consecutiveTransientErrors = 0;
            const data = res.data;
            if (data && data.state === "SUCCESS") {
                return data;
            }
            if (data && data.state === "FAILURE") {
                throw new Error(data.status_msg || "力扣判题服务返回异常 (FAILURE)，请稍后重试。");
            }
        }
        throw new Error("判题超时，请稍后在网页提交记录中查看结果。");
    }

    private formatJudgeResult(
        raw: any,
        expectedRaw: any | undefined,
        meta: {
            isSubmit: boolean;
            problemId: string;
            problemTitle?: string;
            fallbackLang: string;
            fallbackTestcase: string;
        }
    ): IJudgeResult {
        const errors: string[] = [];
        const addErr = (val: any): void => {
            if (typeof val === "string" && val.trim().length > 0 && !errors.includes(val.trim())) {
                errors.push(val.trim());
            }
        };
        // Prefer full_compile_error / full_runtime_error over short duplicates
        if (raw) {
            addErr(raw.full_compile_error || raw.compile_error);
            addErr(raw.full_runtime_error || raw.runtime_error);
            for (const [key, val] of Object.entries(raw)) {
                if (
                    /_error$/.test(key) &&
                    key !== "compile_error" &&
                    key !== "full_compile_error" &&
                    key !== "runtime_error" &&
                    key !== "full_runtime_error"
                ) {
                    addErr(val);
                }
            }
        }

        const toLines = (v: any): string[] => {
            if (v === undefined || v === null) { return []; }
            if (Array.isArray(v)) { return v.map((x) => String(x)); }
            const s: string = String(v);
            return s.length > 0 ? s.split("\n") : [];
        };

        let answer: string[];
        let expectedAnswer: string[];
        let stdout: string[];
        if (!meta.isSubmit) {
            answer = toLines(raw.code_answer);
            const rawExpected =
                Array.isArray(raw.expected_code_answer) && raw.expected_code_answer.length > 0
                    ? raw.expected_code_answer
                    : expectedRaw?.code_answer;
            expectedAnswer = toLines(rawExpected);

            const stdList = toLines(raw.std_output_list);
            const codeOut = toLines(raw.code_output);
            stdout = stdList.some((s) => s.trim().length > 0) ? stdList : codeOut;
        } else {
            answer = toLines(raw.code_output);
            expectedAnswer = toLines(raw.expected_output);
            stdout = toLines(raw.std_output);
        }
        // Do not render an empty Stdout box when LeetCode returns ["", ""]
        if (stdout.every((s) => s.trim().length === 0)) {
            stdout = [];
        }

        const statusMsg: string =
            raw.status_msg ||
            STATUS_CODE_TO_NAME[Number(raw.status_code)] ||
            (raw.run_success ? "Accepted" : "Failed");
        const passed: number = Number(raw.total_correct ?? 0);
        const total: number = Number(raw.total_testcases ?? 0);

        let ok: boolean = Boolean(raw.run_success) && errors.length === 0;
        if (meta.isSubmit) {
            ok = ok && statusMsg === "Accepted" && (total === 0 || passed === total);
        } else {
            if (typeof raw.compare_result === "string" && raw.compare_result.length > 0) {
                ok = ok && !raw.compare_result.includes("0");
            } else if (raw.correct_answer !== undefined) {
                ok = ok && Boolean(raw.correct_answer);
            } else if (expectedAnswer.length > 0 && answer.length > 0) {
                ok = ok && answer.join("\n").trim() === expectedAnswer.join("\n").trim();
            }
        }

        const testcase: string = String(raw.input || raw.last_testcase || meta.fallbackTestcase || "").trim();

        return {
            isSubmit: meta.isSubmit,
            ok,
            statusMsg,
            lang: raw.pretty_lang || raw.lang || meta.fallbackLang,
            runtime: raw.status_runtime || "N/A",
            runtimePercentile: typeof raw.runtime_percentile === "number" ? raw.runtime_percentile : undefined,
            memory: raw.status_memory || "N/A",
            memoryPercentile: typeof raw.memory_percentile === "number" ? raw.memory_percentile : undefined,
            passed,
            total,
            testcase,
            answer,
            expectedAnswer,
            stdout,
            errors,
            compareResult: typeof raw.compare_result === "string" ? raw.compare_result : undefined,
            problemId: meta.problemId,
            problemTitle: meta.problemTitle,
        };
    }

    public async parseCodeFile(filePath: string): Promise<{ problemId: string; language: string; code: string }> {
        const content: string = await fse.readFile(filePath, "utf8");
        const headerMatch: RegExpMatchArray | null = content.match(/@lc\s+app=.*?\bid\s*=\s*(.+?)\s+lang\s*=\s*([^\s]+)/);

        let problemId: string = headerMatch ? headerMatch[1].trim() : "";
        let language: string = headerMatch ? headerMatch[2].trim() : "";

        // Parity with vsc-leetcode-cli (file.js:metaByName): fallback to filename & extension when @lc header is absent
        if (!problemId || !language) {
            const baseName: string = path.basename(filePath);
            const ext: string = path.extname(baseName).toLowerCase();
            if (!problemId) {
                const dotIdx: number = baseName.indexOf(".");
                if (dotIdx > 0) {
                    problemId = baseName.slice(0, dotIdx).trim();
                }
            }
            if (!language) {
                if (ext === ".py") {
                    const defaultLang: string = vscode.workspace
                        .getConfiguration("leetcodepp")
                        .get<string>("defaultLanguage", "python3");
                    language = defaultLang === "python" ? "python" : "python3";
                } else if (EXT_TO_LANG[ext]) {
                    language = EXT_TO_LANG[ext];
                }
            }
        }

        if (!problemId || !language) {
            throw new Error("未在当前文件中找到 @lc 元数据头，且无法从文件名推断题号与语言。");
        }

        // Extract code strictly between @lc code=start and @lc code=end
        const lines: string[] = content.split(/\r?\n/);
        let startIdx: number = -1;
        let endIdx: number = -1;
        for (let i: number = 0; i < lines.length; i++) {
            if (lines[i].includes("@lc code=start")) {
                startIdx = i + 1;
            } else if (lines[i].includes("@lc code=end")) {
                endIdx = i;
                break;
            }
        }
        const code: string =
            startIdx >= 0 && endIdx >= startIdx
                ? lines.slice(startIdx, endIdx).join("\n")
                : content;

        return { problemId, language, code };
    }

    private async fetchCnTranslations(): Promise<Map<string, string>> {
        const map: Map<string, string> = new Map();
        try {
            const res = await LcAxios(
                getUrl("userGraphql"),
                {
                    method: "POST",
                    data: {
                        operationName: "getQuestionTranslation",
                        query: `query getQuestionTranslation($lang: String) {
                            translations: allAppliedQuestionTranslations(lang: $lang) {
                                title
                                questionId
                            }
                        }`,
                        variables: {},
                    },
                },
                false
            );
            const list: any[] = res.data?.data?.translations || [];
            for (const item of list) {
                if (item?.questionId && item?.title) {
                    map.set(String(item.questionId), String(item.title));
                }
            }
        } catch (err: any) {
            leetCodeChannel.appendLine(`[API] Failed to fetch CN translations: ${err?.message || err}`);
        }
        return map;
    }

    private async ensureCompaniesAndTags(): Promise<void> {
        if (this.companiesTagsLoaded || !this.context) {
            return;
        }
        try {
            const filePath: string = this.context.asAbsolutePath(
                path.join("resources", "studyplans", "companies-tags.json")
            );
            if (await fse.pathExists(filePath)) {
                const data = await fse.readJson(filePath);
                this.companiesMap = data.companies || {};
                this.tagsMap = data.tags || {};
            }
        } catch (err: any) {
            leetCodeChannel.appendLine(`[API] Failed to load companies-tags.json: ${err?.message || err}`);
        }
        this.companiesTagsLoaded = true;
    }

    private parseStatus(status: any): ProblemState {
        if (status === "ac") {
            return ProblemState.AC;
        }
        if (status === "notac") {
            return ProblemState.NotAC;
        }
        return ProblemState.Unknown;
    }

    private getLineCommentPrefix(language: string): string {
        switch (language) {
            case "python":
            case "python3":
            case "ruby":
            case "bash":
                return "#";
            case "mysql":
                return "--";
            default:
                return "//";
        }
    }

    private htmlToPlainText(html: string): string {
        return html
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<\/p>/gi, "\n\n")
            .replace(/<\/li>/gi, "\n")
            .replace(/<li[^>]*>/gi, "- ")
            .replace(/<[^>]+>/g, "")
            .replace(/&nbsp;/g, " ")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&amp;/g, "&")
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
    }
}

export const leetCodeApiClient: LeetCodeApiClient = new LeetCodeApiClient();
