import { clamp, getEffectiveGPU, isPositive } from "./common.js";
import { benchmarkUnavailableMessage, resolveBenchmark } from "./ratings.js";
import references from "./workload-calibration.json" with { type: "json" };
import balanceModel from "./bottleneck-model.json" with { type: "json" };

export const bottleneckWorkload = balanceModel.workload;
export const bottleneckResolutions = Object.keys(balanceModel.resolutions);
const confidenceLevels = ["Low", "Medium", "High"];

function severity(score) {
    if (score <= 10) return "Balanced";
    if (score <= 20) return "Minor";
    if (score <= 35) return "Moderate";
    if (score <= 50) return "High";
    return "Severe";
}

export function compareCapacities(cpu, gpu, provisional = false) {
    if (!isPositive(cpu) || !isPositive(gpu)) return null;

    const estimatedSystemCapacity = Math.min(cpu, gpu);
    const rawScore = 100 * (1 - estimatedSystemCapacity / Math.max(cpu, gpu));
    const stableScore = clamp(Number(rawScore.toFixed(9)), 0, 100);
    const rounded = Math.round(rawScore);
    const band = severity(stableScore);
    const nearestFive = Math.round(rawScore / 5) * 5;
    const score = provisional && severity(nearestFive) === band
        ? nearestFive
        : severity(rounded) === band ? rounded : Math.ceil(stableScore);

    return {
        score,
        severity: band,
        limitingComponent: band === "Balanced" ? "Balanced" : cpu < gpu ? "CPU" : "GPU",
        estimatedSystemCapacity
    };
}

function resolveCapacity(profile, component) {
    const benchmark = resolveBenchmark(component, "gaming");
    const version = benchmark.benchmarkVersion;
    if (profile.gamingScoreVersion && profile.gamingScoreVersion !== version) return null;
    if (profile.id === component.id) return profile.capacity;

    const score = benchmark.available ? benchmark.benchmarkScore : null;
    if (!profile.gamingScoreVersion || !isPositive(profile.referenceScore)
        || !isPositive(profile.minGamingScore) || !isPositive(profile.maxGamingScore)
        || !isPositive(score) || score < profile.minGamingScore || score > profile.maxGamingScore
        || (component.category === "vgpu" && profile.id !== component.id)) return null;

    return profile.capacity * (score / profile.referenceScore);
}

function findCalibratedPair(cpu, gpu, resolution, { calibrations, workload, ramId }) {
    const profilesFor = (kind, component) => (calibrations[kind] ?? [])
        .filter((profile) =>
            profile.approved === true && profile.workload === workload
            && profile.resolution === resolution && profile.protocol && profile.workloadVersion
            && profile.unit === "fps" && isPositive(profile.capacity) && profile.id
            && /^https:\/\//.test(profile.sourceUrl ?? "") && profile.evidenceId
            && (!profile.category || profile.category === component.category)
            && confidenceLevels.includes(profile.confidence)
            && (!profile.ramId || profile.ramId === ramId)
            && (gpu.category !== "vgpu" || (ramId && profile.ramId === ramId
                && (kind === "cpu" ? profile.id === cpu.id : profile.hostCpuId === cpu.id))))
        .map((profile) => {
            const capacity = resolveCapacity(profile, component);
            const scaled = profile.id !== component.id;
            return { ...profile, capacity, scaled, confidence: scaled && profile.confidence === "High" ? "Medium" : profile.confidence };
        })
        .filter(({ capacity }) => isPositive(capacity));

    const cpus = profilesFor("cpu", cpu);
    const gpus = profilesFor("gpu", gpu);
    let best = null;

    for (const cpuProfile of cpus) {
        for (const gpuProfile of gpus) {
            if (cpuProfile.protocol !== gpuProfile.protocol
                || cpuProfile.workloadVersion !== gpuProfile.workloadVersion
                || cpuProfile.evidenceId === gpuProfile.evidenceId) continue;

            const strength = Math.min(confidenceLevels.indexOf(cpuProfile.confidence),
                confidenceLevels.indexOf(gpuProfile.confidence));
            const scaledCount = Number(cpuProfile.scaled) + Number(gpuProfile.scaled);
            if (!best || strength > best.strength || (strength === best.strength && scaledCount < best.scaledCount)) {
                best = { cpu: cpuProfile, gpu: gpuProfile, strength, scaledCount };
            }
        }
    }
    return best;
}

