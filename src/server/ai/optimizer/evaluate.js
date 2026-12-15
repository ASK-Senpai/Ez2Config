import "server-only";

import { analyzeResolvedHardware } from "../context/build-context";
import { calculateFutureProofRating } from "../future-proof-rating";
import { fingerprint } from "../fingerprint";
import { AiError } from "../errors";
import { limits, optimizerVersion, weights } from "./config";
import { materialize, startSearch } from "./search";

const performanceKeys = ["gaming", "productivity"];
const round = (value) => Math.round(value * 100) / 100;

function summarize(hardware, inputs, freshness, selections, year) {
  const { analysis, validation } = inputs;
  const { pricing, components } = hardware;
  const future = calculateFutureProofRating(hardware, { ...inputs, year });
  const partList = Object.entries(selections).map(([category, { id, quantity }]) => ({
    category, id, quantity, name: components[category]?.model ?? id,
    unitPrice: pricing.components[category]?.unitPrice ?? null,
    availability: pricing.components[category]?.availability ?? "unknown",
    observation: freshness.prices[category]?.status ?? "unknown",
    observedAt: freshness.prices[category]?.observedAt ?? null,
  }));
  return {
    components: partList,
    graphics: hardware.graphics,
    integratedGraphicsId: components.vgpu?.id ?? null,
    totalPrice: pricing.total,
    gamingRating: analysis.performance.gaming?.score ?? null,
    productivityRating: analysis.performance.productivity?.score ?? null,
    futureProofRating: future.overall,
    efficiency: pricing.scorePerThousand,
    bottleneck: analysis.bottleneck,
    compatibility: {
      status: validation.compatibility,
      requiresVerification: validation.issues.some(({ severity }) => severity === "unverified"),
      issues: validation.issues,
    },
    power: analysis.power,
    ramCapacityGB: components.ram?.totalCapacityGB ?? null,
    storageCapacityGB: components.storage?.totalCapacityGB ?? null,
    graphicsMemoryGB: components.gpu?.specifications.vramGB ?? null,
    supportedGames: analysis.games.filter(({ fps }) => fps !== null)
      .map(({ id, fps, fpsRange, method }) => ({ id, fps, fpsRange, method })),
    methodology: {
      ...analysis.versions,
      gaming: analysis.performance.gaming?.comparisonKey ?? null,
      productivity: analysis.performance.productivity?.comparisonKey ?? null,
      futureProof: future.version,
    },
    confidence: {
      gaming: analysis.performance.gaming?.confidence ?? "Unavailable",
      productivity: analysis.performance.productivity?.confidence ?? "Unavailable",
      futureProof: future.confidence, futureProofCoverage: future.coverage,
    },
    futureEvidence: future.categories.map(({ evidence }) => evidence),
  };
}

function comparablePerformance(left, right, metric) {
  return Boolean(left.methodology[metric] && left.methodology[metric] === right.methodology[metric]);
}

function comparableFuture(left, right) {
  return left.futureProofRating !== null && right.futureProofRating !== null
    && left.methodology.futureProof === right.methodology.futureProof
    && performanceKeys.every((metric) => left.methodology[metric] === right.methodology[metric])
    && left.futureEvidence.every((evidence, index) => evidence >= right.futureEvidence[index]);
}

function metricsFor(build, anchor, priority, workload) {
  const gamingWeight = workload === "gaming" ? 0.8 : workload === "productivity" ? 0.2 : 0.5;
  const comparable = Object.fromEntries(performanceKeys.map((metric) => [metric, comparablePerformance(build, anchor, metric)]));
  const gaming = comparable.gaming ? build.gamingRating : null;
  const productivity = comparable.productivity ? build.productivityRating : null;
  const futureProof = comparableFuture(build, anchor) ? build.futureProofRating : null;
  const efficiency = comparable.gaming && comparable.productivity
    && Number.isFinite(build.efficiency.gaming) && Number.isFinite(build.efficiency.productivity)
    ? build.efficiency.gaming * gamingWeight + build.efficiency.productivity * (1 - gamingWeight) : null;
  // A fixed reference of one suitability point per ₹1,000 maps to 50.
  const value = efficiency === null ? null : 100 * efficiency / (1 + efficiency);
  const values = { gaming, productivity, futureProof, value };
  const available = Object.entries(weights[priority]).filter(([key]) => Number.isFinite(values[key]));
  const coverage = available.reduce((sum, [, weight]) => sum + weight, 0);
  const main = priority === "future_proof" ? "futureProof" : priority;
  const primaryAvailable = priority === "balanced"
    ? gaming !== null && productivity !== null : values[main] !== null;
  const objective = primaryAvailable && coverage >= 0.65
    ? available.reduce((sum, [key, weight]) => sum + values[key] * weight, 0) : null;
  return { values, efficiency, coverage: round(coverage), objective };
}

