import "server-only";

import { BUILDER_CATEGORIES } from "@/lib/hardware/schema";
import { getCatalogueCategory } from "@/server/services/hardware.service";
import { firestoreHardware, hardwareProvider } from "@/server/repositories/hardware.repository";
import { activeGraphicsRelease } from "@/server/repositories/graphics-benchmark-release";
import { buildHardwareAnalysisContext } from "../context/build-context";
import { validateContextRequest } from "../context/context-validation";
import { AiError } from "../errors";
import { fingerprint } from "../fingerprint";
import { getOrGenerateAiReport } from "../generation";
import { limits, optimizerVersion, weights } from "./config";
import { evaluateSearch } from "./evaluate";

export const optimizerFeature = "build_optimizer";
const adjustments = [-10_000, -5_000, 0, 5_000, 10_000];
const optimizerKeys = ["budgetAdjustmentInr", "priority", "resolution", "lockedCategories"];
const requestKeys = new Set(["components", "savedBuildId", "preferences", ...optimizerKeys]);
const contextKeys = new Set(["workload", "preset", ...optimizerKeys]);
const digests = new WeakMap();

function parseRequest(body) {
  const { preferences = {}, components, savedBuildId } = body;
  if (Object.keys(body).some((key) => !requestKeys.has(key))
      || !preferences || typeof preferences !== "object" || Array.isArray(preferences)
      || Object.keys(preferences).some((key) => !contextKeys.has(key))
      || optimizerKeys.some((key) => Object.hasOwn(body, key) && Object.hasOwn(preferences, key))) {
    throw new AiError("invalid_analysis_input");
  }
  const option = (key, fallback) => Object.hasOwn(body, key) ? body[key]
    : Object.hasOwn(preferences, key) ? preferences[key] : fallback;
  const budgetAdjustmentInr = option("budgetAdjustmentInr", 0);
  const priority = option("priority", "balanced");
  const locked = option("lockedCategories", []);
  if (!adjustments.includes(budgetAdjustmentInr) || typeof priority !== "string" || !Object.hasOwn(weights, priority)
      || !Array.isArray(locked) || locked.length > BUILDER_CATEGORIES.length
      || locked.some((category) => !BUILDER_CATEGORIES.includes(category)) || new Set(locked).size !== locked.length) {
    throw new AiError("invalid_analysis_input");
  }
  const resolution = option("resolution", undefined);
  const contextRequest = {
    ...(Object.hasOwn(body, "components") ? { components } : {}),
    ...(Object.hasOwn(body, "savedBuildId") ? { savedBuildId } : {}),
    projection: "detailed",
    preferences: {
      workload: Object.hasOwn(preferences, "workload") ? preferences.workload
        : ["gaming", "productivity"].includes(priority) ? priority : "balanced",
      ...(Object.hasOwn(preferences, "preset") ? { preset: preferences.preset } : {}),
      ...(resolution !== undefined ? { resolution } : {}),
    },
  };
  validateContextRequest(contextRequest);
  return { contextRequest, options: { budgetAdjustmentInr, priority, lockedCategories: locked.slice().sort() } };
}

function catalogueDigest(rows) {
  if (!digests.has(rows)) {
    const records = rows.slice().sort((left, right) => left.id.localeCompare(right.id)).map((row) => fingerprint({
      id: row.id, specifications: row.specifications, benchmarks: row.benchmarks,
      pricing: row.pricing, launchYear: row.launchYear, provisional: row.approvedForProduction === false,
    }));
    const segments = [];
    for (let offset = 0; offset < records.length; offset += 100) {
      segments.push(fingerprint(records.slice(offset, offset + 100)));
    }
    digests.set(rows, fingerprint(segments));
  }
  return digests.get(rows);
}

function validateResult(result) {
  return result.methodologyVersion === optimizerVersion
    && ["success", "no_feasible_build", "insufficient_evidence", "no_improvement"].includes(result.status)
    && Number.isFinite(result.targetBudget) && result.search?.bounded === true
    && Array.isArray(result.results) && result.results.length <= limits.maxResults
    && (result.status === "success") === (result.results.length > 0);
}

export async function optimizeBuild(body) {
  const { contextRequest, options } = parseRequest(body);
  let baseline;
  let catalogue;
  const now = Date.now();
  return getOrGenerateAiReport({
    featureId: optimizerFeature, reportType: "build_optimization",
    versions: { prompt: "deterministic", schema: "1", methodology: optimizerVersion },
    buildIds: contextRequest.savedBuildId ? [contextRequest.savedBuildId] : [],
    includeUsage: true,
    async loadContext({ builds }) {
      const readRevision = async () => {
        if (hardwareProvider() !== "firestore") return "local";
        const metadata = await firestoreHardware.getCatalogueMetadata();
        return fingerprint([metadata.version, activeGraphicsRelease(metadata)?.id ?? null, metadata.visibility ?? null]);
      };
      const revision = await readRevision().catch(() => { throw new AiError("hardware_unavailable"); });
      const { fingerprint: baselineFingerprint, generationInputs } = await buildHardwareAnalysisContext(contextRequest, {
        ownedBuild: builds[0], now,
      });
      const { hardwareContext, analysisInputs, buildInputs, freshness } = generationInputs;
      if (!analysisInputs.validation.complete) throw new AiError("optimizer_incomplete_build");
      if (!(hardwareContext.pricing.total > 0) || !hardwareContext.pricing.complete) {
        throw new AiError("optimizer_incomplete_price");
      }
      const targetBudget = hardwareContext.pricing.total + options.budgetAdjustmentInr;
      if (!Number.isFinite(targetBudget) || targetBudget <= 0) throw new AiError("optimizer_invalid_budget");
      baseline = {
        hardware: hardwareContext, analysis: analysisInputs, freshness, targetBudget,
        selections: buildInputs.selections, preferences: analysisInputs.preferences, locked: options.lockedCategories,
      };
      try {
        const categories = [...BUILDER_CATEGORIES.filter((key) => key !== "gpu" || baseline.selections.gpu), "vgpu"];
        catalogue = Object.fromEntries(await Promise.all(categories.map(async (key) => [key, await getCatalogueCategory(key)])));
        if (revision !== await readRevision()) throw new AiError("hardware_unavailable");
      } catch {
        throw new AiError("hardware_unavailable");
      }
      return {
        buildInputs: { baseline: baselineFingerprint, revision, research: process.env.HARDWARE_RESEARCH_MODE === "true" },
        hardwareContext: Object.fromEntries(Object.entries(catalogue).map(([key, rows]) => [key, catalogueDigest(rows)])),
        analysisInputs: { ...options, targetBudget, preferences: baseline.preferences, year: new Date(now).getUTCFullYear() },
        cacheUntil: now + limits.cacheMs,
      };
    },
    calculate: () => evaluateSearch(catalogue, baseline, options, now),
    validate: validateResult,
  });
}
