import referenceData from "./performance-scales.json" with { type: "json" };
import { clamp, getScore, isPositive } from "./common.js";

const scaleVersion = "benchmark-relative-v2";
const gpuMethods = {
    "tom-raster-2022-2024-1080p-blender-4.5.0-4090-12495.07-research": [12495.07, "HIP"],
    "tom-raster-2022-2024-1080p-blender-4.5.0-4090-12495.07-research-windows-only-provisional": [12495.07, "HIP"],
    "tom-raster-blender-renderjuice-cross-version-provisional": [11571, "HIP", "3.4.0"],
    "tom-raster-blender-renderjuice-cross-version-provisional-gaming-variant-bridge": [11571, "HIP", "3.4.0"],
    "tom-raster-2022-2024-1080p-blender-4.5.0-all-os-4090-11062.11-research": [11062.11, "HIP"],
    "tom-raster-2022-24-blender-4.5.0-4090-research-v1": [11062.11, "OPTIX"],
    "tom-raster-2022-24-blender-4.5.0-4090-research-v2-variant-provisional": [12495.07, "OPTIX"],
    "tom-raster-2022-24-blender-4.5.0-4090-research-v2": [12495.07, "OPTIX"],
    "tom-raster-2026-1080p-blender-4.5.0-4090-corrected-research-v3": [11062.11, null, "4.5.0", 183.6],
    "tom-raster-2026-1080p-blender-4.5.0-4090-corrected-research-v3-variant-provisional": [11062.11, "OPTIX", "4.5.0", 183.6]
};

function storedMethod(component, metric) {
    const scores = component?.benchmarks?.normalized;
    return scores?.[`${metric}ScoreVersion`] ?? scores?.scoreVersion ?? null;
}

function gpuReference(measurements, metric, version, benchmarkScore) {
    if (!Object.hasOwn(gpuMethods, version)) return { reason: "unsupported-methodology" };
    const [referenceSamples, backend, blenderVersion = "4.5.0", referenceFPS] = gpuMethods[version];
    let measurement;
    let relativePercent;
    let methodology;
    let proxy = false;

    if (metric === "gaming") {
        const bridge = version.endsWith("-gaming-variant-bridge");
        measurement = measurements.find((entry) =>
            entry.testId === (bridge ? "tom-raster-techspot-variant-bridge" : "tom-hardware-raster")
            && entry.testVersion === (referenceFPS ? "2026-hierarchy" : bridge ? "2022-2024-plus-2024-variant-ratio" : "2022-2024")
            && entry.metric === (referenceFPS ? "averageFPS" : bridge ? "estimatedRelativeGamingPerformance" : "relativeGamingPerformance")
            && entry.unit === (referenceFPS ? "FPS" : "percent")
            && entry.testConfiguration?.resolution === "1080p" && entry.testConfiguration?.preset === "Ultra"
            && entry.testConfiguration?.reference === "RTX 4090"
            && (!referenceFPS || entry.testConfiguration.referenceFPS === referenceFPS));
        if (!measurement) return { reason: "missing-methodology-evidence" };

        // These records retain the other variant's raw anchor and a separate
        // published adjustment. The imported index already applies that adjustment.
        const variantAdjustment = version.endsWith("-v2-variant-provisional")
            && measurement.testConfiguration.variantSpecific === false
            && measurements.some((entry) =>
                ["gaming-variant-comparison", "techspot-raster-variant-comparison"].includes(entry.testId)
                && ["relativePerformanceDifference", "relativePerformanceUplift"].includes(entry.metric)
                && entry.unit === "percent" && Number.isFinite(entry.value)
                && typeof measurement.testConfiguration.device === "string"
                && entry.testConfiguration?.reference === measurement.testConfiguration.device
                && entry.testConfiguration?.resolution === "1080p");
        proxy = bridge || variantAdjustment;
        relativePercent = variantAdjustment ? benchmarkScore / 10
            : referenceFPS ? measurement.value / referenceFPS * 100 : measurement.value;
        methodology = referenceFPS ? "tom-raster-2026-1080p-ultra"
            : proxy ? "tom-raster-2022-24-1080p-ultra-variant-estimate" : "tom-raster-2022-24-1080p-ultra";
    } else {
        measurement = measurements.find((entry) =>
            entry.testId === "blender-cycles" && entry.metric === "renderingThroughput"
            && entry.testVersion === blenderVersion && entry.unit === "samples/min"
            && entry.testConfiguration?.referenceScore === referenceSamples
            && (backend ? entry.testConfiguration.backend === backend
                : ["OPTIX", "HIP"].includes(entry.testConfiguration.backend)));
        if (!measurement) return { reason: "missing-methodology-evidence" };
        relativePercent = measurement.value / referenceSamples * 100;
        // Retain the source cohort, especially Windows versus all-OS and
        // cross-backend comparisons. Equal references alone do not establish comparability.
        methodology = `blender-cycles-${blenderVersion}-${measurement.testConfiguration.backend.toLowerCase()}-${version}`;
    }

    if (!isPositive(measurement.value) || !isPositive(relativePercent)
        || Math.abs(relativePercent * 10 - benchmarkScore) > 0.051) {
        return { reason: "inconsistent-benchmark", measurement };
    }
    return {
        measurement, methodology, relativePercent,
        reference: { referenceId: "nvidia-rtx-4090", referenceScore: 1000 },
        provisional: proxy || measurement.testConfiguration?.variantSpecific === false
            || version.includes("provisional") || (metric === "productivity" && backend !== "OPTIX")
    };
}

