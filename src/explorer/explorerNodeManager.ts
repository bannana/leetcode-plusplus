// Copyright (c) jdneo. All rights reserved.
// Licensed under the MIT license.

import * as _ from "lodash";
import { Disposable, env, ThemeIcon } from "vscode";
import * as list from "../commands/list";
import { getSortingStrategy } from "../commands/plugin";
import { IProblemMeta, problemMetaService } from "../services/problemMetaService";
import { ratingService } from "../services/ratingService";
import { IStudyPlan, IStudyPlanProblem, IStudyPlanSection } from "../services/studyPlanParser";
import { studyPlanService } from "../services/studyPlanService";
import { Category, defaultProblem, IProblem, ProblemState, SortingStrategy } from "../shared";
import {
    matchesRatingFilter,
    shouldHideSolvedProblem,
    shouldShowPremiumProblems,
} from "../utils/settingUtils";
import { LeetCodeNode } from "./LeetCodeNode";

class ExplorerNodeManager implements Disposable {
    // Filtered nodes for official categories
    private explorerNodeMap: Map<string, LeetCodeNode> = new Map<string, LeetCodeNode>();
    // Unfiltered lookup table for resolving active files and study plan entries
    private allProblemsById: Map<string, IProblem> = new Map<string, IProblem>();
    private companySet: Set<string> = new Set<string>();
    private tagSet: Set<string> = new Set<string>();
    // Lookup for study plan sections by unique section id
    private studyPlanSectionMap: Map<string, { section: IStudyPlanSection; planTitle: string; sourceUrl?: string }> = new Map();

    public async refreshCache(): Promise<void> {
        this.dispose();
        const shouldHideSolved: boolean = shouldHideSolvedProblem();
        const showPremium: boolean = shouldShowPremiumProblems();

        for (const rawProblem of await list.listProblems()) {
            const rating: number | undefined = ratingService.getRatingById(rawProblem.id);
            const slug: string | undefined = ratingService.getSlugById(rawProblem.id);
            const problem: IProblem = Object.assign({}, rawProblem, {
                rating,
                slug,
            });
            this.allProblemsById.set(problem.id, problem);

            if (!showPremium && problem.locked) {
                continue;
            }
            if (shouldHideSolved && problem.state === ProblemState.AC) {
                continue;
            }
            if (!matchesRatingFilter(problem.rating)) {
                continue;
            }

            this.explorerNodeMap.set(problem.id, new LeetCodeNode(problem));
            for (const company of problem.companies) {
                this.companySet.add(company);
            }
            for (const tag of problem.tags) {
                this.tagSet.add(tag);
            }
        }
    }

