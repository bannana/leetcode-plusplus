// Copyright (c) Leetcode++ Contributors.
// Licensed under the MIT license.

export const STUDY_PLAN_SCHEMA_VERSION: number = 2;

export interface IStudyPlanProblem {
    id: string;
    slug: string;
    title: string;
    parsedRating?: number;
    note?: string;
    isPremiumHint?: boolean;
}

export interface IStudyPlanSection {
    id: string;
    title: string;
    introMarkdown?: string;
    sections: IStudyPlanSection[];
    problems: IStudyPlanProblem[];
}

export interface IStudyPlan {
    id: string;
    title: string;
    schemaVersion?: number;
    sourceType: "builtin-0x3f" | "discuss-url" | "local-file";
    sourceUrl?: string;
    updatedAt?: string;
    introMarkdown?: string;
    sections: IStudyPlanSection[];
    problems: IStudyPlanProblem[];
}

export interface I0x3FTopicLink {
    index: number;
    title: string;
    shortTitle: string;
    url: string;
    uuid?: string;
    topicId?: string;
}

const HEADING_REGEX: RegExp = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const PROBLEM_LINK_REGEX: RegExp = /\[([^\]]+)\]\((https?:\/\/leetcode\.(?:cn|com)\/problems\/([a-zA-Z0-9-]+)(?:\/([^)\s]*))?)\)(.*)/;

/**
 * Extracts the 12+ ordered topic study-plan links from 0x3F's index post ("如何科学刷题？").
 */
export function parseIndexPostFor0x3FLinks(markdown: string): I0x3FTopicLink[] {
    const lines: string[] = markdown.split(/\r?\n/);
    const results: I0x3FTopicLink[] = [];
    const seenUrls: Set<string> = new Set();

    // Prefer links under the "完整题单" section if present
    let inFullListSection: boolean = false;
    let foundFullListHeader: boolean = false;

    for (const rawLine of lines) {
        const line: string = rawLine.trim();
        if (/^#{1,6}\s+.*完整题单/.test(line)) {
            inFullListSection = true;
            foundFullListHeader = true;
            continue;
        }
        if (inFullListSection && /^#{1,4}\s+/.test(line)) {
            // Next heading at same or higher level ends "完整题单"
            break;
        }
        if (!inFullListSection) {
            continue;
        }
        const linkMatch: RegExpMatchArray | null = line.match(
            /^\d+\.\s+\[([^\]]+)\]\((https?:\/\/leetcode\.cn\/(?:circle\/discuss\/([a-zA-Z0-9]+)|discuss\/post\/(\d+)(?:\/[^)]*)?)\/?)\)/
        );
        if (linkMatch) {
            const rawTitle: string = linkMatch[1].trim();
            const url: string = linkMatch[2].trim();
            const uuid: string | undefined = linkMatch[3];
            const topicId: string | undefined = linkMatch[4];
            if (seenUrls.has(url)) {
                continue;
            }
            seenUrls.add(url);
            const idx: number = results.length + 1;
            const shortTitle: string = rawTitle.replace(/[（(][^）)]*[）)]\s*$/, "").trim() || rawTitle;
            results.push({
                index: idx,
                title: rawTitle,
                shortTitle: `${idx}. ${shortTitle}`,
                url,
                uuid,
                topicId,
            });
        }
    }

    // Fallback: scan whole document for numbered circle/discuss links if header name changed
    if (!foundFullListHeader || results.length === 0) {
        for (const rawLine of lines) {
            const line: string = rawLine.trim();
            const linkMatch: RegExpMatchArray | null = line.match(
                /^\d+\.\s+\[([^\]]+)\]\((https?:\/\/leetcode\.cn\/(?:circle\/discuss\/([a-zA-Z0-9]+)|discuss\/post\/(\d+)(?:\/[^)]*)?)\/?)\)/
            );
            if (linkMatch) {
                const rawTitle: string = linkMatch[1].trim();
                const url: string = linkMatch[2].trim();
                if (seenUrls.has(url)) {
                    continue;
                }
                seenUrls.add(url);
                const idx: number = results.length + 1;
                const shortTitle: string = rawTitle.replace(/[（(][^）)]*[）)]\s*$/, "").trim() || rawTitle;
                results.push({
                    index: idx,
                    title: rawTitle,
                    shortTitle: `${idx}. ${shortTitle}`,
                    url,
                    uuid: linkMatch[3],
                    topicId: linkMatch[4],
                });
            }
        }
    }

    return results;
}

