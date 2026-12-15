// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import axios from "axios";
import * as cp from "child_process";
import { EventEmitter } from "events";
import * as vscode from "vscode";
import { leetCodeChannel } from "./leetCodeChannel";
import { leetCodeExecutor } from "./leetCodeExecutor";
import { Endpoint, loginArgsMapping, urls, urlsCn, UserStatus } from "./shared";
import { createEnvOption } from "./utils/cpUtils";
import { DialogType, promptForOpenOutputChannel } from "./utils/uiUtils";
import * as wsl from "./utils/wslUtils";
import { getLeetCodeEndpoint } from "./commands/plugin";
import { globalState } from "./globalState";
import { queryUserData } from "./request/query-user-data";
import { parseQuery } from "./utils/toolUtils";

class LeetCodeManager extends EventEmitter {
    private currentUser: string | undefined;
    private userStatus: UserStatus;
    private readonly successRegex: RegExp = /(?:.*)Successfully .*login as (.*)/i;
    private readonly failRegex: RegExp = /.*\[ERROR\].*/i;

    constructor() {
        super();
        this.currentUser = undefined;
        this.userStatus = UserStatus.SignedOut;
        this.handleUriSignIn = this.handleUriSignIn.bind(this);
    }

    public async getLoginStatus(): Promise<void> {
        try {
            const result: string = await leetCodeExecutor.getUserInfo();
            this.currentUser = this.tryParseUserName(result);
            this.userStatus = UserStatus.SignedIn;
            if (globalState.getCookie() && !globalState.getUserStatus()) {
                queryUserData()
                    .then((data) => {
                        if (data && data.isSignedIn) {
                            globalState.setUserStatus(data);
                        }
                    })
                    .catch(() => { /* ignore background status refresh errors */ });
            }
        } catch (error) {
            this.currentUser = undefined;
            this.userStatus = UserStatus.SignedOut;
            globalState.removeAll();
        } finally {
            this.emit("statusChanged");
        }
    }

    private async normalizeAndCompleteCookie(raw: string): Promise<string> {
        let cleaned: string = (raw || "").trim();
        // Support pasting a vscode://...?cookie=... callback URI
        if (/^vscode(?:-insiders)?:\/\//i.test(cleaned)) {
            const idx: number = cleaned.indexOf("?");
            if (idx >= 0) {
                const params = parseQuery(cleaned.slice(idx + 1));
                if (params["cookie"]) {
                    cleaned = params["cookie"];
                }
            }
        }
        // Strip leading "Cookie:" header name if copied from DevTools
        cleaned = cleaned.replace(/^cookie\s*:\s*/i, "").trim();
        // Remove wrapping quotes and embedded line breaks
        if ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
            cleaned = cleaned.slice(1, -1);
        }
        cleaned = cleaned.replace(/[\r\n]+/g, " ").trim();
        if (!cleaned) {
            return "";
        }

        // If user pasted only the raw LEETCODE_SESSION token value (e.g. "eyJ..." without key=value),
        // automatically wrap it as LEETCODE_SESSION=<value>.
        const hasSessionKey: boolean = /(?:^|;\s*)LEETCODE_SESSION=/i.test(cleaned);
        if (!hasSessionKey) {
            if (!cleaned.includes(";") && (!cleaned.includes("=") || /^eyJ[A-Za-z0-9._-]+=*$/.test(cleaned))) {
                cleaned = `LEETCODE_SESSION=${cleaned}`;
            } else {
                throw new Error("未检测到 LEETCODE_SESSION，请直接粘贴 LEETCODE_SESSION 的值或包含 LEETCODE_SESSION=... 的完整 Cookie。");
            }
        }

        // Auto-fetch csrftoken if missing (vsc-leetcode-cli requires both LEETCODE_SESSION and csrftoken)
        const hasCsrfKey: boolean = /(?:^|;\s*)csrftoken=/i.test(cleaned);
        if (!hasCsrfKey) {
            const csrfToken: string | undefined = await this.fetchFreshCsrfToken();
            if (!csrfToken) {
                throw new Error("自动获取 csrftoken 失败，请粘贴包含 csrftoken=...; LEETCODE_SESSION=... 的完整 Cookie。");
            }
            cleaned = `csrftoken=${csrfToken}; ${cleaned}`;
        }

