// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as fse from "fs-extra";
import * as _ from "lodash";
import * as path from "path";
import * as vscode from "vscode";
import { explorerNodeManager } from "../explorer/explorerNodeManager";
import { LeetCodeNode } from "../explorer/LeetCodeNode";
import { globalState } from "../globalState";
import { leetCodeChannel } from "../leetCodeChannel";
import { leetCodeExecutor } from "../leetCodeExecutor";
import { leetCodeManager } from "../leetCodeManager";
import { IGraphQLQuestionData, problemMetaService } from "../services/problemMetaService";
import { ratingService } from "../services/ratingService";
import { ISolutionArticle, solutionService } from "../services/solutionService";
import { Endpoint, IProblem, IQuickItemEx, languages, PREMIUM_URL_CN, PREMIUM_URL_GLOBAL, ProblemState } from "../shared";
import { genFileExt, genFileName, getNodeIdFromFile, sanitizeFileNameSegment } from "../utils/problemUtils";
import * as settingUtils from "../utils/settingUtils";
import { IDescriptionConfiguration } from "../utils/settingUtils";
import {
    DialogOptions,
    DialogType,
    openSettingsEditor,
    openUrl,
    promptForOpenOutputChannel,
    promptForSignIn,
    promptHintMessage,
} from "../utils/uiUtils";
import { getActiveFilePath, selectWorkspaceFolder } from "../utils/workspaceUtils";
import * as wsl from "../utils/wslUtils";
import { leetCodePreviewProvider } from "../webview/leetCodePreviewProvider";
import { leetCodeSolutionProvider } from "../webview/leetCodeSolutionProvider";
import * as list from "./list";
import { getLeetCodeEndpoint } from "./plugin";

export async function previewProblem(input: IProblem | vscode.Uri, isSideMode: boolean = false): Promise<void> {
    let node: IProblem;

    if (input instanceof vscode.Uri) {
        const activeFilePath: string = input.fsPath;
        const id: string = await getNodeIdFromFile(activeFilePath);
        if (!id) {
            vscode.window.showErrorMessage(`Failed to resolve the problem id from file: ${activeFilePath}.`);
            return;
        }
        const cachedNode: IProblem | undefined = explorerNodeManager.getNodeById(id);
        if (!cachedNode) {
            vscode.window.showErrorMessage(`Failed to resolve the problem with id: ${id}.`);
            return;
        }
        node = cachedNode;
        // Move the preview page aside if it's triggered from Code Lens
        isSideMode = true;
    } else {
        node = input;
        const { isPremium } = globalState.getUserStatus() ?? {};
        if (input.locked && !isPremium) {
            const url = getLeetCodeEndpoint() === Endpoint.LeetCode ? PREMIUM_URL_GLOBAL : PREMIUM_URL_CN;
            openUrl(url);
            return;
        }
    }

    const needTranslation: boolean = settingUtils.shouldUseEndpointTranslation();
    try {
        const descString: string = await leetCodeExecutor.getDescription(node.id, needTranslation, node.slug);
        leetCodePreviewProvider.show(descString, node, isSideMode);
    } catch (cliError: any) {
        // Fallback to leetcode.cn GraphQL for LCCI / LCP / LCR / newly released problems missing from leetcode-cli cache
        try {
            const slug: string | undefined = await solutionService.resolveSlug(node.id, node.slug);
            if (!slug) {
                throw cliError;
            }
            const qData: IGraphQLQuestionData = await problemMetaService.fetchQuestionDataBySlug(slug);
            leetCodePreviewProvider.showFromGraphQL(qData, node, isSideMode, needTranslation);
        } catch (fallbackError: any) {
            leetCodeChannel.appendLine(`[Preview Error] CLI: ${cliError?.message || cliError}`);
            leetCodeChannel.appendLine(`[Preview Error] GraphQL fallback: ${fallbackError?.stack || fallbackError}`);
            await promptForOpenOutputChannel(
                `获取题目描述失败: ${fallbackError?.message || cliError?.message || cliError}，请查看输出日志。`,
                DialogType.error
            );
        }
    }
}

