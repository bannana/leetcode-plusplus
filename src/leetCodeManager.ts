// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import axios from "axios";
import { EventEmitter } from "events";
import * as vscode from "vscode";
import { getLeetCodeEndpoint } from "./commands/plugin";
import { globalState } from "./globalState";
import { leetCodeChannel } from "./leetCodeChannel";
import { queryUserData } from "./request/query-user-data";
import { leetCodeApiClient } from "./services/leetCodeApiClient";
import { Endpoint, urls, urlsCn, UserStatus } from "./shared";
import { getAxiosProxyConfig } from "./utils/httpUtils";
import { parseQuery } from "./utils/toolUtils";
import { DialogType, promptForOpenOutputChannel } from "./utils/uiUtils";

class LeetCodeManager extends EventEmitter {
    private currentUser: string | undefined;
    private userStatus: UserStatus;

    constructor() {
        super();
        this.currentUser = undefined;
        this.userStatus = UserStatus.SignedOut;
        this.handleUriSignIn = this.handleUriSignIn.bind(this);
    }

    public async getLoginStatus(): Promise<void> {
        const cookie: string | undefined = globalState.getCookie();
        if (!cookie) {
            this.currentUser = undefined;
            this.userStatus = UserStatus.SignedOut;
            this.emit("statusChanged");
            return;
        }
        try {
            const data = await queryUserData();
            if (data && data.isSignedIn && data.username) {
                globalState.setUserStatus(data);
                this.currentUser = data.username;
                this.userStatus = UserStatus.SignedIn;
            } else {
                this.currentUser = undefined;
                this.userStatus = UserStatus.SignedOut;
                await globalState.removeAll();
            }
        } catch (error: any) {
            leetCodeChannel.appendLine(`[Auth] Failed to verify login status: ${error?.message || error}`);
            // Keep cached username if network is temporarily offline
            const cachedUser = globalState.getUserStatus();
            if (cachedUser?.username) {
                this.currentUser = cachedUser.username;
                this.userStatus = UserStatus.SignedIn;
            } else {
                this.currentUser = undefined;
                this.userStatus = UserStatus.SignedOut;
            }
        } finally {
            this.emit("statusChanged");
        }
    }

    private extractCookieFromCurl(raw: string): string | undefined {
        // Supports Chrome/Edge/Firefox "Copy as cURL (bash/cmd)":
        //   -H 'cookie: ...' / -H "Cookie: ..." / -b '...' / --cookie '...'
        const headerMatch: RegExpMatchArray | null = raw.match(/(?:-H|--header)\s+['"]\s*cookie\s*:\s*([^'"]+)['"]/i);
        if (headerMatch && headerMatch[1]) {
            return headerMatch[1].trim();
        }
        const bMatch: RegExpMatchArray | null = raw.match(/(?:-b|--cookie)\s+['"]([^'"]+)['"]/i);
        if (bMatch && bMatch[1]) {
            return bMatch[1].trim();
        }
        return undefined;
    }

    private async normalizeAndCompleteCookie(raw: string): Promise<string> {
        let cleaned: string = (raw || "").trim();
        if (!cleaned) {
            return "";
        }

        // 1. Support pasting browser "Copy as cURL" command directly
        if (/^curl\s+/i.test(cleaned)) {
            const fromCurl: string | undefined = this.extractCookieFromCurl(cleaned);
            if (!fromCurl) {
                throw new Error("未能从 cURL 命令中提取到 Cookie，请确认复制的是已登录请求的 cURL。");
            }
            cleaned = fromCurl;
        }

        // 2. Support pasting a vscode://...?cookie=... callback URI
        if (/^vscode(?:-insiders)?:\/\//i.test(cleaned)) {
            const idx: number = cleaned.indexOf("?");
            if (idx >= 0) {
                const params = parseQuery(cleaned.slice(idx + 1));
                if (params["cookie"]) {
                    cleaned = params["cookie"];
                }
            }
        }

        // 3. Strip leading "Cookie:" header name, wrapping quotes, and line breaks
        cleaned = cleaned.replace(/^cookie\s*:\s*/i, "").trim();
        if ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
            cleaned = cleaned.slice(1, -1);
        }
        cleaned = cleaned.replace(/[\r\n]+/g, " ").trim();
        if (!cleaned) {
            return "";
        }

