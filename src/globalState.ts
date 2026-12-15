// Copyright (c) leo.zhao. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as vscode from "vscode";

const CookieSecretKey = "leetcodepp-cookie-secret";
const LegacyCookieKey = "leetcodepp-cookie";
const UserStatusKey = "leetcodepp-user-status";

export type UserDataType = {
    isSignedIn: boolean;
    isPremium: boolean;
    username: string;
    avatar: string;
    isVerified?: boolean;
};

class GlobalState {
    private context: vscode.ExtensionContext | undefined;
    private _state: vscode.Memento | undefined;
    private _secrets: vscode.SecretStorage | undefined;
    private _cookie: string | undefined;
    private _userStatus: UserDataType | undefined;

    public async initialize(context: vscode.ExtensionContext): Promise<void> {
        this.context = context;
        this._state = context.globalState;
        this._secrets = context.secrets;

        // Load encrypted cookie from VS Code SecretStorage
        let stored: string | undefined = await this._secrets.get(CookieSecretKey);
        if (!stored) {
            // Seamless migration from v1.0.0 plaintext globalState cookie
            const legacy: string | undefined = this._state.get<string>(LegacyCookieKey);
            if (legacy) {
                stored = legacy;
                await this._secrets.store(CookieSecretKey, legacy);
                await this._state.update(LegacyCookieKey, undefined);
            }
        }
        this._cookie = stored;
        this._userStatus = this._state.get<UserDataType>(UserStatusKey);
    }

    public async setCookie(cookie: string): Promise<void> {
        this._cookie = cookie;
        if (this._secrets) {
            await this._secrets.store(CookieSecretKey, cookie);
        }
    }

    public getCookie(): string | undefined {
        return this._cookie;
    }

    /**
     * Merges updated cookies (e.g. rotated csrftoken / refreshed LEETCODE_SESSION) from Set-Cookie headers.
     */
    public async mergeSetCookies(setCookies?: string[]): Promise<void> {
        if (!this._cookie || !Array.isArray(setCookies) || setCookies.length === 0) {
            return;
        }
        const jar: Map<string, string> = new Map();
        for (const pair of this._cookie.split(";")) {
            const eq: number = pair.indexOf("=");
            if (eq > 0) {
                jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
            }
        }

        let changed: boolean = false;
        for (const rawHeader of setCookies) {
            const firstPart: string = rawHeader.split(";")[0] || "";
            const eq: number = firstPart.indexOf("=");
            if (eq <= 0) {
                continue;
            }
            const name: string = firstPart.slice(0, eq).trim();
            const val: string = firstPart.slice(eq + 1).trim();
            if (!val) {
                continue;
            }
            // Only auto-refresh core session & csrf tokens when non-empty
            if ((name === "csrftoken" || name === "LEETCODE_SESSION") && jar.get(name) !== val) {
                jar.set(name, val);
                changed = true;
            }
        }

        if (changed) {
            const merged: string = Array.from(jar.entries())
                .map(([k, v]) => `${k}=${v}`)
                .join("; ");
            await this.setCookie(merged);
        }
    }

    public setUserStatus(userStatus: UserDataType): Thenable<void> | undefined {
        this._userStatus = userStatus;
        return this._state?.update(UserStatusKey, this._userStatus);
    }

    public getUserStatus(): UserDataType | undefined {
        return this._userStatus ?? this._state?.get<UserDataType>(UserStatusKey);
    }

    public async removeCookie(): Promise<void> {
        this._cookie = undefined;
        if (this._secrets) {
            await this._secrets.delete(CookieSecretKey);
        }
        await this._state?.update(LegacyCookieKey, undefined);
    }

    public async removeAll(): Promise<void> {
        await this.removeCookie();
        this._userStatus = undefined;
        await this._state?.update(UserStatusKey, undefined);
    }

    public getExtensionContext(): vscode.ExtensionContext | undefined {
        return this.context;
    }
}

export const globalState: GlobalState = new GlobalState();
