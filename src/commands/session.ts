// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as vscode from "vscode";
import { leetCodeChannel } from "../leetCodeChannel";
import { leetCodeManager } from "../leetCodeManager";
import { ISessionInfo, leetCodeApiClient } from "../services/leetCodeApiClient";
import { IQuickItemEx } from "../shared";
import { isSessionExpiredError } from "../utils/httpUtils";
import { DialogOptions, DialogType, promptForOpenOutputChannel, promptForSignIn } from "../utils/uiUtils";

export async function getSessionList(): Promise<ISession[]> {
    const signInStatus: string | undefined = leetCodeManager.getUser();
    if (!signInStatus) {
        promptForSignIn();
        return [];
    }
    const rawSessions: ISessionInfo[] = await leetCodeApiClient.listSessions();
    return rawSessions.map((s: ISessionInfo) => ({
        active: Boolean(s.is_active),
        id: s.id,
        name: s.name || "Anonymous Session",
        acQuestions: `${s.ac_questions ?? 0} / ${s.submitted_questions ?? 0}`,
        acSubmits: `${s.total_acs ?? 0} / ${s.total_submitted ?? 0}`,
    }));
}

export async function manageSessions(): Promise<void> {
    const choice: IQuickItemEx<ISession | string> | undefined = await vscode.window.showQuickPick(
        parseSessionsToPicks(true /* includeOperation */)
    );
    if (!choice || choice.description === "Active") {
        return;
    }
    if (choice.value === ":createSession") {
        await createSession();
        return;
    }
    if (choice.value === ":deleteSession") {
        await deleteSession();
        return;
    }
    try {
        await leetCodeApiClient.activateSession((choice.value as ISession).id);
        vscode.window.showInformationMessage(`已切换至会话：${choice.label}`);
        await vscode.commands.executeCommand("leetcodepp.refreshExplorer");
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Session Error] ${error?.stack || error}`);
        if (isSessionExpiredError(error)) {
            await leetCodeManager.handleSessionExpired();
            promptForSignIn();
            return;
        }
        await promptForOpenOutputChannel("切换会话失败，请查看输出日志。", DialogType.error);
    }
}

async function parseSessionsToPicks(includeOperations: boolean = false): Promise<Array<IQuickItemEx<ISession | string>>> {
    try {
        const sessions: ISession[] = await getSessionList();
        const picks: Array<IQuickItemEx<ISession | string>> = sessions.map((s: ISession) => ({
            label: `${s.active ? "$(check) " : ""}${s.name}`,
            description: s.active ? "Active" : "",
            detail: `AC Questions: ${s.acQuestions}, AC Submits: ${s.acSubmits}`,
            value: s,
        }));

        if (includeOperations) {
            picks.push(...parseSessionManagementOperations());
        }
        return picks;
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Session Error] ${error?.stack || error}`);
        if (isSessionExpiredError(error)) {
            await leetCodeManager.handleSessionExpired();
            promptForSignIn();
            return [];
        }
        await promptForOpenOutputChannel("获取会话列表失败，请查看输出日志。", DialogType.error);
        return [];
    }
}

function parseSessionManagementOperations(): Array<IQuickItemEx<string>> {
    return [
        {
            label: "$(plus) Create a session",
            description: "",
            detail: "新建一个刷题进度会话",
            value: ":createSession",
        },
        {
            label: "$(trashcan) Delete a session",
            description: "",
            detail: "删除一个非活动会话",
            value: ":deleteSession",
        },
    ];
}

async function createSession(): Promise<void> {
    const session: string | undefined = await vscode.window.showInputBox({
        prompt: "输入新会话名称",
        validateInput: (s: string): string | undefined => (s && s.trim() ? undefined : "会话名称不能为空"),
    });
    if (!session) {
        return;
    }
    try {
        await leetCodeApiClient.createSession(session.trim());
        vscode.window.showInformationMessage("新会话已创建，点击底部状态栏可随时切换。");
    } catch (error: any) {
        leetCodeChannel.appendLine(`[Session Error] ${error?.stack || error}`);
        await promptForOpenOutputChannel("创建会话失败，请查看输出日志。", DialogType.error);
    }
}

async function deleteSession(): Promise<void> {
    const choice: IQuickItemEx<ISession | string> | undefined = await vscode.window.showQuickPick(
        parseSessionsToPicks(false /* includeOperation */),
        { placeHolder: "选择要删除的会话" }
    );
    if (!choice) {
        return;
    }

    const selectedSession: ISession = choice.value as ISession;
    if (selectedSession.active) {
        vscode.window.showInformationMessage("无法删除当前正在使用的活动会话。");
        return;
    }

    const action: vscode.MessageItem | undefined = await vscode.window.showWarningMessage(
        `此操作不可恢复，确定要删除会话「${selectedSession.name}」吗？`,
        DialogOptions.yes,
        DialogOptions.no
    );
    if (action !== DialogOptions.yes) {
        return;
    }

    const confirm: string | undefined = await vscode.window.showInputBox({
        prompt: "输入 'yes' 以确认删除该会话",
        validateInput: (value: string): string => (value === "yes" ? "" : "请输入 'yes' 确认"),
    });

    if (confirm === "yes") {
        await leetCodeApiClient.deleteSession(selectedSession.id);
        vscode.window.showInformationMessage("会话已删除。");
    }
}

export interface ISession {
    active: boolean;
    id: number;
    name: string;
    acQuestions: string;
    acSubmits: string;
}
