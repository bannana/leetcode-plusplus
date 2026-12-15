// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { globalState } from "../globalState";
import { leetCodeManager } from "../leetCodeManager";
import { ratingService } from "../services/ratingService";
import { Category, defaultProblem, ProblemState } from "../shared";
import { getActiveFilterSummary, shouldShowRating } from "../utils/settingUtils";
import { explorerNodeManager } from "./explorerNodeManager";
import { LeetCodeNode } from "./LeetCodeNode";

export class LeetCodeTreeDataProvider implements vscode.TreeDataProvider<LeetCodeNode> {
    private context: vscode.ExtensionContext;
    private treeView: vscode.TreeView<LeetCodeNode> | undefined;

    private onDidChangeTreeDataEvent: vscode.EventEmitter<LeetCodeNode | undefined | null> = new vscode.EventEmitter<
        LeetCodeNode | undefined | null
    >();
    // tslint:disable-next-line:member-ordering
    public readonly onDidChangeTreeData: vscode.Event<any> = this.onDidChangeTreeDataEvent.event;

    public initialize(context: vscode.ExtensionContext): void {
        this.context = context;
    }

    public setTreeView(view: vscode.TreeView<LeetCodeNode>): void {
        this.treeView = view;
        this.updateViewDescription();
    }

    public async refresh(): Promise<void> {
        await explorerNodeManager.refreshCache();
        this.updateViewDescription();
        this.onDidChangeTreeDataEvent.fire(null);
    }

    public getTreeItem(element: LeetCodeNode): vscode.TreeItem | Thenable<vscode.TreeItem> {
        if (element.id === "notSignIn") {
            return {
                id: "notSignIn",
                label: element.name,
                collapsibleState: vscode.TreeItemCollapsibleState.None,
                command: {
                    command: "leetcodepp.signin",
                    title: "Sign in to Leetcode++",
                },
            };
        }

        if (element.customCommand) {
            return {
                id: element.treeId || element.id,
                label: element.name,
                tooltip: element.customTooltip || element.name,
                iconPath: element.customIcon,
                collapsibleState: vscode.TreeItemCollapsibleState.None,
                command: element.customCommand,
                contextValue: element.customContextValue || "studyplan-action",
            };
        }

        let contextValue: string;
        if (element.customContextValue) {
            contextValue = element.customContextValue;
        } else if (element.isProblem) {
            contextValue = element.isFavorite ? "problem-favorite" : "problem";
        } else {
            contextValue = element.id.toLowerCase();
        }

        return {
            id: element.treeId,
            label: element.isProblem ? this.formatProblemLabel(element) : element.name,
            tooltip: this.buildTooltip(element),
            collapsibleState: element.isProblem
                ? vscode.TreeItemCollapsibleState.None
                : vscode.TreeItemCollapsibleState.Collapsed,
            iconPath: this.parseIconPathFromProblemState(element),
            command: element.isProblem ? element.previewCommand : undefined,
            resourceUri: element.isProblem ? element.uri : undefined,
            contextValue,
        };
    }

