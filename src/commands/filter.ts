// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as vscode from "vscode";
import { leetCodeTreeDataProvider } from "../explorer/LeetCodeTreeDataProvider";
import { IQuickItemEx, SortingStrategy } from "../shared";
import * as settingUtils from "../utils/settingUtils";
import { getSortingStrategy, getSortingStrategyLabel, switchSortingStrategy } from "./plugin";

type FilterAction =
    | "togglePremium"
    | "toggleHideSolved"
    | "setRatingRange"
    | "setSortStrategy"
    | "toggleShowRating"
    | "resetAll";

export async function openFilterSettings(): Promise<void> {
    const showPremium: boolean = settingUtils.shouldShowPremiumProblems();
    const hideSolved: boolean = settingUtils.shouldHideSolvedProblem();
    const showRating: boolean = settingUtils.shouldShowRating();
    const ratingRange: string = settingUtils.getRatingRangeRaw();
    const sortStrategy: SortingStrategy = getSortingStrategy();

    const items: Array<IQuickItemEx<FilterAction>> = [
        {
            label: `${showPremium ? "$(eye)" : "$(eye-closed)"} 会员题开关`,
            description: showPremium ? "当前: 显示 (带会员标记)" : "当前: 已隐藏会员题",
            detail: "开启时显示会员题并标注锁/VIP标记；关闭时自动隐藏所有会员题",
            value: "togglePremium",
        },
        {
            label: `${hideSolved ? "$(check)" : "$(circle-outline)"} 隐藏已通过 (AC) 题目`,
            description: hideSolved ? "当前: 已隐藏 AC 题目" : "当前: 显示全部题目",
            detail: "开启后仅展示未完成题目，题单内仍保持网页原顺序",
            value: "toggleHideSolved",
        },
        {
            label: "$(graph) Rating 难度分区间筛选",
            description: ratingRange ? `当前: ${ratingRange}` : "当前: 全部",
            detail: "按周赛难度分筛选题目（如 1400-1700），题单内仍保持网页原顺序",
            value: "setRatingRange",
        },
        {
            label: "$(sort-precedence) 官方题库排序方式",
            description: `当前: ${getSortingStrategyLabel(sortStrategy)}`,
            detail: "仅对官方题库目录生效；灵神题单与自定义题单始终保持网页原顺序",
            value: "setSortStrategy",
        },
        {
            label: `${showRating ? "$(symbol-number)" : "$(dash)"} 题目前缀显示 Rating`,
            description: showRating ? "当前: 显示" : "当前: 隐藏",
            detail: "开启时在题号前简洁显示周赛难度分（如 1650 [209] ...）",
            value: "toggleShowRating",
        },
        {
            label: "$(clear-all) 重置全部筛选与排序",
            description: "恢复默认显示",
            detail: "显示会员题、显示已 AC 题目、清空 Rating 区间、恢复默认题号排序",
            value: "resetAll",
        },
    ];

    const picked: IQuickItemEx<FilterAction> | undefined = await vscode.window.showQuickPick(items, {
        placeHolder: "Leetcode++ 筛选、排序与显示设置（点击任意项即时生效）",
        ignoreFocusOut: false,
    });

    if (!picked) {
        return;
    }

    const config: vscode.WorkspaceConfiguration = settingUtils.getWorkspaceConfiguration();

    switch (picked.value) {
        case "togglePremium":
            await config.update("showPremiumProblems", !showPremium, vscode.ConfigurationTarget.Global);
            break;
        case "toggleHideSolved":
            await config.update("hideSolved", !hideSolved, vscode.ConfigurationTarget.Global);
            break;
        case "toggleShowRating":
            await config.update("showRating", !showRating, vscode.ConfigurationTarget.Global);
            break;
        case "setSortStrategy":
            await switchSortingStrategy();
            return;
        case "setRatingRange": {
            const changed: boolean = await pickRatingRange(config, ratingRange);
            if (!changed) {
                return;
            }
            break;
        }
        case "resetAll":
            await config.update("showPremiumProblems", true, vscode.ConfigurationTarget.Global);
            await config.update("hideSolved", false, vscode.ConfigurationTarget.Global);
            await config.update("ratingRange", "", vscode.ConfigurationTarget.Global);
            await config.update("showRating", true, vscode.ConfigurationTarget.Global);
            await config.update("problems.sortStrategy", SortingStrategy.None, vscode.ConfigurationTarget.Global);
            break;
    }

    await leetCodeTreeDataProvider.refresh();
}

async function pickRatingRange(config: vscode.WorkspaceConfiguration, current: string): Promise<boolean> {
    const presets: Array<IQuickItemEx<string>> = [
        { label: `${!current ? "$(check) " : "    "}全部 (不限 Rating)`, value: "" },
        { label: `${current === "0-1400" ? "$(check) " : "    "}入门 (< 1400)`, description: "0-1400", value: "0-1400" },
        { label: `${current === "1400-1700" ? "$(check) " : "    "}基础提升 (1400 - 1700)`, description: "1400-1700", value: "1400-1700" },
        { label: `${current === "1700-2000" ? "$(check) " : "    "}进阶强化 (1700 - 2000)`, description: "1700-2000", value: "1700-2000" },
        { label: `${current === "2000-2400" ? "$(check) " : "    "}高难突破 (2000 - 2400)`, description: "2000-2400", value: "2000-2400" },
        { label: `${current === "2400-9999" ? "$(check) " : "    "}竞赛挑战 (>= 2400)`, description: "2400-9999", value: "2400-9999" },
        { label: "$(edit) 自定义区间...", description: "例如 1500-1900 或 <=1700", value: ":custom" },
    ];

    const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(presets, {
        placeHolder: "选择周赛难度分 (Rating) 区间",
    });

    if (!choice) {
        return false;
    }

    let nextValue: string = choice.value;
    if (nextValue === ":custom") {
        const input: string | undefined = await vscode.window.showInputBox({
            prompt: "输入 Rating 区间（例如 1400-1800、<=1700、>=2000，留空表示全部）",
            value: current,
            validateInput: (val: string): string | undefined => {
                const trimmed: string = val.trim();
                if (!trimmed) {
                    return undefined;
                }
                const parsed = settingUtils.parseRatingRange(trimmed);
                if (parsed.min === undefined && parsed.max === undefined) {
                    return "格式无效，请输入如 1400-1800、<=1700 或 >=2000";
                }
                return undefined;
            },
        });
        if (input === undefined) {
            return false;
        }
        nextValue = input.trim();
    }

    await config.update("ratingRange", nextValue, vscode.ConfigurationTarget.Global);
    return true;
}
