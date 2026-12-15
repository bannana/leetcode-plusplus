// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as fse from "fs-extra";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { IQuickItemEx } from "../shared";
import { getWorkspaceConfiguration, getWorkspaceFolder } from "./settingUtils";
import { showDirectorySelectDialog } from "./uiUtils";

export async function selectWorkspaceFolder(): Promise<string> {
    let workspaceFolderSetting: string = getWorkspaceFolder();
    if (workspaceFolderSetting.trim() === "") {
        workspaceFolderSetting = await determineLeetCodeFolder();
        if (workspaceFolderSetting === "") {
            // User cancelled
            return workspaceFolderSetting;
        }
    }
    let needAsk: boolean = true;
    await fse.ensureDir(workspaceFolderSetting);
    for (const folder of vscode.workspace.workspaceFolders || []) {
        if (isSubFolder(folder.uri.fsPath, workspaceFolderSetting)) {
            needAsk = false;
        }
    }

    if (needAsk) {
        const choice: string | undefined = await vscode.window.showQuickPick(
            [
                OpenOption.justOpenFile,
                OpenOption.openInCurrentWindow,
                OpenOption.openInNewWindow,
                OpenOption.addToWorkspace,
            ],
            { placeHolder: "The Leetcode++ workspace folder is not opened in VS Code, would you like to open it?" },
        );

        switch (choice) {
            case OpenOption.justOpenFile:
                return workspaceFolderSetting;
            case OpenOption.openInCurrentWindow:
                await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(workspaceFolderSetting), false);
                return "";
            case OpenOption.openInNewWindow:
                await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(workspaceFolderSetting), true);
                return "";
            case OpenOption.addToWorkspace:
                vscode.workspace.updateWorkspaceFolders(vscode.workspace.workspaceFolders?.length ?? 0, 0, { uri: vscode.Uri.file(workspaceFolderSetting) });
                break;
            default:
                return "";
        }
    }

    return workspaceFolderSetting;
}

export async function getActiveFilePath(uri?: vscode.Uri): Promise<string | undefined> {
    let textEditor: vscode.TextEditor | undefined;
    if (uri) {
        textEditor = await vscode.window.showTextDocument(uri, { preview: false });
    } else {
        textEditor = vscode.window.activeTextEditor;
    }

    if (!textEditor) {
        return undefined;
    }
    if (textEditor.document.isDirty && !await textEditor.document.save()) {
        vscode.window.showWarningMessage("Please save the solution file first.");
        return undefined;
    }
    return textEditor.document.uri.fsPath;
}

function isSubFolder(from: string, to: string): boolean {
    const relative: string = path.relative(from, to);
    if (relative === "") {
        return true;
    }
    return !relative.startsWith("..") && !path.isAbsolute(relative);
}

async function determineLeetCodeFolder(): Promise<string> {
    let result: string;
    const picks: Array<IQuickItemEx<string>> = [
        {
            label: "$(home) 默认目录",
            detail: `${path.join(os.homedir(), ".leetcode")}`,
            value: `${path.join(os.homedir(), ".leetcode")}`,
        },
        {
            label: "$(file-directory) 自定义目录...",
            detail: "手动选择一个本地文件夹保存题目代码",
            value: ":browse",
        },
    ];
    const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(
        picks,
        {
            title: "初始化 Leetcode++ 代码保存目录 (1/2)",
            placeHolder: "选择本地题目代码的保存根目录",
            ignoreFocusOut: true,
        },
    );
    if (!choice) {
        return "";
    } else if (choice.value === ":browse") {
        const directory: vscode.Uri[] | undefined = await showDirectorySelectDialog();
        if (!directory || directory.length < 1) {
            return "";
        }
        result = directory[0].fsPath;
    } else {
        result = choice.value;
    }

    const config: vscode.WorkspaceConfiguration = getWorkspaceConfiguration();
    const inspected = config.inspect<Record<string, any>>("filePath");
    const hasCustomFilePath: boolean = Boolean(
        inspected?.globalValue || inspected?.workspaceValue || inspected?.workspaceFolderValue
    );

    if (!hasCustomFilePath) {
        const pickedTemplate: string | undefined = await selectInitialArchiveLayout();
        // If user dismisses step 2 (Esc), fall back to the recommended ${studyPlan} layout
        const chosenFolderTemplate: string = pickedTemplate !== undefined ? pickedTemplate : "${studyPlan}";
        const existingFilePath: Record<string, any> = config.get<Record<string, any>>("filePath") || {};
        const defaultFilename: string =
            existingFilePath?.default?.filename || "${id}.${kebab-case-name}.${ext}";
        await config.update(
            "filePath",
            {
                ...existingFilePath,
                default: {
                    folder: chosenFolderTemplate,
                    filename: defaultFilename,
                },
            },
            vscode.ConfigurationTarget.Global
        );
    }

    await config.update("workspaceFolder", result, vscode.ConfigurationTarget.Global);
    return result;
}

async function selectInitialArchiveLayout(): Promise<string | undefined> {
    const layoutPicks: Array<IQuickItemEx<string>> = [
        {
            label: "$(book) 按题单分目录 (推荐)",
            description: "${studyPlan}",
            detail: "例如：1. 滑动窗口与双指针/209.minimum-size-subarray-sum.cpp（非题单题目归入 general/）",
            value: "${studyPlan}",
        },
        {
            label: "$(list-flat) 全部平铺在根目录",
            description: "无子目录",
            detail: "例如：209.minimum-size-subarray-sum.cpp",
            value: "",
        },
        {
            label: "$(flame) 按难度分目录",
            description: "${difficulty}",
            detail: "例如：easy/1.two-sum.cpp、medium/209.minimum-size-subarray-sum.cpp",
            value: "${difficulty}",
        },
        {
            label: "$(code) 按编程语言分目录",
            description: "${language}",
            detail: "例如：cpp/209.minimum-size-subarray-sum.cpp、python3/209.minimum-size-subarray-sum.py",
            value: "${language}",
        },
        {
            label: "$(folder-library) 按题单 + 语言分目录",
            description: "${studyPlan}/${language}",
            detail: "例如：1. 滑动窗口与双指针/cpp/209.minimum-size-subarray-sum.cpp",
            value: "${studyPlan}/${language}",
        },
    ];

    const picked: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(layoutPicks, {
        title: "选择本地代码归档方式 (2/2)",
        placeHolder: "确定后即按此目录结构保存后续题目代码（后续如需微调可在 VS Code 设置中修改 leetcodepp.filePath）",
        ignoreFocusOut: true,
    });
    return picked ? picked.value : undefined;
}

enum OpenOption {
    justOpenFile = "Just open the problem file",
    openInCurrentWindow = "Open in current window",
    openInNewWindow = "Open in new window",
    addToWorkspace = "Add to workspace",
}
