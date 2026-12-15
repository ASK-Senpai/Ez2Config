import { clamp, getEffectiveGPU } from "./common.js";
import { resolveBenchmark } from "./ratings.js";
import { ratingPolicy, weightedRating } from "./rating-policy.js";

export function analyzePerformance(build, integratedGraphics, compatibility, power) {
    const gpu = getEffectiveGPU(build, integratedGraphics);
    const ratings = {
        cpu: {
            gaming: resolveBenchmark(build.cpu, "gaming"),
            productivity: resolveBenchmark(build.cpu, "productivity")
        },
        gpu: {
            gaming: resolveBenchmark(gpu, "gaming"),
            productivity: resolveBenchmark(gpu, "productivity")
        }
    };

    const incompatible = compatibility?.status === "incompatible" || power?.status === "insufficient";
    const complete = Boolean(gpu) && ["cpu", "motherboard", "ram", "storage", "psu"].every((key) => build[key]);
    const reason = incompatible ? "Resolve compatibility or power issues to rate the full build."
        : !complete ? "Select the remaining components to rate the full build." : null;
    const buildRating = (metric) => {
        const inputs = reason ? [] : [ratings.cpu[metric], ratings.gpu[metric]].map((benchmark) => ({
            ...benchmark,
            score: benchmark.available ? clamp(benchmark.relativePercent, 0, 100) : null
        }));
        const rating = weightedRating(inputs, ratingPolicy[metric], "build-benchmark-suitability-v2");
        return { ...rating, category: rating.available ? "Estimated" : "Unavailable" };
    };

    return {
        ratings,
        overall: {
            gaming: buildRating("gaming"),
            productivity: buildRating("productivity")
        },
        reason,
        gaming: { cpu: ratings.cpu.gaming.benchmarkScore, gpu: ratings.gpu.gaming.benchmarkScore },
        productivity: { cpu: ratings.cpu.productivity.benchmarkScore, gpu: ratings.gpu.productivity.benchmarkScore },
        graphicsType: build.gpu ? "dedicated" : gpu ? "integrated" : null,
        scoreVersions: {
            cpu: build.cpu?.benchmarks?.normalized?.scoreVersion ?? null,
            gpu: gpu?.benchmarks?.normalized?.scoreVersion ?? null
        }
    };
}
