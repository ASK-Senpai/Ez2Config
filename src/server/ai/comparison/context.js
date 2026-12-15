import "server-only";

import { calculateFutureProofRating } from "../future-proof-rating";

const specificationFields = {
  cpu: ["architecture", "generation", "cores", "threads", "baseClockGHz", "boostClockGHz", "socket", "tdpWatts", "hasIntegratedGraphics"],
  gpu: ["architecture", "vramGB", "memoryType", "memoryBandwidthGBps", "boardPowerWatts", "rayTracingSupport", "upscalingTechnologies"],
  vgpu: ["architecture", "computeUnits", "executionUnits", "sharedMemory"],
  motherboard: ["socket", "chipset", "memoryType", "memorySlots", "maxMemoryGB", "formFactor"],
  ram: ["capacityGB", "moduleCount", "memoryType", "speedMTs"],
  storage: ["capacityGB", "storageType", "interface", "formFactor"],
  psu: ["wattage", "efficiencyRating", "formFactor"],
};

function plainComponent(item, category) {
  if (!item) return null;
  const specifications = Object.fromEntries((specificationFields[category] ?? [])
    .filter((key) => item.specifications?.[key] !== undefined)
    .map((key) => [key, item.specifications[key]]));
  const benchmarks = item.benchmarks ? Object.fromEntries(["gaming", "productivity"].map((metric) => {
    const benchmark = item.benchmarks[metric];
    return [metric, benchmark ? {
      rating: benchmark.rating ?? null,
      methodology: benchmark.method ?? null,
      confidence: benchmark.confidence ?? null,
      quality: benchmark.quality ?? null,
      ...(benchmark.variantSpecific === false ? { variantSpecific: false } : {}),
    } : null];
  })) : undefined;
  return { model: item.model ?? null, specifications, ...(benchmarks ? { benchmarks } : {}) };
}

function metric(analysis, name) {
  const value = analysis.performance?.[name];
  return {
    score: Number.isFinite(value?.score) ? value.score : null,
    comparisonKey: value?.comparisonKey ?? null,
    confidence: value?.confidence ?? "Unavailable",
  };
}

export function metricWinner(entries, key, direction = "higher", tolerance = 0, comparisonKey = null) {
  const valid = entries.filter((entry) => Number.isFinite(entry.metrics[key]));
  if (valid.length !== entries.length || !valid.length) return { status: "insufficient_evidence", winners: [], value: null };
  if (comparisonKey && (valid.some((entry) => !entry.methodology[comparisonKey])
      || new Set(valid.map((entry) => entry.methodology[comparisonKey])).size !== 1)) {
    return { status: "incomparable_methods", winners: [], value: null };
  }
  const values = valid.map((entry) => entry.metrics[key]);
  const best = direction === "lower" ? Math.min(...values) : Math.max(...values);
  const winners = valid.filter((entry) => Math.abs(entry.metrics[key] - best) <= tolerance).map((entry) => entry.buildKey);
  return { status: winners.length > 1 ? "tie" : "winner", winners, value: best };
}

function difference(current, reference, key = null) {
  if (!Number.isFinite(current.value) || !Number.isFinite(reference.value)
      || (key && (!current[key] || current[key] !== reference[key]))) return { absolute: null, relativePercent: null };
  const absolute = current.value - reference.value;
  return { absolute, relativePercent: reference.value > 0 ? absolute / reference.value * 100 : null };
}