/**
 * Parses a LeetCode discussion Markdown post into a hierarchical study plan,
 * strictly preserving the original webpage section and problem order.
 */
export function parseDiscussMarkdown(
    markdown: string,
    meta: {
        id: string;
        title: string;
        sourceType: "builtin-0x3f" | "discuss-url" | "local-file";
        sourceUrl?: string;
    }
): IStudyPlan {
    const plan: IStudyPlan = {
        id: meta.id,
        title: cleanHeadingTitle(meta.title),
        schemaVersion: STUDY_PLAN_SCHEMA_VERSION,
        sourceType: meta.sourceType,
        sourceUrl: meta.sourceUrl,
        updatedAt: new Date().toISOString(),
        sections: [],
        problems: [],
    };

    const lines: string[] = markdown.split(/\r?\n/);
    const stack: Array<{ level: number; section: IStudyPlanSection }> = [];
    const introBufferMap: Map<object, string[]> = new Map();
    const seenProblemSet: Set<object> = new Set();
    let sectionSeq: number = 0;
    let inCodeFence: boolean = false;

    const getBuffer = (target: object): string[] => {
        let buf = introBufferMap.get(target);
        if (!buf) {
            buf = [];
            introBufferMap.set(target, buf);
        }
        return buf;
    };

    const currentTarget = (): object => (stack.length > 0 ? stack[stack.length - 1].section : plan);

    for (const rawLine of lines) {
        const line: string = rawLine.trim();
        if (line.startsWith("```")) {
            inCodeFence = !inCodeFence;
            getBuffer(currentTarget()).push(rawLine);
            continue;
        }
        if (inCodeFence) {
            getBuffer(currentTarget()).push(rawLine);
            continue;
        }
        if (!line) {
            const buf = getBuffer(currentTarget());
            if (buf.length > 0 && buf[buf.length - 1] !== "") {
                buf.push("");
            }
            continue;
        }

        const headingMatch: RegExpMatchArray | null = line.match(HEADING_REGEX);
        if (headingMatch) {
            const level: number = headingMatch[1].length;
            const headingTitle: string = cleanHeadingTitle(headingMatch[2]);
            if (!headingTitle) {
                continue;
            }
            sectionSeq++;
            const newSection: IStudyPlanSection = {
                id: `${meta.id}::s${sectionSeq}`,
                title: headingTitle,
                sections: [],
                problems: [],
            };

            while (stack.length > 0 && stack[stack.length - 1].level >= level) {
                stack.pop();
            }
            if (stack.length === 0) {
                plan.sections.push(newSection);
            } else {
                stack[stack.length - 1].section.sections.push(newSection);
            }
            stack.push({ level, section: newSection });
            continue;
        }

        const problem: IStudyPlanProblem | undefined = parseProblemLine(line);
        if (problem) {
            const target = currentTarget();
            seenProblemSet.add(target);
            if (stack.length > 0) {
                stack[stack.length - 1].section.problems.push(problem);
            } else {
                plan.problems.push(problem);
            }
            continue;
        }

        // Collect non-problem prose / images / math / template links into current section or plan intro
        const target = currentTarget();
        if (isBareDividerLabel(line) && seenProblemSet.has(target)) {
            continue;
        }
        getBuffer(target).push(rawLine);
    }

    // Finalize cleaned introMarkdown on plan & all sections
    const planIntro: string | undefined = finalizeIntroMarkdown(introBufferMap.get(plan));
    if (planIntro) {
        plan.introMarkdown = planIntro;
    }
    const attachIntros = (sections: IStudyPlanSection[]): void => {
        for (const sec of sections) {
            const intro: string | undefined = finalizeIntroMarkdown(introBufferMap.get(sec));
            if (intro) {
                sec.introMarkdown = intro;
            }
            attachIntros(sec.sections);
        }
    };
    attachIntros(plan.sections);

    // Rescue substantive prose from empty non-boilerplate sections (e.g., 前言, 答疑, 思考题)
    // into their parent section or top-level plan intro before pruning empty nodes.
    const rescuedTopChunks: string[] = [];
    plan.sections = pruneAndRescueEmptySections(plan.sections, rescuedTopChunks);
    if (rescuedTopChunks.length > 0) {
        const mergedTop: string = [plan.introMarkdown, ...rescuedTopChunks].filter(Boolean).join("\n\n").trim();
        if (mergedTop) {
            plan.introMarkdown = mergedTop;
        }
    }
    return plan;
}

