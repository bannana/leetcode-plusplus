// HTTP-level CLI Parity Mock Test Suite for Leetcode++ v2.0.0
// Spins up a real local HTTP server mimicking LeetCode CN/US REST & GraphQL endpoints
// and verifies exact parity with vsc-leetcode-cli@2.8.1 across normal, edge, and failure cases.

const assert = require("assert");
const fse = require("fs-extra");
const http = require("http");
const Module = require("module");
const os = require("os");
const path = require("path");

const mockConfig = {
    endpoint: "leetcode-cn",
    useEndpointTranslation: true,
    defaultLanguage: "python3",
};

const origLoad = Module._load;
Module._load = function (req, parent, isMain) {
    if (req === "vscode") {
        const noop = () => ({ dispose: () => {} });
        return {
            env: { appName: "VSCode", appRoot: ".", language: "zh-cn" },
            ConfigurationTarget: { Global: 1, Workspace: 2 },
            Uri: {
                file: (p) => ({ fsPath: p, scheme: "file", toString: () => p }),
                from: (o) => o,
                parse: (s) => ({ toString: () => s }),
            },
            Range: class { constructor(sl, sc, el, ec) { this.start = { line: sl, character: sc }; this.end = { line: el, character: ec }; } },
            CodeLens: class { constructor(range, command) { this.range = range; this.command = command; } },
            EventEmitter: class { constructor() { this.event = noop; } fire() {} dispose() {} },
            ThemeColor: class { constructor(id) { this.id = id; } },
            TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
            ViewColumn: { One: 1, Two: 2 },
            ProgressLocation: { Notification: 15 },
            workspace: {
                getConfiguration: (section) => ({
                    get: (k, d) => {
                        const key = section === "http" ? `http.${k}` : k;
                        return key in mockConfig ? mockConfig[key] : (k in mockConfig ? mockConfig[k] : d);
                    },
                    update: async (k, v) => { mockConfig[k] = v; },
                    inspect: () => ({ defaultValue: "" }),
                }),
                onDidChangeConfiguration: noop,
                onDidSaveTextDocument: noop,
                workspaceFolders: [],
            },
            window: {
                createOutputChannel: () => ({ appendLine: () => {}, append: () => {}, show: () => {}, dispose: () => {} }),
                createStatusBarItem: () => ({ show: () => {}, hide: () => {}, dispose: () => {} }),
                onDidChangeActiveTextEditor: noop,
                showInformationMessage: async () => undefined,
                showWarningMessage: async () => undefined,
                showErrorMessage: async () => undefined,
                withProgress: async (_opt, fn) => await fn({ report: () => {} }),
                createWebviewPanel: (_vt, title) => ({
                    title,
                    webview: { cspSource: "vscode-resource:", html: "", asWebviewUri: (u) => u, onDidReceiveMessage: noop },
                    onDidDispose: noop,
                    reveal: () => {},
                    dispose: () => {},
                }),
            },
            commands: { executeCommand: async () => {} },
            languages: { registerCodeLensProvider: noop },
        };
    }
    return origLoad.apply(this, arguments);
};

// Ensure localhost mock requests bypass any system HTTP_PROXY
process.env.NO_PROXY = "127.0.0.1,localhost";
process.env.no_proxy = "127.0.0.1,localhost";
delete process.env.HTTP_PROXY;
delete process.env.HTTPS_PROXY;
delete process.env.http_proxy;
delete process.env.https_proxy;

function startMockServer(handlerRef) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const chunks = [];
            req.on("data", (c) => chunks.push(c));
            req.on("end", () => {
                const rawBody = Buffer.concat(chunks).toString("utf8");
                let jsonBody = undefined;
                if (rawBody) {
                    try { jsonBody = JSON.parse(rawBody); } catch { /* non-json */ }
                }
                handlerRef.current(req, res, jsonBody, rawBody);
            });
        });
        server.listen(0, "127.0.0.1", () => {
            const addr = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
        });
    });
}

function sendJson(res, status, obj, extraHeaders = {}) {
    res.writeHead(status, { "Content-Type": "application/json", ...extraHeaders });
    res.end(JSON.stringify(obj));
}

