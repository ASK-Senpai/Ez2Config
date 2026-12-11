import dataset from "./game-reference-fps.json" with { type: "json" };
import { getEffectiveGPU } from "./common.js";

const gpuColumns = {
    "amd-radeon-780m-2900mhz": ["radeon_780m", "Radeon 780M", "Memory configuration unspecified"],
    "amd-rx-7600": ["rx_7600", "RX 7600"],
    "amd-rx-7800-xt": ["rx_7800_xt", "RX 7800 XT"],
    "nvidia-gtx-1650-4gb-gddr5": ["gtx_1650", "GTX 1650", "Memory variant unspecified"],
    "nvidia-gtx-1650-4gb-gddr6": ["gtx_1650", "GTX 1650", "Memory variant unspecified"],
    "nvidia-gtx-1660-super": ["gtx_1660_super", "GTX 1660 Super"],
    "nvidia-rtx-3060-8gb": ["rtx_3060", "RTX 3060", "Memory variant unspecified"],
    "nvidia-rtx-3060-12gb": ["rtx_3060", "RTX 3060", "Memory variant unspecified"],
    "nvidia-rtx-4060": ["rtx_4060", "RTX 4060"],
    "nvidia-rtx-4070-gddr6": ["rtx_4070", "RTX 4070", "Memory variant unspecified"],
    "nvidia-rtx-4070-gddr6x": ["rtx_4070", "RTX 4070", "Memory variant unspecified"],
    "nvidia-rtx-4090": ["rtx_4090", "RTX 4090"],
    "nvidia-rtx-5060": ["rtx_5060", "RTX 5060"],
    "nvidia-rtx-5070": ["rtx_5070", "RTX 5070"]
};

export function getGameReference(build, integratedGraphics, gameId, resolution, preset) {
    if (resolution !== dataset.resolution || preset !== dataset.preset) return null;
    const gpu = getEffectiveGPU(build, integratedGraphics);
    const column = gpu && gpuColumns[gpu.id];
    const game = dataset.games[gameId];
    if (!column || !game) return null;

    const [key, gpuName, limitation] = column;
    const fps = game.gpuFps[key];
    if (!Number.isFinite(fps) || fps <= 0) return null;

    return {
        fps, gpuName, limitation: limitation ?? null,
        method: dataset.method,
        sourceUrl: game.sourceUrl,
        minRamGB: game.minRamGB,
        minimumGraphics: game.minimumGraphics,
        reportedFpsCap: game.reportedFpsCap
    };
}