function isBoilerplateOrPointerSection(title: string, introMarkdown?: string): boolean {
    if (/^(?:算法题单|关联题单|分类题单|更新日志|版权声明)$/.test(title.trim())) {
        return true;
    }
    if (/到这里就结束了/.test(title)) {
        return true;
    }
    if (!introMarkdown) {
        return true;
    }
    // Pure cross-reference pointer like "见 [单调栈题单](...)。"
    const stripped: string = introMarkdown
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`>\-\s•·「」【】（）()，,。；;：:]/g, "");
    if (/^见.*题单/.test(stripped) && stripped.length < 40) {
        return true;
    }
    return false;
}

function pruneAndRescueEmptySections(sections: IStudyPlanSection[], parentRescueChunks: string[]): IStudyPlanSection[] {
    const kept: IStudyPlanSection[] = [];
    for (const sec of sections) {
        const childRescued: string[] = [];
        sec.sections = pruneAndRescueEmptySections(sec.sections, childRescued);
        if (childRescued.length > 0) {
            sec.introMarkdown = [sec.introMarkdown, ...childRescued].filter(Boolean).join("\n\n").trim();
        }
        if (sec.problems.length > 0 || sec.sections.length > 0) {
            kept.push(sec);
        } else if (sec.introMarkdown && !isBoilerplateOrPointerSection(sec.title, sec.introMarkdown)) {
            const headingPrefix: string = /^前言|引言|写在前面$/i.test(sec.title.trim()) ? "" : `### ${sec.title}\n\n`;
            parentRescueChunks.push(`${headingPrefix}${sec.introMarkdown}`);
        }
    }
    return kept;
}

function isBareDividerLabel(trimmedLine: string): boolean {
    if (/^[-*_]{3,}$/.test(trimmedLine)) {
        return true;
    }
    // Skip links / images / math / code
    if (trimmedLine.includes("](") || trimmedLine.includes("![") || trimmedLine.includes("$") || trimmedLine.includes("`")) {
        return false;
    }
    const stripped: string = trimmedLine
        .replace(/^[-*+>\s•·]+/, "")
        .replace(/[*_~]/g, "")
        .trim();
    // Short mid-list group dividers like "**思维扩展**：" / "**选做**：" / "思考题："
    return stripped.length > 0 && stripped.length <= 12 && /[:：]$/.test(stripped);
}