    public getChildren(element?: LeetCodeNode | undefined): vscode.ProviderResult<LeetCodeNode[]> {
        if (!leetCodeManager.getUser()) {
            const isZh: boolean = (vscode.env.language || "").toLowerCase().startsWith("zh");
            return [
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: "notSignIn",
                        name: isZh ? "登录 Leetcode++" : "Sign in to Leetcode++",
                    }),
                    false
                ),
            ];
        }
        if (!element) {
            // Root view
            return explorerNodeManager.getRootNodes();
        } else {
            switch (element.id) {
                case Category.All:
                    return explorerNodeManager.getAllNodes();
                case Category.Favorite:
                    return explorerNodeManager.getFavoriteNodes();
                case Category.Difficulty:
                    return explorerNodeManager.getAllDifficultyNodes();
                case Category.Tag:
                    return explorerNodeManager.getAllTagNodes();
                case Category.Company:
                    return explorerNodeManager.getAllCompanyNodes();
                case Category.StudyPlan0x3F:
                    return explorerNodeManager.get0x3FStudyPlanNodes();
                case Category.StudyPlanCustom:
                    return explorerNodeManager.getCustomStudyPlanNodes();
                default:
                    if (element.isProblem || element.customCommand) {
                        return [];
                    }
                    return explorerNodeManager.getChildrenNodesById(element.id);
            }
        }
    }

    private updateViewDescription(): void {
        if (this.treeView) {
            const summary: string = getActiveFilterSummary();
            this.treeView.description = summary || undefined;
        }
    }

    private formatProblemLabel(element: LeetCodeNode): string {
        const rating: number | undefined = element.rating ?? ratingService.getRatingById(element.id);
        const ratingPrefix: string = shouldShowRating() && rating !== undefined ? `${Math.round(rating)} ` : "";
        const premiumBadge: string = this.parsePremiumBadge(element);
        return `${ratingPrefix}[${element.id}] ${element.name}${premiumBadge}`;
    }

    private parseIconPathFromProblemState(element: LeetCodeNode): string {
        if (!element.isProblem) {
            return "";
        }
        const { isPremium } = globalState.getUserStatus() ?? {};
        switch (element.state) {
            case ProblemState.AC:
                return this.context.asAbsolutePath(path.join("resources", "check.png"));
            case ProblemState.NotAC:
                return this.context.asAbsolutePath(path.join("resources", "x.png"));
            case ProblemState.Unknown:
                if (element.locked && !isPremium) {
                    return this.context.asAbsolutePath(path.join("resources", "lock.png"));
                }
                return this.context.asAbsolutePath(path.join("resources", "blank.png"));
            default:
                return "";
        }
    }

    private parsePremiumBadge(element: LeetCodeNode): string {
        if (!element.locked) {
            return "";
        }
        const { isPremium } = globalState.getUserStatus() ?? {};
        if (isPremium) {
            return "  🔓";
        }
        // When state is AC or NotAC, left icon is check/x instead of lock, so keep a clear lock mark
        if (element.state !== ProblemState.Unknown) {
            return "  🔒";
        }
        return "";
    }

    private buildTooltip(element: LeetCodeNode): string {
        if (element.isProblem) {
            const lines: string[] = [`[${element.id}] ${element.name}`];
            const rating: number | undefined = element.rating ?? ratingService.getRatingById(element.id);
            if (rating !== undefined) {
                lines.push(`Rating: ${Math.round(rating)}`);
            }
            if (element.difficulty) {
                lines.push(`Difficulty: ${element.difficulty}`);
            }
            if (element.locked) {
                lines.push("会员题 (VIP)");
            }
            if (element.note) {
                lines.push(`备注: ${element.note}`);
            }
            return lines.join(os.EOL);
        }

        // Study plan nodes: keep clean without extra progress counts
        if (
            element.id.startsWith("sp-") ||
            element.id === Category.StudyPlan0x3F ||
            element.id === Category.StudyPlanCustom ||
            element.id === "ROOT" ||
            element.id in Category
        ) {
            return element.name;
        }

        // Keep original sub-category tooltip for official categories
        const childrenNodes: LeetCodeNode[] = explorerNodeManager.getChildrenNodesById(element.id);
        let acceptedNum: number = 0;
        let failedNum: number = 0;
        for (const node of childrenNodes) {
            switch (node.state) {
                case ProblemState.AC:
                    acceptedNum++;
                    break;
                case ProblemState.NotAC:
                    failedNum++;
                    break;
                default:
                    break;
            }
        }

        return [`AC: ${acceptedNum}`, `Failed: ${failedNum}`, `Total: ${childrenNodes.length}`].join(os.EOL);
    }
}

export const leetCodeTreeDataProvider: LeetCodeTreeDataProvider = new LeetCodeTreeDataProvider();