function differences(from, to, baselineScore, score) {
  const delta = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? round(b - a) : null;
  const ratingDelta = (key) => {
    const a = from[`${key}Rating`];
    const b = to[`${key}Rating`];
    return comparablePerformance(to, from, key) && a !== null && b !== null
      ? { points: delta(a, b), relativePercent: a > 0 ? round((b - a) / a * 100) : null }
      : { points: null, relativePercent: null };
  };
  return {
    priceInr: delta(from.totalPrice, to.totalPrice),
    pricePercent: from.totalPrice > 0 ? round((to.totalPrice - from.totalPrice) / from.totalPrice * 100) : null,
    gaming: ratingDelta("gaming"), productivity: ratingDelta("productivity"),
    futureProofPoints: comparableFuture(to, from) ? delta(from.futureProofRating, to.futureProofRating) : null,
    efficiencyPerThousand: delta(baselineScore.efficiency, score.efficiency),
    powerWatts: delta(from.power.estimatedWatts, to.power.estimatedWatts),
    ramCapacityGB: delta(from.ramCapacityGB, to.ramCapacityGB),
    graphicsMemoryGB: delta(from.graphicsMemoryGB, to.graphicsMemoryGB),
  };
}

function changedParts(baseline, candidate) {
  const before = new Map(baseline.components.map((part) => [part.category, part]));
  const changes = [];
  const retained = [];
  for (const after of candidate.components) {
    const previous = before.get(after.category);
    if (previous?.id === after.id && previous.quantity === after.quantity) retained.push(after.category);
    else changes.push({ category: after.category, before: previous ?? null, after });
  }
  return { changes, retained };
}

function evaluate(row, baseline, year, now) {
  const { records, selections } = materialize(row.parts);
  if (!baseline.locked.every((category) =>
    selections[category]?.id === baseline.selections[category]?.id
    && selections[category]?.quantity === baseline.selections[category]?.quantity)) return null;
  const result = analyzeResolvedHardware({
    selections, preferences: baseline.preferences, now,
    hardware: {
      resolved: Object.entries(records), records, integratedGraphics: row.graphics,
      // The catalogue's supportedCpuIds are verified support links checked by the importer.
      cpuSupport: { status: "verified" },
    },
  });
  const { analysisInputs, hardwareContext, freshness } = result;
  if (!analysisInputs.validation.complete || analysisInputs.validation.compatibility === "incompatible"
      || ["insufficient", "below-recommendation"].includes(analysisInputs.analysis.power.status)
      || !Number.isFinite(hardwareContext.pricing.total)
      || Math.round(hardwareContext.pricing.total * 100) > Math.round(baseline.targetBudget * 100)
      || (baseline.hardware.components.storage?.totalCapacityGB != null
        && !(hardwareContext.components.storage?.totalCapacityGB >= baseline.hardware.components.storage.totalCapacityGB))) return null;
  return summarize(hardwareContext, analysisInputs, freshness, selections, year);
}

function meaningfulAlternative(best, candidate) {
  const main = new Set(best.changes.map(({ category, after }) => `${category}:${after.id}`));
  const distinct = candidate.changes.some(({ category, after }) =>
    ["cpu", "gpu", "motherboard", "ram", "storage"].includes(category) && !main.has(`${category}:${after.id}`));
  if (!distinct) return false;
  return candidate.analysis.totalPrice <= best.analysis.totalPrice * 0.97
    || (candidate.score.values.value !== null && best.score.values.value !== null
      && candidate.score.values.value - best.score.values.value >= 3)
    || (candidate.score.values.futureProof !== null && best.score.values.futureProof !== null
      && candidate.score.values.futureProof - best.score.values.futureProof >= 5);
}

