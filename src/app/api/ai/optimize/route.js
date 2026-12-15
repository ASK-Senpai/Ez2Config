import { AiError } from "@/server/ai/errors";
import { authorizeAiFeature } from "@/server/ai/access";
import { optimizeBuild } from "@/server/ai/optimizer";
import { getAiUsage } from "@/server/ai/usage";
import { isValidOrigin } from "@/server/auth/origin";
import { privateResponse, readBuildBody } from "@/server/http/build-request";

export async function GET() {
  try {
    const access = await authorizeAiFeature("build_optimizer");
    return privateResponse({ usage: await getAiUsage(access, "optimizer") });
  } catch (error) {
    if (error instanceof AiError) {
      return privateResponse({ error: error.message, code: error.code, usage: error.usage }, error.status);
    }
    return privateResponse({ error: "Build optimization is temporarily unavailable." }, 503);
  }
}

export async function POST(request) {
  if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
  const parsed = await readBuildBody(request);
  if (parsed.error) return privateResponse({ error: parsed.error }, parsed.status);
  try {
    const result = await optimizeBuild(parsed.body);
    if (result.state === "in_progress") {
      return privateResponse({ status: "in_progress", error: "This build is already being optimized.",
        retryAt: result.retryAt, usage: result.usage }, 409);
    }
    return privateResponse({ ...result.report.content, cached: result.state === "cached", usage: result.usage });
  } catch (error) {
    if (error instanceof AiError) {
      return privateResponse({ status: "error", error: error.message, code: error.code,
        retryAt: error.retryAt, issues: error.issues, usage: error.usage }, error.status);
    }
    return privateResponse({ status: "error", error: "Build optimization is temporarily unavailable." }, 503);
  }
}
