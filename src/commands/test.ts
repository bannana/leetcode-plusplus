// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as fse from "fs-extra";
import * as vscode from "vscode";
import { customCodeLensProvider } from "../codelens/CustomCodeLensProvider";
import { leetCodeChannel } from "../leetCodeChannel";
import { leetCodeManager } from "../leetCodeManager";
import { IJudgeResult, leetCodeApiClient } from "../services/leetCodeApiClient";
import { IQuickItemEx, UserStatus } from "../shared";
import { isSessionExpiredError } from "../utils/httpUtils";
import { DialogType, promptForOpenOutputChannel, promptForSignIn, showFileSelectDialog } from "../utils/uiUtils";
import { getActiveFilePath } from "../utils/workspaceUtils";
import { leetCodeSubmissionProvider } from "../webview/leetCodeSubmissionProvider";

export async function testSolution(uri?: vscode.Uri): Promise<void> {
    try {
        if (leetCodeManager.getStatus() === UserStatus.SignedOut) {
            promptForSignIn();
            return;
        }

        const filePath: string | undefined = await getActiveFilePath(uri);
        if (!filePath) {
            return;
        }
        const picks: Array<IQuickItemEx<string>> = [
            {
                label: "$(three-bars) Default test cases",
                description: "",
                detail: "使用题目自带示例用例测试",
                value: ":default",
            },
            {
                label: "$(pencil) Write directly...",
                description: "",
                detail: "在输入框手动输入测试用例（多行可用 \\n 分隔）",
                value: ":direct",
            },
            {
                label: "$(file-text) Browse...",
                description: "",
                detail: "从本地文件读取测试用例",
                value: ":file",
            },
        ];
        const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(picks);
        if (!choice) {
            return;
        }

        let customTestCase: string | undefined;
        switch (choice.value) {
            case ":default":
                customTestCase = undefined;
                break;
            case ":direct": {
                const testString: string | undefined = await vscode.window.showInputBox({
                    prompt: "输入测试用例（多行参数可用 \\n 分隔）",
                    validateInput: (s: string): string | undefined =>
                        s && s.trim() ? undefined : "测试用例不能为空",
                    placeHolder: "Example: [2,7,11,15]\\n9",
                    ignoreFocusOut: true,
                });
                if (!testString) {
                    return;
                }
                // Direct JSON API: convert literal \n into real newline without any shell quoting issues
                customTestCase = testString.replace(/\\n/g, "\n");
                break;
            }
            case ":file": {
                const testFile: vscode.Uri[] | undefined = await showFileSelectDialog(filePath);
                if (!testFile || !testFile.length) {
                    return;
                }
                const input: string = (await fse.readFile(testFile[0].fsPath, "utf-8")).trim();
                if (!input) {
                    vscode.window.showErrorMessage("选中的测试用例文件为空。");
                    return;
                }
                customTestCase = input.replace(/\r\n/g, "\n");
                break;
            }
            default:
                return;
        }

        const result: IJudgeResult = await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: "正在运行力扣测试用例...",
            },
            async () => await leetCodeApiClient.testSolution(filePath, customTestCase)
        );
        leetCodeSubmissionProvider.showJudgeResult(result);
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Test Error] ${error?.stack || error}`);
        if (isSessionExpiredError(error)) {
            await leetCodeManager.handleSessionExpired();
            promptForSignIn();
            return;
        }
        await promptForOpenOutputChannel(
            `运行测试失败: ${error?.message || error}，请查看输出日志。`,
            DialogType.error
        );
    } finally {
        customCodeLensProvider.refresh();
    }
}
