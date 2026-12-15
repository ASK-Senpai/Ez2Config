import "server-only";

import { clamp, isPositive } from "@/lib/hardware/analysis/common";
import { buildHardwareAnalysisContext } from "./context/build-context";
import { validateContextRequest } from "./context/context-validation";
import { AiError } from "./errors";
import { getOrGenerateAiReport } from "./generation";

export const futureProofFeature = "future_proof_rating";
const version = "future-proof-v1";
const workloads = {
  gaming: { gamingWeight: 0.8, ramTarget: 32, storageTarget: 1000 },
  productivity: { gamingWeight: 0.2, ramTarget: 64, storageTarget: 2000 },
  balanced: { gamingWeight: 0.5, ramTarget: 32, storageTarget: 2000 },
};
const categories = [
  { id: "cpu", label: "CPU performance", weight: 20 },
  { id: "gpu", label: "Graphics performance", weight: 25 },
  { id: "platform", label: "Motherboard platform and upgradeability", weight: 20 },
  { id: "ram", label: "RAM capacity and upgradeability", weight: 10 },
  { id: "storage", label: "Storage", weight: 10 },
  { id: "psu", label: "Power supply and headroom", weight: 10 },
  { id: "technologies", label: "Hardware generation and technologies", weight: 5 },
];

function scale(value, target) {
  return Number.isFinite(value) ? clamp(value / target * 100, 0, 100) : null;
}

function weightedSignals(entries) {
  const known = entries.filter(([value]) => Number.isFinite(value));
  const evidence = known.reduce((total, [, weight]) => total + weight, 0);
  const score = evidence ? known.reduce((total, [value, weight]) => total + value * weight, 0) / evidence : null;
  return { score, evidence };
}

function performance(component, { gamingWeight }) {
  const benchmarks = component?.benchmarks;
  const relative = (metric) => Number.isFinite(benchmarks?.[metric]?.relativePercent)
    ? clamp(benchmarks[metric].relativePercent, 0, 100) : null;
  return weightedSignals([[relative("gaming"), gamingWeight], [relative("productivity"), 1 - gamingWeight]]);
}

function remaining(total, used) {
  return Number.isFinite(total) && Number.isFinite(used) ? Math.max(0, total - used) : null;
}

function recent(component, year) {
  return Number.isInteger(component?.launchYear) && component.launchYear <= year
    ? clamp(100 - (year - component.launchYear) * 10, 0, 100) : null;
}

