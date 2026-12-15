// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
import { omit } from "lodash";
import { globalState } from "../globalState";
import { getUrl } from "../shared";
import { DialogType, promptForOpenOutputChannel } from "./uiUtils";

export class SessionExpiredError extends Error {
    public readonly isSessionExpired: boolean = true;
    constructor(message: string = "登录状态已过期，请重新登录 Leetcode++。") {
        super(message);
        this.name = "SessionExpiredError";
    }
}

export function isSessionExpiredError(err: any): boolean {
    return Boolean(err && (err.isSessionExpired === true || err.name === "SessionExpiredError"));
}

export function extractCsrfToken(cookie: string): string | undefined {
    const match: RegExpMatchArray | null = cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/i);
    return match ? match[1].trim() : undefined;
}

export async function LcAxios<T = any>(
    url: string,
    settings?: AxiosRequestConfig,
    requireCookie: boolean = true
): Promise<AxiosResponse<T>> {
    const cookie: string | undefined = globalState.getCookie();
    if (requireCookie && !cookie) {
        promptForOpenOutputChannel("未检测到登录凭证，请先登录 Leetcode++。", DialogType.error);
        return Promise.reject(new SessionExpiredError("未检测到登录凭证，请先登录 Leetcode++。"));
    }
    const baseUrl: string = getUrl("base") || "https://leetcode.cn";
    const csrfToken: string | undefined = cookie ? extractCsrfToken(cookie) : undefined;
    const headers: Record<string, any> = {
        referer: `${baseUrl}/`,
        origin: baseUrl,
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "content-type": "application/json",
        "x-requested-with": "XMLHttpRequest",
        ...(cookie ? { cookie } : {}),
        ...(csrfToken ? { "x-csrftoken": csrfToken } : {}),
        ...(settings && settings.headers),
    };

    let res: AxiosResponse<T>;
    try {
        res = await axios(url, {
            timeout: 25000,
            headers,
            ...(settings && omit(settings, "headers")),
        });
    } catch (err: any) {
        const status: number | undefined = err?.response?.status;
        if (status === 401 || status === 403) {
            throw new SessionExpiredError(`登录状态已过期或无权限（HTTP ${status}），请重新登录 Leetcode++。`);
        }
        throw err;
    }

    // Detect silent 302 -> 200 HTML redirect to /accounts/login/ when cookie is expired
    const responseUrl: string = String((res.request as any)?.res?.responseUrl || "");
    if (requireCookie && /\/accounts\/login/i.test(responseUrl)) {
        throw new SessionExpiredError("登录状态已过期（接口被重定向至登录页），请重新登录 Leetcode++。");
    }
    if (
        requireCookie &&
        res.status >= 200 &&
        res.status < 300 &&
        typeof res.data === "string" &&
        /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(res.data)
    ) {
        throw new SessionExpiredError("接口返回了 HTML 页面（可能登录已过期或网络被拦截），请重新登录 Leetcode++。");
    }

    const setCookies: string[] | undefined = res.headers?.["set-cookie"];
    if (Array.isArray(setCookies) && setCookies.length > 0) {
        globalState.mergeSetCookies(setCookies).catch(() => { /* ignore */ });
    }
    return res;
}
