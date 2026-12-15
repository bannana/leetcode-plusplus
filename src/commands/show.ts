// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as fse from "fs-extra";
import * as _ from "lodash";
import * as path from "path";
import * as vscode from "vscode";
import { customCodeLensProvider } from "../codelens/CustomCodeLensProvider";
import { explorerNodeManager } from "../explorer/explorerNodeManager";
import { LeetCodeNode } from "../explorer/LeetCodeNode";
import { globalState } from "../globalState";
import { leetCodeChannel } from "../leetCodeChannel";
import { leetCodeManager } from "../leetCodeManager";
import { leetCodeApiClient } from "../services/leetCodeApiClient";
import { IGraphQLQuestionData } from "../services/problemMetaService";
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
import { leetCodePreviewProvider } from "../webview/leetCodePreviewProvider";
import { leetCodeSolutionProvider } from "../webview/leetCodeSolutionProvider";
import { leetCodeSubmissionProvider } from "../webview/leetCodeSubmissionProvider";
import * as list from "./list";
import { getLeetCodeEndpoint } from "./plugin";

export async function previewProblem(input: IProblem | vscode.Uri, isSideMode: boolean = false): Promise<void> {
    let node: IProblem;

    if (input instanceof vscode.Uri) {
        const activeFilePath: string = input.fsPath;
        const id: string = await getNodeIdFromFile(activeFilePath);
        if (!id) {
            vscode.window.showErrorMessage(`无法从文件解析题号: ${activeFilePath}`);
            return;
        }
        const cachedNode: IProblem | undefined = explorerNodeManager.getNodeById(id);
        node = cachedNode || {
            isFavorite: false,
            locked: false,
            state: ProblemState.Unknown,
            id,
            name: id,
            difficulty: "",
            passRate: "",
            companies: [],
            tags: [],
        };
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

    // Avoid showing stale solution / submission panels from a previously viewed problem
    leetCodeSolutionProvider.closeIfDifferentProblem(node.id);
    leetCodeSubmissionProvider.closeIfDifferentProblem(node.id);

    const needTranslation: boolean = settingUtils.shouldUseEndpointTranslation();
    try {
        const qData: IGraphQLQuestionData = await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: `正在获取 [${node.id}] 题面...`,
            },
            async () => await leetCodeApiClient.getQuestionDetail(node.id, node.slug)
        );
        leetCodePreviewProvider.showFromGraphQL(qData, node, isSideMode, needTranslation);
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Preview Error] ${error?.stack || error}`);
        await promptForOpenOutputChannel(
            `获取题目描述失败: ${error?.message || error}，请查看输出日志。`,
            DialogType.error
        );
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
        const rating: number | undefined = p.rating ?? ratingService.getRatingById(p.id);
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

export async function resetProblemCode(uri?: vscode.Uri): Promise<void> {
    const filePath: string | undefined = await getActiveFilePath(uri);
    if (!filePath) {
        vscode.window.showErrorMessage("请先打开一道题目代码文件。");
        return;
    }
    try {
        const content: string = await fse.readFile(filePath, "utf8");
        const headerMatch: RegExpMatchArray | null = content.match(/@lc\s+app=.*?\bid\s*=\s*(.+?)\s+lang\s*=\s*([^\s]+)/);
        if (!headerMatch) {
            vscode.window.showErrorMessage("当前文件不是标准的 Leetcode++ 题目代码文件。");
            return;
        }
        const problemId: string = headerMatch[1].trim();
        const language: string = headerMatch[2].trim();

        const confirm: vscode.MessageItem | undefined = await vscode.window.showWarningMessage(
            `确定要将 [${problemId}] 重置为力扣默认初始代码吗？当前文件中的改动将被覆盖。`,
            DialogOptions.yes,
            DialogOptions.no
        );
        if (confirm !== DialogOptions.yes) {
            return;
        }

        const cachedNode = explorerNodeManager.getNodeById(problemId);
        const descriptionConfig: IDescriptionConfiguration = settingUtils.getDescriptionConfiguration();
        const needTranslation: boolean = settingUtils.shouldUseEndpointTranslation();

        const qData: IGraphQLQuestionData = await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: `正在重置 [${problemId}] 默认代码模板...`,
            },
            async () => await leetCodeApiClient.getQuestionDetail(problemId, cachedNode?.slug)
        );

        const freshCode: string = leetCodeApiClient.buildCodeFileContent(
            qData,
            problemId,
            language,
            descriptionConfig.showInComment,
            needTranslation
        );
        await fse.writeFile(filePath, freshCode, "utf8");
        await vscode.window.showTextDocument(vscode.Uri.file(filePath), { preview: false });
        customCodeLensProvider.refresh();
        vscode.window.showInformationMessage(`已重置 [${problemId}] 为默认代码模板。`);
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Reset Error] ${error?.stack || error}`);
        await promptForOpenOutputChannel(
            `重置默认代码失败: ${error?.message || error}，请查看输出日志。`,
            DialogType.error
        );
    }
}