function getModeledCapacities(scores, resolution, model) {
    const missing = [];
    const cpuReference = model.cpuReference;
    const gpuReference = model.gpuReference;
    const graphicsSuite = Object.values(model.graphicsSuites)
        .find((suite) => suite.methods.includes(scores.gpu.method));
    const baselineSuite = model.graphicsSuites[gpuReference.suite];

    if (scores.cpu.method !== cpuReference.method) {
        missing.push(`CPU reference relationship for ${scores.cpu.name} (${scores.cpu.method ?? "unknown method"}).`);
    }
    if (!graphicsSuite) {
        missing.push(`GPU reference relationship for ${scores.gpu.name} (${scores.gpu.method ?? "unknown method"}).`);
    }
    if (missing.length) return { missing };

    const [width, height] = model.resolutions[resolution] ?? [];
    const [baseWidth, baseHeight] = model.resolutions[model.referenceResolution] ?? [];
    const { fixedFraction, pixelFraction } = model.renderingCost;
    if (![width, height, baseWidth, baseHeight, cpuReference.gamingScore, gpuReference.gamingScore,
        graphicsSuite.anchorScore, baselineSuite?.anchorScore].every(isPositive)
        || !Number.isFinite(fixedFraction) || !Number.isFinite(pixelFraction)
        || fixedFraction < 0 || pixelFraction < 0
        || Math.abs(fixedFraction + pixelFraction - 1) > 1e-9) {
        return { missing: ["Valid reference scores and resolution scaling configuration."] };
    }

    const pixelRatio = width * height / (baseWidth * baseHeight);
    const gpuCost = fixedFraction + pixelFraction * pixelRatio;
    return {
        cpuCapacity: scores.cpu.value / cpuReference.gamingScore,
        // Compare each graphics score to its own suite's RTX 4090 anchor before
        // expressing it relative to the baseline GPU.
        gpuCapacity: (scores.gpu.value / graphicsSuite.anchorScore)
            / (gpuReference.gamingScore / baselineSuite.anchorScore) / gpuCost,
        gpuCost,
        crossSuite: graphicsSuite !== baselineSuite,
        anchorEvidence: graphicsSuite.anchorEvidence,
        baselineAnchorEvidence: baselineSuite.anchorEvidence,
        missing
    };
}

function unavailable(missing, scores = null) {
    return {
        available: false, score: null, limitingComponent: null, severity: null, confidence: "Unavailable",
        cpuRelativeCapacity: null, gpuRelativeCapacity: null, estimatedSystemCapacity: null,
        explanation: missing[0], recommendation: null, methodology: null, scores, missing
    };
}

function describe(limitingComponent, severityBand, integrated) {
    const significant = ["Moderate", "High", "Severe"].includes(severityBand);
    const graphics = integrated ? "integrated graphics" : "graphics card";
    if (limitingComponent === "CPU") {
        return {
            explanation: "The selected processor may limit gaming performance at this resolution.",
            recommendation: significant ? "Consider a stronger gaming processor for this workload." : null
        };
    }
    if (limitingComponent === "GPU") {
        return {
            explanation: `The selected ${graphics} may be the main gaming limitation at this resolution.`,
            recommendation: significant ? "Consider faster graphics or lower graphics settings." : null
        };
    }
    return {
        explanation: "The processor and graphics have similar estimated gaming capacities for this workload.",
        recommendation: null
    };
}

