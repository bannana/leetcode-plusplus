// Fetches the latest 0x3F (EndlessCheng) study plans and zerotrac rating snapshot
// using the compiled studyPlanParser so the extension works out-of-the-box offline.

const axios = require("axios");
const fse = require("fs-extra");
const path = require("path");
const {
    parseIndexPostFor0x3FLinks,
    parseDiscussMarkdown,
} = require("../out/src/services/studyPlanParser");

const INDEX_URL = "https://leetcode.cn/discuss/post/3141566/ru-he-ke-xue-shua-ti-by-endlesscheng-q3yd/";
const RATING_URL = "https://zerotrac.github.io/leetcode_problem_rating/data.json";
const OUT_DIR = path.join(__dirname, "..", "resources", "studyplans");

const HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    Referer: "https://leetcode.cn/",
};

async function fetchIndexContent() {
    const res = await axios.get(INDEX_URL, { headers: HEADERS, timeout: 20000, responseType: "text" });
    const m = res.data.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) throw new Error("Failed to extract __NEXT_DATA__ from index post");
    const data = JSON.parse(m[1]);
    const queries = data.props.pageProps.dehydratedState.queries || [];
    for (const q of queries) {
        if (q?.state?.data?.qaQuestion?.content) {
            return q.state.data.qaQuestion.content;
        }
    }
    throw new Error("qaQuestion content not found in index post");
}

async function fetchTopicByUuid(uuid) {
    const res = await axios.post(
        "https://leetcode.cn/graphql/",
        {
            query: "query qaQuestion($uuid: ID!) { qaQuestion(uuid: $uuid) { uuid topicId title content slug } }",
            variables: { uuid },
        },
        {
            timeout: 20000,
            headers: { ...HEADERS, "Content-Type": "application/json" },
        }
    );
    const qa = res.data?.data?.qaQuestion;
    if (!qa || !qa.content) throw new Error(`Failed to fetch uuid ${uuid}`);
    return qa;
}

function countProblems(plan) {
    let total = (plan.problems || []).length;
    const walk = (secs) => {
        for (const s of secs || []) {
            total += (s.problems || []).length;
            walk(s.sections);
        }
    };
    walk(plan.sections);
    return total;
}

async function main() {
    await fse.ensureDir(OUT_DIR);

    console.log("1. Fetching 0x3F index post...");
    const indexMd = await fetchIndexContent();
    const topics = parseIndexPostFor0x3FLinks(indexMd);
    console.log(`Found ${topics.length} topic study plans.`);

    const plans = [];
    for (const topic of topics) {
        process.stdout.write(`  Fetching ${topic.shortTitle} (${topic.uuid})... `);
        const qa = await fetchTopicByUuid(topic.uuid);
        const plan = parseDiscussMarkdown(qa.content, {
            id: `0x3f-${topic.index}`,
            title: topic.shortTitle,
            sourceType: "builtin-0x3f",
            sourceUrl: topic.url,
        });
        const cnt = countProblems(plan);
        console.log(`${plan.sections.length} top sections, ${cnt} problems`);
        plans.push(plan);
    }

    const planOutPath = path.join(OUT_DIR, "0x3f-snapshot.json");
    await fse.writeJson(planOutPath, plans, { spaces: 2 });
    console.log(`Saved ${plans.length} study plans to ${planOutPath}`);

    console.log("2. Fetching zerotrac rating snapshot...");
    const ratingRes = await axios.get(RATING_URL, { timeout: 20000, headers: { "User-Agent": "LeetcodePlusPlus" } });
    const ratingOutPath = path.join(OUT_DIR, "rating-snapshot.json");
    await fse.writeJson(ratingOutPath, ratingRes.data);
    console.log(`Saved ${ratingRes.data.length} ratings to ${ratingOutPath}`);

    console.log("3. Fetching leetcode.cn full problem metadata snapshot...");
    const metaRes = await axios.get("https://leetcode.cn/api/problems/all/", { timeout: 20000, headers: HEADERS });
    const levelMap = { 1: "Easy", 2: "Medium", 3: "Hard" };
    const metaList = (metaRes.data?.stat_status_pairs || [])
        .map((pair) => {
            const stat = pair?.stat;
            if (!stat) return null;
            return {
                id: stat.frontend_question_id !== undefined ? String(stat.frontend_question_id).trim() : "",
                slug: String(stat.question__title_slug || "").trim().toLowerCase(),
                title: String(stat.question__title || "").trim(),
                difficulty: levelMap[pair?.difficulty?.level] || "",
                locked: Boolean(pair?.paid_only),
            };
        })
        .filter((x) => x && (x.id || x.slug));
    const metaOutPath = path.join(OUT_DIR, "problems-meta-snapshot.json");
    await fse.writeJson(metaOutPath, metaList);
    console.log(`Saved ${metaList.length} problem metadata entries to ${metaOutPath}`);
}

main().catch((err) => {
    console.error("Snapshot fetch failed:", err);
    process.exit(1);
});