function catalogueReference(component, metric, version, benchmarkScore, measurements) {
    const scales = referenceData.scales[component.category]?.[metric];
    if (!scales || !Object.hasOwn(scales, version)) return { reason: "unsupported-methodology" };
    const reference = scales[version];
    const measurement = component.category === "cpu" ? measurements.find(({ testId }) =>
        metric === "productivity" && testId?.startsWith("blender-cycles-three-scene")) ?? null
        : measurements.find(({ testId }) => metric === "productivity" ? testId === "geekbench-6-opencl"
            : ["passmark-g3d", "3dmark-time-spy-graphics"].includes(testId)) ?? null;
    return {
        reference, methodology: version, measurement,
        relativePercent: benchmarkScore / reference.referenceScore * 100,
        provisional: component.category === "vgpu" || version.includes("provisional")
    };
}

export function resolveBenchmark(component, metric) {
    const benchmarkScore = getScore(component, `${metric}Score`);
    const benchmarkVersion = storedMethod(component, metric);
    const measurements = Array.isArray(component?.benchmarks?.measurements) ? component.benchmarks.measurements : [];
    const result = benchmarkScore === null
        ? { reason: !component ? "missing-component" : component.researchRestricted
            ? "publication-restricted" : "missing-benchmark" }
        : !["gaming", "productivity"].includes(metric) ? { reason: "unsupported-methodology" }
            : component.category === "gpu"
                ? gpuReference(measurements, metric, benchmarkVersion, benchmarkScore)
                : catalogueReference(component, metric, benchmarkVersion, benchmarkScore, measurements);
    const relativePercent = result.relativePercent ?? null;
    const score = relativePercent === null ? null : Math.round(clamp(relativePercent, 0, 100));
    const available = score !== null;

    return {
        score, available, relativePercent,
        category: available ? "Benchmark-relative" : "Unavailable",
        confidence: available ? "Low" : "Unavailable",
        measurementProvisional: available && Boolean(result.provisional),
        provisional: available && (result.provisional || component.approvedForProduction === false),
        reason: result.reason ?? null,
        comparisonKey: available ? JSON.stringify([scaleVersion, component.category, metric, result.methodology]) : null,
        estimated: true, scaleVersion, benchmarkScore, benchmarkVersion,
        methodology: result.methodology ?? null,
        measurement: result.measurement ?? null,
        sourcePublisher: component?.sources?.find(({ url }) => url === result.measurement?.sourceUrl)?.publisher ?? null,
        reference: result.reference ?? null
    };
}

export const calculatePerformanceRating = resolveBenchmark;

const unavailableMessages = {
    "missing-component": "Select a component to view its benchmark.",
    "missing-benchmark": "No benchmark score is recorded for this component.",
    "publication-restricted": "No benchmark rating is available for this component.",
    "unsupported-methodology": "The stored benchmark methodology is unsupported.",
    "missing-methodology-evidence": "The benchmark reference or test details could not be established.",
    "inconsistent-benchmark": "The stored index does not match its recorded benchmark reference."
};

export function benchmarkUnavailableMessage(reason) {
    return unavailableMessages[reason] ?? null;
}
