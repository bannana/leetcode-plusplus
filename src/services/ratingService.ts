// Copyright (c) Leetcode++ Contributors.
// Licensed under the MIT license.

import axios from "axios";
import * as fse from "fs-extra";
import * as path from "path";
import * as vscode from "vscode";
import { leetCodeChannel } from "../leetCodeChannel";

export interface IRatingEntry {
    Rating: number;
    ID: number;
    Title: string;
    TitleZH?: string;
    TitleSlug: string;
    ContestSlug?: string;
    ProblemIndex?: string;
}

const RATING_SOURCES: string[] = [
    "https://zerotrac.github.io/leetcode_problem_rating/data.json",
    "https://cdn.jsdelivr.net/gh/zerotrac/leetcode_problem_rating@main/data.json",
    "https://raw.githubusercontent.com/zerotrac/leetcode_problem_rating/main/data.json",
];

class RatingService {
    private context: vscode.ExtensionContext | undefined;
    private idToEntry: Map<string, IRatingEntry> = new Map();
    private slugToEntry: Map<string, IRatingEntry> = new Map();
    private initialized: boolean = false;

    public async initialize(context: vscode.ExtensionContext): Promise<void> {
        this.context = context;
        await this.loadFromCache();
        this.initialized = true;
        // If cache is empty, fetch in background without blocking activation
        if (this.idToEntry.size === 0) {
            this.fetchRemoteAndCache().catch((err: any) => {
                leetCodeChannel.appendLine(`[Rating] Background fetch failed: ${err?.message || err}`);
            });
        }
    }

    public async refresh(forceRemote: boolean = false): Promise<boolean> {
        if (!this.initialized && this.context) {
            await this.loadFromCache();
            this.initialized = true;
        }
        if (forceRemote || this.idToEntry.size === 0) {
            return await this.fetchRemoteAndCache();
        }
        return true;
    }

    public getRatingById(id: string): number | undefined {
        const entry: IRatingEntry | undefined = this.idToEntry.get(String(id).trim());
        return entry ? Math.round(entry.Rating) : undefined;
    }

    public getRatingBySlug(slug: string): number | undefined {
        const entry: IRatingEntry | undefined = this.slugToEntry.get(slug.trim().toLowerCase());
        return entry ? Math.round(entry.Rating) : undefined;
    }

    public getSlugById(id: string): string | undefined {
        const entry: IRatingEntry | undefined = this.idToEntry.get(String(id).trim());
        return entry?.TitleSlug;
    }

    public getIdBySlug(slug: string): string | undefined {
        const entry: IRatingEntry | undefined = this.slugToEntry.get(slug.trim().toLowerCase());
        return entry ? String(entry.ID) : undefined;
    }

    public getEntryById(id: string): IRatingEntry | undefined {
        return this.idToEntry.get(String(id).trim());
    }

    public getEntryBySlug(slug: string): IRatingEntry | undefined {
        return this.slugToEntry.get(slug.trim().toLowerCase());
    }

    public getCount(): number {
        return this.idToEntry.size;
    }

    public getAllEntries(): IRatingEntry[] {
        return Array.from(this.idToEntry.values());
    }

    private getCacheFilePath(): string | undefined {
        if (!this.context) {
            return undefined;
        }
        return path.join(this.context.globalStorageUri.fsPath, "rating-cache.json");
    }

    private getBundledSnapshotPath(): string | undefined {
        if (!this.context) {
            return undefined;
        }
        return this.context.asAbsolutePath(path.join("resources", "studyplans", "rating-snapshot.json"));
    }

    private populate(entries: IRatingEntry[]): void {
        this.idToEntry.clear();
        this.slugToEntry.clear();
        for (const item of entries) {
            if (!item || typeof item.Rating !== "number" || item.ID === undefined) {
                continue;
            }
            const idKey: string = String(item.ID).trim();
            this.idToEntry.set(idKey, item);
            if (item.TitleSlug) {
                this.slugToEntry.set(item.TitleSlug.trim().toLowerCase(), item);
            }
        }
    }

    private async loadFromCache(): Promise<void> {
        const cachePath: string | undefined = this.getCacheFilePath();
        if (cachePath && (await fse.pathExists(cachePath))) {
            try {
                const raw: IRatingEntry[] = await fse.readJson(cachePath);
                if (Array.isArray(raw) && raw.length > 0) {
                    this.populate(raw);
                    return;
                }
            } catch (err: any) {
                leetCodeChannel.appendLine(`[Rating] Failed to read cache: ${err?.message || err}`);
            }
        }
        const bundledPath: string | undefined = this.getBundledSnapshotPath();
        if (bundledPath && (await fse.pathExists(bundledPath))) {
            try {
                const raw: IRatingEntry[] = await fse.readJson(bundledPath);
                if (Array.isArray(raw) && raw.length > 0) {
                    this.populate(raw);
                }
            } catch (err: any) {
                leetCodeChannel.appendLine(`[Rating] Failed to read bundled rating snapshot: ${err?.message || err}`);
            }
        }
    }

    private async fetchRemoteAndCache(): Promise<boolean> {
        for (const url of RATING_SOURCES) {
            try {
                const res = await axios.get<IRatingEntry[]>(url, {
                    timeout: 15000,
                    headers: { "User-Agent": "LeetcodePlusPlus-VSCode" },
                });
                if (Array.isArray(res.data) && res.data.length > 0) {
                    this.populate(res.data);
                    const cachePath: string | undefined = this.getCacheFilePath();
                    if (cachePath) {
                        await fse.ensureDir(path.dirname(cachePath));
                        await fse.writeJson(cachePath, res.data);
                    }
                    leetCodeChannel.appendLine(`[Rating] Synced ${res.data.length} contest ratings from ${url}`);
                    return true;
                }
            } catch (err: any) {
                leetCodeChannel.appendLine(`[Rating] Source failed (${url}): ${err?.message || err}`);
            }
        }
        return false;
    }
}

export const ratingService: RatingService = new RatingService();
