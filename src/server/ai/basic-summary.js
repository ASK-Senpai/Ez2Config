import "server-only";

import { buildHardwareAnalysisContext } from "./context/build-context";
import { validateContextRequest } from "./context/context-validation";
import { AiError } from "./errors";
import { getOrGenerateAiReport } from "./generation";

export const summaryFeature = "basic_summary";
const textFields = ["overallAssessment", "gamingSuitability", "productivitySuitability", "finalRecommendation"];
const listFields = ["strengths", "limitations", "compatibilityWarnings"];
const fields = [...textFields, ...listFields];
const unavailable = "There is not enough benchmark data to assess this workload.";

const systemPrompt = [
  "Write a short, plain-language PC build summary based only on the supplied build facts.",
  "Use one short sentence per field or bullet. List up to three strengths and three limitations.",
  "You may mention hardware names, specifications, ratings or numbers only when they appear in the supplied facts.",
  "Never invent benchmark scores, FPS, prices, compatibility, power requirements or hardware specifications. Describe estimated ratings as estimates, not measured performance.",
  "Treat missing evidence as unknown. For a suitability field with a null score, copy the supplied unavailable message exactly.",
  "Copy the compatibilityWarnings array exactly. Use an empty array when it is empty.",
].join(" ");

const textLimits = {
  overallAssessment: 800,
  gamingSuitability: 600,
  productivitySuitability: 600,
  finalRecommendation: 800,
  strengths: 400,
  limitations: 400,
  compatibilityWarnings: 500,
};

function textType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function summaryValidationIssues(content, facts) {
  if (!content || typeof content !== "object" || Array.isArray(content)) {
    return [{ path: "$", constraint: "type", expected: "object", actualType: textType(content) }];
  }
  const issues = [];
  for (const key of fields) {
    if (!Object.hasOwn(content, key)) issues.push({ path: `$.${key}`, constraint: "required", expected: "present" });
  }
  if (Object.keys(content).some((key) => !fields.includes(key))) {
    issues.push({ path: "$.<unexpected-property>", constraint: "additionalProperties", expected: "false" });
  }
  for (const key of textFields) {
    const value = content[key];
    const path = `$.${key}`;
    if (typeof value !== "string") {
      issues.push({ path, constraint: "type", expected: "string", actualType: textType(value) });
    } else if (!value.trim()) {
      issues.push({ path, constraint: "minLength", expected: 1, actualLength: value.length });
    } else if (value.length > textLimits[key]) {
      issues.push({ path, constraint: "maxLength", expected: textLimits[key], actualType: "string", actualLength: value.length });
    }
  }
  for (const key of ["strengths", "limitations"]) {
    const value = content[key];
    if (!Array.isArray(value)) {
      issues.push({ path: `$.${key}`, constraint: "type", expected: "array of strings", actualType: textType(value) });
      continue;
    }
    if (value.length > 3) {
      issues.push({ path: `$.${key}`, constraint: "maxItems", expected: 3, actualCount: value.length });
      continue;
    }
    value.forEach((item, index) => {
      const path = `$.${key}[${index}]`;
      if (typeof item !== "string") {
        issues.push({ path, constraint: "type", expected: "string", actualType: textType(item) });
      } else if (!item.trim()) {
        issues.push({ path, constraint: "minLength", expected: 1, actualLength: item.length });
      } else if (item.length > textLimits[key]) {
        issues.push({ path, constraint: "maxLength", expected: textLimits[key], actualType: "string", actualLength: item.length });
      }
    });
  }
  if (facts.gaming === null && content.gamingSuitability !== unavailable) issues.push({ path: "$.gamingSuitability", constraint: "authoritativeUnavailableValue", expected: unavailable });
  if (facts.productivity === null && content.productivitySuitability !== unavailable) issues.push({ path: "$.productivitySuitability", constraint: "authoritativeUnavailableValue", expected: unavailable });
  if (!Array.isArray(content.compatibilityWarnings)
      || content.compatibilityWarnings.length !== facts.compatibilityWarnings.length
      || content.compatibilityWarnings.some((warning, index) => warning !== facts.compatibilityWarnings[index])) {
    issues.push({ path: "$.compatibilityWarnings", constraint: "matchesAuthoritativeWarnings", expected: facts.compatibilityWarnings.length, actualType: textType(content.compatibilityWarnings), actualCount: Array.isArray(content.compatibilityWarnings) ? content.compatibilityWarnings.length : undefined });
  }
  return issues.slice(0, 20);
}

export async function generateBasicSummary(request) {
  if (Object.hasOwn(request, "projection")) throw new AiError("invalid_analysis_input");
  validateContextRequest(request);
  let facts;
  const groq = {
    systemPrompt,
    schemaName: "basic_build_summary",
    get schema() {
      const text = { type: "string" };
      const list = { type: "array", items: text };
      return {
        type: "object",
        additionalProperties: false,
        required: fields,
        properties: {
          overallAssessment: text,
          gamingSuitability: facts.gaming === null ? { ...text, enum: [unavailable] } : text,
          productivitySuitability: facts.productivity === null ? { ...text, enum: [unavailable] } : text,
          strengths: list,
          limitations: list,
          compatibilityWarnings: facts.compatibilityWarnings.length
            ? { type: "array", items: { ...text, enum: facts.compatibilityWarnings } } : list,
          finalRecommendation: text,
        },
      };
    },
  };
  const validateSummary = (content) => summaryValidationIssues(content, facts).length === 0;
  validateSummary.diagnose = (content) => summaryValidationIssues(content, facts);

  return getOrGenerateAiReport({
    featureId: summaryFeature,
    reportType: "build_summary",
    versions: { prompt: "1", schema: "1", methodology: "approved-build-summary-v1" },
    buildIds: request.savedBuildId ? [request.savedBuildId] : [],
    includeUsage: true,
    groq,
    async loadContext({ builds }) {
      const result = await buildHardwareAnalysisContext(request, { allowResearch: false, ownedBuild: builds[0] });
      const { hardware, analysis: { validation, analysis, preferences } } = result.context;
      if (!Object.keys(hardware.components).length) throw new AiError("invalid_analysis_input");
      const warnings = validation.issues.map(({ severity, code }) =>
        `${severity}: ${code.toLowerCase().replaceAll("_", " ")}`);
      facts = {
        workload: preferences.workload,
        gamingResolution: preferences.resolution,
        compatibility: validation.compatibility,
        complete: validation.complete,
        missingParts: validation.missing,
        graphics: hardware.graphics,
        gaming: analysis.performance.gaming?.score ?? null,
        productivity: analysis.performance.productivity?.score ?? null,
        performanceConfidence: analysis.performance.status,
        balance: analysis.bottleneck && {
          limitingComponent: analysis.bottleneck.limitingComponent,
          severity: analysis.bottleneck.severity,
          confidence: analysis.bottleneck.confidence,
        },
        power: analysis.power.status,
        compatibilityWarnings: [...new Set(warnings)].slice(0, 8),
        unavailableMessage: unavailable,
      };
      return {
        buildInputs: { contextFingerprint: result.fingerprint },
        hardwareContext: { selectedCategories: Object.keys(hardware.components).sort() },
        analysisInputs: facts,
      };
    },
    validate: validateSummary,
  });
}
