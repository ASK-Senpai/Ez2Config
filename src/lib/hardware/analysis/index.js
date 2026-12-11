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
    const games = analyzeGames(build, integratedGraphics, resolution, preset);

    const result = {
        version: "analysis-v3",
        performance: analyzePerformance(build, integratedGraphics),
        games: games.map((game) => ({
            ...game,
            bottleneck: analyzeBottleneck(game)
        })),
        power: analyzePower(build),
        balance: analyzeWorkloadBottleneck(build, integratedGraphics, resolution),
        applications: analyzeApplications(build, integratedGraphics)
    };

    return {
        ...result,
        pricing: analyzePricing(build, result)
    };
}
