// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import { leetCodeChannel } from "../leetCodeChannel";
import { leetCodeManager } from "../leetCodeManager";
import { leetCodeApiClient } from "../services/leetCodeApiClient";
import { IProblem, UserStatus } from "../shared";
import { isSessionExpiredError } from "../utils/httpUtils";
import * as settingUtils from "../utils/settingUtils";
import { DialogType, promptForOpenOutputChannel, promptForSignIn } from "../utils/uiUtils";

export async function listProblems(): Promise<IProblem[]> {
    try {
        if (leetCodeManager.getStatus() === UserStatus.SignedOut) {
            return [];
        }

        const useEndpointTranslation: boolean = settingUtils.shouldUseEndpointTranslation();
        return await leetCodeApiClient.listProblems(useEndpointTranslation);
    } catch (error: any) {
        leetCodeChannel.appendLine(`[List Error] ${error?.stack || error}`);
        if (isSessionExpiredError(error)) {
            await leetCodeManager.handleSessionExpired();
            promptForSignIn();
            return [];
        }
        await promptForOpenOutputChannel(
            `获取题库列表失败: ${error?.message || error}，请查看输出日志。`,
            DialogType.error
        );
        return [];
    }
}