export function evaluateSearch(catalogue, baseline, options, now) {
  const year = new Date(now).getUTCFullYear();
  const original = summarize(baseline.hardware, baseline.analysis, baseline.freshness, baseline.selections, year);
  const { finalists, search, canEvaluate } = startSearch(catalogue, baseline, options, now);
  const evaluated = [];
  let feasible = 0;
  for (const row of finalists) {
    if (!canEvaluate()) break;
    const analysis = evaluate(row, baseline, year, now);
    if (!analysis) continue;
    feasible++;
    if (!row.retained) evaluated.push({
      id: fingerprint(analysis.components.map(({ category, id, quantity }) => [category, id, quantity])),
      analysis, ...changedParts(original, analysis),
    });
  }
  if (!feasible && search.deadlineReached) throw new AiError("optimizer_timeout");
  const repair = original.compatibility.status === "incompatible"
    || ["insufficient", "below-recommendation"].includes(original.power.status);
  const scoreFor = (build, reference) => metricsFor(build, reference, options.priority, baseline.preferences.workload);
  const anchor = repair ? evaluated.slice().sort((a, b) =>
    Number(scoreFor(a.analysis, a.analysis).objective === null)
      - Number(scoreFor(b.analysis, b.analysis).objective === null)
    || b.analysis.confidence.futureProofCoverage - a.analysis.confidence.futureProofCoverage
    || a.analysis.totalPrice - b.analysis.totalPrice || a.id.localeCompare(b.id))[0]?.analysis ?? original : original;
  const originalScore = scoreFor(original, original);
  const ranked = evaluated.map((row) => ({ ...row, score: scoreFor(row.analysis, anchor) }))
    .filter(({ score }) => score.objective !== null && (repair || score.coverage >= originalScore.coverage))
    .sort((a, b) => b.score.objective - a.score.objective
      || b.score.coverage - a.score.coverage
      || Number(a.analysis.compatibility.requiresVerification) - Number(b.analysis.compatibility.requiresVerification)
      || a.analysis.totalPrice - b.analysis.totalPrice || a.changes.length - b.changes.length || a.id.localeCompare(b.id));
  const competitive = ranked.filter(({ score }) => repair || options.budgetAdjustmentInr < 0
    || (originalScore.objective !== null && score.objective - originalScore.objective >= 1));
  const best = competitive[0];
  const selected = best ? [{ row: best, type: "best_objective" }] : [];
  if (best) {
    const distinct = competitive.slice(1).filter((row) => meaningfulAlternative(best, row));
    for (const [type, metric] of [["best_value", "value"], ["best_future_proof", "futureProof"]]) {
      const alternative = distinct.filter((row) => Number.isFinite(row.score.values[metric])
        && (best.score.values[metric] === null || row.score.values[metric] > best.score.values[metric])
        && selected.every((entry) => entry.row.id !== row.id && meaningfulAlternative(entry.row, row)))
        .sort((a, b) => b.score.values[metric] - a.score.values[metric])[0];
      if (alternative && selected.length < limits.maxResults) selected.push({ row: alternative, type });
    }
  }
  return {
    status: best ? "success" : !feasible ? "no_feasible_build"
      : evaluated.length && (!ranked.length || (!repair && originalScore.objective === null && options.budgetAdjustmentInr >= 0))
        ? "insufficient_evidence" : "no_improvement",
    methodologyVersion: optimizerVersion, priority: options.priority, targetBudget: baseline.targetBudget,
    baseline: { ...original, valueScore: originalScore.values.value }, search,
    results: selected.map(({ row, type }) => {
      const deltas = differences(original, row.analysis, originalScore, scoreFor(row.analysis, original));
      const tradeOffs = [];
      if (row.analysis.compatibility.requiresVerification) tradeOffs.push("Verify the listed compatibility conditions before purchasing.");
      if (row.analysis.power.status === "unverified") tradeOffs.push("Power estimates need confirmation.");
      if (row.changes.some(({ after }) => after.observation !== "recorded")) {
        tradeOffs.push("Some replacement prices have stale or undated stock observations. Confirm them before purchasing.");
      }
      if (deltas.gaming.points < 0 || deltas.productivity.points < 0 || deltas.futureProofPoints < 0) {
        tradeOffs.push("One or more comparable ratings decrease.");
      }
      if (deltas.ramCapacityGB < 0 || deltas.graphicsMemoryGB < 0) {
        tradeOffs.push("Installed RAM or graphics memory capacity decreases.");
      }
      if (deltas.gaming.points === null || deltas.productivity.points === null) {
        tradeOffs.push("Some performance changes lack comparable benchmark evidence.");
      }
      return {
        id: row.id, type, components: row.analysis.components,
        analysis: { ...row.analysis, valueScore: row.score.values.value, objectiveScore: round(row.score.objective),
          objectiveCoverage: row.score.coverage, conditional: row.analysis.compatibility.requiresVerification
            || row.analysis.power.status === "unverified" },
        changes: row.changes, retained: row.retained, differences: deltas, tradeOffs,
        explanationFacts: { priceWithinBudget: true, locked: baseline.locked, priority: options.priority,
          repairedKnownIssue: repair, benchmarkRatingsAreEstimates: true },
      };
    }),
  };
}
