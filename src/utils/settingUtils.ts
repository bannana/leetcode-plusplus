// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { workspace, WorkspaceConfiguration } from "vscode";
import { DescriptionConfiguration } from "../shared";

export interface IRatingRange {
    min?: number;
    max?: number;
    raw: string;
}

export function getWorkspaceConfiguration(): WorkspaceConfiguration {
    return workspace.getConfiguration("leetcodepp");
}

export function shouldHideSolvedProblem(): boolean {
    return getWorkspaceConfiguration().get<boolean>("hideSolved", false);
}

export function shouldShowPremiumProblems(): boolean {
    return getWorkspaceConfiguration().get<boolean>("showPremiumProblems", true);
}

export function shouldShowRating(): boolean {
    return getWorkspaceConfiguration().get<boolean>("showRating", true);
}

export function getRatingRangeRaw(): string {
    return (getWorkspaceConfiguration().get<string>("ratingRange", "") || "").trim();
}

export function parseRatingRange(raw: string): IRatingRange {
    const trimmed: string = (raw || "").trim();
    if (!trimmed) {
        return { raw: "" };
    }
    const dashMatch: RegExpMatchArray | null = trimmed.match(/^(\d*)\s*[-~到至]\s*(\d*)$/);
    if (dashMatch) {
        const min: number | undefined = dashMatch[1] ? Number(dashMatch[1]) : undefined;
        const max: number | undefined = dashMatch[2] ? Number(dashMatch[2]) : undefined;
        if (min !== undefined && max !== undefined && min > max) {
            return { min: max, max: min, raw: `${max}-${min}` };
        }
        return { min, max, raw: trimmed };
    }
    const ltMatch: RegExpMatchArray | null = trimmed.match(/^(?:<=|<)\s*(\d+)$/);
    if (ltMatch) {
        return { max: Number(ltMatch[1]), raw: trimmed };
    }
    const gtMatch: RegExpMatchArray | null = trimmed.match(/^(?:>=|>)\s*(\d+)$/);
    if (gtMatch) {
        return { min: Number(gtMatch[1]), raw: trimmed };
    }
    const singleMatch: RegExpMatchArray | null = trimmed.match(/^(\d+)$/);
    if (singleMatch) {
        const val: number = Number(singleMatch[1]);
        return { min: val, max: val, raw: trimmed };
    }
    return { raw: "" };
}

export function getRatingRange(): IRatingRange {
    return parseRatingRange(getRatingRangeRaw());
}

export function hasActiveRatingFilter(): boolean {
    const range: IRatingRange = getRatingRange();
    return range.min !== undefined || range.max !== undefined;
}

export function matchesRatingFilter(rating: number | undefined): boolean {
    const range: IRatingRange = getRatingRange();
    if (range.min === undefined && range.max === undefined) {
        return true;
    }
    if (rating === undefined || isNaN(rating)) {
        return false;
    }
    const rounded: number = Math.round(rating);
    if (range.min !== undefined && rounded < range.min) {
        return false;
    }
    if (range.max !== undefined && rounded > range.max) {
        return false;
    }
    return true;
}

export function getActiveFilterSummary(): string {
    const parts: string[] = [];
    if (!shouldShowPremiumProblems()) {
        parts.push("隐藏会员题");
    }
    if (shouldHideSolvedProblem()) {
        parts.push("仅未AC");
    }
    const range: IRatingRange = getRatingRange();
    if (range.min !== undefined || range.max !== undefined) {
        if (range.min !== undefined && range.max !== undefined) {
            parts.push(`Rating ${range.min}-${range.max}`);
        } else if (range.min !== undefined) {
            parts.push(`Rating >=${range.min}`);
        } else if (range.max !== undefined) {
            parts.push(`Rating <=${range.max}`);
        }
    }
    return parts.join(" · ");
}

export function getWorkspaceFolder(): string {
    return getWorkspaceConfiguration().get<string>("workspaceFolder", "");
}

export function getEditorShortcuts(): string[] {
    return getWorkspaceConfiguration().get<string[]>("editor.shortcuts", ["submit", "test", "solution"]);
}

export function hasStarShortcut(): boolean {
    const shortcuts: string[] = getEditorShortcuts();
    return shortcuts.indexOf("star") >= 0;
}

export function shouldUseEndpointTranslation(): boolean {
    return getWorkspaceConfiguration().get<boolean>("useEndpointTranslation", true);
}

export function getDescriptionConfiguration(): IDescriptionConfiguration {
    const setting: string = getWorkspaceConfiguration().get<string>("showDescription", DescriptionConfiguration.InWebView);
    const config: IDescriptionConfiguration = {
        showInComment: false,
        showInWebview: true,
    };
    switch (setting) {
        case DescriptionConfiguration.Both:
            config.showInComment = true;
            config.showInWebview = true;
            break;
        case DescriptionConfiguration.None:
            config.showInComment = false;
            config.showInWebview = false;
            break;
        case DescriptionConfiguration.InFileComment:
            config.showInComment = true;
            config.showInWebview = false;
            break;
        case DescriptionConfiguration.InWebView:
            config.showInComment = false;
            config.showInWebview = true;
            break;
    }

    // To be compatible with the deprecated setting:
    if (getWorkspaceConfiguration().get<boolean>("showCommentDescription")) {
        config.showInComment = true;
    }

    return config;
}

export interface IDescriptionConfiguration {
    showInComment: boolean;
    showInWebview: boolean;
}
