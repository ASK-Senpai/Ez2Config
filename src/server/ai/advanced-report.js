import "server-only";

import { buildHardwareAnalysisContext } from "./context/build-context";
import { validateContextRequest } from "./context/context-validation";
import { AiError } from "./errors";
import { calculateFutureProofRating } from "./future-proof-rating";
import { getOrGenerateAiReport } from "./generation";

export const advancedReportFeature = "advanced_report";
const sections = [
  "overall", "gaming", "productivity", "bottleneck", "compatibility", "power", "value", "futureProof", "verdict",
];
const fields = [...sections, "components", "strengths", "weaknesses", "upgradeOrder"];
const unavailable = "Available evidence is insufficient for this assessment.";
const text = { type: "string" };
const componentCategories = { cpu: "cpu", gpu: "gpu", vgpu: "gpu", motherboard: "platform", ram: "ram", storage: "storage", psu: "psu" };
const systemPrompt = [
  "Explain the supplied PC build facts in one short sentence per field, in plain English.",
  "Use only these facts. Mention names, specifications and numerical values when supplied; never invent specifications, compatibility, prices or performance. Describe estimates as estimates.",
  "Treat bottleneck as a modeled balance estimate. Do not promise lifespan or verified upgrade fit.",
  "Treat partial evidence as uncertain. For unknown sections copy the unavailable message.",
  "Write one takeaway per supplied component. Give up to three strengths and three weaknesses.",
  "Rank up to three supplied upgrade IDs, with the first listed candidate first. Never name replacement parts.",
].join(" ");

function upgradeCandidates(validation, analysis, futureProof) {
  const options = [];
  if (validation.compatibility === "incompatible") options.push(["resolve", "Resolve the reported compatibility issues before upgrading."]);
  if (["insufficient", "below-recommendation"].includes(analysis.power.status)) {
    options.push(["power", "Review PSU headroom and connector requirements before adding higher-power hardware."]);
  }
  if (!validation.complete) options.push(["complete", "Complete the build before comparing upgrades."]);
  if (validation.compatibility === "unverified") options.push(["verify", "Verify the unresolved compatibility checks against the manufacturer’s specifications."]);
  const limiting = analysis.bottleneck?.limitingComponent;
  if (limiting === "CPU" || limiting === "GPU") {
    options.push([limiting.toLowerCase(), `Compare ${limiting} options for the selected workload. The modeled gaming balance suggests reviewing this area first.`]);
  }
  for (const [id, recommendation] of [
    ["ram", "Review memory capacity and confirm slot, kit and platform limits before changing RAM."],
    ["storage", "Review storage capacity and confirm supported interfaces and available slots before adding a drive."],
  ]) {
    const category = futureProof.categories.find((item) => item.id === id);
    if (category.score !== null && category.score < 55) options.push([id, recommendation]);
  }
  return options.length ? options : [["review", "Compare options against your workload and confirm exact compatibility before buying."]];
}

function makeEvidence(hardware, { analysis, validation, preferences }, futureProof) {
  return {
    components: Object.fromEntries(Object.entries(hardware.components).map(([key, item]) => [key, item.model ?? key])),
    workload: preferences.workload,
    gaming: analysis.performance.gaming?.score ?? null,
    productivity: analysis.performance.productivity?.score ?? null,
    balance: analysis.bottleneck,
    compatibility: validation.compatibility,
    warnings: validation.issues.map(({ severity, code, message }) => message ?? `${severity}: ${code.toLowerCase().replaceAll("_", " ")}`),
    power: {
      status: analysis.power.status, watts: analysis.power.estimatedWatts,
      recommended: analysis.power.recommendedPSU, selected: analysis.power.selectedPSU,
    },
    pricing: {
      total: hardware.pricing.total, complete: hardware.pricing.complete,
      currency: hardware.pricing.currency, value: hardware.pricing.scorePerThousand,
    },
    futureProof: { score: futureProof.overall, confidence: futureProof.confidence, coverage: futureProof.coverage },
  };
}

function validProse(value, limit) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= limit
    && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value);
}

