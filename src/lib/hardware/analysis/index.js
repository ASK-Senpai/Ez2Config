import { analyzePerformance } from "./performance";
import { analyzeGames } from "./fps";
import { analyzeBottleneck } from "./bottleneck";
import { analyzePower } from "./power";
import { analyzeApplications } from "./applications";
import { analyzePricing } from "./pricing";
import { analyzeWorkloadBottleneck } from "./workload-bottleneck";

export function analyzeBuild(build, integratedGraphics, options = {}) {
    const resolution = options.resolution ?? "1080p";
    const preset = options.preset ?? "high";
    // An installed multi-kit configuration cannot match a single-kit calibration.
    const calibrationBuild = options.quantities?.ram > 1 && build.ram
        ? { ...build, ram: { ...build.ram, id: null } } : build;
    const games = analyzeGames(calibrationBuild, integratedGraphics, resolution, preset);
    const power = analyzePower(build, options.quantities);

    const result = {
        version: "analysis-v5",
        performance: analyzePerformance(build, integratedGraphics, options.compatibility, power),
        games: games.map((game) => ({
            ...game,
            bottleneck: analyzeBottleneck(game)
        })),
        power,
        balance: analyzeWorkloadBottleneck(calibrationBuild, integratedGraphics, resolution),
        applications: analyzeApplications(build, integratedGraphics)
    };

    return {
        ...result,
        pricing: analyzePricing(build, result, options.quantities)
    };
}
