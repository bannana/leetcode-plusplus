// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as vscode from "vscode";
import { leetCodeTreeDataProvider } from "../explorer/LeetCodeTreeDataProvider";
import { leetCodeApiClient } from "../services/leetCodeApiClient";
import { Endpoint, IQuickItemEx, SortingStrategy } from "../shared";
import { DialogType, promptForOpenOutputChannel, promptForSignIn } from "../utils/uiUtils";

export async function switchEndpoint(): Promise<void> {
    const isCnEnabled: boolean = getLeetCodeEndpoint() === Endpoint.LeetCodeCN;
    const picks: Array<IQuickItemEx<string>> = [
        {
            label: `${isCnEnabled ? "" : "$(check) "}LeetCode`,
            description: "leetcode.com",
            detail: "Enable LeetCode US",
            value: Endpoint.LeetCode,
        },
        {
            label: `${isCnEnabled ? "$(check) " : ""}力扣`,
            description: "leetcode.cn",
            detail: "启用中国版 LeetCode",
            value: Endpoint.LeetCodeCN,
        },
    ];
    const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(picks);
    if (!choice || choice.value === getLeetCodeEndpoint()) {
        return;
    }
    const leetCodeConfig: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("leetcodepp");
    try {
        const endpoint: string = choice.value;
        await leetCodeConfig.update("endpoint", endpoint, true /* UserSetting */);
        leetCodeApiClient.clearMemoryCache();
        vscode.window.showInformationMessage(`已切换站点至 ${endpoint}`);
    } catch (error) {
        await promptForOpenOutputChannel("切换站点失败，请查看输出日志。", DialogType.error);
    }

    try {
        await vscode.commands.executeCommand("leetcodepp.signout");
        await promptForSignIn();
    } catch (error) {
        await promptForOpenOutputChannel("登录提示失败，请查看输出日志。", DialogType.error);
    }
}

export function getLeetCodeEndpoint(): string {
    const leetCodeConfig: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("leetcodepp");
    return leetCodeConfig.get<string>("endpoint", Endpoint.LeetCodeCN);
}

const SORT_ORDER: SortingStrategy[] = [
    SortingStrategy.None,
    SortingStrategy.AcceptanceRateAsc,
    SortingStrategy.AcceptanceRateDesc,
];

export async function switchSortingStrategy(): Promise<void> {
    const currentStrategy: SortingStrategy = getSortingStrategy();
    const picks: Array<IQuickItemEx<string>> = SORT_ORDER.map((s: SortingStrategy) => ({
        label: `${currentStrategy === s ? "$(check)" : "    "} ${s}`,
        value: s,
    }));

    const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(picks);
    if (!choice || choice.value === currentStrategy) {
        return;
    }

    const leetCodeConfig: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("leetcodepp");
    await leetCodeConfig.update("problems.sortStrategy", choice.value, true);
    await leetCodeTreeDataProvider.refresh();
}

export function getSortingStrategy(): SortingStrategy {
    const leetCodeConfig: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("leetcodepp");
    return leetCodeConfig.get<SortingStrategy>("problems.sortStrategy", SortingStrategy.None);
}