export async function generateAdvancedReport(request) {
  if (Object.hasOwn(request, "projection")) throw new AiError("invalid_analysis_input");
  validateContextRequest(request);
  let evidence;
  let candidates;
  let unknown;
  const groq = {
    systemPrompt,
    get schema() {
      return {
        type: "object", additionalProperties: false, required: fields,
        properties: {
          ...Object.fromEntries(sections.map((key) => [key, unknown.includes(key) ? { ...text, enum: [unavailable] } : text])),
          components: {
            type: "object", additionalProperties: false, required: Object.keys(evidence.components),
            properties: Object.fromEntries(Object.keys(evidence.components).map((key) => [key, text])),
          },
          strengths: { type: "array", items: text },
          weaknesses: { type: "array", items: text },
          upgradeOrder: { type: "array", items: { ...text, enum: candidates.map(([id]) => id) } },
        },
      };
    },
  };

  const result = await getOrGenerateAiReport({
    featureId: advancedReportFeature,
    reportType: "advanced_build_report",
    versions: { prompt: "1", schema: "1", methodology: "approved-detailed-context-v1" },
    buildIds: request.savedBuildId ? [request.savedBuildId] : [],
    includeUsage: true,
    groq,
    async loadContext({ builds }) {
      const resolved = await buildHardwareAnalysisContext({ ...request, projection: "detailed" },
        { allowResearch: false, ownedBuild: builds[0] });
      const { hardware, analysis } = resolved.context;
      if (!Object.keys(hardware.components).length) throw new AiError("invalid_analysis_input");
      const year = new Date().getUTCFullYear();
      const futureProof = calculateFutureProofRating(hardware, { ...analysis, year });
      evidence = makeEvidence(hardware, analysis, futureProof);
      candidates = upgradeCandidates(analysis.validation, analysis.analysis, futureProof);
      unknown = sections.filter((key) => ({
        gaming: evidence.gaming === null,
        productivity: evidence.productivity === null,
        bottleneck: !evidence.balance,
        power: evidence.power.status === "unverified",
        value: !evidence.pricing.complete || !Object.values(evidence.pricing.value ?? {}).some(Number.isFinite),
        futureProof: evidence.futureProof.score === null,
      })[key]);
      // Provider facts omit source records, component names and exact specifications.
      return {
        buildInputs: { context: resolved.fingerprint, year, futureProofVersion: futureProof.version },
        hardwareContext: Object.fromEntries(Object.entries(hardware.components).map(([key, component]) => {
          const row = futureProof.categories.find(({ id }) => id === componentCategories[key]);
          const benchmarks = component.benchmarks;
          return [key, {
            score: row.score, coverage: row.evidence,
            ...(benchmarks ? { gaming: benchmarks.gaming.rating, productivity: benchmarks.productivity.rating } : {}),
          }];
        })),
        analysisInputs: {
          workload: evidence.workload, gaming: evidence.gaming, productivity: evidence.productivity,
          balance: evidence.balance, compatibility: evidence.compatibility, power: evidence.power.status,
          value: unknown.includes("value") ? null : evidence.pricing.value, futureProof: evidence.futureProof,
          unknown, unavailable, upgrades: Object.fromEntries(candidates),
          upgradePriority: candidates[0][0],
        },
      };
    },
    validate(content) {
      return Object.keys(content).length === fields.length
        && sections.every((key) => unknown.includes(key) ? content[key] === unavailable : validProse(content[key], 250))
        && content.components && Object.keys(content.components).length === Object.keys(evidence.components).length
        && Object.keys(evidence.components).every((key) => validProse(content.components[key], 180))
        && ["strengths", "weaknesses"].every((key) => Array.isArray(content[key])
          && content[key].length <= 3 && content[key].every((item) => validProse(item, 140)))
        && Array.isArray(content.upgradeOrder) && content.upgradeOrder.length <= 3
        && content.upgradeOrder[0] === candidates[0][0]
        && new Set(content.upgradeOrder).size === content.upgradeOrder.length
        && content.upgradeOrder.every((id) => candidates.some(([candidate]) => id === candidate));
    },
  });
  if (!result.report) return result;
  const { upgradeOrder, ...report } = result.report.content;
  const upgrades = Object.fromEntries(candidates);
  return { state: result.state, usage: result.usage, evidence, report: { ...report, upgrades: upgradeOrder.map((id) => upgrades[id]) } };
}
