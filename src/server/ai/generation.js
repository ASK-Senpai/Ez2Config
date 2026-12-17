import "server-only";

import { buildRepository } from "@/server/repositories/build.repository";

import { authorizeAiFeature } from "./access";
import { getAiModel } from "./config";
import { AiError } from "./errors";
import { canonicalJson, fingerprint } from "./fingerprint";
import { prepareGroqRequest } from "./groq";
import { cachedReport, reportContent, reportIdentity, restoreReportHistory } from "./reports";
import { beginGeneration, finishGeneration, reserveGeneration } from "./reservations";
import { getAiUsage, usageWindows } from "./usage";

function validateBuildIds(buildIds) {
  if (!Array.isArray(buildIds) || buildIds.length > 12 ||
      buildIds.some((id) => typeof id !== "string" || !/^[a-z0-9-]{1,150}$/i.test(id))) {
    throw new AiError("invalid_analysis_input");
  }
}

function validVersion(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 80;
}

// Only feature-specific server code may supply handlers, prompts or schemas.
export async function getOrGenerateAiReport({
  featureId, reportType, versions, buildIds = [], loadContext, validate,
  operation = "primary", groq, calculate, includeUsage = false,
}) {
  const access = await authorizeAiFeature(featureId);

  if (!validVersion(reportType) ||
      !["prompt", "schema", "methodology"].every((key) => validVersion(versions?.[key])) ||
      typeof loadContext !== "function" || typeof validate !== "function") {
    throw new AiError("invalid_analysis_input");
  }
  validateBuildIds(buildIds);
  const explanation = featureId === "build_optimizer" && operation === "explanation";
  if (operation !== "primary" && !explanation) throw new AiError("unsupported_feature");

  const builds = await Promise.all(buildIds.map((id) => buildRepository.get(access.uid, id)));
  if (builds.some((build) => !build)) throw new AiError("build_not_found");
  const context = await loadContext({ uid: access.uid, builds });
  if (!context || typeof context !== "object") throw new AiError("invalid_analysis_input");
  const { buildInputs, hardwareContext, analysisInputs, freshness = null, cacheUntil = null } = context;
  const freshnessJson = canonicalJson(freshness);
  if (Buffer.byteLength(freshnessJson) > 2048 ||
      (cacheUntil !== null && (!Number.isSafeInteger(cacheUntil) || cacheUntil <= Date.now()))) {
    throw new AiError("invalid_analysis_input");
  }

  const usesGroq = access.feature.requiresGroq || explanation;
  const group = explanation ? "advanced" : access.feature.quotaGroup;
  const modelTier = featureId === "basic_summary" ? "free" : access.tier;
  const model = usesGroq ? getAiModel(modelTier) : null;
  async function response(result) {
    if (!includeUsage) return result;
    const usage = await getAiUsage(access, group).catch(() => null);
    return { ...result, usage };
  }
  const inputs = {
    reportType, operation, model,
    promptVersion: versions.prompt, schemaVersion: versions.schema, methodologyVersion: versions.methodology,
    buildFingerprint: fingerprint(buildInputs),
    hardwareContextFingerprint: fingerprint(hardwareContext),
    analysisFingerprint: fingerprint(analysisInputs),
  };

  const identity = reportIdentity(access, featureId, inputs);
  const cached = cachedReport(await identity.ref.get(), identity, access, validate);
  if (cached) {
    await restoreReportHistory(identity.ref);
    return response({ state: "cached", report: cached });
  }

  if (!usesGroq && typeof calculate !== "function") throw new AiError("ai_configuration_unavailable");
  const provider = usesGroq ? prepareGroqRequest({
    feature: featureId, tier: modelTier, systemPrompt: groq?.systemPrompt, schema: groq?.schema,
    schemaName: groq?.schemaName, validate,
    context: { hardware: hardwareContext, analysis: analysisInputs },
  }) : null;

  // Recheck the cache within the reservation transaction to handle concurrent saves.
  const reservation = await reserveGeneration({ access, identity, group, provider, validate });
  if (reservation.state !== "reserved") {
    if (reservation.state === "cached") await restoreReportHistory(identity.ref);
    return response(reservation);
  }

  const { lease } = reservation;
  let usedTokens;
  let dispatched = false;
  try {
    await beginGeneration(lease);
    const now = Date.now();
    if (now >= lease.expiresAt || (provider && usageWindows(now).minute !== lease.windows.minute)) {
      throw new AiError("reservation_expired");
    }
    dispatched = true;
    const result = provider ? await provider.execute() : {
      content: await calculate({ hardwareContext, analysisInputs }),
    };
    usedTokens = result.usedTokens;
    const report = {
      id: identity.id, ownerUid: access.uid, featureId, fingerprint: identity.reportFingerprint,
      tier: access.tier, billingEnvironment: access.billingEnvironment,
      buildIds: [...new Set(buildIds)], ...inputs,
      freshness: JSON.parse(freshnessJson), cacheUntil,
      history: {
        hidden: false,
        title: null,
        sourceBuilds: builds.map((build) => ({
          id: build.id,
          name: typeof build.name === "string" ? build.name : null,
          revision: fingerprint({ components: build.components ?? {}, analysisOptions: build.analysisOptions ?? {} }),
        })),
      },
      content: reportContent(result.content, validate),
    };
    if (!(await finishGeneration(lease, { report, usedTokens }))) throw new AiError("reservation_expired");
    const saved = await identity.ref.get();
    return response({ state: "generated", report: saved.data() });
  } catch (error) {
    const retryAt = error instanceof AiError && error.code === "provider_rate_limited" ? error.retryAt : undefined;
    // If finalization itself is unavailable, the lease still expires. A
    // dispatched provider attempt remains charged conservatively.
    await finishGeneration(lease, {
      retryAt, usedTokens: usedTokens ?? (error instanceof AiError ? error.providerTokens : undefined),
      notDispatched: !dispatched,
    }).catch(() => {});
    throw error;
  }
}
