import { authorizeAiFeature } from "@/server/ai/access";
import { AiError } from "@/server/ai/errors";
import { futureProofFeature, getFutureProofRating } from "@/server/ai/future-proof-rating";
import { isValidOrigin } from "@/server/auth/origin";
import { privateResponse, readBuildBody } from "@/server/http/build-request";

function failure(error) {
  if (error instanceof AiError) return privateResponse({ error: error.message, code: error.code }, error.status);
  return privateResponse({ error: "Future-Proof Rating is temporarily unavailable." }, 503);
}

export async function GET() {
  try {
    await authorizeAiFeature(futureProofFeature);
    return privateResponse({ available: true });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request) {
  if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
  const parsed = await readBuildBody(request);
  if (parsed.error) return privateResponse({ error: parsed.error }, parsed.status);
  try {
    const result = await getFutureProofRating(parsed.body);
    if (result.state === "in_progress") {
      return privateResponse({ error: "This rating is already being calculated. Try again shortly." }, 409);
    }
    return privateResponse({ rating: result.report.content });
  } catch (error) {
    return failure(error);
  }
}
