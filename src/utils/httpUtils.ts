// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
import * as http from "http";
import * as https from "https";
import { omit } from "lodash";
import * as tls from "tls";
import * as vscode from "vscode";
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

/**
 * Extracts human-readable error messages from HTTP 200 GraphQL responses ({ errors: [{ message }] }).
 */
export function extractGraphQLError(data: any): string | undefined {
    if (!data || !Array.isArray(data.errors) || data.errors.length === 0) {
        return undefined;
    }
    const messages: string[] = data.errors
        .map((e: any) => (typeof e?.message === "string" ? e.message.trim() : ""))
        .filter(Boolean);
    return messages.length > 0 ? messages.join("; ") : undefined;
}

export function throwIfGraphQLError(data: any, fallbackContext?: string): void {
    const msg: string | undefined = extractGraphQLError(data);
    if (!msg) {
        return;
    }
    if (/not logged in|not authenticated|authentication credentials|permission denied|unauthorized/i.test(msg)) {
        throw new SessionExpiredError(`登录状态已过期或无权限（${msg}），请重新登录 Leetcode++。`);
    }
    throw new Error(fallbackContext ? `${fallbackContext}: ${msg}` : msg);
}

class HttpConnectHttpsAgent extends https.Agent {
    private readonly proxyUrl: URL;
    private readonly rejectUnauthorized: boolean;

    constructor(proxyUrl: URL, rejectUnauthorized: boolean) {
        super({ keepAlive: false });
        this.proxyUrl = proxyUrl;
        this.rejectUnauthorized = rejectUnauthorized;
    }

    public createConnection(options: any, callback?: (err: Error | null, stream?: any) => void): any {
        const targetHost: string = options.host || options.hostname;
        const targetPort: number = Number(options.port) || 443;
        const headers: Record<string, string> = {
            Host: `${targetHost}:${targetPort}`,
        };
        if (this.proxyUrl.username || this.proxyUrl.password) {
            const creds: string = `${decodeURIComponent(this.proxyUrl.username)}:${decodeURIComponent(this.proxyUrl.password)}`;
            headers["Proxy-Authorization"] = `Basic ${Buffer.from(creds).toString("base64")}`;
        }
        const proxyReq = http.request({
            host: this.proxyUrl.hostname,
            port: Number(this.proxyUrl.port) || 80,
            method: "CONNECT",
            path: `${targetHost}:${targetPort}`,
            headers,
        });
        proxyReq.once("connect", (res, socket) => {
            if (res.statusCode !== 200) {
                socket.destroy();
                if (callback) {
                    callback(new Error(`HTTP 代理隧道连接失败 (HTTP ${res.statusCode})`));
                }
                return;
            }
            const tlsSocket = tls.connect({
                socket,
                servername: options.servername || targetHost,
                rejectUnauthorized: this.rejectUnauthorized,
            });
            if (callback) {
                callback(null, tlsSocket);
            }
        });
        proxyReq.once("error", (err) => {
            if (callback) {
                callback(err);
            }
        });
        proxyReq.end();
        return undefined;
    }
}

function shouldBypassProxy(hostname: string): boolean {
    const host: string = hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
        return true;
    }
    const noProxy: string = process.env.NO_PROXY || process.env.no_proxy || "";
    if (!noProxy) {
        return false;
    }
    for (const rawEntry of noProxy.split(",")) {
        const entry: string = rawEntry.trim().toLowerCase();
        if (!entry) {
            continue;
        }
        if (entry === "*" || host === entry || (entry.startsWith(".") && host.endsWith(entry)) || host.endsWith(`.${entry}`)) {
            return true;
        }
    }
    return false;
}

/**
 * Resolves proxy configuration from VS Code's `http.proxy` setting first, then OS environment variables.
 * Returns extra axios options (`httpsAgent` + `proxy: false`) when tunneling HTTPS through an HTTP proxy.
 */
export function getAxiosProxyConfig(targetUrl: string): Partial<AxiosRequestConfig> {
    let parsedTarget: URL;
    try {
        parsedTarget = new URL(targetUrl);
    } catch {
        return {};
    }
    if (shouldBypassProxy(parsedTarget.hostname)) {
        return { proxy: false };
    }

    const httpCfg: vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration("http");
    const vscodeProxy: string = (httpCfg.get<string>("proxy") || "").trim();
    const strictSsl: boolean = httpCfg.get<boolean>("proxyStrictSSL", true);
    const rawProxy: string =
        vscodeProxy ||
        (parsedTarget.protocol === "https:"
            ? (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || "")
            : (process.env.HTTP_PROXY || process.env.http_proxy || "")
        ).trim();

    if (!rawProxy) {
        return {};
    }
    let parsedProxy: URL;
    try {
        parsedProxy = new URL(rawProxy);
    } catch {
        return {};
    }

    if (parsedTarget.protocol === "https:" && parsedProxy.protocol === "http:") {
        return {
            proxy: false,
            httpsAgent: new HttpConnectHttpsAgent(parsedProxy, strictSsl),
        };
    }
    return {};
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

    const proxyOpts: Partial<AxiosRequestConfig> = getAxiosProxyConfig(url);

    let res: AxiosResponse<T>;
    try {
        res = await axios(url, {
            timeout: 25000,
            ...proxyOpts,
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
