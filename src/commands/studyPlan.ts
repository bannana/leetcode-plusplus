// Copyright (c) Leetcode++ Contributors.
// Licensed under the MIT license.

import * as fse from "fs-extra";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { LeetCodeNode } from "../explorer/LeetCodeNode";
import { leetCodeTreeDataProvider } from "../explorer/LeetCodeTreeDataProvider";
import { leetCodeChannel } from "../leetCodeChannel";
import { problemMetaService } from "../services/problemMetaService";
import { ratingService } from "../services/ratingService";
import { IStudyPlan } from "../services/studyPlanParser";
import { studyPlanService } from "../services/studyPlanService";
import { IQuickItemEx } from "../shared";
import { sanitizeFileNameSegment } from "../utils/problemUtils";
import { DialogOptions, DialogType, promptForOpenOutputChannel } from "../utils/uiUtils";
import { IStudyPlanIntroPayload, leetCodeStudyPlanIntroProvider } from "../webview/leetCodeStudyPlanIntroProvider";

export function showStudyPlanIntro(payload?: IStudyPlanIntroPayload): void {
    if (!payload || !payload.markdown) {
        return;
    }
    leetCodeStudyPlanIntroProvider.showIntro(payload);
}

export async function refreshStudyPlansAndRatings(): Promise<void> {
    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: "Leetcode++ 正在同步最新题单与周赛 Rating",
            cancellable: false,
        },
        async (progress: vscode.Progress<{ message?: string; increment?: number }>) => {
            try {
                progress.report({ message: "正在更新周赛难度分 (Rating) 与题库元数据...", increment: 10 });
                const [ratingOk] = await Promise.all([
                    ratingService.refresh(true),
                    problemMetaService.refresh(true),
                ]);

                const count: number = await studyPlanService.refresh0x3FPlans(progress);
                await leetCodeTreeDataProvider.refresh();

                const ratingMsg: string = ratingOk ? `Rating (${ratingService.getCount()} 题)` : "Rating 沿用本地缓存";
                vscode.window.showInformationMessage(`同步完成：已更新 ${count} 个灵神专题题单，${ratingMsg}。`);
            } catch (error: any) {
                leetCodeChannel.appendLine(`[Sync Error] ${error?.stack || error}`);
                await promptForOpenOutputChannel(
                    `同步灵神题单失败: ${error?.message || error}，请查看输出日志。`,
                    DialogType.error
                );
            }
        }
    );
}

export async function addDiscussStudyPlan(): Promise<void> {
    const url: string | undefined = await vscode.window.showInputBox({
        prompt: "粘贴力扣中国站讨论区题单链接（支持 discuss/post/... 或 circle/discuss/...）",
        placeHolder: "https://leetcode.cn/discuss/post/...",
        ignoreFocusOut: true,
        validateInput: (val: string): string | undefined => {
            const trimmed: string = val.trim();
            if (!trimmed) {
                return "链接不能为空";
            }
            if (!/leetcode\.cn\/(discuss\/post\/\d+|circle\/discuss\/[a-zA-Z0-9]+)/.test(trimmed)) {
                return "请输入有效的力扣中国站讨论区链接";
            }
            return undefined;
        },
    });
    if (!url) {
        return;
    }

    const customTitle: string | undefined = await vscode.window.showInputBox({
        prompt: "可选：自定义题单显示名称（留空则自动使用帖子标题）",
        ignoreFocusOut: true,
    });
    if (customTitle === undefined) {
        return;
    }

    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: "正在解析讨论区题单...",
        },
        async () => {
            try {
                const plan = await studyPlanService.addCustomDiscussPlan(url, customTitle);
                await leetCodeTreeDataProvider.refresh();
                vscode.window.showInformationMessage(`已添加自定义题单：${plan.title}`);
            } catch (error: any) {
                leetCodeChannel.appendLine(`[AddDiscussPlan Error] ${error?.stack || error}`);
                vscode.window.showErrorMessage(`添加题单失败: ${error?.message || error}`);
            }
        }
    );
}

export async function importLocalStudyPlan(): Promise<void> {
    const uris: vscode.Uri[] | undefined = await vscode.window.showOpenDialog({
        canSelectFiles: true,
        canSelectFolders: false,
        canSelectMany: false,
        openLabel: "导入题单",
        filters: {
            "Study Plan Files": ["json", "md", "markdown", "txt"],
            "All Files": ["*"],
        },
    });
    if (!uris || uris.length === 0) {
        return;
    }

    try {
        const plans = await studyPlanService.importLocalStudyPlan(uris[0].fsPath);
        await leetCodeTreeDataProvider.refresh();
        vscode.window.showInformationMessage(`成功导入 ${plans.length} 个题单：${plans.map((p) => p.title).join("、")}`);
    } catch (error: any) {
        leetCodeChannel.appendLine(`[ImportLocalPlan Error] ${error?.stack || error}`);
        vscode.window.showErrorMessage(`导入本地题单失败: ${error?.message || error}`);
    }
}

export async function refreshCustomStudyPlan(node?: LeetCodeNode): Promise<void> {
    const planId: string | undefined = node?.studyPlanId;
    if (!planId) {
        return;
    }
    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: `正在刷新题单: ${node?.name}...`,
        },
        async () => {
            try {
                const updated = await studyPlanService.refreshCustomPlan(planId);
                await leetCodeTreeDataProvider.refresh();
                if (updated) {
                    vscode.window.showInformationMessage(`已刷新题单：${updated.title}`);
                }
            } catch (error: any) {
                vscode.window.showErrorMessage(`刷新失败: ${error?.message || error}`);
            }
        }
    );
}

