import profiles from "./application-profiles.json" with { type: "json" };

import {
    isPositive,
    clamp,
    getRating,
    getEffectiveGPU
} from "./common";
import { resolveBenchmark } from "./ratings.js";

const labels = {
    cores: "CPU cores",
    ramGB: "RAM",
    vramGB: "Dedicated VRAM"
};

function getHardwareMetrics(build, integratedGraphics) {
    const gpu = getEffectiveGPU(build, integratedGraphics);

    return {
        cores: build.cpu?.specifications?.cores ?? null,
        ramGB: build.ram?.specifications?.capacityGB ?? null,
        vramGB: gpu?.category === "gpu"
            ? gpu.specifications?.vramGB ?? null
            : null
    };
}

function checkRequirements(requirements, hardware) {
    const entries = Object.entries(requirements);

    if (!entries.length) {
        return { status: "unverified", failed: [], unknown: [] };
    }

    const failed = [];
    const unknown = [];

    for (const [key, required] of entries) {
        if (!isPositive(required) || !isPositive(hardware[key])) {
            unknown.push(labels[key] ?? key);
        } else if (hardware[key] < required) {
            failed.push({ component: labels[key] ?? key, actual: hardware[key], required });
        }
    }

    return {
        status: failed.length
            ? "below"
            : unknown.length
                ? "unverified"
                : "meets-listed",
        failed,
        unknown
    };
}

function evaluateApplication(profile, hardware) {
    const minimum = checkRequirements(profile.minimum, hardware);
    const recommended = checkRequirements(profile.recommended, hardware);
    const missing = [];
    const factors = [];
    let totalWeight = 0;
    let weightedScore = 0;

    for (const [key, weight] of Object.entries(profile.weights)) {
        const actual = hardware[key];
        const target = profile.targets[key];

        if (!isPositive(actual) || !isPositive(target) || !isPositive(weight)) {
            missing.push(labels[key] ?? key);
            continue;
        }

        const ratio = clamp(actual / target, 0, 1);
        totalWeight += weight;
        weightedScore += ratio * weight;
        factors.push({ key, component: labels[key] ?? key, actual, target, ratio });
    }

    let score = null;

    if (!missing.length && totalWeight > 0) {
        const average = weightedScore / totalWeight;
        const weakest = Math.min(...factors.map((factor) => factor.ratio));

        // Prevent one very strong component from hiding a severely undersized component.
        score = Math.round((average * 0.7 + weakest * 0.3) * 100);

        if (minimum.status === "below") {
            score = Math.min(score, 39);
        }
    }

    const limitations = factors
        .filter((factor) => factor.ratio < 1)
        .sort((a, b) => a.ratio - b.ratio);
    const limitingFactor = limitations[0] ?? null;
    let experience = "Insufficient hardware information for a rating.";

    if (score !== null) {
        if (minimum.status === "below") {
            experience = "Below at least one recorded minimum requirement.";
        } else if (score >= 90) {
            experience = "Selected hardware meets or approaches the defined workload targets.";
        } else if (score >= 75) {
            experience = "Suitable on paper for moderate workloads, with some hardware limitations.";
        } else if (score >= 60) {
            experience = "Reasonable hardware capacity for lighter workloads.";
        } else if (score >= 40) {
            experience = "Hardware capacity may restrict larger projects.";
        } else {
            experience = "Significant limitations relative to the workload targets.";
        }
    }

    return {
        id: profile.id,
        name: profile.name,
        workload: profile.workload,
        score,
        rating: getRating(score),
        ratingType: "hardware-capacity-heuristic",
        minimum,
        recommended,
        missing,
        experience,
        limitingComponent: limitingFactor?.component ?? null,
        upgradeSuggestion: limitingFactor
            ? `Consider more ${limitingFactor.component.toLowerCase()} capacity.`
            : null,
        source: profile.source,
        fullCapabilityVerified: false
    };
}

export function analyzeApplications(build, integratedGraphics) {
    const hardware = getHardwareMetrics(build, integratedGraphics);
    const gpu = getEffectiveGPU(build, integratedGraphics);

    return profiles.map((profile) => {
        const result = evaluateApplication(profile, hardware);

        // Productivity benchmarks remain separate from workload suitability ratings.
        if (profile.id === "blender") {
            const cpuRating = resolveBenchmark(build.cpu, "productivity");
            const gpuRating = resolveBenchmark(gpu, "productivity");
            result.productivityReference = {
                cpu: cpuRating.available ? cpuRating.benchmarkScore : null,
                gpu: gpuRating.available ? gpuRating.benchmarkScore : null
            };
        }

        return result;
    });
}
