// Comprehensive regression & E2E verification suite for Leetcode++ v2.0.0
const assert = require("assert");
const fse = require("fs-extra");
const Module = require("module");
const os = require("os");
const path = require("path");

// --- Minimal VS Code API test harness ---
const mockConfig = {
    endpoint: "leetcode-cn",
    useEndpointTranslation: true,
    showPremiumProblems: true,
    hideSolved: false,
    ratingRange: "",
    showRating: true,
    "editor.shortcuts": ["solution", "test", "submit"],
    defaultLanguage: "cpp",
    showDescription: "In Webview",
    enableSideMode: true,
    colorizeProblems: true,
};

const executedCommands = [];
const mockWebviewPanels = [];
let mockQuickPickQueue = [];

const origLoad = Module._load;
Module._load = function (req, parent, isMain) {
    if (req === "vscode") {
        const noop = () => ({ dispose: () => {} });
        return {
            env: { appName: "VSCode", appRoot: ".", language: "zh-cn" },
            ConfigurationTarget: { Global: 1, Workspace: 2 },
            Uri: {
                file: (p) => ({ fsPath: p, scheme: "file", with: () => ({ toString: () => p }), toString: () => p }),
                from: (o) => o,
                parse: (s) => ({ toString: () => s }),
            },
            Range: class {
                constructor(sl, sc, el, ec) { this.start = { line: sl, character: sc }; this.end = { line: el, character: ec }; }
            },
            CodeLens: class {
                constructor(range, command) { this.range = range; this.command = command; }
            },
            EventEmitter: class {
                constructor() { this.event = () => ({ dispose: () => {} }); }
                fire() {}
                dispose() {}
            },
            ThemeColor: class { constructor(id) { this.id = id; } },
            ThemeIcon: class { constructor(id) { this.id = id; } },
            TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
            ViewColumn: { One: 1, Two: 2 },
            ProgressLocation: { Notification: 15 },
            workspace: {
                getConfiguration: () => ({
                    get: (k, d) => (k in mockConfig ? mockConfig[k] : d),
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
                showQuickPick: async (items) => {
                    const resolver = mockQuickPickQueue.shift();
                    return resolver ? resolver(items) : undefined;
                },
                withProgress: async (_opt, fn) => await fn({ report: () => {} }),
                createWebviewPanel: (_vt, title) => {
                    const panel = {
                        title,
                        disposed: false,
                        webview: { cspSource: "vscode-resource:", html: "", asWebviewUri: (u) => u, onDidReceiveMessage: noop },
                        onDidDispose: noop,
                        reveal: () => {},
                        dispose: () => { panel.disposed = true; },
                    };
                    mockWebviewPanels.push(panel);
                    return panel;
                },
            },
            commands: {
                executeCommand: async (cmd, ...args) => { executedCommands.push({ cmd, args }); },
            },
            languages: { registerCodeLensProvider: noop },
        };
    }
    return origLoad.apply(this, arguments);
};

async function runTests() {
    let passed = 0;
    const test = async (name, fn) => {
        await fn();
        passed++;
        console.log(`  [PASS] ${name}`);
    };

    console.log("Running Leetcode++ v2.0.0 verification suite...\n");

    // 1. SecretStorage & Legacy Cookie Migration + Set-Cookie auto-refresh
    await test("SecretStorage migration & Set-Cookie refresh", async () => {
        const { globalState } = require("../out/src/globalState");
        const secretsMap = new Map();
        const mementoMap = new Map([["leetcodepp-cookie", "csrftoken=oldcsrf; LEETCODE_SESSION=oldsession"]]);
        const mockContext = {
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
        };

        await globalState.initialize(mockContext);
        assert.strictEqual(globalState.getCookie(), "csrftoken=oldcsrf; LEETCODE_SESSION=oldsession");
        assert.strictEqual(mementoMap.has("leetcodepp-cookie"), false, "Legacy plaintext cookie must be cleared");
        assert.strictEqual(secretsMap.get("leetcodepp-cookie-secret"), "csrftoken=oldcsrf; LEETCODE_SESSION=oldsession");

        await globalState.mergeSetCookies([
            "csrftoken=newcsrf123; Path=/; Secure",
            "other_cookie=ignored; Path=/",
        ]);
        assert(globalState.getCookie().includes("csrftoken=newcsrf123"));
        assert(globalState.getCookie().includes("LEETCODE_SESSION=oldsession"));
    });

    // 2. cURL / raw token / Cookie normalization
    await test("Cookie normalization (cURL, raw token, Cookie header, vscode URI)", async () => {
        const { leetCodeManager } = require("../out/src/leetCodeManager");
        // cURL with -H 'cookie: ...'
        const fromCurlH = await leetCodeManager.normalizeAndCompleteCookie(
            "curl 'https://leetcode.cn/graphql/' -H 'cookie: csrftoken=abc; LEETCODE_SESSION=eyJ123'"
        );
        assert.strictEqual(fromCurlH, "csrftoken=abc; LEETCODE_SESSION=eyJ123");

        // cURL with -b '...'
        const fromCurlB = await leetCodeManager.normalizeAndCompleteCookie(
            "curl 'https://leetcode.cn/graphql/' -b 'csrftoken=xyz; LEETCODE_SESSION=eyJ456'"
        );
        assert.strictEqual(fromCurlB, "csrftoken=xyz; LEETCODE_SESSION=eyJ456");

        // Cookie header prefix & newlines
        const fromHeader = await leetCodeManager.normalizeAndCompleteCookie(
            "Cookie: csrftoken=aaa; LEETCODE_SESSION=bbb\r\n"
        );
        assert.strictEqual(fromHeader, "csrftoken=aaa; LEETCODE_SESSION=bbb");

        // Raw LEETCODE_SESSION value -> auto-fetches csrftoken from leetcode.cn
        const fromRawToken = await leetCodeManager.normalizeAndCompleteCookie("eyJhbGciOiJIUzI1NiJ9.dummy");
        assert(fromRawToken.includes("LEETCODE_SESSION=eyJhbGciOiJIUzI1NiJ9.dummy"));
        assert(/csrftoken=[^;]+/.test(fromRawToken), "csrftoken must be auto-fetched");
    });

    // 3. LeetCodeNode -> Preview Webview preserves all fields (regression for Object.assign bug)
    await test("Preview Webview preserves LeetCodeNode fields (id, name, backendId, slug, studyPlanTitle)", async () => {
        const { LeetCodeNode } = require("../out/src/explorer/LeetCodeNode");
        const { leetCodePreviewProvider } = require("../out/src/webview/leetCodePreviewProvider");
        const { defaultProblem } = require("../out/src/shared");

        const lcNode = new LeetCodeNode(Object.assign({}, defaultProblem, {
            id: "面试题 17.05",
            backendId: "1000033",
            name: "字母与数字",
            slug: "find-longest-subarray-lcci",
            difficulty: "Medium",
            studyPlanTitle: "8. 常用数据结构",
        }), true);

        leetCodePreviewProvider.showFromGraphQL({
            questionId: "1000033",
            questionFrontendId: "面试题 17.05",
            title: "Find Longest Subarray LCCI",
            titleSlug: "find-longest-subarray-lcci",
            translatedTitle: "字母与数字",
            difficulty: "Medium",
            likes: 200,
            dislikes: 0,
            isPaidOnly: false,
            topicTags: [{ name: "Array", slug: "array" }],
            codeSnippets: [],
        }, lcNode, false, true);

        assert.strictEqual(leetCodePreviewProvider.node.id, "面试题 17.05");
        assert.strictEqual(leetCodePreviewProvider.node.backendId, "1000033");
        assert.strictEqual(leetCodePreviewProvider.node.name, "字母与数字");
        assert.strictEqual(leetCodePreviewProvider.node.slug, "find-longest-subarray-lcci");
        assert.strictEqual(leetCodePreviewProvider.node.studyPlanTitle, "8. 常用数据结构");
    });

    // 4. Custom CodeLens ordering & @lc parsing (numeric + LCCI)
    await test("CodeLens respects custom shortcut order and LCCI IDs", async () => {
        const { customCodeLensProvider } = require("../out/src/codelens/CustomCodeLensProvider");
        const text = [
            "// @lc app=leetcode.cn id=面试题 17.05 lang=cpp",
            "// @lc code=start",
            "class Solution {};",
            "// @lc code=end",
        ].join("\n");
        const lines = text.split("\n");
        const mockDoc = {
            uri: { fsPath: "/tmp/test.cpp" },
            lineCount: lines.length,
            getText: () => text,
            lineAt: (i) => ({ text: lines[i] }),
        };
        const lenses = customCodeLensProvider.provideCodeLenses(mockDoc);
        // mockConfig["editor.shortcuts"] is ["solution", "test", "submit"]
        assert.deepStrictEqual(lenses.map((l) => l.command.title), ["Answer", "Test", "Submit"]);
        assert.strictEqual(lenses[0].range.start.line, 3);
    });

    // 5. parseCodeFile extracts only code between @lc code=start and @lc code=end
    await test("parseCodeFile extracts code strictly between @lc markers (including LCCI)", async () => {
        const { leetCodeApiClient } = require("../out/src/services/leetCodeApiClient");
        const tmpFile = path.join(os.tmpdir(), `lcpp-test-${Date.now()}.cpp`);
        await fse.writeFile(tmpFile, [
            "// helper comment",
            "// @lc app=leetcode.cn id=面试题 17.05 lang=cpp",
            "// @lc code=start",
            "class Solution {",
            "public: int f() { return 1; }",
            "};",
            "// @lc code=end",
            "// trailing local debug code",
        ].join("\n"), "utf8");
        try {
            const parsed = await leetCodeApiClient.parseCodeFile(tmpFile);
            assert.strictEqual(parsed.problemId, "面试题 17.05");
            assert.strictEqual(parsed.language, "cpp");
            assert(!parsed.code.includes("trailing local debug code"));
            assert(parsed.code.includes("return 1;"));
        } finally {
            await fse.remove(tmpFile);
        }
    });

    // 6. formatJudgeResult + SubmissionProvider across all states (multi-case WA, empty expected_code_answer fallback, TLE, AC)
    await test("Judge formatting & Submission HTML (AC, multi-case WA, interpret_expected_id fallback, TLE)", async () => {
        const { leetCodeApiClient } = require("../out/src/services/leetCodeApiClient");
        const { leetCodeSubmissionProvider } = require("../out/src/webview/leetCodeSubmissionProvider");

        // Case A: interpret_solution ran cleanly (status_msg="Accepted") but case 2 failed (compare_result="10")
        // and actualRaw.expected_code_answer is [] so it must fall back to expectedRaw.code_answer!
        const resWA = leetCodeApiClient.formatJudgeResult(
            {
                run_success: true,
                status_msg: "Accepted",
                compare_result: "10",
                code_answer: ["[0,1]", "[0,2]"],
                expected_code_answer: [],
                status_runtime: "4 ms",
                status_memory: "10 MB",
            },
            { code_answer: ["[0,1]", "[1,2]"] },
            { isSubmit: false, problemId: "1", problemTitle: "两数之和", fallbackLang: "cpp", fallbackTestcase: "[2,7,11,15]\n9" }
        );
        assert.strictEqual(resWA.ok, false, "Partial case failure must mark ok=false");
        assert.deepStrictEqual(resWA.expectedAnswer, ["[0,1]", "[1,2]"], "Must use expectedRaw when expected_code_answer is []");

        leetCodeSubmissionProvider.showJudgeResult(resWA);
        const waHtml = leetCodeSubmissionProvider.getWebviewContent();
        assert(waHtml.includes("解答错误 (Wrong Answer)"), "Must NOT show '✘ Accepted' on failed test");
        assert(waHtml.includes("Case 1") && waHtml.includes("Case 2"), "Must render multi-case comparison");

        // Case B: Submit Accepted
        const resAC = leetCodeApiClient.formatJudgeResult(
            {
                run_success: true,
                status_msg: "Accepted",
                total_correct: 50,
                total_testcases: 50,
                status_runtime: "0 ms",
                runtime_percentile: 100,
                status_memory: "8.2 MB",
                memory_percentile: 92.5,
            },
            undefined,
            { isSubmit: true, problemId: "1", problemTitle: "两数之和", fallbackLang: "cpp", fallbackTestcase: "" }
        );
        assert.strictEqual(resAC.ok, true);
        leetCodeSubmissionProvider.showJudgeResult(resAC);
        const acHtml = leetCodeSubmissionProvider.getWebviewContent();
        assert(acHtml.includes("Accepted (通过)") && acHtml.includes("100.0%"));
    });

    // 7. Live read-only GraphQL tests: regular problem + LCCI + Official Solution + KaTeX rendering
    await test("Live GraphQL read (209, 面试题 17.05) + Official Solution + KaTeX + Code Tabs", async () => {
        const { leetCodeApiClient } = require("../out/src/services/leetCodeApiClient");
        const { solutionService } = require("../out/src/services/solutionService");
        const { markdownEngine } = require("../out/src/webview/markdownEngine");
        markdownEngine.setExtensionRoot(path.join(__dirname, ".."));

        const q = await leetCodeApiClient.getQuestionDetail("面试题 17.05", "find-longest-subarray-lcci");
        assert.strictEqual(q.questionId, "1000033");
        const tpl = leetCodeApiClient.buildCodeFileContent(q, "面试题 17.05", "cpp", true, true);
        assert(tpl.includes("@lc app=leetcode.cn id=面试题 17.05 lang=cpp"));

        const sol = await solutionService.fetchBestSolution("209", "长度最小的子数组", "minimum-size-subarray-sum");
        assert.strictEqual(sol.sourceKind, "official");
        const html = markdownEngine.renderSolutionMarkdown(sol.content, "cpp");
        assert(html.includes("lcpp-lang-btn"), "Solution must render clickable language buttons");
        assert(html.includes("katex-html"), "Solution must render offline KaTeX formulas");
    });

    // 8. First-time workspace + archive layout 2-step setup & path sanitization
    await test("First-time setup recommends ${studyPlan} archive layout & sanitizes Windows folder segments", async () => {
        const { selectWorkspaceFolder } = require("../out/src/utils/workspaceUtils");
        const { sanitizeFileNameSegment } = require("../out/src/utils/problemUtils");

        assert.strictEqual(sanitizeFileNameSegment("1. 滑动窗口与双指针... "), "1. 滑动窗口与双指针");
        assert.strictEqual(sanitizeFileNameSegment('A:B/C?*"D'), "A_B_C___D");

        const tmpWorkspace = path.join(os.tmpdir(), `lcpp-init-ws-${Date.now()}`);
        mockConfig.workspaceFolder = "";
        delete mockConfig.filePath;
        try {
            // Step 1: pick default folder (override value to tmpWorkspace for test), Step 2: pick first recommended (${studyPlan}), Step 3: justOpenFile
            mockQuickPickQueue = [
                (items) => ({ ...items[0], value: tmpWorkspace }),
                (items) => {
                    assert.strictEqual(items[0].value, "${studyPlan}", "First recommended archive option must be ${studyPlan}");
                    return items[0];
                },
                (items) => items[0],
            ];
            const chosen = await selectWorkspaceFolder();
            assert.strictEqual(chosen, tmpWorkspace);
            assert.strictEqual(mockConfig.workspaceFolder, tmpWorkspace);
            assert.strictEqual(mockConfig.filePath.default.folder, "${studyPlan}");
            assert.strictEqual(mockConfig.filePath.default.filename, "${id}.${kebab-case-name}.${ext}");

            // Step 2 dismissed (Esc -> undefined) must fall back to recommended ${studyPlan} and proceed
            mockConfig.workspaceFolder = "";
            delete mockConfig.filePath;
            mockQuickPickQueue = [
                (items) => ({ ...items[0], value: tmpWorkspace }),
                () => undefined,
                (items) => items[0],
            ];
            const chosenOnSkip = await selectWorkspaceFolder();
            assert.strictEqual(chosenOnSkip, tmpWorkspace);
            assert.strictEqual(mockConfig.filePath.default.folder, "${studyPlan}");
        } finally {
            await fse.remove(tmpWorkspace).catch(() => {});
        }
    });

    // 9. Study plan intro parsing, 0x3f-snapshot v2 integrity, and Intro Webview rendering
    await test("Study plan intros: parser extraction, snapshot v2, and Intro Webview (KaTeX + tabs + images)", async () => {
        const { parseDiscussMarkdown, STUDY_PLAN_SCHEMA_VERSION } = require("../out/src/services/studyPlanParser");
        const { leetCodeStudyPlanIntroProvider } = require("../out/src/webview/leetCodeStudyPlanIntroProvider");
        const { markdownEngine } = require("../out/src/webview/markdownEngine");
        markdownEngine.setExtensionRoot(path.join(__dirname, ".."));

        const sampleMd = [
            "![cover](https://pic.leetcode.cn/demo.png)",
            "专题开篇说明文字，包含学习路线建议。",
            "",
            "## 前言",
            "掌握 DP 没有捷径，多刷题！",
            "",
            "## §1.1 定长滑动窗口",
            "核心公式：$[l, r]$ 长度为 $r - l + 1$。",
            "```cpp [sol-C++]",
            "int solve() { return 0; }",
            "```",
            "```py [sol-Python3]",
            "def solve(): return 0",
            "```",
            "- [1456. 定长子串中元音的最大数目](https://leetcode.cn/problems/maximum-number-of-vowels-in-a-substring-of-given-length/) 1263",
            "**思维扩展**：",
            "- [209. 长度最小的子数组](https://leetcode.cn/problems/minimum-size-subarray-sum/)",
            "",
            "### 思考题",
            "何时返回 $f[n]$？",
            "",
            "## §1.2 刷表法",
            "一般是刷表法。",
            "- [70. 爬楼梯](https://leetcode.cn/problems/climbing-stairs/)",
            "",
            "## 算法题单",
            "1. [其他题单](https://leetcode.cn/circle/discuss/abc/)",
        ].join("\n");

        const parsed = parseDiscussMarkdown(sampleMd, {
            id: "test-plan",
            title: "测试题单",
            sourceType: "discuss-url",
            sourceUrl: "https://leetcode.cn/circle/discuss/0viNMK/",
        });
        assert.strictEqual(parsed.schemaVersion, STUDY_PLAN_SCHEMA_VERSION);
        assert(parsed.introMarkdown && parsed.introMarkdown.includes("pic.leetcode.cn/demo.png"));
        assert(parsed.introMarkdown.includes("掌握 DP 没有捷径"), "Empty ## 前言 must be rescued into plan.introMarkdown");
        assert.strictEqual(parsed.sections.length, 2, "Boilerplate ## 算法题单 & rescued ## 前言 must not appear as empty sections");
        const sec = parsed.sections[0];
        assert.strictEqual(sec.problems.length, 2);
        assert(sec.introMarkdown && sec.introMarkdown.includes("核心公式"));
        assert(sec.introMarkdown.includes("```cpp [sol-C++]"));
        assert(sec.introMarkdown.includes("### 思考题") && sec.introMarkdown.includes("何时返回"), "Nested ### 思考题 must be rescued into parent section");
        assert(!sec.introMarkdown.includes("思维扩展"), "Bare mid-list divider label must be filtered");
        assert.strictEqual(parsed.sections[1].introMarkdown, "一般是刷表法。", "Short substantive 1-sentence note must be kept");

        leetCodeStudyPlanIntroProvider.showIntro({
            title: sec.title,
            planTitle: parsed.title,
            markdown: sec.introMarkdown,
            sourceUrl: parsed.sourceUrl,
            isPlanRoot: false,
        });
        const html = leetCodeStudyPlanIntroProvider.getWebviewContent();
        assert(html.includes('name="referrer" content="no-referrer"'), "Must include no-referrer for pic.leetcode.cn");
        assert(html.includes("katex-html"), "Intro Webview must render offline KaTeX formulas");
        assert(html.includes("lcpp-lang-btn"), "Intro Webview must render clickable multi-language code tabs");
        assert(html.includes("openProblem"), "Intro Webview must intercept problem links");

        // Verify bundled 0x3f-snapshot.json has v2 schema & rich intros
        const snap = await fse.readJson(path.join(__dirname, "..", "resources", "studyplans", "0x3f-snapshot.json"));
        assert(snap.length >= 12);
        assert(snap.every((p) => p.schemaVersion === STUDY_PLAN_SCHEMA_VERSION));
        let introSections = 0;
        const walk = (secs) => {
            for (const s of secs || []) {
                if (s.introMarkdown) introSections++;
                walk(s.sections);
            }
        };
        for (const p of snap) walk(p.sections);
        assert(introSections >= 150, `Expected >= 150 sections with introMarkdown, got ${introSections}`);
    });

    // 10. Bundled dist/extension.js sanity check
    await test("Bundled dist/extension.js loads cleanly", async () => {
        const ext = require("../dist/extension.js");
        assert.strictEqual(typeof ext.activate, "function");
        assert.strictEqual(typeof ext.deactivate, "function");
    });

    console.log(`\nAll ${passed} test suites PASSED!`);
}

runTests().catch((err) => {
    console.error("\nTEST SUITE FAILED:", err);
    process.exit(1);
});