export function calculateFutureProofRating(hardware, { preferences, validation, analysis, year }) {
  const { cpu, gpu, motherboard, ram, storage } = hardware.components;
  const graphics = gpu ?? hardware.components.vgpu;
  const board = motherboard?.specifications;
  const power = analysis.power;
  const profile = workloads[preferences.workload];
  const ramCeiling = [board?.maxMemoryGB, cpu?.specifications?.maxMemoryGB];
  const ramHeadroom = ramCeiling.every(isPositive) ? remaining(Math.min(...ramCeiling), ram?.totalCapacityGB) : null;
  const freeSlots = remaining(board?.memorySlots, ram?.totalModules);
  const drive = storage?.specifications;
  const driveInterface = drive?.interface?.toLowerCase() ?? "";
  const driveType = drive?.storageType?.toLowerCase() ?? "";
  const driveTechnology = driveInterface.includes("nvme") ? 100
    : driveType.includes("ssd") ? 70 : driveType.includes("hdd") ? 30 : null;
  const powerRatio = isPositive(power.selectedPSU) && isPositive(power.estimatedWatts)
    ? power.selectedPSU / power.estimatedWatts : null;
  const headroom = powerRatio === null ? null
    : Math.min(scale(powerRatio - 1, 0.5), power.status === "below-recommendation" ? 55 : 100);
  const graphicsSpecs = graphics?.specifications;
  const modernGraphics = graphicsSpecs?.upscalingTechnologies?.length || graphicsSpecs?.rayTracingSupport === true
    ? 100 : graphicsSpecs?.rayTracingSupport === false ? 0 : null;
  const generation = weightedSignals([
    [recent(cpu, year), 0.35],
    [recent(graphics, year), 0.25],
    [scale(board?.pcieX16Generation, 5), 0.2],
    [scale(graphicsSpecs?.pcieGeneration, 5), 0.1],
    [modernGraphics, 0.1],
  ]);
  const signals = [
    performance(cpu, profile),
    performance(graphics, profile),
    weightedSignals([
      [scale(motherboard?.documentedCpuCount, 12), 0.3],
      [scale(board?.maxMemoryGB, 128), 0.25],
      [scale(board?.pcieX16Generation, 5), 0.25],
      [scale(board?.m2Slots?.length, 3), 0.2],
    ]),
    weightedSignals([
      [scale(ram?.totalCapacityGB, profile.ramTarget), 0.6],
      [scale(ramHeadroom, profile.ramTarget), 0.25],
      [scale(freeSlots, 2), 0.15],
    ]),
    weightedSignals([[scale(storage?.totalCapacityGB, profile.storageTarget), 0.65], [driveTechnology, 0.35]]),
    weightedSignals([
      [headroom, 0.7],
      [isPositive(power.selectedPSU) && isPositive(power.recommendedPSU)
        ? scale(power.selectedPSU, power.recommendedPSU) : null, 0.3],
    ]),
    generation,
  ];

  const unsafe = validation.compatibility === "incompatible" || power.status === "insufficient";
  const coverage = Math.round(signals.reduce((total, signal, index) => total + signal.evidence * categories[index].weight, 0));
  const combined = weightedSignals(signals.map((signal, index) => [signal.score, categories[index].weight]));
  const overall = unsafe || coverage < 60 ? null : Math.round(combined.score);
  const lowConfidence = !validation.complete || validation.compatibility === "unverified" || coverage < 85
    || [cpu, graphics].some((item) => Object.values(item?.benchmarks ?? {})
      .some((benchmark) => benchmark.quality === "provisional" || benchmark.confidence === "Low"));
  const rows = categories.map((category, index) => ({
    ...category,
    score: signals[index].score === null ? null : Math.round(signals[index].score),
    evidence: Math.round(signals[index].evidence * 100),
  }));
  const strengths = rows.filter(({ score, evidence }) => score >= 75 && evidence >= 70)
    .sort((a, b) => b.score - a.score).slice(0, 3).map(({ label }) => label);
  const limitations = [];
  if (unsafe) limitations.push("Resolve build compatibility or power issues before planning upgrades.");
  if (power.status === "below-recommendation") limitations.push("The selected PSU is below the recommended target.");
  if (graphics?.specifications?.sharedMemory === true) limitations.push("Integrated graphics shares system memory.");
  if (freeSlots === 0) limitations.push("A RAM upgrade requires replacing installed modules.");
  const weak = rows.filter(({ score }) => score !== null && score < 55).sort((a, b) => a.score - b.score)[0];
  if (weak) limitations.push(`${weak.label} is the lowest rated area for this workload.`);
  if (coverage < 100) limitations.push("Some benchmark or specification data is unavailable.");
  const verdict = unsafe ? "Resolve the build issues before evaluating upgrade potential."
    : overall === null ? "More hardware evidence is needed for an overall rating."
      : overall >= 75 ? "Good potential for the selected workload. Verify specific upgrades before buying."
        : "Prioritize the lowest-scoring areas for the selected workload.";
  return { version, overall, categories: rows, coverage, confidence: overall === null ? "Insufficient"
    : lowConfidence ? "Low" : "Moderate", strengths, limitations, verdict };
}

function validScore(value) {
  return value === null || (Number.isInteger(value) && value >= 0 && value <= 100);
}

function validateRating(result) {
  return result.version === version && validScore(result.overall) && Number.isInteger(result.coverage)
    && Array.isArray(result.categories) && result.categories.length === categories.length
    && result.categories.every((row, index) => row.id === categories[index].id
      && row.weight === categories[index].weight && validScore(row.score) && Number.isInteger(row.evidence))
    && ["Insufficient", "Low", "Moderate"].includes(result.confidence)
    && Array.isArray(result.strengths) && result.strengths.every((item) => typeof item === "string")
    && Array.isArray(result.limitations) && result.limitations.every((item) => typeof item === "string")
    && typeof result.verdict === "string";
}

export async function getFutureProofRating(request) {
  if (Object.hasOwn(request, "projection")) throw new AiError("invalid_analysis_input");
  validateContextRequest(request);
  return getOrGenerateAiReport({
    featureId: futureProofFeature,
    reportType: "future_proof_rating",
    versions: { prompt: "deterministic", schema: "1", methodology: version },
    buildIds: request.savedBuildId ? [request.savedBuildId] : [],
    async loadContext({ builds }) {
      const { generationInputs } = await buildHardwareAnalysisContext({ ...request, projection: "detailed" },
        { ownedBuild: builds[0] });
      if (!Object.keys(generationInputs.hardwareContext.components).length) {
        throw new AiError("invalid_analysis_input");
      }
      return { ...generationInputs,
        analysisInputs: { ...generationInputs.analysisInputs, year: new Date().getUTCFullYear() } };
    },
    calculate: ({ hardwareContext, analysisInputs }) => calculateFutureProofRating(hardwareContext, analysisInputs),
    validate: validateRating,
  });
}
