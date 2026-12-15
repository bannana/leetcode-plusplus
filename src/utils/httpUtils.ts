import axios, { AxiosRequestConfig, AxiosPromise } from "axios";
import { omit } from "lodash";
import { globalState } from "../globalState";
import { getUrl } from "../shared";
import { DialogType, promptForOpenOutputChannel } from "./uiUtils";

function extractCsrfToken(cookie: string): string | undefined {
    const match: RegExpMatchArray | null = cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/i);
    return match ? match[1].trim() : undefined;
}

export function LcAxios<T = any>(path: string, settings?: AxiosRequestConfig): AxiosPromise<T> {
    const cookie = globalState.getCookie();
    if (!cookie) {
        promptForOpenOutputChannel(
            `Failed to obtain the cookie. Please log in again.`,
            DialogType.error
        );
        return Promise.reject("Failed to obtain the cookie.");
    }
    const baseUrl: string = getUrl("base") || "https://leetcode.cn";
    const csrfToken: string | undefined = extractCsrfToken(cookie);
    const headers: Record<string, any> = {
        referer: `${baseUrl}/`,
        origin: baseUrl,
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "content-type": "application/json",
        cookie,
        ...(csrfToken ? { "x-csrftoken": csrfToken } : {}),
        ...(settings && settings.headers),
    };
    return axios(path, {
        headers,
        ...(settings && omit(settings, "headers")),
    });
}