        return cleaned;
    }

    private async fetchFreshCsrfToken(): Promise<string | undefined> {
        const isCn: boolean = getLeetCodeEndpoint() === Endpoint.LeetCodeCN;
        const probeUrls: string[] = isCn
            ? ["https://leetcode.cn/graphql/", "https://leetcode.cn/"]
            : ["https://leetcode.com/graphql/", "https://leetcode.com/"];

        for (const url of probeUrls) {
            try {
                const res = await axios.get(url, {
                    timeout: 15000,
                    validateStatus: () => true,
                    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
                });
                const setCookies: string[] | undefined = res.headers?.["set-cookie"];
                if (Array.isArray(setCookies)) {
                    for (const sc of setCookies) {
                        const m: RegExpMatchArray | null = sc.match(/(?:^|;\s*)csrftoken=([^;]+)/i);
                        if (m && m[1]) {
                            return m[1].trim();
                        }
                    }
                }
            } catch (err: any) {
                leetCodeChannel.appendLine(`[SignIn] Failed to fetch csrftoken from ${url}: ${err?.message || err}`);
            }
        }
        return undefined;
    }

    private async updateUserStatusWithCookie(rawCookie: string): Promise<void> {
        const cookie: string = await this.normalizeAndCompleteCookie(rawCookie);
        if (!cookie) {
            throw new Error("输入不能为空");
        }
        globalState.setCookie(cookie);
        const data = await queryUserData();
        if (!data || !data.isSignedIn || !data.username) {
            globalState.removeCookie();
            throw new Error("登录凭证无效或已过期，请确认已在浏览器登录力扣并复制最新的 LEETCODE_SESSION 值。");
        }
        globalState.setUserStatus(data);
        await this.setCookieToCli(cookie, data.username);
        vscode.window.showInformationMessage(`已成功登录 Leetcode++：${data.username}`);
        this.currentUser = data.username;
        this.userStatus = UserStatus.SignedIn;
        this.emit("statusChanged");
    }

    public async handleUriSignIn(uri: vscode.Uri): Promise<void> {
        try {
            await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification }, async (progress: vscode.Progress<{}>) => {
                progress.report({ message: "Fetching user data..." });
                const queryParams = parseQuery(uri.query);
                const cookie = queryParams["cookie"];
                if (!cookie) {
                    promptForOpenOutputChannel(`Failed to get cookie. Please log in again`, DialogType.error);
                    return;
                }

                await this.updateUserStatusWithCookie(cookie)

            });
        } catch (error) {
            promptForOpenOutputChannel(`Failed to log in. Please open the output channel for details`, DialogType.error);
        }
    }

    public async handleInputCookieSignIn(): Promise<boolean> {
        const isCn: boolean = getLeetCodeEndpoint() === Endpoint.LeetCodeCN;
        const siteDomain: string = isCn ? "leetcode.cn" : "leetcode.com";
        const cookie: string | undefined = await vscode.window.showInputBox({
            title: `登录 Leetcode++ (${siteDomain})`,
            prompt: `粘贴 LEETCODE_SESSION 的值（F12 → Application/应用 → Cookies → ${siteDomain} → LEETCODE_SESSION），或粘贴完整 Cookie`,
            placeHolder: "直接粘贴 LEETCODE_SESSION 值（eyJ...）或完整 Cookie 键值对",
            password: true,
            ignoreFocusOut: true,
            validateInput: (s: string): string | undefined =>
                s && s.trim() ? undefined : "请输入 LEETCODE_SESSION 值或完整 Cookie",
        });

        if (!cookie) {
            return false;
        }

        await this.updateUserStatusWithCookie(cookie);
        return true;
    }

    public async signIn(): Promise<void> {
        try {
            const rawInput: string | undefined = await vscode.window.showInputBox({
                title: `登录 Leetcode++ (${getLeetCodeEndpoint() === Endpoint.LeetCodeCN ? "leetcode.cn" : "leetcode.com"})`,
                prompt: "直接粘贴 LEETCODE_SESSION 的值（浏览器 F12 → 应用/Application → Cookies → LEETCODE_SESSION），也支持粘贴完整 Cookie",
                placeHolder: "LEETCODE_SESSION 值（eyJ...）或 LEETCODE_SESSION=...; csrftoken=...",
                password: true,
                ignoreFocusOut: true,
                validateInput: (s: string): string | undefined =>
                    s && s.trim() ? undefined : "请输入 LEETCODE_SESSION 值或完整 Cookie",
            });
            if (!rawInput) {
                return;
            }
            await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: "正在验证登录凭证并同步用户信息..." },
                async () => {
                    await this.updateUserStatusWithCookie(rawInput);
                }
            );
        } catch (error: any) {
            leetCodeChannel.appendLine(`[SignIn Error] ${error?.stack || error}`);
            promptForOpenOutputChannel(
                `登录失败: ${error?.message || error}。请查看输出日志。`,
                DialogType.error
            );
        }
    }

    public async signOut(): Promise<void> {
        try {
            await leetCodeExecutor.signOut();
            vscode.window.showInformationMessage("Successfully signed out.");
            this.currentUser = undefined;
            this.userStatus = UserStatus.SignedOut;
            globalState.removeAll();
            this.emit("statusChanged");
        } catch (error) {
            // swallow the error when sign out.
        }
    }

    public getStatus(): UserStatus {
        return this.userStatus;
    }

    public getUser(): string | undefined {
        return this.currentUser;
    }

    private tryParseUserName(output: string): string {
        const reg: RegExp = /^\s*.\s*(.+?)\s*https:\/\/leetcode/m;
        const match: RegExpMatchArray | null = output.match(reg);
        if (match && match.length === 2) {
            return match[1].trim();
        }

        return "Unknown";
    }

    public getAuthLoginUrl(): string {
        switch (getLeetCodeEndpoint()) {
            case Endpoint.LeetCodeCN:
                return urlsCn.authLoginUrl;
            case Endpoint.LeetCode:
            default:
                return urls.authLoginUrl;
        }
    }

    public setCookieToCli(cookie: string, name: string): Promise<void> {
        return new Promise(async (resolve: (res: void) => void, reject: (e: Error) => void) => {
            const leetCodeBinaryPath: string = await leetCodeExecutor.getLeetCodeBinaryPath();

            const childProc: cp.ChildProcess = wsl.useWsl()
                ? cp.spawn("wsl", [leetCodeExecutor.node, leetCodeBinaryPath, "user", loginArgsMapping.get("Cookie") ?? ""], {
                      shell: true,
                  })
                : cp.spawn(leetCodeExecutor.node, [leetCodeBinaryPath, "user", loginArgsMapping.get("Cookie") ?? ""], {
                      shell: true,
                      env: createEnvOption(),
                  });

            let settled: boolean = false;
            const finishResolve = (): void => {
                if (!settled) {
                    settled = true;
                    resolve();
                }
            };
            const finishReject = (err: Error): void => {
                if (!settled) {
                    settled = true;
                    reject(err);
                }
            };

            childProc.stdout?.on("data", async (data: string | Buffer) => {
                data = data.toString();
                leetCodeChannel.append(data);
                const successMatch: RegExpMatchArray | null = data.match(this.successRegex);
                if (successMatch && successMatch[1]) {
                    childProc.stdin?.end();
                    return finishResolve();
                } else if (data.match(this.failRegex)) {
                    childProc.stdin?.end();
                    return finishReject(new Error("CLI Cookie 登录失败，请查看输出日志。"));
                } else if (data.match(/login: /)) {
                    childProc.stdin?.write(`${name}\n`);
                } else if (data.match(/cookie: /)) {
                    childProc.stdin?.write(`${cookie}\n`);
                }
            });

            childProc.stderr?.on("data", (data: string | Buffer) => leetCodeChannel.append(data.toString()));

            childProc.on("error", finishReject);
            childProc.on("close", (code: number | null) => {
                if (!settled) {
                    finishReject(new Error(`CLI 进程异常退出 (exit code: ${code})`));
                }
            });
        });
    }
}

export const leetCodeManager: LeetCodeManager = new LeetCodeManager();