export function estimateGamingBalance(cpu, gpu, resolution, {
    ramId, workload = bottleneckWorkload, calibrations = references, model = balanceModel
} = {}) {
    if (!cpu || !gpu) {
        if (cpu?.specifications?.hasIntegratedGraphics === false) {
            return unavailable(["This processor has no integrated graphics. Select a dedicated graphics card."]);
        }
        return unavailable(["Select a processor and graphics solution to estimate gaming balance."]);
    }
    if (!bottleneckResolutions.includes(resolution)) return unavailable(["Select a supported resolution."]);

    const benchmark = (component) => {
        const rating = resolveBenchmark(component, "gaming");
        return {
            name: component.name ?? component.id,
            value: rating.benchmarkScore,
            rating: rating.score,
            method: rating.benchmarkVersion,
            reason: rating.reason
        };
    };
    const scores = { cpu: benchmark(cpu), gpu: benchmark(gpu) };
    const measured = findCalibratedPair(cpu, gpu, resolution, { calibrations, workload, ramId });
    const integrated = gpu.category === "vgpu";

    if (measured) {
        const cpuCapacity = measured.cpu.capacity;
        const gpuCapacity = measured.gpu.capacity;
        const result = compareCapacities(cpuCapacity, gpuCapacity);
        const larger = Math.max(cpuCapacity, gpuCapacity);
        return {
            ...result, available: true, confidence: confidenceLevels[measured.strength],
            cpuCapacity, gpuCapacity, capacityUnit: "FPS ceiling",
            cpuRelativeCapacity: cpuCapacity / larger, gpuRelativeCapacity: gpuCapacity / larger,
            ...describe(result.limitingComponent, result.severity, integrated),
            methodology: {
                mode: "Calibrated workload", version: measured.cpu.workloadVersion,
                workload, protocol: measured.cpu.protocol, resolution,
                cpuReference: { id: measured.cpu.id, gamingScore: measured.cpu.referenceScore, sourceUrl: measured.cpu.sourceUrl },
                gpuReference: { id: measured.gpu.id, gamingScore: measured.gpu.referenceScore, sourceUrl: measured.gpu.sourceUrl },
                assumptions: measured.scaledCount
                    ? ["Capacity scales linearly with the matching gaming index within the calibrated score bounds."]
                    : ["Separate CPU and GPU ceiling measurements use the same workload protocol."]
            },
            scores, missing: []
        };
    }

    if (workload !== model.workload) return unavailable([`No paired capacity references for ${workload}.`], scores);
    const missingScores = Object.values(scores).filter(({ reason }) => reason)
        .map(({ name, reason }) => `${name}: ${benchmarkUnavailableMessage(reason)}`);
    if (missingScores.length) return unavailable(missingScores, scores);

    const modeled = getModeledCapacities(scores, resolution, model);
    if (modeled.missing.length) return unavailable(modeled.missing, scores);

    const result = compareCapacities(modeled.cpuCapacity, modeled.gpuCapacity, true);
    if (!result) return unavailable(["One or both modeled capacities are invalid."], scores);

    const { assumptions, cpuReference, gpuReference, graphicsAnchor } = model;
    const assumedReferenceBalance = cpu.id === cpuReference.id && gpu.id === gpuReference.id
        && resolution === model.referenceResolution;
    const description = describe(result.limitingComponent, result.severity, integrated);
    if (assumedReferenceBalance) {
        description.explanation = "The model assumes equal gaming capacities for this reference pair at 1080p.";
    }
    return {
        ...result, available: true, confidence: "Low",
        cpuRelativeCapacity: modeled.cpuCapacity, gpuRelativeCapacity: modeled.gpuCapacity,
        ...description,
        methodology: {
            mode: "Provisional hardware balance", version: model.version, workload, resolution,
            assumedReferenceBalance,
            cpuReference, gpuReference, graphicsAnchor: modeled.crossSuite ? graphicsAnchor : null,
            anchorEvidence: modeled.anchorEvidence, baselineAnchorEvidence: modeled.baselineAnchorEvidence,
            gpuCost: modeled.gpuCost,
            assumptions: [
                assumptions.baseline, assumptions.resolution,
                ...(modeled.crossSuite ? [assumptions.suiteBridge] : []),
                ...(integrated ? [assumptions.integratedGraphics] : [])
            ]
        },
        scores, missing: []
    };
}

export function analyzeWorkloadBottleneck(build, integratedGraphics, resolution, calibrations = references) {
    return estimateGamingBalance(build.cpu, getEffectiveGPU(build, integratedGraphics), resolution, {
        calibrations, ramId: build.ram?.id
    });
}