export async function pickOne(): Promise<void> {
    if (!leetCodeManager.getUser()) {
        promptForSignIn();
        return;
    }
    const showPremium: boolean = settingUtils.shouldShowPremiumProblems();
    const hideSolved: boolean = settingUtils.shouldHideSolvedProblem();
    const problems: IProblem[] = (await list.listProblems()).filter((p: IProblem) => {
        if (!showPremium && p.locked) {
            return false;
        }
        if (hideSolved && p.state === ProblemState.AC) {
            return false;
        }
        const rating: number | undefined = ratingService.getRatingById(p.id);
        return settingUtils.matchesRatingFilter(rating);
    });
    if (problems.length === 0) {
        vscode.window.showInformationMessage("当前筛选条件下没有可随机抽取的题目。");
        return;
    }
    const randomProblem: IProblem = problems[Math.floor(Math.random() * problems.length)];
    await showProblemInternal(randomProblem);
}

export async function showProblem(node?: LeetCodeNode | IProblem): Promise<void> {
    if (!node) {
        return;
    }
    await showProblemInternal(node);
}

export async function searchProblem(): Promise<void> {
    if (!leetCodeManager.getUser()) {
        promptForSignIn();
        return;
    }
    const choice: IQuickItemEx<IProblem> | undefined = await vscode.window.showQuickPick(parseProblemsToPicks(list.listProblems()), {
        matchOnDetail: true,
        placeHolder: "Select one problem",
    });
    if (!choice) {
        return;
    }
    await showProblemInternal(choice.value);
}

export async function showSolution(input?: LeetCodeNode | IProblem | vscode.Uri): Promise<void> {
    let problemId: string = "";
    let problemTitle: string = "";
    let knownSlug: string | undefined;

    if (input instanceof LeetCodeNode) {
        problemId = input.id;
        problemTitle = input.name;
        knownSlug = input.slug;
    } else if (input instanceof vscode.Uri) {
        const id: string = await getNodeIdFromFile(input.fsPath);
        if (!id) {
            vscode.window.showErrorMessage(`无法从文件解析题号: ${input.fsPath}`);
            return;
        }
        problemId = id;
        const cached = explorerNodeManager.getNodeById(id);
        problemTitle = cached ? cached.name : id;
        knownSlug = cached?.slug;
    } else if (input && typeof input === "object" && "id" in input) {
        problemId = input.id;
        problemTitle = input.name || input.id;
        knownSlug = input.slug;
    } else {
        const activeFilePath: string | undefined = await getActiveFilePath();
        if (!activeFilePath) {
            vscode.window.showErrorMessage("请先打开一道题目文件或从侧边栏选择题目。");
            return;
        }
        const id: string = await getNodeIdFromFile(activeFilePath);
        if (!id) {
            vscode.window.showErrorMessage(`无法从当前文件解析题号: ${activeFilePath}`);
            return;
        }
        problemId = id;
        const cached = explorerNodeManager.getNodeById(id);
        problemTitle = cached ? cached.name : id;
        knownSlug = cached?.slug;
    }

    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: `正在获取 [${problemId}] 题解...`,
        },
        async () => {
            try {
                const article: ISolutionArticle = await solutionService.fetchBestSolution(
                    problemId,
                    problemTitle,
                    knownSlug
                );
                leetCodeSolutionProvider.showArticle(article);
            } catch (error: any) {
                leetCodeChannel.appendLine(`[Solution Error] ${error?.stack || error}`);
                await promptForOpenOutputChannel(
                    `获取题解失败: ${error?.message || error}，请查看输出日志。`,
                    DialogType.error
                );
            }
        }
    );
}

async function fetchProblemLanguage(): Promise<string | undefined> {
    const leetCodeConfig: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("leetcodepp");
    let defaultLanguage: string | undefined = leetCodeConfig.get<string>("defaultLanguage");
    if (defaultLanguage && languages.indexOf(defaultLanguage) < 0) {
        defaultLanguage = undefined;
    }
    const language: string | undefined =
        defaultLanguage ||
        (await vscode.window.showQuickPick(languages, {
            placeHolder: "Select the language you want to use",
            ignoreFocusOut: true,
        }));
    // fire-and-forget default language query
    (async (): Promise<void> => {
        if (language && !defaultLanguage && leetCodeConfig.get<boolean>("hint.setDefaultLanguage")) {
            const choice: vscode.MessageItem | undefined = await vscode.window.showInformationMessage(
                `Would you like to set '${language}' as your default language?`,
                DialogOptions.yes,
                DialogOptions.no,
                DialogOptions.never
            );
            if (choice === DialogOptions.yes) {
                leetCodeConfig.update("defaultLanguage", language, true /* UserSetting */);
            } else if (choice === DialogOptions.never) {
                leetCodeConfig.update("hint.setDefaultLanguage", false, true /* UserSetting */);
            }
        }
    })();
    return language;
}