export async function searchProblem(): Promise<void> {
    if (!leetCodeManager.getUser()) {
        promptForSignIn();
        return;
    }
    const choice: IQuickItemEx<IProblem> | undefined = await vscode.window.showQuickPick(parseProblemsToPicks(list.listProblems()), {
        matchOnDetail: true,
        placeHolder: "搜索题号或题目名称...",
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
            placeHolder: "选择编程语言",
            ignoreFocusOut: true,
        }));
    // fire-and-forget default language query
    (async (): Promise<void> => {
        if (language && !defaultLanguage && leetCodeConfig.get<boolean>("hint.setDefaultLanguage")) {
            const choice: vscode.MessageItem | undefined = await vscode.window.showInformationMessage(
                `是否将 '${language}' 设为默认编程语言？`,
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

        const descriptionConfig: IDescriptionConfiguration = settingUtils.getDescriptionConfiguration();
        const needTranslation: boolean = settingUtils.shouldUseEndpointTranslation();

        let qData: IGraphQLQuestionData | undefined;
        if (!(await fse.pathExists(finalPath))) {
            qData = await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: `正在获取 [${node.id}] 代码模板...`,
                },
                async () => await leetCodeApiClient.getQuestionDetail(node.id, node.slug)
            );
            const codeContent: string = leetCodeApiClient.buildCodeFileContent(
                qData,
                node.id,
                language,
                descriptionConfig.showInComment,
                needTranslation
            );
            await fse.createFile(finalPath);
            await fse.writeFile(finalPath, codeContent, "utf8");
        }

        if (descriptionConfig.showInWebview) {
            if (qData) {
                const isSideMode: boolean = vscode.workspace.getConfiguration("leetcodepp").get<boolean>("enableSideMode", true);
                leetCodePreviewProvider.showFromGraphQL(qData, node, isSideMode, needTranslation);
            } else {
                await showDescriptionView(node);
            }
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
    } catch (error: any) {
        leetCodeChannel.appendLine(`[ShowProblem Error] ${error?.stack || error}`);
        await promptForOpenOutputChannel(`${error?.message || error} 请查看输出日志。`, DialogType.error);
    }
}

async function showDescriptionView(node: IProblem): Promise<void> {
    return previewProblem(node, vscode.workspace.getConfiguration("leetcodepp").get<boolean>("enableSideMode", true));
}

async function parseProblemsToPicks(p: Promise<IProblem[]>): Promise<Array<IQuickItemEx<IProblem>>> {
    const showPremium: boolean = settingUtils.shouldShowPremiumProblems();
    const problems: IProblem[] = (await p).filter((problem: IProblem) => showPremium || !problem.locked);
    return problems.map((problem: IProblem) => {
        const rating: number | undefined = problem.rating ?? ratingService.getRatingById(problem.id);
        const ratingPrefix: string = rating !== undefined ? `${Math.round(rating)} ` : "";
        return {
            label: `${parseProblemDecorator(problem.state, problem.locked)}${ratingPrefix}[${problem.id}] ${problem.name}`,
            description: "",
            detail: `AC rate: ${problem.passRate}, Difficulty: ${problem.difficulty}${rating !== undefined ? `, Rating: ${Math.round(rating)}` : ""}`,
            value: problem,
        };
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
                return (node.difficulty || "unknown").toLocaleLowerCase();
            case "tag":
                return sanitizeFileNameSegment(tag);
            case "company":
                return sanitizeFileNameSegment(company);
            case "studyplan":
                return sanitizeFileNameSegment(node.studyPlanTitle || "general");
            default: {
                const errorMsg: string = `The config '${placeholder}' is not supported.`;
                leetCodeChannel.appendLine(errorMsg);
                throw new Error(errorMsg);
            }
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
