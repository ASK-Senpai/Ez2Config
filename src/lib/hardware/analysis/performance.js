import { getScore, getEffectiveGPU } from "./common.js";
import { calculatePerformanceRating } from "./ratings.js";
import { ratingPolicy, weightedRating } from "./rating-policy.js";

export function analyzePerformance(build, integratedGraphics) {
    const gpu = getEffectiveGPU(build, integratedGraphics);
    const ratings = {
        cpu: {
            gaming: calculatePerformanceRating(build.cpu, "gaming"),
            productivity: calculatePerformanceRating(build.cpu, "productivity")
        },
        gpu: {
            gaming: calculatePerformanceRating(gpu, "gaming"),
            productivity: calculatePerformanceRating(gpu, "productivity")
        }
    };

    return {
        ratings,
        overall: {
            gaming: weightedRating([ratings.cpu.gaming, ratings.gpu.gaming], ratingPolicy.gaming),
            productivity: weightedRating([ratings.cpu.productivity, ratings.gpu.productivity], ratingPolicy.productivity)
        },
        gaming: { cpu: getScore(build.cpu, "gamingScore"), gpu: getScore(gpu, "gamingScore") },
        productivity: { cpu: getScore(build.cpu, "productivityScore"), gpu: getScore(gpu, "productivityScore") },
        graphicsType: build.gpu ? "dedicated" : gpu ? "integrated" : null,
        scoreVersions: {
            cpu: build.cpu?.benchmarks?.normalized?.scoreVersion ?? null,
            gpu: gpu?.benchmarks?.normalized?.scoreVersion ?? null
        }
    };
}