export async function removeCustomStudyPlan(node?: LeetCodeNode): Promise<void> {
    const planId: string | undefined = node?.studyPlanId;
    if (!planId) {
        return;
    }
    const confirm: vscode.MessageItem | undefined = await vscode.window.showWarningMessage(
        `确定要删除自定义题单「${node?.name}」吗？`,
        DialogOptions.yes,
        DialogOptions.no
    );
    if (confirm !== DialogOptions.yes) {
        return;
    }
    await studyPlanService.removeCustomPlan(planId);
    await leetCodeTreeDataProvider.refresh();
    vscode.window.showInformationMessage(`已删除题单：${node?.name}`);
}

export async function exportStudyPlan(node?: LeetCodeNode): Promise<void> {
    const planId: string | undefined = node?.studyPlanId;
    const plan: IStudyPlan | undefined = planId ? studyPlanService.getPlanById(planId) : undefined;
    if (!plan) {
        await exportStudyPlanCache();
        return;
    }

    const formatChoice: IQuickItemEx<"json" | "md"> | undefined = await vscode.window.showQuickPick(
        [
            { label: "JSON (.json)", description: "完整结构，可直接重新导入 Leetcode++", value: "json" },
            { label: "Markdown (.md)", description: "便于阅读、编辑和二次导入", value: "md" },
        ],
        { placeHolder: `选择导出格式：${plan.title}` }
    );
    if (!formatChoice) {
        return;
    }

    const safeName: string = sanitizeFileNameSegment(plan.title) || "studyplan";
    const ext: string = formatChoice.value;
    const defaultUri: vscode.Uri = vscode.Uri.file(path.join(os.homedir(), `${safeName}.${ext}`));
    const saveUri: vscode.Uri | undefined = await vscode.window.showSaveDialog({
        defaultUri,
        saveLabel: "导出",
        filters: ext === "json" ? { JSON: ["json"] } : { Markdown: ["md"] },
    });
    if (!saveUri) {
        return;
    }

    try {
        if (ext === "json") {
            await fse.writeJson(saveUri.fsPath, plan, { spaces: 2 });
        } else {
            await fse.writeFile(saveUri.fsPath, studyPlanService.exportPlanToMarkdown(plan), "utf8");
        }
        await notifyExportSuccess(saveUri);
    } catch (error: any) {
        vscode.window.showErrorMessage(`导出失败: ${error?.message || error}`);
    }
}

export async function exportStudyPlanCache(): Promise<void> {
    type ExportTarget = "custom" | "0x3f" | "all-plans" | "ratings";
    const picks: Array<IQuickItemEx<ExportTarget>> = [
        {
            label: "$(bookmark) 导出自定义题单 (JSON)",
            description: `${studyPlanService.getCustomPlans().length} 个题单`,
            detail: "导出你添加的讨论区题单与本地导入题单，可直接重新导入恢复",
            value: "custom",
        },
        {
            label: "$(book) 导出灵神全套题单缓存 (JSON)",
            description: `${studyPlanService.get0x3FPlans().length} 个专题`,
            detail: "导出当前本地缓存的灵神全套专题题单",
            value: "0x3f",
        },
        {
            label: "$(archive) 导出全部题单（灵神 + 自定义，JSON）",
            description: `${studyPlanService.getAllPlans().length} 个题单`,
            detail: "一次性打包导出全部题单缓存",
            value: "all-plans",
        },
        {
            label: "$(graph) 导出周赛 Rating 缓存 (JSON)",
            description: `${ratingService.getCount()} 道题`,
            detail: "导出当前本地缓存的周赛难度分数据",
            value: "ratings",
        },
    ];

    const choice: IQuickItemEx<ExportTarget> | undefined = await vscode.window.showQuickPick(picks, {
        placeHolder: "选择要导出的题单或缓存数据",
    });
    if (!choice) {
        return;
    }

    let data: any;
    let defaultFileName: string;
    switch (choice.value) {
        case "custom":
            data = studyPlanService.getCustomPlans();
            if (data.length === 0) {
                vscode.window.showInformationMessage("当前没有自定义题单可导出。");
                return;
            }
            defaultFileName = "leetcodepp-custom-studyplans.json";
            break;
        case "0x3f":
            data = studyPlanService.get0x3FPlans();
            defaultFileName = "leetcodepp-0x3f-studyplans.json";
            break;
        case "all-plans":
            data = studyPlanService.getAllPlans();
            defaultFileName = "leetcodepp-all-studyplans.json";
            break;
        case "ratings":
            data = ratingService.getAllEntries();
            defaultFileName = "leetcodepp-ratings-cache.json";
            break;
    }

    const saveUri: vscode.Uri | undefined = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file(path.join(os.homedir(), defaultFileName)),
        saveLabel: "导出缓存",
        filters: { JSON: ["json"] },
    });
    if (!saveUri) {
        return;
    }

    try {
        await fse.writeJson(saveUri.fsPath, data, { spaces: 2 });
        await notifyExportSuccess(saveUri);
    } catch (error: any) {
        vscode.window.showErrorMessage(`导出缓存失败: ${error?.message || error}`);
    }
}

async function notifyExportSuccess(uri: vscode.Uri): Promise<void> {
    const action: string | undefined = await vscode.window.showInformationMessage(
        `已成功导出至：${uri.fsPath}`,
        "打开文件"
    );
    if (action === "打开文件") {
        await vscode.window.showTextDocument(uri);
    }
}