async function showProblemInternal(node: IProblem): Promise<void> {
    try {
        const language: string | undefined = await fetchProblemLanguage();
        if (!language) {
            return;
        }

        const leetCodeConfig: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("leetcodepp");
        const workspaceFolder: string = await selectWorkspaceFolder();
        if (!workspaceFolder) {
            return;
        }

        const fileFolder: string = leetCodeConfig
            .get<string>(`filePath.${language}.folder`, leetCodeConfig.get<string>(`filePath.default.folder`, ""))
            .trim();
        const fileName: string = leetCodeConfig
            .get<string>(`filePath.${language}.filename`, leetCodeConfig.get<string>(`filePath.default.filename`) || genFileName(node, language))
            .trim();

        let finalPath: string = path.join(workspaceFolder, fileFolder, fileName);

        if (finalPath) {
            finalPath = await resolveRelativePath(finalPath, node, language);
            if (!finalPath) {
                leetCodeChannel.appendLine("Showing problem canceled by user.");
                return;
            }
        }

        finalPath = wsl.useWsl() ? await wsl.toWinPath(finalPath) : finalPath;

        const descriptionConfig: IDescriptionConfiguration = settingUtils.getDescriptionConfiguration();
        const needTranslation: boolean = settingUtils.shouldUseEndpointTranslation();

        try {
            await leetCodeExecutor.showProblem(node, language, finalPath, descriptionConfig.showInComment, needTranslation);
        } catch (cliError: any) {
            // Fallback to leetcode.cn GraphQL template generation for LCCI / LCP / LCR / new problems
            if (!(await fse.pathExists(finalPath))) {
                const slug: string | undefined = await solutionService.resolveSlug(node.id, node.slug);
                if (!slug) {
                    throw cliError;
                }
                const qData: IGraphQLQuestionData = await problemMetaService.fetchQuestionDataBySlug(slug);
                const templateCode: string = buildTemplateFromGraphQL(qData, node.id, language);
                await fse.createFile(finalPath);
                await fse.writeFile(finalPath, templateCode, "utf8");
            }
        }
        if (descriptionConfig.showInWebview) {
            await showDescriptionView(node);
        }
        await vscode.window.showTextDocument(vscode.Uri.file(finalPath), {
            preview: false,
            viewColumn: vscode.ViewColumn.One,
            preserveFocus: false,
        });
        promptHintMessage(
            "hint.commentDescription",
            'You can config how to show the problem description through "leetcodepp.showDescription".',
            "Open settings",
            (): Promise<any> => openSettingsEditor("leetcodepp.showDescription")
        );
    } catch (error) {
        await promptForOpenOutputChannel(`${error} Please open the output channel for details.`, DialogType.error);
    }
}

async function showDescriptionView(node: IProblem): Promise<void> {
    return previewProblem(node, vscode.workspace.getConfiguration("leetcodepp").get<boolean>("enableSideMode", true));
}

async function parseProblemsToPicks(p: Promise<IProblem[]>): Promise<Array<IQuickItemEx<IProblem>>> {
    return new Promise(async (resolve: (res: Array<IQuickItemEx<IProblem>>) => void): Promise<void> => {
        const showPremium: boolean = settingUtils.shouldShowPremiumProblems();
        const problems: IProblem[] = (await p).filter((problem: IProblem) => showPremium || !problem.locked);
        const picks: Array<IQuickItemEx<IProblem>> = problems.map((problem: IProblem) => {
            const rating: number | undefined = ratingService.getRatingById(problem.id);
            const ratingPrefix: string = rating !== undefined ? `${Math.round(rating)} ` : "";
            return Object.assign(
                {},
                {
                    label: `${parseProblemDecorator(problem.state, problem.locked)}${ratingPrefix}[${problem.id}] ${problem.name}`,
                    description: "",
                    detail: `AC rate: ${problem.passRate}, Difficulty: ${problem.difficulty}${rating !== undefined ? `, Rating: ${Math.round(rating)}` : ""}`,
                    value: problem,
                }
            );
        });
        resolve(picks);
    });
}