    public getRootNodes(): LeetCodeNode[] {
        const isZh: boolean = (env.language || "").toLowerCase().startsWith("zh");
        return [
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: Category.All,
                name: isZh ? "全部题目" : Category.All,
            }), false, { treeId: `root:${Category.All}` }),
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: Category.Difficulty,
                name: isZh ? "难度" : Category.Difficulty,
            }), false, { treeId: `root:${Category.Difficulty}` }),
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: Category.Tag,
                name: isZh ? "标签" : Category.Tag,
            }), false, { treeId: `root:${Category.Tag}` }),
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: Category.Company,
                name: isZh ? "公司" : Category.Company,
            }), false, { treeId: `root:${Category.Company}` }),
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: Category.Favorite,
                name: isZh ? "收藏" : Category.Favorite,
            }), false, { treeId: `root:${Category.Favorite}` }),
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: Category.StudyPlan0x3F,
                name: isZh ? "灵神题单" : "0x3F Study Plans",
            }), false, {
                treeId: `root:${Category.StudyPlan0x3F}`,
                contextValue: "studyplan-0x3f-root",
            }),
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: Category.StudyPlanCustom,
                name: isZh ? "自定义题单" : "Custom Study Plans",
            }), false, {
                treeId: `root:${Category.StudyPlanCustom}`,
                contextValue: "studyplan-custom-root",
            }),
        ];
    }

    public getAllNodes(): LeetCodeNode[] {
        return this.applySortingStrategy(
            Array.from(this.explorerNodeMap.values()),
        );
    }

    public getAllDifficultyNodes(): LeetCodeNode[] {
        const res: LeetCodeNode[] = [];
        res.push(
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: `${Category.Difficulty}.Easy`,
                name: "Easy",
            }), false, { treeId: `cat:${Category.Difficulty}.Easy` }),
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: `${Category.Difficulty}.Medium`,
                name: "Medium",
            }), false, { treeId: `cat:${Category.Difficulty}.Medium` }),
            new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: `${Category.Difficulty}.Hard`,
                name: "Hard",
            }), false, { treeId: `cat:${Category.Difficulty}.Hard` }),
        );
        this.sortSubCategoryNodes(res, Category.Difficulty);
        return res;
    }

    public getAllCompanyNodes(): LeetCodeNode[] {
        const res: LeetCodeNode[] = [];
        for (const company of this.companySet.values()) {
            res.push(new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: `${Category.Company}.${company}`,
                name: _.startCase(company),
            }), false, { treeId: `cat:${Category.Company}.${company}` }));
        }
        this.sortSubCategoryNodes(res, Category.Company);
        return res;
    }

    public getAllTagNodes(): LeetCodeNode[] {
        const res: LeetCodeNode[] = [];
        for (const tag of this.tagSet.values()) {
            res.push(new LeetCodeNode(Object.assign({}, defaultProblem, {
                id: `${Category.Tag}.${tag}`,
                name: _.startCase(tag),
            }), false, { treeId: `cat:${Category.Tag}.${tag}` }));
        }
        this.sortSubCategoryNodes(res, Category.Tag);
        return res;
    }

    public getNodeById(id: string): LeetCodeNode | undefined {
        const existing: LeetCodeNode | undefined = this.explorerNodeMap.get(id);
        if (existing) {
            return existing;
        }
        const raw: IProblem | undefined = this.allProblemsById.get(id);
        return raw ? new LeetCodeNode(raw) : undefined;
    }

    public getRawProblemById(id: string): IProblem | undefined {
        return this.allProblemsById.get(id);
    }

    public getFavoriteNodes(): LeetCodeNode[] {
        const res: LeetCodeNode[] = [];
        for (const node of this.explorerNodeMap.values()) {
            if (node.isFavorite) {
                res.push(node);
            }
        }
        return this.applySortingStrategy(res);
    }

    public get0x3FStudyPlanNodes(): LeetCodeNode[] {
        const plans: IStudyPlan[] = studyPlanService.get0x3FPlans();
        if (plans.length === 0) {
            return [
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: "studyplan-0x3f-empty",
                        name: "点击同步灵神全套题单...",
                    }),
                    false,
                    {
                        treeId: "studyplan-0x3f-empty",
                        contextValue: "studyplan-action",
                        customCommand: {
                            title: "同步最新题单与 Rating",
                            command: "leetcodepp.refreshStudyPlansAndRatings",
                        },
                    }
                ),
            ];
        }

        const nodes: LeetCodeNode[] = [];
        for (const plan of plans) {
            if (!this.planHasVisibleProblems(plan)) {
                continue;
            }
            nodes.push(
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: `sp-plan::${plan.id}`,
                        name: plan.title,
                    }),
                    false,
                    {
                        treeId: `sp-plan::${plan.id}`,
                        contextValue: "studyplan-0x3f-plan",
                        studyPlanId: plan.id,
                    }
                )
            );
        }
        if (nodes.length === 0) {
            return [
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: "studyplan-0x3f-filtered-empty",
                        name: "当前筛选条件下无匹配题目（点击调整筛选）",
                    }),
                    false,
                    {
                        treeId: "studyplan-0x3f-filtered-empty",
                        contextValue: "studyplan-action",
                        customCommand: {
                            title: "筛选与显示设置",
                            command: "leetcodepp.openFilterSettings",
                        },
                    }
                ),
            ];
        }
        return nodes;
    }

    public getCustomStudyPlanNodes(): LeetCodeNode[] {
        const plans: IStudyPlan[] = studyPlanService.getCustomPlans();
        if (plans.length === 0) {
            return [
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: "studyplan-custom-add-url",
                        name: "$(link) 从讨论区链接添加题单...",
                    }),
                    false,
                    {
                        treeId: "studyplan-custom-add-url",
                        contextValue: "studyplan-action",
                        customCommand: {
                            title: "从讨论区链接添加题单",
                            command: "leetcodepp.addDiscussStudyPlan",
                        },
                    }
                ),
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: "studyplan-custom-import-local",
                        name: "$(folder-opened) 从本地文件导入题单 (JSON/MD)...",
                    }),
                    false,
                    {
                        treeId: "studyplan-custom-import-local",
                        contextValue: "studyplan-action",
                        customCommand: {
                            title: "从本地文件导入题单",
                            command: "leetcodepp.importLocalStudyPlan",
                        },
                    }
                ),
            ];
        }

        const nodes: LeetCodeNode[] = [];
        for (const plan of plans) {
            if (!this.planHasVisibleProblems(plan)) {
                continue;
            }
            const ctx: string =
                plan.sourceType === "discuss-url" ? "studyplan-custom-url" : "studyplan-custom-local";
            nodes.push(
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: `sp-plan::${plan.id}`,
                        name: plan.title,
                    }),
                    false,
                    {
                        treeId: `sp-plan::${plan.id}`,
                        contextValue: ctx,
                        studyPlanId: plan.id,
                    }
                )
            );
        }
        if (nodes.length === 0) {
            return [
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: "studyplan-custom-filtered-empty",
                        name: "当前筛选条件下无匹配题目（点击调整筛选）",
                    }),
                    false,
                    {
                        treeId: "studyplan-custom-filtered-empty",
                        contextValue: "studyplan-action",
                        customCommand: {
                            title: "筛选与显示设置",
                            command: "leetcodepp.openFilterSettings",
                        },
                    }
                ),
            ];
        }
        return nodes;
    }

    public getChildrenNodesById(id: string): LeetCodeNode[] {
        // Study plan root plan node
        if (id.startsWith("sp-plan::")) {
            const planId: string = id.slice("sp-plan::".length);
            const plan: IStudyPlan | undefined = studyPlanService.getPlanById(planId);
            if (!plan) {
                return [];
            }
            return this.buildStudyPlanChildren(plan.sections, plan.problems, plan.id, plan.title, {
                introMarkdown: plan.introMarkdown,
                introTitle: plan.title,
                isPlanRoot: true,
                sourceUrl: plan.sourceUrl,
            });
        }

        // Study plan nested section node
        if (id.startsWith("sp-sec::")) {
            const secId: string = id.slice("sp-sec::".length);
            const entry = this.studyPlanSectionMap.get(secId);
            if (!entry) {
                return [];
            }
            return this.buildStudyPlanChildren(entry.section.sections, entry.section.problems, secId, entry.planTitle, {
                introMarkdown: entry.section.introMarkdown,
                introTitle: entry.section.title,
                isPlanRoot: false,
                sourceUrl: entry.sourceUrl,
            });
        }

        // Original official categories: {Category.SubName}
        const metaInfo: string[] = id.split(".");
        const res: LeetCodeNode[] = [];
        for (const node of this.explorerNodeMap.values()) {
            switch (metaInfo[0]) {
                case Category.Company:
                    if (node.companies.indexOf(metaInfo[1]) >= 0) {
                        res.push(node);
                    }
                    break;
                case Category.Difficulty:
                    if (node.difficulty === metaInfo[1]) {
                        res.push(node);
                    }
                    break;
                case Category.Tag:
                    if (node.tags.indexOf(metaInfo[1]) >= 0) {
                        res.push(node);
                    }
                    break;
                default:
                    break;
            }
        }
        return this.applySortingStrategy(res);
    }

    public dispose(): void {
        this.explorerNodeMap.clear();
        this.allProblemsById.clear();
        this.companySet.clear();
        this.tagSet.clear();
        this.studyPlanSectionMap.clear();
    }

    private buildStudyPlanChildren(
        sections: IStudyPlanSection[],
        problems: IStudyPlanProblem[],
        parentKey: string,
        planTitle?: string,
        intro?: {
            introMarkdown?: string;
            introTitle: string;
            isPlanRoot: boolean;
            sourceUrl?: string;
        }
    ): LeetCodeNode[] {
        const result: LeetCodeNode[] = [];

        // Place section/plan tutorial intro at index 0 when present
        if (intro?.introMarkdown && intro.introMarkdown.trim().length > 0) {
            const label: string = intro.isPlanRoot ? "专题导读" : "本节讲解";
            result.push(
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: `sp-intro::${parentKey}`,
                        name: label,
                    }),
                    false,
                    {
                        treeId: `sp-intro::${parentKey}`,
                        contextValue: "studyplan-intro",
                        customIcon: new ThemeIcon("book"),
                        customTooltip: `${label}：${intro.introTitle}（点击阅读图文讲解与模板）`,
                        customCommand: {
                            title: label,
                            command: "leetcodepp.showStudyPlanIntro",
                            arguments: [
                                {
                                    title: intro.introTitle,
                                    planTitle: planTitle || intro.introTitle,
                                    markdown: intro.introMarkdown,
                                    sourceUrl: intro.sourceUrl,
                                    isPlanRoot: intro.isPlanRoot,
                                },
                            ],
                        },
                    }
                )
            );
        }

        // Keep exact webpage order: problems directly under this section first, then subsections
        problems.forEach((spProb: IStudyPlanProblem, idx: number) => {
            const resolved: LeetCodeNode | undefined = this.resolveStudyPlanProblem(spProb, `${parentKey}:p${idx}`, planTitle);
            if (resolved) {
                result.push(resolved);
            }
        });

        for (const sec of sections) {
            if (!this.sectionHasVisibleProblems(sec)) {
                continue;
            }
            this.studyPlanSectionMap.set(sec.id, { section: sec, planTitle: planTitle || "", sourceUrl: intro?.sourceUrl });
            result.push(
                new LeetCodeNode(
                    Object.assign({}, defaultProblem, {
                        id: `sp-sec::${sec.id}`,
                        name: sec.title,
                    }),
                    false,
                    {
                        treeId: `sp-sec::${sec.id}`,
                        contextValue: "studyplan-section",
                        sectionPath: sec.id,
                    }
                )
            );
        }

        // Strict webpage order: NEVER sort study plan children!
        return result;
    }

    private resolveStudyPlanProblem(sp: IStudyPlanProblem, uniqueSuffix: string, planTitle?: string): LeetCodeNode | undefined {
        const metaBySlug: IProblemMeta | undefined = sp.slug ? problemMetaService.getBySlug(sp.slug) : undefined;
        const resolvedId: string =
            sp.id || metaBySlug?.id || (sp.slug ? ratingService.getIdBySlug(sp.slug) || "" : "");
        const meta: IProblemMeta | undefined = metaBySlug || (resolvedId ? problemMetaService.getById(resolvedId) : undefined);
        const baseProblem: IProblem | undefined = resolvedId ? this.allProblemsById.get(resolvedId) : undefined;

        const rating: number | undefined =
            baseProblem?.rating ??
            (resolvedId ? ratingService.getRatingById(resolvedId) : undefined) ??
            (sp.slug ? ratingService.getRatingBySlug(sp.slug) : undefined) ??
            sp.parsedRating;

        const locked: boolean = baseProblem ? baseProblem.locked : (meta ? meta.locked : Boolean(sp.isPremiumHint));
        const state: ProblemState = baseProblem ? baseProblem.state : ProblemState.Unknown;

        if (!shouldShowPremiumProblems() && locked) {
            return undefined;
        }
        if (shouldHideSolvedProblem() && state === ProblemState.AC) {
            return undefined;
        }
        if (!matchesRatingFilter(rating)) {
            return undefined;
        }

        const merged: IProblem = baseProblem
            ? Object.assign({}, baseProblem, {
                slug: baseProblem.slug || meta?.slug || sp.slug,
                difficulty: baseProblem.difficulty || meta?.difficulty || "",
                rating,
                note: sp.note,
                studyPlanTitle: planTitle,
            })
            : Object.assign({}, defaultProblem, {
                id: resolvedId || sp.slug,
                name: sp.title,
                slug: meta?.slug || sp.slug,
                difficulty: meta?.difficulty || "",
                locked,
                state,
                rating,
                note: sp.note,
                studyPlanTitle: planTitle,
            });

        return new LeetCodeNode(merged, true, {
            treeId: `sp-prob::${uniqueSuffix}::${merged.id}`,
            note: sp.note,
        });
    }

    private planHasVisibleProblems(plan: IStudyPlan): boolean {
        for (const p of plan.problems) {
            if (this.resolveStudyPlanProblem(p, "check")) {
                return true;
            }
        }
        for (const sec of plan.sections) {
            if (this.sectionHasVisibleProblems(sec)) {
                return true;
            }
        }
        return false;
    }

    private sectionHasVisibleProblems(sec: IStudyPlanSection): boolean {
        for (const p of sec.problems) {
            if (this.resolveStudyPlanProblem(p, "check")) {
                return true;
            }
        }
        for (const sub of sec.sections) {
            if (this.sectionHasVisibleProblems(sub)) {
                return true;
            }
        }
        return false;
    }

    private sortSubCategoryNodes(subCategoryNodes: LeetCodeNode[], category: Category): void {
        switch (category) {
            case Category.Difficulty:
                subCategoryNodes.sort((a: LeetCodeNode, b: LeetCodeNode): number => {
                    function getValue(input: LeetCodeNode): number {
                        switch (input.name.toLowerCase()) {
                            case "easy":
                                return 1;
                            case "medium":
                                return 2;
                            case "hard":
                                return 3;
                            default:
                                return Number.MAX_SAFE_INTEGER;
                        }
                    }
                    return getValue(a) - getValue(b);
                });
                break;
            case Category.Tag:
            case Category.Company:
                subCategoryNodes.sort((a: LeetCodeNode, b: LeetCodeNode): number => {
                    if (a.name === "Unknown") {
                        return 1;
                    } else if (b.name === "Unknown") {
                        return -1;
                    } else {
                        return Number(a.name > b.name) - Number(a.name < b.name);
                    }
                });
                break;
            default:
                break;
        }
    }

    private applySortingStrategy(nodes: LeetCodeNode[]): LeetCodeNode[] {
        const strategy: SortingStrategy = getSortingStrategy();
        switch (strategy) {
            case SortingStrategy.AcceptanceRateAsc:
                return nodes.sort((x: LeetCodeNode, y: LeetCodeNode) => Number(x.acceptanceRate) - Number(y.acceptanceRate));
            case SortingStrategy.AcceptanceRateDesc:
                return nodes.sort((x: LeetCodeNode, y: LeetCodeNode) => Number(y.acceptanceRate) - Number(x.acceptanceRate));
            case SortingStrategy.RatingAsc:
                return nodes.sort((x: LeetCodeNode, y: LeetCodeNode) => {
                    const rx: number = x.rating ?? Number.MAX_SAFE_INTEGER;
                    const ry: number = y.rating ?? Number.MAX_SAFE_INTEGER;
                    return rx - ry;
                });
            case SortingStrategy.RatingDesc:
                return nodes.sort((x: LeetCodeNode, y: LeetCodeNode) => {
                    const rx: number = x.rating ?? -1;
                    const ry: number = y.rating ?? -1;
                    return ry - rx;
                });
            default:
                return nodes;
        }
    }
}

export const explorerNodeManager: ExplorerNodeManager = new ExplorerNodeManager();