        // 4. Support pasting raw LEETCODE_SESSION value directly (e.g. "eyJ...")
        const hasSessionKey: boolean = /(?:^|;\s*)LEETCODE_SESSION=/i.test(cleaned);
        if (!hasSessionKey) {
            if (!cleaned.includes(";") && (!cleaned.includes("=") || /^eyJ[A-Za-z0-9._-]+=*$/.test(cleaned))) {
                cleaned = `LEETCODE_SESSION=${cleaned}`;
            } else {
                throw new Error("未检测到 LEETCODE_SESSION，请粘贴 LEETCODE_SESSION 值、完整 Cookie 或浏览器复制的 cURL。");
            }
        }

        // 5. Auto-fetch csrftoken if missing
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
                    ...getAxiosProxyConfig(url),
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
        await globalState.setCookie(cookie);
        const data = await queryUserData();
        if (!data || !data.isSignedIn || !data.username) {
            await globalState.removeCookie();
            throw new Error("登录凭证无效或已过期，请确认已在浏览器登录力扣并复制最新的 LEETCODE_SESSION 值。");
        }
        await globalState.setUserStatus(data);
        leetCodeApiClient.clearMemoryCache();
        vscode.window.showInformationMessage(`已成功登录 Leetcode++：${data.username}`);
        this.currentUser = data.username;
        this.userStatus = UserStatus.SignedIn;
        this.emit("statusChanged");
    }

    public async handleUriSignIn(uri: vscode.Uri): Promise<void> {
        try {
            await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification }, async (progress) => {
                progress.report({ message: "正在同步用户信息..." });
                const queryParams = parseQuery(uri.query);
                const cookie = queryParams["cookie"];
                if (!cookie) {
                    promptForOpenOutputChannel("未能获取到登录 Cookie，请重新登录。", DialogType.error);
                    return;
                }
                await this.updateUserStatusWithCookie(cookie);
            });
        } catch (error: any) {
            leetCodeChannel.appendLine(`[UriSignIn Error] ${error?.stack || error}`);
            promptForOpenOutputChannel(`登录失败: ${error?.message || error}`, DialogType.error);
        }
    }

    public async signIn(): Promise<void> {
        const siteDomain: string = getLeetCodeEndpoint() === Endpoint.LeetCodeCN ? "leetcode.cn" : "leetcode.com";
        try {
            const rawInput: string | undefined = await vscode.window.showInputBox({
                title: `登录 Leetcode++ (${siteDomain})`,
                prompt: `直接粘贴 LEETCODE_SESSION 值（Cookies → ${siteDomain} → LEETCODE_SESSION），也支持完整 Cookie 或浏览器复制的 cURL`,
                placeHolder: "LEETCODE_SESSION 值（eyJ...）、完整 Cookie 或 curl '...'",
                password: true,
                ignoreFocusOut: true,
                validateInput: (s: string): string | undefined =>
                    s && s.trim() ? undefined : "请输入 LEETCODE_SESSION 值、完整 Cookie 或 cURL",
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
        this.currentUser = undefined;
        this.userStatus = UserStatus.SignedOut;
        leetCodeApiClient.clearMemoryCache();
        await globalState.removeAll();
        vscode.window.showInformationMessage("已退出登录。");
        this.emit("statusChanged");
    }

    public async handleSessionExpired(): Promise<void> {
        this.currentUser = undefined;
        this.userStatus = UserStatus.SignedOut;
        leetCodeApiClient.clearMemoryCache();
        await globalState.removeAll();
        this.emit("statusChanged");
    }

    public getStatus(): UserStatus {
        return this.userStatus;
    }

    public getUser(): string | undefined {
        return this.currentUser;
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
}

export const leetCodeManager: LeetCodeManager = new LeetCodeManager();
