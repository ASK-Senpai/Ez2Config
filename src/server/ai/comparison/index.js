import "server-only";

import { resolutions } from "@/lib/hardware/analysis/fps";
import { buildHardwareAnalysisContext } from "../context/build-context";
import { getOrGenerateAiReport } from "../generation";
import { AiError } from "../errors";
import { canonicalJson } from "../fingerprint";
import { createComparisonContext } from "./context";
import { COMPARISON_SYSTEM_PROMPT, comparisonMethodologyVersion, comparisonPromptVersion, comparisonSchemaVersion } from "./prompt";
import { comparisonSchema, validateComparisonReport } from "./schema";

export const comparisonFeature = "advanced_comparison";
const priorities = ["gaming", "productivity", "balanced", "future_proof", "value"];
const idPattern = /^[a-z0-9-]{1,150}$/i;
const maxContextBytes = 12_000;

export function validateComparisonRequest(body) {
  const keys = ["buildIds", "priority", "resolution"];
  if (!body || typeof body !== "object" || Array.isArray(body)
      || Object.keys(body).some((key) => !keys.includes(key)) || !Array.isArray(body.buildIds)
      || body.buildIds.length < 2 || body.buildIds.length > 3
      || body.buildIds.some((id) => typeof id !== "string" || !idPattern.test(id) || id.includes("/"))
      || new Set(body.buildIds).size !== body.buildIds.length
      || (body.priority !== undefined && !priorities.includes(body.priority))
      || (body.resolution !== undefined && !resolutions.includes(body.resolution))) {
    throw new AiError("invalid_analysis_input");
  }
  return {
    buildIds: body.buildIds.slice().sort(),
    priority: body.priority ?? "balanced",
    resolution: body.resolution ?? "1080p",
  };
}

export async function generateAdvancedComparison(input) {
  const buildKeys = input.buildIds.map((_, index) => String.fromCharCode(65 + index));
  let comparison;
  const workload = ["gaming", "productivity"].includes(input.priority) ? input.priority : "balanced";
  const groq = {
    systemPrompt: COMPARISON_SYSTEM_PROMPT,
    get schema() {
      const schema = structuredClone(comparisonSchema);
      schema.properties.buildAssessments.items.properties.buildKey.enum = buildKeys;
      return schema;
    },
  };
  const result = await getOrGenerateAiReport({
    featureId: comparisonFeature,
    reportType: "advanced_build_comparison",
    versions: { prompt: comparisonPromptVersion, schema: comparisonSchemaVersion, methodology: comparisonMethodologyVersion },
    buildIds: input.buildIds,
    includeUsage: true,
    groq,
    async loadContext({ builds }) {
      const year = new Date().getUTCFullYear();
      const resolvedBuilds = await Promise.all(builds.map(async (build) => ({
        build,
        resolved: await buildHardwareAnalysisContext({
          savedBuildId: build.id,
          preferences: { workload, resolution: input.resolution, preset: "high" },
          projection: "detailed",
        }, { allowResearch: false, ownedBuild: build }),
      })));
      const labels = resolvedBuilds.map((_, index) => String.fromCharCode(65 + index));
      comparison = createComparisonContext(resolvedBuilds, { priority: input.priority, resolution: input.resolution, labels, year });
      const hardwareContext = { builds: comparison.entries.map(({ facts }) => facts.componentHighlights) };
      const analysisInputs = comparison.facts;
      if (Buffer.byteLength(canonicalJson({ hardwareContext, analysisInputs })) > maxContextBytes) {
        throw new AiError("context_too_large");
      }
      return {
        buildInputs: { contexts: comparison.fingerprintInputs, year, scope: "approved-catalogue-only" },
        hardwareContext,
        analysisInputs,
      };
    },
    validate: (content) => validateComparisonReport(content, buildKeys),
  });
  if (!result.report) return { state: result.state, usage: result.usage };
  return {
    state: result.state,
    reportId: result.report.id,
    methodologyVersion: comparisonMethodologyVersion,
    buildMapping: input.buildIds.map((savedBuildId, index) => ({ buildKey: buildKeys[index], savedBuildId })),
    report: result.report.content,
    deterministic: comparison ? { winners: comparison.facts.winners, pairwiseDifferences: comparison.facts.pairwiseDifferences } : null,
    usage: result.usage,
  };
}
