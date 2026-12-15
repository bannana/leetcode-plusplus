// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as fse from "fs-extra";
import * as path from "path";
import * as vscode from "vscode";
import { globalState } from "../globalState";
import { leetCodeChannel } from "../leetCodeChannel";
import { leetCodeApiClient } from "../services/leetCodeApiClient";
import { DialogType, promptForOpenOutputChannel } from "../utils/uiUtils";

export async function deleteCache(): Promise<void> {
    try {
        leetCodeApiClient.clearMemoryCache();
        const context: vscode.ExtensionContext | undefined = globalState.getExtensionContext();
        if (context) {
            const storageDir: string = context.globalStorageUri.fsPath;
            for (const file of ["rating-cache.json", "problems-meta-cache.json", "0x3f-cache.json"]) {
                const fullPath: string = path.join(storageDir, file);
                if (await fse.pathExists(fullPath)) {
                    await fse.remove(fullPath);
                }
            }
        }
        vscode.window.showInformationMessage("已清除 Leetcode++ 本地缓存（自定义题单与登录状态已保留）。");
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Cache Error] ${error?.stack || error}`);
        await promptForOpenOutputChannel("清除缓存失败，请查看输出日志。", DialogType.error);
    }
}
