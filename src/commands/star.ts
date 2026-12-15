// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import { customCodeLensProvider } from "../codelens/CustomCodeLensProvider";
import { LeetCodeNode } from "../explorer/LeetCodeNode";
import { leetCodeTreeDataProvider } from "../explorer/LeetCodeTreeDataProvider";
import { leetCodeChannel } from "../leetCodeChannel";
import { leetCodeManager } from "../leetCodeManager";
import { leetCodeApiClient } from "../services/leetCodeApiClient";
import { isSessionExpiredError } from "../utils/httpUtils";
import { hasStarShortcut } from "../utils/settingUtils";
import { DialogType, promptForOpenOutputChannel, promptForSignIn } from "../utils/uiUtils";

export async function addFavorite(node: LeetCodeNode): Promise<void> {
    try {
        await leetCodeApiClient.toggleFavorite(node, true);
        await leetCodeTreeDataProvider.refresh();
        if (hasStarShortcut()) {
            customCodeLensProvider.refresh();
        }
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Favorite Error] ${error?.stack || error}`);
        if (isSessionExpiredError(error)) {
            await leetCodeManager.handleSessionExpired();
            promptForSignIn();
            return;
        }
        await promptForOpenOutputChannel(
            `加入收藏失败: ${error?.message || error}，请查看输出日志。`,
            DialogType.error
        );
    }
}

export async function removeFavorite(node: LeetCodeNode): Promise<void> {
    try {
        await leetCodeApiClient.toggleFavorite(node, false);
        await leetCodeTreeDataProvider.refresh();
        if (hasStarShortcut()) {
            customCodeLensProvider.refresh();
        }
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Favorite Error] ${error?.stack || error}`);
        if (isSessionExpiredError(error)) {
            await leetCodeManager.handleSessionExpired();
            promptForSignIn();
            return;
        }
        await promptForOpenOutputChannel(
            `取消收藏失败: ${error?.message || error}，请查看输出日志。`,
            DialogType.error
        );
    }
}