function finalizeIntroMarkdown(lines?: string[]): string | undefined {
    if (!lines || lines.length === 0) {
        return undefined;
    }
    let start: number = 0;
    let end: number = lines.length - 1;
    const isTrimEdge = (l: string): boolean => {
        const t = l.trim();
        return !t || /^[-*_]{3,}$/.test(t);
    };
    while (start <= end && isTrimEdge(lines[start])) {
        start++;
    }
    while (end >= start && isTrimEdge(lines[end])) {
        end--;
    }
    if (start > end) {
        return undefined;
    }

    const body: string = lines
        .slice(start, end + 1)
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

    if (!body) {
        return undefined;
    }

    // Keep if it contains an image, code fence, link, math, or meaningful prose (>= 5 visible chars)
    const hasRichContent: boolean =
        body.includes("![") || body.includes("```") || body.includes("](") || body.includes("$");
    const plainLen: number = body
        .replace(/[#>*_`~\-—–:：\s]/g, "")
        .length;
    if (!hasRichContent && plainLen < 5) {
        return undefined;
    }
    return body;
}

function cleanHeadingTitle(raw: string): string {
    return raw
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`~]/g, "")
        .replace(/<[^>]+>/g, "")
        .trim();
}

function parseProblemLine(line: string): IStudyPlanProblem | undefined {
    // Only consider lines with a LeetCode problem link
    const match: RegExpMatchArray | null = line.match(PROBLEM_LINK_REGEX);
    if (!match) {
        return undefined;
    }

    const linkText: string = match[1].trim();
    const slug: string = match[3].trim().toLowerCase();
    const restPath: string = (match[4] || "").toLowerCase();
    const trailingRaw: string = (match[5] || "").trim();

    // Skip tutorial/solution/discussion/submissions/comments links pointing under /problems/<slug>/...
    if (
        restPath.includes("solutions") ||
        restPath.includes("solution") ||
        restPath.includes("discuss") ||
        restPath.includes("submissions") ||
        restPath.includes("comments")
    ) {
        return undefined;
    }

    // Parse leading frontend ID from link text, e.g.:
    // "1456. 定长子串中元音的最大数目", "LCP 68. 美观的花束", "面试题 17.05. 字母与数字", "LCR 016. ...", "xh-10.2. ..."
    let id: string = "";
    let title: string = linkText;
    const idMatch: RegExpMatchArray | null = linkText.match(
        /^(?:(\d+)|(LCP\s*\d+)|(LCR\s*\d+)|(LCS\s*\d+)|(剑指\s*Offer[^.．、\s]*)|(面试题\s*[\d.]+)|(xh-[\d.]+))[\s.．、:：]+(.+)$/i
    );
    if (idMatch) {
        id = (idMatch[1] || idMatch[2] || idMatch[3] || idMatch[4] || idMatch[5] || idMatch[6] || idMatch[7] || "").trim();
        title = idMatch[8].trim();
    } else {
        const simpleIdMatch: RegExpMatchArray | null = linkText.match(/^(\d+)\s+(.+)$/);
        if (simpleIdMatch) {
            id = simpleIdMatch[1].trim();
            title = simpleIdMatch[2].trim();
        }
    }

    // Clean Markdown formatting from trailing text
    const trailingCleaned: string = trailingRaw
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`]/g, "")
        .replace(/<[^>]+>/g, "")
        .trim();

    const isPremiumHint: boolean = /会员题|VIP/i.test(trailingCleaned) || /会员题|VIP/i.test(linkText);

    // Extract rating written right after the link, e.g. "1263", "约 1600", "~1700", "≈1850"
    let parsedRating: number | undefined;
    let noteText: string = trailingCleaned;

    const ratingMatch: RegExpMatchArray | null = trailingCleaned.match(/^(?:[约~≈]\s*)?(\d{3,4})(?:\b|(?=\s|[（(，,。；;、]|$))/);
    if (ratingMatch) {
        const num: number = Number(ratingMatch[1]);
        if (num >= 800 && num <= 4000) {
            parsedRating = num;
            // Remove bare leading rating from note; keep "约 1600" or parenthetical notes if meaningful
            const hasApprox: boolean = /^[约~≈]/.test(trailingCleaned);
            const afterRating: string = trailingCleaned.slice(ratingMatch[0].length).trim();
            if (hasApprox) {
                noteText = afterRating ? `约 ${num} ${afterRating}` : `约 ${num}`;
            } else {
                noteText = afterRating;
            }
        }
    }

    // Clean wrapping punctuation on note text
    noteText = noteText
        .replace(/^[\s\-—–·,:：;；]+/, "")
        .replace(/^[（(]\s*(.*?)\s*[）)]$/, "$1")
        .trim();

    return {
        id,
        slug,
        title: title || slug,
        parsedRating,
        note: noteText || undefined,
        isPremiumHint: isPremiumHint || undefined,
    };
}

function pruneEmptySections(sections: IStudyPlanSection[]): IStudyPlanSection[] {
    const kept: IStudyPlanSection[] = [];
    for (const sec of sections) {
        sec.sections = pruneEmptySections(sec.sections);
        if (sec.problems.length > 0 || sec.sections.length > 0) {
            kept.push(sec);
        }
    }
    return kept;
}

/**
 * Parses local JSON files into one or more IStudyPlan objects.
 * Supports:
 * 1) Native Leetcode++ IStudyPlan / IStudyPlan[] / { plans: IStudyPlan[] }
 * 2) huxulm/lc-rating studyplan JSON format ({ title, children: [...] })
 */
export function parseLocalJsonStudyPlan(raw: any, fallbackTitle: string, baseId: string): IStudyPlan[] {
    if (!raw) {
        return [];
    }

    if (Array.isArray(raw)) {
        const all: IStudyPlan[] = [];
        raw.forEach((item: any, idx: number) => {
            all.push(...parseLocalJsonStudyPlan(item, `${fallbackTitle} ${idx + 1}`, `${baseId}-${idx}`));
        });
        return all;
    }

    if (Array.isArray(raw.plans)) {
        return parseLocalJsonStudyPlan(raw.plans, fallbackTitle, baseId);
    }

    // Native IStudyPlan format or generic { title, sections, problems }
    if (Array.isArray(raw.sections) || Array.isArray(raw.problems)) {
        let seq: number = 0;
        const normalizeSection = (s: any): IStudyPlanSection => {
            seq++;
            return {
                id: `${baseId}::s${seq}`,
                title: String(s.title || s.name || `Section ${seq}`),
                introMarkdown: typeof s.introMarkdown === "string" ? s.introMarkdown : undefined,
                sections: Array.isArray(s.sections)
                    ? s.sections.map(normalizeSection)
                    : Array.isArray(s.children)
                    ? s.children.filter((c: any) => !c.leaf && (c.children || c.sections || c.problems)).map(normalizeSection)
                    : [],
                problems: normalizeProblems(s.problems || []),
            };
        };

        const plan: IStudyPlan = {
            id: baseId,
            title: String(raw.title || raw.name || fallbackTitle),
            schemaVersion: STUDY_PLAN_SCHEMA_VERSION,
            sourceType: "local-file",
            sourceUrl: raw.sourceUrl || raw.src,
            updatedAt: new Date().toISOString(),
            introMarkdown: typeof raw.introMarkdown === "string" ? raw.introMarkdown : undefined,
            sections: pruneEmptySections((raw.sections || []).map(normalizeSection)),
            problems: normalizeProblems(raw.problems || []),
        };
        return [plan];
    }

    // huxulm/lc-rating format: { title, children: [{ title, child: [...] / children: [...], problems/leaf }] }
    if (Array.isArray(raw.children) || Array.isArray(raw.child)) {
        let seq: number = 0;
        const convertChildren = (nodes: any[]): { sections: IStudyPlanSection[]; problems: IStudyPlanProblem[] } => {
            const sections: IStudyPlanSection[] = [];
            const problems: IStudyPlanProblem[] = [];

            for (const node of nodes) {
                if (!node) {
                    continue;
                }
                if (node.slug || node.titleSlug || (node.id !== undefined && !node.children && !node.child && !node.problems)) {
                    const p: IStudyPlanProblem | undefined = normalizeSingleProblem(node);
                    if (p) {
                        problems.push(p);
                    }
                    continue;
                }
                seq++;
                const subNodes: any[] = node.children || node.child || [];
                const sub = convertChildren(subNodes);
                const directProblems: IStudyPlanProblem[] = normalizeProblems(node.problems || []);
                sections.push({
                    id: `${baseId}::s${seq}`,
                    title: String(node.title || node.name || `Section ${seq}`),
                    sections: sub.sections,
                    problems: [...directProblems, ...sub.problems],
                });
            }

            return { sections: pruneEmptySections(sections), problems };
        };

        const converted = convertChildren(raw.children || raw.child || []);
        return [
            {
                id: baseId,
                title: String(raw.title || raw.name || fallbackTitle),
                sourceType: "local-file",
                sourceUrl: raw.src || raw.sourceUrl,
                updatedAt: new Date().toISOString(),
                sections: converted.sections,
                problems: converted.problems,
            },
        ];
    }

    return [];
}

function normalizeProblems(list: any[]): IStudyPlanProblem[] {
    const out: IStudyPlanProblem[] = [];
    for (const item of list) {
        const p: IStudyPlanProblem | undefined = normalizeSingleProblem(item);
        if (p) {
            out.push(p);
        }
    }
    return out;
}

function normalizeSingleProblem(item: any): IStudyPlanProblem | undefined {
    if (!item) {
        return undefined;
    }
    if (typeof item === "string" || typeof item === "number") {
        const str: string = String(item).trim();
        return { id: str, slug: "", title: str };
    }
    const id: string = item.id !== undefined ? String(item.id).trim() : item.questionFrontendId ? String(item.questionFrontendId).trim() : "";
    const slug: string = String(item.slug || item.titleSlug || "").trim().toLowerCase();
    const title: string = String(item.title || item.name || slug || id).trim();
    if (!id && !slug) {
        return undefined;
    }
    const ratingVal: number | undefined =
        typeof item.parsedRating === "number"
            ? item.parsedRating
            : typeof item.rating === "number" && item.rating > 0
            ? Math.round(item.rating)
            : typeof item.score === "number" && item.score > 0
            ? Math.round(item.score)
            : undefined;
    return {
        id,
        slug,
        title,
        parsedRating: ratingVal,
        note: item.note || item.remark || undefined,
        isPremiumHint: Boolean(item.isPremiumHint || item.isPremium || item.premium || item.locked) || undefined,
    };
}
