import games from "./game-profiles.json" with { type: "json" };
import calibration from "./game-calibration.json" with { type: "json" };

import {
    isPositive,
    getEffectiveGPU
} from "./common.js";
import { benchmarkUnavailableMessage, resolveBenchmark } from "./ratings.js";
import { getGameReference } from "./game-references.js";

export const resolutions = [
    "1080p",
    "1440p",
    "2160p"
];

export const presets = [
    "low",
    "medium",
    "high",
    "ultra"
];

function requirementIssue(entry, build, gpu) {
    const ram = build.ram.specifications;
    if (isPositive(entry.minRamGB) && !(ram?.capacityGB >= entry.minRamGB)) {
        return `This reference requires at least ${entry.minRamGB} GB of system RAM.`;
    }

    if (gpu.category === "vgpu") {
        // Dedicated VRAM minima cannot be checked against installed system RAM.
        return entry.integratedGraphicsSupported === true
            ? null
            : "This reference does not cover integrated graphics.";
    }
    if (isPositive(entry.minVramGB) && !(gpu.specifications?.vramGB >= entry.minVramGB)) {
        return `This reference requires at least ${entry.minVramGB} GB of known dedicated VRAM.`;
    }
    return null;
}

function hasIndependentCeilings(entry) {
    return Boolean(entry.cpuEvidenceId && entry.gpuEvidenceId && entry.cpuEvidenceId !== entry.gpuEvidenceId
        && /^https:\/\//.test(entry.cpuEvidenceUrl ?? "") && /^https:\/\//.test(entry.gpuEvidenceUrl ?? ""));
}

function boundedRange(range, average, cap) {
    if (!range?.basis || !isPositive(range.min) || !isPositive(range.max)
        || range.min > average || range.max < average) return null;
    return {
        min: Math.round(Math.min(range.min, cap)),
        max: Math.round(Math.min(range.max, cap)),
        basis: range.basis
    };
}

function comparisonProtocol(entry) {
    return JSON.stringify([
        entry.gameVersion, entry.graphicsAPI, entry.testScene, entry.resolution, entry.preset,
        entry.rayTracing, entry.upscaling, entry.frameGeneration
    ]);
}

export function estimateFPS(
    build,
    integratedGraphics,
    gameId,
    resolution = "1080p",
    preset = "high",
    references = calibration
) {
    const gpu = getEffectiveGPU(build, integratedGraphics);

    const unavailable = (reason) => ({
        gameId,
        resolution,
        preset,
        fps: null,
        fpsRange: null,
        cpuLimit: null,
        gpuLimit: null,
        method: null,
        reason
    });

    if (!build.cpu || !gpu || !build.ram) {
        return unavailable(
            "Select a processor, graphics device and RAM."
        );
    }

    if (
        !resolutions.includes(resolution) ||
        !presets.includes(preset)
    ) {
        return unavailable("Unsupported graphics settings.");
    }

    const ramGB = build.ram.specifications?.capacityGB;
    const cpuBenchmark = resolveBenchmark(build.cpu, "gaming");
    const gpuBenchmark = resolveBenchmark(gpu, "gaming");
    const { benchmarkScore: cpuScore, benchmarkVersion: cpuVersion } = cpuBenchmark;
    const { benchmarkScore: gpuScore, benchmarkVersion: gpuVersion } = gpuBenchmark;

    const matching = references.filter((entry) =>
        entry.approved === true &&
        entry.gameId === gameId &&
        entry.resolution === resolution &&
        entry.preset === preset &&
        entry.rayTracing === false &&
        entry.upscaling === "off" &&
        entry.frameGeneration === false &&
        typeof entry.sourceUrl === "string" &&
        entry.sourceUrl.startsWith("https://") &&
        entry.gameVersion &&
        entry.graphicsAPI &&
        entry.testScene
    );

    const exactHardware = matching.filter((entry) =>
        entry.cpuId === build.cpu.id &&
        entry.gpuId === gpu.id &&
        entry.ramId === build.ram.id &&
        entry.gpuCategory === gpu.category
    );
    const exact = exactHardware.filter((entry) => !requirementIssue(entry, build, gpu));
    const measured = exact.find((entry) =>
        (!entry.kind || entry.kind === "measured-benchmark") && isPositive(entry.measuredFPS));
    const modelled = exact.find((entry) => entry.kind === "published-estimate" && isPositive(entry.estimatedFPS));
    const direct = measured ?? modelled;

    if (direct) {
        const average = measured ? measured.measuredFPS : modelled.estimatedFPS;
        const cap = isPositive(direct.fpsCap) ? direct.fpsCap : Infinity;
        return {
            gameId,
            resolution,
            preset,
            fps: Math.round(Math.min(average, cap)),
            fpsRange: boundedRange(direct.fpsRange, average, cap),
            cpuLimit: null,
            gpuLimit: null,
            fpsCap: Number.isFinite(cap) ? cap : null,
            method: measured ? "reference-measurement" : "published-estimate",
            sourceUrl: direct.sourceUrl,
            gameVersion: direct.gameVersion,
            comparisonProtocol: comparisonProtocol(direct),
            reason: null
        };
    }

    const blockedReason = exactHardware.length && !exact.length
        ? requirementIssue(exactHardware[0], build, gpu)
        : null;

    if (
        !cpuBenchmark.available ||
        !gpuBenchmark.available ||
        !cpuVersion ||
        !gpuVersion
    ) {
        return unavailable(
            blockedReason ?? benchmarkUnavailableMessage(cpuBenchmark.reason ?? gpuBenchmark.reason)
                ?? "Gaming benchmark data is unavailable."
        );
    }

    const reference = matching.find((entry) =>
        entry.kind === "validated-ceiling-model" &&
        hasIndependentCeilings(entry) &&
        entry.gpuCategory === gpu.category &&
        (gpu.category !== "vgpu" || (entry.cpuId === build.cpu.id && entry.gpuId === gpu.id)) &&
        !requirementIssue(entry, build, gpu) &&
        entry.cpuScoreVersion === cpuVersion &&
        entry.gpuScoreVersion === gpuVersion &&
        entry.ramId === build.ram.id &&
        isPositive(entry.minRamGB) &&
        isPositive(ramGB) &&
        ramGB >= entry.minRamGB &&
        isPositive(entry.referenceCpuScore) &&
        isPositive(entry.referenceGpuScore) &&
        isPositive(entry.cpuCeilingFPS) &&
        isPositive(entry.gpuCeilingFPS) &&
        isPositive(entry.cpuExponent) &&
        isPositive(entry.gpuExponent) &&
        isPositive(entry.minCpuScore) &&
        isPositive(entry.maxCpuScore) &&
        isPositive(entry.minGpuScore) &&
        isPositive(entry.maxGpuScore) &&
        cpuScore >= entry.minCpuScore &&
        cpuScore <= entry.maxCpuScore &&
        gpuScore >= entry.minGpuScore &&
        gpuScore <= entry.maxGpuScore
    );

    if (!reference) {
        return unavailable(
            blockedReason ?? "No validated calibration for this configuration."
        );
    }

    const cpuLimit = reference.cpuCeilingFPS * Math.pow(
        cpuScore / reference.referenceCpuScore,
        reference.cpuExponent
    );
    const gpuLimit = reference.gpuCeilingFPS * Math.pow(
        gpuScore / reference.referenceGpuScore,
        reference.gpuExponent
    );

    if (!isPositive(cpuLimit) || !isPositive(gpuLimit)) {
        return unavailable("Invalid calibration result.");
    }

    const average = Math.min(cpuLimit, gpuLimit);
    const cap = isPositive(reference.fpsCap) ? reference.fpsCap : Infinity;
    const error = reference.validationErrorFraction;
    const range = isPositive(error) && error < 1 && /^https:\/\//.test(reference.validationSourceUrl ?? "")
        ? { min: average * (1 - error), max: average * (1 + error), basis: "Held-out validation error" }
        : null;

    return {
        gameId,
        resolution,
        preset,
        fps: Math.round(Math.min(average, cap)),
        fpsRange: boundedRange(range, average, cap),
        cpuLimit,
        gpuLimit,
        fpsCap: reference.fpsCap ?? null,
        method: "calibrated-estimate",
        sourceUrl: reference.sourceUrl,
        gameVersion: reference.gameVersion,
        comparisonProtocol: comparisonProtocol(reference),
        reason: null
    };
}

export function analyzeGames(
    build,
    integratedGraphics,
    resolution,
    preset
) {
    return games.map((game) => ({
        ...game,
        ...estimateFPS(
            build,
            integratedGraphics,
            game.id,
            resolution,
            preset
        ),
        gpuReference: getGameReference(build, integratedGraphics, game.id, resolution, preset)
    }));
}
