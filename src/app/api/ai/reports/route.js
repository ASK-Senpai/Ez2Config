import { AiError } from "@/server/ai/errors";
import { listAiReports } from "@/server/ai/history";
import { privateResponse } from "@/server/http/build-request";

function failure(error) {
  if (error instanceof AiError) return privateResponse({ error: error.message, code: error.code }, error.status);
  return privateResponse({ error: "Unable to load reports." }, 503);
}

export async function GET(request) {
  try {
    const query = request.nextUrl.searchParams;
    const result = await listAiReports({
      feature: query.get("feature") ?? undefined,
      limit: query.get("limit") ?? undefined,
      cursor: query.get("cursor") ?? undefined,
    });
    return privateResponse(result);
  } catch (error) {
    return failure(error);
  }
}
