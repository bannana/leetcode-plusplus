// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as vscode from "vscode";
import { customCodeLensProvider } from "../codelens/CustomCodeLensProvider";
import { leetCodeTreeDataProvider } from "../explorer/LeetCodeTreeDataProvider";
import { leetCodeChannel } from "../leetCodeChannel";
import { leetCodeManager } from "../leetCodeManager";
import { IJudgeResult, leetCodeApiClient } from "../services/leetCodeApiClient";
import { isSessionExpiredError } from "../utils/httpUtils";
import { DialogType, promptForOpenOutputChannel, promptForSignIn } from "../utils/uiUtils";
import { getActiveFilePath } from "../utils/workspaceUtils";
import { leetCodeSubmissionProvider } from "../webview/leetCodeSubmissionProvider";

export async function submitSolution(uri?: vscode.Uri): Promise<void> {
    if (!leetCodeManager.getUser()) {
        promptForSignIn();
        return;
    }

    const filePath: string | undefined = await getActiveFilePath(uri);
    if (!filePath) {
        return;
    }

    try {
        const result: IJudgeResult = await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: "正在提交代码至力扣判题...",
            },
            async () => await leetCodeApiClient.submitSolution(filePath)
        );
        leetCodeSubmissionProvider.showJudgeResult(result);
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Submit Error] ${error?.stack || error}`);
        if (isSessionExpiredError(error)) {
            await leetCodeManager.handleSessionExpired();
            promptForSignIn();
            return;
        }
        await promptForOpenOutputChannel(
            `提交代码失败: ${error?.message || error}，请查看输出日志。`,
            DialogType.error
        );
        return;
    } finally {
        customCodeLensProvider.refresh();
    }

    leetCodeTreeDataProvider.refresh();
}