async function runParityTests() {
    const handlerRef = { current: () => {} };
    const { server, baseUrl } = await startMockServer(handlerRef);

    const shared = require("../out/src/shared");
    const { globalState } = require("../out/src/globalState");
    const { leetCodeApiClient } = require("../out/src/services/leetCodeApiClient");
    const { isSessionExpiredError, getAxiosProxyConfig } = require("../out/src/utils/httpUtils");
    const { leetCodeSubmissionProvider } = require("../out/src/webview/leetCodeSubmissionProvider");

    // Point CN & US endpoints to our local mock server
    shared.urlsCn.base = baseUrl;
    shared.urlsCn.graphql = `${baseUrl}/graphql`;
    shared.urlsCn.userGraphql = `${baseUrl}/graphql/`;
    shared.urls.base = baseUrl;
    shared.urls.graphql = `${baseUrl}/graphql`;
    shared.urls.userGraphql = `${baseUrl}/graphql`;

    // Speed up polling & retries for fast deterministic tests
    leetCodeApiClient.pollInitialDelayMs = 10;
    leetCodeApiClient.pollIntervalMs = 10;
    leetCodeApiClient.retryBaseDelayMs = 15;

    // Initialize globalState with in-memory secret store
    const secretsMap = new Map();
    const mementoMap = new Map();
    await globalState.initialize({
        secrets: {
            get: async (k) => secretsMap.get(k),
            store: async (k, v) => { secretsMap.set(k, v); },
            delete: async (k) => { secretsMap.delete(k); },
        },
        globalState: {
            get: (k) => mementoMap.get(k),
            update: async (k, v) => { if (v === undefined) mementoMap.delete(k); else mementoMap.set(k, v); },
        },
        globalStorageUri: { fsPath: os.tmpdir() },
        asAbsolutePath: (rel) => path.join(__dirname, "..", rel),
        extensionPath: path.join(__dirname, ".."),
    });
    await globalState.setCookie("csrftoken=csrf_init; LEETCODE_SESSION=sess_valid_123");

    const tmpDir = await fse.mkdtemp(path.join(os.tmpdir(), "lcpp-parity-"));
    let passed = 0;
    const test = async (name, fn) => {
        leetCodeApiClient.clearMemoryCache();
        await globalState.setCookie("csrftoken=csrf_init; LEETCODE_SESSION=sess_valid_123");
        await fn();
        passed++;
        console.log(`  [PASS] ${name}`);
    };

    console.log("Running Leetcode++ v2.0.0 HTTP Mock CLI Parity Suite...\n");

    try {
        // 1. listProblems: normal CN + translations + hidden filter + numeric/LCCI order + Set-Cookie rotation
        await test("listProblems: CN translations, hidden filter, sorting, zero-submit passRate & Set-Cookie CSRF rotation", async () => {
            const seenHeaders = [];
            handlerRef.current = (req, res, body) => {
                seenHeaders.push({ url: req.url, csrf: req.headers["x-csrftoken"], cookie: req.headers["cookie"], xhr: req.headers["x-requested-with"] });
                if (req.url === "/api/problems/all/") {
                    return sendJson(
                        res,
                        200,
                        {
                            user_name: "bannana",
                            stat_status_pairs: [
                                {
                                    stat: { question_id: 1000033, frontend_question_id: "面试题 17.05", question__title: "Find Longest Subarray LCCI", question__title_slug: "find-longest-subarray-lcci", question__hide: false, total_acs: 0, total_submitted: 0 },
                                    status: "notac",
                                    difficulty: { level: 2 },
                                    paid_only: false,
                                    is_favor: true,
                                },
                                {
                                    stat: { question_id: 10, frontend_question_id: "10", question__title: "Hidden One", question__title_slug: "hidden-one", question__hide: true, total_acs: 1, total_submitted: 2 },
                                    status: null,
                                    difficulty: { level: 3 },
                                    paid_only: false,
                                    is_favor: false,
                                },
                                {
                                    stat: { question_id: 1, frontend_question_id: "1", question__title: "Two Sum", question__title_slug: "two-sum", question__hide: false, total_acs: 500, total_submitted: 1000 },
                                    status: "ac",
                                    difficulty: { level: 1 },
                                    paid_only: false,
                                    is_favor: false,
                                },
                            ],
                        },
                        { "Set-Cookie": ["csrftoken=csrf_rotated_999; Path=/; Secure"] }
                    );
                }
                if (req.url === "/graphql/" && body?.operationName === "getQuestionTranslation") {
                    return sendJson(res, 200, {
                        data: {
                            translations: [
                                { questionId: "1", title: "两数之和" },
                                { questionId: "1000033", title: "字母与数字" },
                            ],
                        },
                    });
                }
                sendJson(res, 404, { error: "not found" });
            };

            const problems = await leetCodeApiClient.listProblems(true);
            assert.strictEqual(problems.length, 2, "Hidden problem must be skipped");
            assert.strictEqual(problems[0].id, "1");
            assert.strictEqual(problems[0].name, "两数之和");
            assert.strictEqual(problems[0].passRate, "50.0 %");
            assert.strictEqual(problems[0].state, shared.ProblemState.AC);
            assert.strictEqual(problems[1].id, "面试题 17.05");
            assert.strictEqual(problems[1].name, "字母与数字");
            assert.strictEqual(problems[1].passRate, "0.0 %");
            assert.strictEqual(problems[1].isFavorite, true);

            const allCall = seenHeaders.find((h) => h.url === "/api/problems/all/");
            assert.strictEqual(allCall.csrf, "csrf_init");
            assert.strictEqual(allCall.xhr, "XMLHttpRequest");

            // Give fire-and-forget mergeSetCookies a tick to persist
            await new Promise((r) => setTimeout(r, 20));
            assert(globalState.getCookie().includes("csrftoken=csrf_rotated_999"), "Set-Cookie must auto-rotate csrftoken");
        });

        // 2. listProblems: expired session (user_name: "")
        await test("listProblems: empty user_name throws SessionExpiredError (CLI leetcode.js:93 parity)", async () => {
            handlerRef.current = (req, res) => {
                if (req.url === "/api/problems/all/") {
                    return sendJson(res, 200, { user_name: "", stat_status_pairs: [] });
                }
                sendJson(res, 200, { data: { translations: [] } });
            };
            let caught;
            try {
                await leetCodeApiClient.listProblems(false);
            } catch (err) {
                caught = err;
            }
            assert(caught && isSessionExpiredError(caught), "Must throw SessionExpiredError when user_name is empty");
        });

        // 3. Silent 302 redirect to /accounts/login/ returning HTML 200
        await test("LcAxios: silent 302 -> 200 /accounts/login/ HTML redirect throws SessionExpiredError", async () => {
            handlerRef.current = (req, res) => {
                if (req.url === "/session/") {
                    res.writeHead(302, { Location: `${baseUrl}/accounts/login/?next=/session/` });
                    return res.end();
                }
                if (req.url.startsWith("/accounts/login/")) {
                    res.writeHead(200, { "Content-Type": "text/html" });
                    return res.end("<!DOCTYPE html><html><body>Login</body></html>");
                }
                sendJson(res, 404, {});
            };
            let caught;
            try {
                await leetCodeApiClient.activateSession(1);
            } catch (err) {
                caught = err;
            }
            assert(caught && isSessionExpiredError(caught), "Session redirect to login must throw SessionExpiredError");
        });

        // 4. testSolution: multi-case special judge pass + blank std_output_list suppressed
        await test("testSolution: multi-case special judge (compare_result='11') & empty std_output_list suppressed", async () => {
            const codeFile = path.join(tmpDir, "1.two-sum.cpp");
            await fse.writeFile(codeFile, "// @lc app=leetcode.cn id=1 lang=cpp\n// @lc code=start\nclass Solution {};\n// @lc code=end\n");

            let pollCount = 0;
            let receivedBody = null;
            handlerRef.current = (req, res, body) => {
                if (req.url === "/graphql/") {
                    return sendJson(res, 200, {
                        data: {
                            question: {
                                questionId: "1",
                                questionFrontendId: "1",
                                title: "Two Sum",
                                titleSlug: "two-sum",
                                translatedTitle: "两数之和",
                                difficulty: "Easy",
                                likes: 100,
                                dislikes: 0,
                                isPaidOnly: false,
                                enableRunCode: true,
                                sampleTestCase: "[2,7,11,15]\n9",
                                exampleTestcases: "[2,7,11,15]\n9\n[3,2,4]\n6",
                                topicTags: [],
                                codeSnippets: [{ lang: "C++", langSlug: "cpp", code: "class Solution {};" }],
                            },
                        },
                    });
                }
                if (req.url === "/problems/two-sum/interpret_solution/") {
                    receivedBody = body;
                    return sendJson(res, 200, { interpret_id: "runcode_100", interpret_expected_id: "runcode_exp_100" });
                }
                if (req.url === "/submissions/detail/runcode_100/check/") {
                    pollCount++;
                    if (pollCount === 1) { return sendJson(res, 200, { state: "PENDING" }); }
                    if (pollCount === 2) { return sendJson(res, 200, { state: "STARTED" }); }
                    return sendJson(res, 200, {
                        state: "SUCCESS",
                        run_success: true,
                        status_msg: "Accepted",
                        compare_result: "11",
                        code_answer: ["[1,0]", "[2,1]"], // Unordered special judge pass!
                        expected_code_answer: ["[0,1]", "[1,2]"],
                        std_output_list: ["", ""], // Must NOT render empty Stdout box
                        status_runtime: "4 ms",
                        status_memory: "10.2 MB",
                    });
                }
                sendJson(res, 404, {});
            };

            const res = await leetCodeApiClient.testSolution(codeFile);
            assert.strictEqual(receivedBody.question_id, "1");
            assert.strictEqual(receivedBody.lang, "cpp");
            assert.strictEqual(receivedBody.test_mode, false);
            assert.strictEqual(res.ok, true);
            assert.strictEqual(res.compareResult, "11");
            assert.deepStrictEqual(res.stdout, [], "Blank std_output_list must be stripped");

            leetCodeSubmissionProvider.showJudgeResult(res);
            const html = leetCodeSubmissionProvider.getWebviewContent();
            assert(!html.includes("标准输出 (Stdout)"), "Empty Stdout section must not be rendered");
            assert(!html.includes('class="lcpp-case-row lcpp-case-fail"'), "Special-judge compare_result='11' must mark all cases green");
            assert(html.includes('class="lcpp-case-row lcpp-case-pass"'));
        });

        // 5. testSolution: partial fail + empty expected_code_answer triggers interpret_expected_id poll + non-empty stdout kept
        await test("testSolution: partial fail with interpret_expected_id fallback & non-empty stdout preserved", async () => {
            const codeFile = path.join(tmpDir, "1.two-sum.cpp");
            let expectedPolled = false;
            handlerRef.current = (req, res) => {
                if (req.url === "/graphql/") {
                    return sendJson(res, 200, {
                        data: {
                            question: {
                                questionId: "1", questionFrontendId: "1", title: "Two Sum", titleSlug: "two-sum",
                                difficulty: "Easy", likes: 1, dislikes: 0, isPaidOnly: false, enableRunCode: true,
                                exampleTestcases: "[2,7]\n9\n[3,2,4]\n6", topicTags: [],
                                codeSnippets: [{ lang: "C++", langSlug: "cpp", code: "" }],
                            },
                        },
                    });
                }
                if (req.url === "/problems/two-sum/interpret_solution/") {
                    return sendJson(res, 200, { interpret_id: "act_1", interpret_expected_id: "exp_1" });
                }
                if (req.url === "/submissions/detail/act_1/check/") {
                    return sendJson(res, 200, {
                        state: "SUCCESS",
                        run_success: true,
                        status_msg: "Accepted",
                        compare_result: "10",
                        code_answer: ["[0,1]", "[0,0]"],
                        expected_code_answer: [],
                        std_output_list: ["dbg=42", ""],
                    });
                }
                if (req.url === "/submissions/detail/exp_1/check/") {
                    expectedPolled = true;
                    return sendJson(res, 200, { state: "SUCCESS", code_answer: ["[0,1]", "[1,2]"] });
                }
                sendJson(res, 404, {});
            };

            const res = await leetCodeApiClient.testSolution(codeFile);
            assert.strictEqual(expectedPolled, true, "Must poll interpret_expected_id when expected_code_answer is empty");
            assert.strictEqual(res.ok, false);
            assert.deepStrictEqual(res.expectedAnswer, ["[0,1]", "[1,2]"]);
            assert.deepStrictEqual(res.stdout, ["dbg=42", ""]);
        });

        // 6. Compile error deduplication & status_code fallback
        await test("formatJudgeResult: deduplicates compile_error vs full_compile_error & maps status_code fallback", async () => {
            const ce = leetCodeApiClient.formatJudgeResult(
                {
                    run_success: false,
                    status_code: 20,
                    compile_error: "Line 3: error: expected ';'",
                    full_compile_error: "Line 3: Char 12: error: expected ';' before '}' token\n  return 1\n          ^",
                },
                undefined,
                { isSubmit: false, problemId: "1", fallbackLang: "cpp", fallbackTestcase: "1" }
            );
            assert.strictEqual(ce.ok, false);
            assert.strictEqual(ce.statusMsg, "Compile Error");
            assert.strictEqual(ce.errors.length, 1, "Must prefer full_compile_error instead of duplicating both");
            assert(ce.errors[0].includes("before '}' token"));

            const tle = leetCodeApiClient.formatJudgeResult(
                { run_success: false, status_code: 14 },
                undefined,
                { isSubmit: true, problemId: "1", fallbackLang: "cpp", fallbackTestcase: "" }
            );
            assert.strictEqual(tle.statusMsg, "Time Limit Exceeded");
        });

        // 7. enableRunCode: false & empty testcase guards
        await test("testSolution: blocks non-testable (enableRunCode=false) & empty testcases before POST", async () => {
            const codeFile = path.join(tmpDir, "1.two-sum.cpp");
            let postHit = false;
            handlerRef.current = (req, res) => {
                if (req.url === "/graphql/") {
                    return sendJson(res, 200, {
                        data: {
                            question: {
                                questionId: "1", questionFrontendId: "1", title: "Two Sum", titleSlug: "two-sum",
                                difficulty: "Easy", likes: 1, dislikes: 0, isPaidOnly: false, enableRunCode: false,
                                exampleTestcases: "[1,2]\n3", topicTags: [],
                                codeSnippets: [{ lang: "C++", langSlug: "cpp", code: "" }],
                            },
                        },
                    });
                }
                postHit = true;
                sendJson(res, 200, {});
            };
            await assert.rejects(() => leetCodeApiClient.testSolution(codeFile), /不支持在线运行/);
            assert.strictEqual(postHit, false, "Must NOT hit interpret_solution when enableRunCode is false");

            // Now testable=true, but no exampleTestcases and customTestCase is empty
            leetCodeApiClient.clearMemoryCache();
            handlerRef.current = (req, res) => {
                if (req.url === "/graphql/") {
                    return sendJson(res, 200, {
                        data: {
                            question: {
                                questionId: "1", questionFrontendId: "1", title: "Two Sum", titleSlug: "two-sum",
                                difficulty: "Easy", likes: 1, dislikes: 0, isPaidOnly: false, enableRunCode: true,
                                exampleTestcases: "", sampleTestCase: "", topicTags: [],
                                codeSnippets: [{ lang: "C++", langSlug: "cpp", code: "" }],
                            },
                        },
                    });
                }
                postHit = true;
                sendJson(res, 200, {});
            };
            await assert.rejects(() => leetCodeApiClient.testSolution(codeFile), /未获取到可用测试用例/);
            assert.strictEqual(postHit, false, "Must NOT hit interpret_solution with empty data_input");
        });

        // 8. Rate limit 429 / "too soon" auto-retry + transient poll 502 retry
        await test("submitSolution: retries 429 / 'too soon' & recovers from transient 502 during check polling", async () => {
            const codeFile = path.join(tmpDir, "1.two-sum.go");
            await fse.writeFile(codeFile, "// @lc app=leetcode.cn id=1 lang=golang\n// @lc code=start\nfunc twoSum() {}\n// @lc code=end\n");

            let postAttempts = 0;
            let pollAttempts = 0;
            let finalSubmitPayload = null;
            handlerRef.current = (req, res, body) => {
                if (req.url === "/graphql/") {
                    return sendJson(res, 200, {
                        data: {
                            question: {
                                questionId: "1", questionFrontendId: "1", title: "Two Sum", titleSlug: "two-sum",
                                difficulty: "Easy", likes: 1, dislikes: 0, isPaidOnly: false, enableRunCode: true,
                                topicTags: [],
                                codeSnippets: [{ lang: "Go", langSlug: "golang", code: "func twoSum() {}" }],
                            },
                        },
                    });
                }
                if (req.url === "/problems/two-sum/submit/") {
                    postAttempts++;
                    finalSubmitPayload = body;
                    if (postAttempts === 1) { return sendJson(res, 429, { error: "Rate limited" }); }
                    if (postAttempts === 2) { return sendJson(res, 200, { error: "You have attempted to submit too soon" }); }
                    return sendJson(res, 200, { submission_id: 987654 });
                }
                if (req.url === "/submissions/detail/987654/check/") {
                    pollAttempts++;
                    if (pollAttempts === 1) { return sendJson(res, 502, { error: "Bad Gateway" }); }
                    if (pollAttempts === 2) { return sendJson(res, 200, { state: "STARTED" }); }
                    return sendJson(res, 200, {
                        state: "SUCCESS",
                        run_success: true,
                        status_msg: "Accepted",
                        total_correct: 63,
                        total_testcases: 63,
                        status_runtime: "0 ms",
                        runtime_percentile: 100,
                        status_memory: "4.1 MB",
                        memory_percentile: 88.2,
                    });
                }
                sendJson(res, 404, {});
            };

            const res = await leetCodeApiClient.submitSolution(codeFile);
            assert.strictEqual(postAttempts, 3, "Must retry 429 and 'too soon' automatically");
            assert.strictEqual(pollAttempts, 3, "Must survive transient 502 during polling");
            assert.strictEqual(finalSubmitPayload.judge_type, "large");
            assert.strictEqual(finalSubmitPayload.lang, "golang");
            assert.strictEqual(res.ok, true);
            assert.strictEqual(res.passed, 63);
        });

        // 9. submitSolution: 401/403 expired session & FAILURE fast-abort
        await test("submitSolution: HTTP 403 throws SessionExpiredError & state='FAILURE' aborts immediately", async () => {
            const codeFile = path.join(tmpDir, "1.two-sum.cpp");
            handlerRef.current = (req, res) => {
                if (req.url === "/graphql/") {
                    return sendJson(res, 200, {
                        data: {
                            question: {
                                questionId: "1", questionFrontendId: "1", title: "Two Sum", titleSlug: "two-sum",
                                difficulty: "Easy", likes: 1, dislikes: 0, isPaidOnly: false, topicTags: [],
                                codeSnippets: [{ lang: "C++", langSlug: "cpp", code: "" }],
                            },
                        },
                    });
                }
                if (req.url === "/problems/two-sum/submit/") {
                    return sendJson(res, 403, { error: "Forbidden" });
                }
                sendJson(res, 404, {});
            };
            let caught;
            try { await leetCodeApiClient.submitSolution(codeFile); } catch (e) { caught = e; }
            assert(caught && isSessionExpiredError(caught), "HTTP 403 on submit must throw SessionExpiredError");

            // Now test state='FAILURE' fast abort (should only poll once, not 60 times!)
            let polls = 0;
            handlerRef.current = (req, res) => {
                if (req.url === "/problems/two-sum/submit/") {
                    return sendJson(res, 200, { submission_id: 555 });
                }
                if (req.url === "/submissions/detail/555/check/") {
                    polls++;
                    return sendJson(res, 200, { state: "FAILURE", status_msg: "Internal Error" });
                }
                sendJson(res, 404, {});
            };
            await assert.rejects(() => leetCodeApiClient.submitSolution(codeFile), /Internal Error/);
            assert.strictEqual(polls, 1, "state='FAILURE' must abort on first poll instead of waiting 60s");
        });

        // 10. toggleFavorite: GraphQL primary + REST private_favorites fallback
        await test("toggleFavorite: GraphQL favoritesLists primary & REST private_favorites fallback", async () => {
            const mutationCalls = [];
            // Primary GraphQL path
            handlerRef.current = (req, res, body) => {
                if (req.url === "/graphql/" && body?.query?.includes("favoritesLists")) {
                    return sendJson(res, 200, {
                        data: {
                            favoritesLists: {
                                allFavorites: [{ idHash: "gql_hash_1", name: "Favorite", isPublicFavorite: false }],
                            },
                        },
                    });
                }
                if (req.url === "/graphql/" && body?.operationName === "addQuestionToFavorite") {
                    mutationCalls.push(body.variables);
                    return sendJson(res, 200, { data: { addQuestionToFavorite: { ok: true, error: null } } });
                }
                sendJson(res, 404, {});
            };
            await leetCodeApiClient.toggleFavorite({ id: "1", backendId: "1", slug: "two-sum", name: "Two Sum", difficulty: "Easy", passRate: "", companies: [], tags: [], isFavorite: false, locked: false, state: 3 }, true);
            assert.deepStrictEqual(mutationCalls[0], { favoriteIdHash: "gql_hash_1", questionId: "1" });

            // Fallback REST path when GraphQL favoritesLists returns empty
            leetCodeApiClient.clearMemoryCache();
            handlerRef.current = (req, res, body) => {
                if (req.url === "/graphql/" && body?.query?.includes("favoritesLists")) {
                    return sendJson(res, 200, { data: { favoritesLists: { allFavorites: [] } } });
                }
                if (req.url === "/list/api/questions") {
                    return sendJson(res, 200, {
                        user_name: "bannana",
                        favorites: {
                            private_favorites: [{ id_hash: "rest_hash_42", name: "Favorite", is_default: true }],
                            public_favorites: [],
                        },
                    });
                }
                if (req.url === "/graphql/" && body?.operationName === "removeQuestionFromFavorite") {
                    mutationCalls.push(body.variables);
                    return sendJson(res, 200, { data: { removeQuestionFromFavorite: { ok: true, error: null } } });
                }
                sendJson(res, 404, {});
            };
            await leetCodeApiClient.toggleFavorite({ id: "1", backendId: "1", slug: "two-sum", name: "Two Sum", difficulty: "Easy", passRate: "", companies: [], tags: [], isFavorite: true, locked: false, state: 3 }, false);
            assert.deepStrictEqual(mutationCalls[1], { favoriteIdHash: "rest_hash_42", questionId: "1" });
        });

        // 11. session CRUD methods & payload parity
        await test("session CRUD: list (POST), activate (PUT), create (PUT), delete (DELETE)", async () => {
            const calls = [];
            const mockSessions = [{ id: 1, name: "default", is_active: true, ac_questions: 10, submitted_questions: 12, total_acs: 15, total_submitted: 20 }];
            handlerRef.current = (req, res, body) => {
                if (req.url === "/session/") {
                    calls.push({ method: req.method, body });
                    return sendJson(res, 200, { sessions: mockSessions });
                }
                sendJson(res, 404, {});
            };

            const list = await leetCodeApiClient.listSessions();
            assert.strictEqual(list.length, 1);
            await leetCodeApiClient.activateSession(2);
            await leetCodeApiClient.createSession("Sprint 2026");
            await leetCodeApiClient.deleteSession(3);

            assert.deepStrictEqual(calls, [
                { method: "POST", body: {} },
                { method: "PUT", body: { func: "activate", target: 2 } },
                { method: "PUT", body: { func: "create", name: "Sprint 2026" } },
                { method: "DELETE", body: { target: 3 } },
            ]);
        });

        // 12. parseCodeFile filename+extension fallback (CLI file.js:metaByName parity)
        await test("parseCodeFile: filename+extension fallback when @lc header is missing", async () => {
            const cppFile = path.join(tmpDir, "1.two-sum.cpp");
            await fse.writeFile(cppFile, "class Solution { int a; };");
            const p1 = await leetCodeApiClient.parseCodeFile(cppFile);
            assert.strictEqual(p1.problemId, "1");
            assert.strictEqual(p1.language, "cpp");
            assert(p1.code.includes("class Solution"));

            const goFile = path.join(tmpDir, "209.min-subarray.go");
            await fse.writeFile(goFile, "func minSubArrayLen() int { return 0 }");
            const p2 = await leetCodeApiClient.parseCodeFile(goFile);
            assert.strictEqual(p2.problemId, "209");
            assert.strictEqual(p2.language, "golang");

            const pyFile = path.join(tmpDir, "42.trapping-rain.py");
            await fse.writeFile(pyFile, "class Solution:\n    pass");
            const p3 = await leetCodeApiClient.parseCodeFile(pyFile);
            assert.strictEqual(p3.problemId, "42");
            assert.strictEqual(p3.language, "python3");
        });

        // 13. Locked VIP problem guard in getQuestionDetail
        await test("getQuestionDetail: locked VIP problem with null content throws clear VIP error & does not cache", async () => {
            let hits = 0;
            handlerRef.current = (req, res) => {
                hits++;
                return sendJson(res, 200, {
                    data: {
                        question: {
                            questionId: "156",
                            questionFrontendId: "156",
                            title: "Binary Tree Upside Down",
                            titleSlug: "binary-tree-upside-down",
                            content: null,
                            translatedContent: null,
                            difficulty: "Medium",
                            likes: 10,
                            dislikes: 0,
                            isPaidOnly: true,
                            topicTags: [],
                            codeSnippets: null,
                        },
                    },
                });
            };
            await assert.rejects(() => leetCodeApiClient.getQuestionDetail("156", "binary-tree-upside-down"), /会员专享/);
            await assert.rejects(() => leetCodeApiClient.getQuestionDetail("156", "binary-tree-upside-down"), /会员专享/);
            assert.strictEqual(hits, 2, "Locked shell response must not be cached");
        });

        // 14. GraphQL HTTP 200 { errors: [...] } propagation & auth-error detection
        await test("GraphQL HTTP 200 errors: surfaces exact server message & maps auth error to SessionExpiredError", async () => {
            handlerRef.current = (req, res) => {
                return sendJson(res, 200, {
                    data: { question: null },
                    errors: [{ message: "Question rate limit exceeded" }],
                });
            };
            await assert.rejects(
                () => leetCodeApiClient.getQuestionDetail("1", "two-sum"),
                /Question rate limit exceeded/
            );

            handlerRef.current = (req, res) => {
                return sendJson(res, 200, {
                    data: { question: null },
                    errors: [{ message: "User is not authenticated" }],
                });
            };
            let caught;
            try { await leetCodeApiClient.getQuestionDetail("1", "two-sum"); } catch (e) { caught = e; }
            assert(caught && isSessionExpiredError(caught), "Auth GraphQL error must throw SessionExpiredError");
        });

        // 15. VS Code http.proxy resolution & localhost/NO_PROXY bypass
        await test("getAxiosProxyConfig: respects VS Code http.proxy for HTTPS and bypasses localhost/NO_PROXY", async () => {
            mockConfig["http.proxy"] = "http://127.0.0.1:7890";
            try {
                const lcCfg = getAxiosProxyConfig("https://leetcode.cn/graphql/");
                assert.strictEqual(lcCfg.proxy, false);
                assert(lcCfg.httpsAgent, "Must attach CONNECT httpsAgent for HTTPS over HTTP proxy");

                const localCfg = getAxiosProxyConfig("http://127.0.0.1:12345/api");
                assert.strictEqual(localCfg.httpsAgent, undefined, "Must bypass proxy for 127.0.0.1");

                process.env.NO_PROXY = "leetcode.cn";
                const bypassedCfg = getAxiosProxyConfig("https://leetcode.cn/graphql/");
                assert.strictEqual(bypassedCfg.httpsAgent, undefined, "Must respect NO_PROXY");
            } finally {
                delete mockConfig["http.proxy"];
                process.env.NO_PROXY = "127.0.0.1,localhost";
            }
        });

        console.log(`\nAll ${passed} HTTP Mock CLI Parity tests PASSED!`);
    } finally {
        server.close();
        await fse.remove(tmpDir).catch(() => {});
    }
}

runParityTests().catch((err) => {
    console.error("\nCLI PARITY MOCK SUITE FAILED:", err);
    process.exit(1);
});
