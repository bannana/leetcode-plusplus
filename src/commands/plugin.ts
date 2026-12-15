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

const SORT_OPTIONS: Array<{ strategy: SortingStrategy; label: string }> = [
    { strategy: SortingStrategy.None, label: "默认 (按题号升序)" },
    { strategy: SortingStrategy.RatingAsc, label: "周赛 Rating (从低到高)" },
    { strategy: SortingStrategy.RatingDesc, label: "周赛 Rating (从高到低)" },
    { strategy: SortingStrategy.AcceptanceRateAsc, label: "通过率 (从低到高)" },
    { strategy: SortingStrategy.AcceptanceRateDesc, label: "通过率 (从高到低)" },
];

export function getSortingStrategyLabel(strategy: SortingStrategy): string {
    const found = SORT_OPTIONS.find((o) => o.strategy === strategy);
    return found ? found.label : strategy;
}

export async function switchSortingStrategy(): Promise<boolean> {
    const currentStrategy: SortingStrategy = getSortingStrategy();
    const picks: Array<IQuickItemEx<string>> = SORT_OPTIONS.map((opt) => ({
        label: `${currentStrategy === opt.strategy ? "$(check)" : "    "} ${opt.label}`,
        description: opt.strategy,
        value: opt.strategy,
    }));

    const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(picks, {
        placeHolder: "选择官方题库排序方式（灵神题单与自定义题单始终保持网页原顺序）",
    });
    if (!choice || choice.value === currentStrategy) {
        return false;
    }

    const leetCodeConfig: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("leetcodepp");
    await leetCodeConfig.update("problems.sortStrategy", choice.value, true);
    await leetCodeTreeDataProvider.refresh();
    return true;
}

export function getSortingStrategy(): SortingStrategy {
    const leetCodeConfig: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("leetcodepp");
    return leetCodeConfig.get<SortingStrategy>("problems.sortStrategy", SortingStrategy.None);
}
