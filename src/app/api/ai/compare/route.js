import { authorizeAiFeature } from "@/server/ai/access";
import { AiError } from "@/server/ai/errors";
import { getAiUsage } from "@/server/ai/usage";
import { comparisonFeature, generateAdvancedComparison, validateComparisonRequest } from "@/server/ai/comparison";
import { isValidOrigin } from "@/server/auth/origin";
import { privateResponse, readBuildBody } from "@/server/http/build-request";

function failure(error) {
  if (error instanceof AiError) {
    return privateResponse({ error: error.message, code: error.code, retryAt: error.retryAt, usage: error.usage }, error.status);
  }
  return privateResponse({ error: "Build comparison is temporarily unavailable." }, 503);
}

export async function GET() {
  try {
    const access = await authorizeAiFeature(comparisonFeature);
    return privateResponse({ usage: await getAiUsage(access, "advanced") });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request) {
  if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
  const parsed = await readBuildBody(request);
  if (parsed.error) return privateResponse({ error: parsed.error }, parsed.status);
  try {
    const input = validateComparisonRequest(parsed.body);
    const result = await generateAdvancedComparison(input);
    if (result.state === "in_progress") {
      return privateResponse({ status: "in_progress", error: "This comparison is already being generated. Try again shortly.", usage: result.usage }, 409);
    }
    return privateResponse({ status: "success", ...result, cached: result.state === "cached" });
  } catch (error) {
    return failure(error);
  }
}
