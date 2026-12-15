import { authorizeAiFeature } from "@/server/ai/access";
import { advancedReportFeature, generateAdvancedReport } from "@/server/ai/advanced-report";
import { AiError } from "@/server/ai/errors";
import { getAiUsage } from "@/server/ai/usage";
import { isValidOrigin } from "@/server/auth/origin";
import { privateResponse, readBuildBody } from "@/server/http/build-request";

function failure(error) {
  if (error instanceof AiError) {
    return privateResponse({ error: error.message, code: error.code, usage: error.usage }, error.status);
  }
  return privateResponse({ error: "Advanced AI Report is temporarily unavailable." }, 503);
}

export async function GET() {
  try {
    const access = await authorizeAiFeature(advancedReportFeature);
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
    const result = await generateAdvancedReport(parsed.body);
    if (result.state === "in_progress") {
      return privateResponse({ error: "An advanced report for this build is already being generated. Try again shortly.",
        usage: result.usage }, 409);
    }
    return privateResponse(result);
  } catch (error) {
    return failure(error);
  }
}
