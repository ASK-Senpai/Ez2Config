import { authorizeAiFeature } from "@/server/ai/access";
import { generateBasicSummary, summaryFeature } from "@/server/ai/basic-summary";
import { AiError } from "@/server/ai/errors";
import { getAiUsage } from "@/server/ai/usage";
import { isValidOrigin } from "@/server/auth/origin";
import { privateResponse, readBuildBody } from "@/server/http/build-request";

function failure(error) {
  if (error instanceof AiError) {
    return privateResponse({ error: error.message, code: error.code, usage: error.usage }, error.status);
  }
  return privateResponse({ error: "AI Summary is temporarily unavailable." }, 503);
}

export async function GET() {
  try {
    const access = await authorizeAiFeature(summaryFeature);
    return privateResponse({ usage: await getAiUsage(access, "basic") });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request) {
  if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
  const parsed = await readBuildBody(request);
  if (parsed.error) return privateResponse({ error: parsed.error }, parsed.status);
  try {
    const result = await generateBasicSummary(parsed.body);
    if (result.state === "in_progress") {
      return privateResponse({ error: "A summary for this build is already being generated. Try again shortly.",
        usage: result.usage }, 409);
    }
    return privateResponse({ state: result.state, summary: result.report.content, usage: result.usage });
  } catch (error) {
    return failure(error);
  }
}