function parseProblemDecorator(state: ProblemState, locked: boolean): string {
    switch (state) {
        case ProblemState.AC:
            return "$(check) ";
        case ProblemState.NotAC:
            return "$(x) ";
        default:
            return locked ? "$(lock) " : "";
    }
}

async function resolveRelativePath(relativePath: string, node: IProblem, selectedLanguage: string): Promise<string> {
    let tag: string = "";
    if (/\$\{tag\}/i.test(relativePath)) {
        tag = (await resolveTagForProblem(node)) || "";
    }

    let company: string = "";
    if (/\$\{company\}/i.test(relativePath)) {
        company = (await resolveCompanyForProblem(node)) || "";
    }

    return relativePath.replace(/\$\{(.*?)\}/g, (_substring: string, ...args: string[]) => {
        const placeholder: string = args[0].toLowerCase().trim();
        switch (placeholder) {
            case "id":
                return sanitizeFileNameSegment(node.id);
            case "name":
                return sanitizeFileNameSegment(node.name);
            case "camelcasename":
                return sanitizeFileNameSegment(_.camelCase(node.name) || node.slug || node.id);
            case "pascalcasename":
                return sanitizeFileNameSegment(_.upperFirst(_.camelCase(node.name)) || node.slug || node.id);
            case "kebabcasename":
            case "kebab-case-name":
                return sanitizeFileNameSegment(_.kebabCase(node.name) || node.slug || node.id);
            case "snakecasename":
            case "snake_case_name":
                return sanitizeFileNameSegment(_.snakeCase(node.name) || node.slug || node.id);
            case "ext":
                return genFileExt(selectedLanguage);
            case "language":
                return selectedLanguage;
            case "difficulty":
                return node.difficulty.toLocaleLowerCase();
            case "tag":
                return tag;
            case "company":
                return company;
            case "studyplan":
                return sanitizeFileNameSegment(node.studyPlanTitle || "general");
            default:
                const errorMsg: string = `The config '${placeholder}' is not supported.`;
                leetCodeChannel.appendLine(errorMsg);
                throw new Error(errorMsg);
        }
    });
}

async function resolveTagForProblem(problem: IProblem): Promise<string | undefined> {
    if (problem.tags.length === 1) {
        return problem.tags[0];
    }
    return await vscode.window.showQuickPick(problem.tags, {
        matchOnDetail: true,
        placeHolder: "Multiple tags available, please select one",
        ignoreFocusOut: true,
    });
}

async function resolveCompanyForProblem(problem: IProblem): Promise<string | undefined> {
    if (problem.companies.length === 1) {
        return problem.companies[0];
    }
    return await vscode.window.showQuickPick(problem.companies, {
        matchOnDetail: true,
        placeHolder: "Multiple tags available, please select one",
        ignoreFocusOut: true,
    });
}

function getLineCommentPrefix(language: string): string {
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

function buildTemplateFromGraphQL(qData: IGraphQLQuestionData, problemId: string, language: string): string {
    const snippets = qData.codeSnippets || [];
    const targetSlug: string = language === "golang" ? "golang" : language;
    const match =
        snippets.find((s) => s.langSlug === targetSlug) ||
        snippets.find((s) => language === "golang" && s.langSlug === "go") ||
        snippets.find((s) => language === "python3" && s.langSlug === "python");
    if (!match) {
        throw new Error(`本题暂不支持语言 "${language}"。`);
    }
    const c: string = getLineCommentPrefix(language);
    const fid: string = qData.questionFrontendId || problemId;
    return [
        `${c}`,
        `${c} @lc app=leetcode.cn id=${fid} lang=${language}`,
        `${c}`,
        `${c} [${fid}] ${qData.translatedTitle || qData.title}`,
        `${c}`,
        "",
        `${c} @lc code=start`,
        match.code,
        `${c} @lc code=end`,
        "",
    ].join("\n");
}
