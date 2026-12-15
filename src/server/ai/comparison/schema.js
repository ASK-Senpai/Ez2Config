import "server-only";

const text = (maxLength) => ({ type: "string", maxLength });
const textArray = (maxItems, maxLength) => ({ type: "array", maxItems, items: text(maxLength) });

export const comparisonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    overview: text(400),
    buildAssessments: {
      type: "array", minItems: 2, maxItems: 3,
      items: {
        type: "object", additionalProperties: false,
        properties: {
          buildKey: { type: "string", enum: ["A", "B", "C"] },
          summary: text(300), strengths: textArray(3, 160), limitations: textArray(3, 160),
        },
        required: ["buildKey", "summary", "strengths", "limitations"],
      },
    },
    gamingAnalysis: text(350),
    productivityAnalysis: text(350),
    valueAnalysis: text(350),
    futureProofAnalysis: text(350),
    keyTradeOffs: textArray(4, 200),
    recommendation: text(500),
    evidenceLimitations: textArray(4, 180),
  },
  required: ["overview", "buildAssessments", "gamingAnalysis", "productivityAnalysis", "valueAnalysis",
    "futureProofAnalysis", "keyTradeOffs", "recommendation", "evidenceLimitations"],
};

export function validateComparisonReport(report, buildKeys) {
  const required = comparisonSchema.required;
  if (!report || typeof report !== "object" || Array.isArray(report)
      || Object.keys(report).length !== required.length || required.some((key) => !Object.hasOwn(report, key))) return false;
  const validText = (value, max) => typeof value === "string" && value.trim().length > 0
    && value.length <= max && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value);
  const validArray = (value, maxItems, maxLength) => Array.isArray(value) && value.length <= maxItems
    && value.every((item) => validText(item, maxLength));
  if (!validText(report.overview, 400) || !validText(report.gamingAnalysis, 350)
      || !validText(report.productivityAnalysis, 350) || !validText(report.valueAnalysis, 350)
      || !validText(report.futureProofAnalysis, 350) || !validText(report.recommendation, 500)
      || !validArray(report.keyTradeOffs, 4, 200) || !validArray(report.evidenceLimitations, 4, 180)
      || !Array.isArray(report.buildAssessments) || report.buildAssessments.length !== buildKeys.length) return false;
  const seen = new Set();
  return report.buildAssessments.every((item) => {
    const fields = ["buildKey", "summary", "strengths", "limitations"];
    if (!item || typeof item !== "object" || Array.isArray(item) || Object.keys(item).length !== fields.length
        || fields.some((key) => !Object.hasOwn(item, key)) || !buildKeys.includes(item.buildKey)
        || seen.has(item.buildKey) || !validText(item.summary, 300)
        || !validArray(item.strengths, 3, 160) || !validArray(item.limitations, 3, 160)) return false;
    seen.add(item.buildKey);
    return true;
  }) && buildKeys.every((key) => seen.has(key));
}
