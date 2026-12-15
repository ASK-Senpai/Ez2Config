import { ratingPolicy, weightedRating } from "./rating-policy.js";

export function compareNumbers(a, b, { tolerance = 0, lowerWins = false } = {}) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return "Unavailable";
    if (Math.abs(a - b) <= tolerance) return "Tie";
    return (lowerWins ? a < b : a > b) ? "A" : "B";
}

export function compareRatings(a, b) {
    if (!Number.isFinite(a?.score) || !Number.isFinite(b?.score)) return "Unavailable";
    if (!a.comparisonKey || a.comparisonKey !== b.comparisonKey) return "Different methods";
    const uncertain = a.confidence === "Low" || b.confidence === "Low";
    return compareNumbers(a.relativePercent ?? a.score, b.relativePercent ?? b.score, {
        tolerance: uncertain ? ratingPolicy.estimatedTie : ratingPolicy.tie
    });
}

export function compareGame(a, b) {
    if (!Number.isFinite(a?.fps) || !Number.isFinite(b?.fps)) return "Unavailable";
    if (!a.comparisonProtocol || a.comparisonProtocol !== b.comparisonProtocol || a.method !== b.method) return "Different methods";
    if (a.fpsRange && b.fpsRange && a.fpsRange.min <= b.fpsRange.max && b.fpsRange.min <= a.fpsRange.max) return "Tie";
    if (a.method !== "reference-measurement" && (!a.fpsRange || !b.fpsRange)) return "Uncertain";
    return compareNumbers(a.fps, b.fps);
}

function seriousIssues(report) {
    const messages = report.compatibility.issues.filter(({ severity, code }) =>
        severity === "error" || code === "PSU_BELOW_RECOMMENDATION").map(({ message }) => message);
    if (messages.length === 0 && report.analysis.power.status === "insufficient") messages.push("Selected PSU is below estimated demand.");
    return messages;
}

export function buildVerdict(a, b) {
    const analyses = [a.analysis, b.analysis];
    const gaming = compareRatings(...analyses.map((result) => result.performance.overall.gaming));
    const productivity = compareRatings(...analyses.map((result) => result.performance.overall.productivity));
    const componentValue = compareRatings(...analyses.map((result) => result.pricing.assessment.overall));
    const lowerCost = compareNumbers(...analyses.map((result) => result.pricing.totalPrice), { lowerWins: true });
    const serious = [a, b].map(seriousIssues);
    const eligible = [a, b].map((report, index) => !serious[index].length && report.compatibility.complete
        && ["compatible", "warning"].includes(report.compatibility.status)
        && !report.compatibility.issues.some(({ severity }) => severity === "unverified"));
    const fullRatings = analyses.map((analysis) => weightedRating([
        analysis.performance.overall.gaming, analysis.performance.overall.productivity,
        analysis.pricing.assessment.wholeBuildOverall
    ], ratingPolicy.recommendation));

    let recommended = "Inconclusive";
    const reasons = [];
    const winnerNote = (metric, winner) => ["A", "B"].includes(winner) ? "Build " + winner + " leads in " + metric + "." : null;
    for (const note of [winnerNote("gaming suitability", gaming), winnerNote("productivity suitability", productivity),
        winnerNote("component value", componentValue), winnerNote("recorded cost", lowerCost)]) {
        if (note) reasons.push(note);
    }
    for (const [index, problems] of serious.entries()) {
        if (problems.length) reasons.push("Build " + (index === 0 ? "A" : "B") + " has a material compatibility issue: " + problems.join(" "));
    }
    if (serious.every((items) => items.length)) {
        recommended = "Neither as configured";
    } else if (serious.some((items) => items.length)) {
        const alternative = serious[0].length ? 1 : 0;
        if (eligible[alternative]) recommended = alternative === 0 ? "Build A · suitable alternative" : "Build B · suitable alternative";
        reasons.push("Resolving the compatibility issue may change the recommendation.");
    } else if (eligible.every(Boolean)) {
        const overall = compareRatings(...fullRatings);
        if (["A", "B"].includes(overall)) recommended = "Build " + overall;
        else if (overall === "Tie") recommended = "Tie";
        else if (["A", "B"].includes(gaming) && gaming === productivity) {
            recommended = "Build " + gaming + " · performance only";
            reasons.push("Whole-build value is uncalibrated, so this recommendation covers performance only.");
        }
    }
    if ([a, b].some((report) => report.compatibility.issues.length)) {
        reasons.push("Review the compatibility checks before using either configuration.");
    }
    if (recommended === "Inconclusive") reasons.push("The available comparable metrics and compatibility checks do not establish an overall winner.");
    return { gaming, productivity, componentValue, lowerCost, recommended, explanation: reasons.join(" ") };
}
