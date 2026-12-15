import { AiError } from "@/server/ai/errors";
import { getAiReport, hideAiReport, renameAiReport } from "@/server/ai/history";
import { isValidOrigin } from "@/server/auth/origin";
import { privateResponse, readBuildBody } from "@/server/http/build-request";

function failure(error, fallback) {
  if (error instanceof AiError) return privateResponse({ error: error.message, code: error.code }, error.status);
  return privateResponse({ error: fallback }, 503);
}

export async function GET(_request, { params }) {
  try {
    const { reportId } = await params;
    return privateResponse(await getAiReport(reportId));
  } catch (error) {
    return failure(error, "Unable to load report.");
  }
}

export async function PATCH(request, { params }) {
  if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
  const parsed = await readBuildBody(request);
  if (parsed.error) return privateResponse({ error: parsed.error }, parsed.status);
  if (Object.keys(parsed.body).length !== 1 || typeof parsed.body.title !== "string") {
    return privateResponse({ error: "Invalid report update." }, 400);
  }
  try {
    const { reportId } = await params;
    return privateResponse(await renameAiReport(reportId, parsed.body.title));
  } catch (error) {
    return failure(error, "Unable to rename report.");
  }
}

export async function DELETE(request, { params }) {
  if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
  try {
    const { reportId } = await params;
    return privateResponse(await hideAiReport(reportId));
  } catch (error) {
    return failure(error, "Unable to remove report from history.");
  }
}