export function createComparisonContext(resolvedBuilds, { priority, resolution, labels, year }) {
  const entries = resolvedBuilds.map(({ build, resolved }, index) => {
    const { hardware, analysis: source } = resolved.context;
    const analysis = source.analysis;
    const future = calculateFutureProofRating(hardware, { ...source, year });
    const gaming = metric(analysis, "gaming");
    const productivity = metric(analysis, "productivity");
    const value = hardware.pricing.scorePerThousand ?? {};
    const components = Object.fromEntries(Object.entries(hardware.components).map(([category, item]) => [category, plainComponent(item, category)]));
    const warnings = source.validation.issues.map(({ severity, code, message }) => message ?? `${severity}: ${code.toLowerCase().replaceAll("_", " ")}`).slice(0, 8);
    const seriousCompatibility = source.validation.compatibility === "incompatible"
      || source.validation.issues.some(({ severity }) => severity === "error" || severity === "unverified");
    const powerFailure = ["insufficient", "below-recommendation", "unverified"].includes(analysis.power.status);
    const facts = {
      buildKey: labels[index],
      metrics: {
        totalPrice: hardware.pricing.complete ? hardware.pricing.total : null,
        gamingRating: gaming.score,
        productivityRating: productivity.score,
        futureProofRating: future.overall,
        valueScore: null,
        estimatedPowerWatts: Number.isFinite(analysis.power.estimatedWatts) ? analysis.power.estimatedWatts : null,
        valueByWorkload: {
          gaming: Number.isFinite(value.gaming) ? value.gaming : null,
          productivity: Number.isFinite(value.productivity) ? value.productivity : null,
        },
      },
      compatibility: { status: source.validation.compatibility, complete: source.validation.complete, warnings },
      power: { status: analysis.power.status, estimatedWatts: analysis.power.estimatedWatts ?? null,
        recommendedPSU: analysis.power.recommendedPSU ?? null, selectedPSU: analysis.power.selectedPSU ?? null },
      bottleneck: analysis.bottleneck ? {
        limitingComponent: analysis.bottleneck.limitingComponent,
        severity: analysis.bottleneck.severity, confidence: analysis.bottleneck.confidence,
        method: analysis.bottleneck.method, resolution: analysis.bottleneck.resolution,
      } : null,
      confidence: { gaming: gaming.confidence, productivity: productivity.confidence,
        futureProof: future.confidence, futureProofCoverage: future.coverage, performance: analysis.performance.status },
      componentHighlights: components,
      eligibleForRecommendation: source.validation.complete && !seriousCompatibility && !powerFailure,
      evidenceLimitations: [
        ...(gaming.score === null ? ["Gaming evidence unavailable or incomparable."] : []),
        ...(productivity.score === null ? ["Productivity evidence unavailable or incomparable."] : []),
        ...(future.overall === null ? ["Future-Proof Rating evidence is incomplete."] : []),
        ...warnings,
      ].slice(0, 8),
    };
    return {
      build, resolved, facts,
      methodology: {
        gaming: gaming.comparisonKey, productivity: productivity.comparisonKey,
        futureProof: `${future.version}:${future.coverage}`,
        valueGaming: analysis.versions?.ratings && gaming.comparisonKey ? `${analysis.versions.ratings}:${gaming.comparisonKey}:price` : null,
        valueProductivity: analysis.versions?.ratings && productivity.comparisonKey ? `${analysis.versions.ratings}:${productivity.comparisonKey}:price` : null,
        analysis: analysis.versions?.analysis ?? null,
      },
    };
  });

  const ratingTolerance = (key) => entries.some((entry) => entry.facts.confidence[key] === "Low") ? 5 : 2;
  const winnerEntries = entries.map(({ facts, methodology }) => ({ ...facts, methodology }));
  const winners = {
    gaming: metricWinner(winnerEntries, "gamingRating", "higher", ratingTolerance("gaming"), "gaming"),
    productivity: metricWinner(winnerEntries, "productivityRating", "higher", ratingTolerance("productivity"), "productivity"),
    futureProof: metricWinner(winnerEntries, "futureProofRating", "higher", ratingTolerance("futureProof"), "futureProof"),
    lowestPrice: metricWinner(winnerEntries, "totalPrice", "lower"),
    valueByWorkload: {
      gaming: metricWinner(winnerEntries.map((entry) => ({ ...entry, metrics: { ...entry.metrics, valueScore: entry.metrics.valueByWorkload.gaming } })), "valueScore", "higher", 0, "valueGaming"),
      productivity: metricWinner(winnerEntries.map((entry) => ({ ...entry, metrics: { ...entry.metrics, valueScore: entry.metrics.valueByWorkload.productivity } })), "valueScore", "higher", 0, "valueProductivity"),
    },
  };
  const pairwiseDifferences = [];
  for (let left = 0; left < entries.length; left++) for (let right = left + 1; right < entries.length; right++) {
    const a = entries[left]; const b = entries[right];
    const pair = {};
    for (const [key, methodology] of [["gamingRating", "gaming"], ["productivityRating", "productivity"], ["futureProofRating", "futureProof"], ["totalPrice", null], ["estimatedPowerWatts", "analysis"]]) {
      const method = methodology ? b.methodology[methodology] : "INR";
      const referenceMethod = methodology ? a.methodology[methodology] : "INR";
      pair[key] = difference({ value: b.facts.metrics[key], method },
        { value: a.facts.metrics[key], method: referenceMethod }, "method");
    }
    pairwiseDifferences.push({ from: a.facts.buildKey, to: b.facts.buildKey, ...pair });
    pairwiseDifferences.at(-1).valueGaming = difference(
      { value: b.facts.metrics.valueByWorkload.gaming, method: b.methodology.valueGaming },
      { value: a.facts.metrics.valueByWorkload.gaming, method: a.methodology.valueGaming }, "method");
    pairwiseDifferences.at(-1).valueProductivity = difference(
      { value: b.facts.metrics.valueByWorkload.productivity, method: b.methodology.valueProductivity },
      { value: a.facts.metrics.valueByWorkload.productivity, method: a.methodology.valueProductivity }, "method");
  }

  return {
    entries,
    facts: {
      priority, resolution,
      builds: entries.map(({ facts }) => facts),
      winners,
      pairwiseDifferences,
      recommendationEligibleBuilds: entries.filter(({ facts }) => facts.eligibleForRecommendation).map(({ facts }) => facts.buildKey),
      policy: "No overall winner is declared by the deterministic metrics. Ineligible builds must not be recommended as ready to use.",
    },
    fingerprintInputs: entries.map(({ facts, resolved }) => ({ key: facts.buildKey, contextFingerprint: resolved.fingerprint })),
  };
}
