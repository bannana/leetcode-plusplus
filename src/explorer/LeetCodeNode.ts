// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import { Command, ThemeIcon, Uri } from "vscode";
import { IProblem, ProblemState } from "../shared";

export interface ILeetCodeNodeMeta {
    treeId?: string;
    contextValue?: string;
    studyPlanId?: string;
    sectionPath?: string;
    note?: string;
    customCommand?: Command;
    customIcon?: ThemeIcon;
    customTooltip?: string;
}

export class LeetCodeNode {

    constructor(
        private data: IProblem,
        private isProblemNode: boolean = true,
        private meta: ILeetCodeNodeMeta = {}
    ) { }

    public get locked(): boolean {
        return this.data.locked;
    }

    public get name(): string {
        return this.data.name;
    }

    public get state(): ProblemState {
        return this.data.state;
    }

    public get id(): string {
        return this.data.id;
    }

    public get backendId(): string | undefined {
        return this.data.backendId;
    }

    public get slug(): string | undefined {
        return this.data.slug;
    }

    public get rating(): number | undefined {
        return this.data.rating;
    }

    public get note(): string | undefined {
        return this.meta.note || this.data.note;
    }

    public get studyPlanTitle(): string | undefined {
        return this.data.studyPlanTitle;
    }

    public get passRate(): string {
        return this.data.passRate;
    }

    public get difficulty(): string {
        return this.data.difficulty;
    }

    public get tags(): string[] {
        return this.data.tags;
    }

    public get companies(): string[] {
        return this.data.companies;
    }

    public get isFavorite(): boolean {
        return this.data.isFavorite;
    }

    public get isProblem(): boolean {
        return this.isProblemNode;
    }

    public get treeId(): string | undefined {
        return this.meta.treeId;
    }

    public get customContextValue(): string | undefined {
        return this.meta.contextValue;
    }

    public get studyPlanId(): string | undefined {
        return this.meta.studyPlanId;
    }

    public get sectionPath(): string | undefined {
        return this.meta.sectionPath;
    }

    public get customCommand(): Command | undefined {
        return this.meta.customCommand;
    }

    public get customIcon(): ThemeIcon | undefined {
        return this.meta.customIcon;
    }

    public get customTooltip(): string | undefined {
        return this.meta.customTooltip;
    }

    public get previewCommand(): Command {
        return {
            title: "Preview Problem",
            command: "leetcodepp.previewProblem",
            arguments: [this],
        };
    }

    public get acceptanceRate(): number {
        return Number(this.passRate.slice(0, -1).trim());
    }

    public get uri(): Uri {
        return Uri.from({
            scheme: "leetcodepp",
            authority: this.isProblem ? "problems" : "tree-node",
            path: `/${encodeURIComponent(this.id)}`, // path must begin with slash /
            query: `difficulty=${encodeURIComponent(this.difficulty || "")}`,
        });
    }

    public toProblemData(): IProblem {
        return Object.assign({}, this.data);
    }
}
