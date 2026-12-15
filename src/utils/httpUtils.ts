// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
import { omit } from "lodash";
import { globalState } from "../globalState";
import { getUrl } from "../shared";
import { DialogType, promptForOpenOutputChannel } from "./uiUtils";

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
        return Promise.reject(new Error("Not signed in."));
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
    const res: AxiosResponse<T> = await axios(url, {
        timeout: 25000,
        headers,
        ...(settings && omit(settings, "headers")),
    });

    const setCookies: string[] | undefined = res.headers?.["set-cookie"];
    if (Array.isArray(setCookies) && setCookies.length > 0) {
        globalState.mergeSetCookies(setCookies).catch(() => { /* ignore */ });
    }
    return res;
}
