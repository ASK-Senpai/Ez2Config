import referenceData from "./performance-scales.json" with { type: "json" };
import { clamp, getRating, getScore } from "./common.js";

export function getMetricVersion(component, metric) {
    const scores = component?.benchmarks?.normalized;
    return scores?.[`${metric}ScoreVersion`] ?? scores?.scoreVersion ?? null;
}

export function calculatePerformanceRating(component, metric) {
    const benchmarkScore = getScore(component, `${metric}Score`);
    const benchmarkVersion = getMetricVersion(component, metric);
    const methodScales = referenceData.scales[component?.category]?.[metric];
    const reference = methodScales && Object.hasOwn(methodScales, benchmarkVersion)
        ? methodScales[benchmarkVersion]
        : null;
    const score = benchmarkScore === null || !reference
        ? null
        : Math.round(clamp(benchmarkScore / reference.referenceScore * 100, 0, 100));

    return {
        score,
        category: getRating(score),
        available: score !== null,
        confidence: score === null ? "Unavailable" : "Low",
        comparisonKey: score === null ? null : JSON.stringify([
            referenceData.version, component.category, metric, benchmarkVersion
        ]),
        estimated: true,
        scaleVersion: referenceData.version,
        benchmarkScore,
        benchmarkVersion,
        reference
    };
}
