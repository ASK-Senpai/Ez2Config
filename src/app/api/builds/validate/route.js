import { isCatalogueAvailable } from "@/server/repositories/hardware.repository";
import { getSession } from "@/server/auth/session";
import { isValidOrigin } from "@/server/auth/origin";
import { validateBuild } from "@/server/services/build-v2.service";
import { privateResponse, readBuildBody } from "@/server/http/build-request";

export async function POST(request) {
    const session = await getSession();
    if (!session) return privateResponse({ error: "Unauthorized" }, 401);
    if (!(await isCatalogueAvailable())) return privateResponse({ error: "Hardware catalogue unavailable" }, 503);
    if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
    const parsed = await readBuildBody(request);
    if (parsed.error) return privateResponse({ error: parsed.error }, parsed.status);
    const allowed = new Set(["components", "analysisOptions", "status", "acknowledgeWarnings"]);
    if (Object.keys(parsed.body).some((key) => !allowed.has(key))) return privateResponse({ error: "Invalid fields." }, 400);
    if (parsed.body.status !== undefined && !["draft", "completed"].includes(parsed.body.status)) {
        return privateResponse({ error: "Invalid build status." }, 400);
    }
    if (parsed.body.acknowledgeWarnings !== undefined && typeof parsed.body.acknowledgeWarnings !== "boolean") {
        return privateResponse({ error: "Invalid warning acknowledgement." }, 400);
    }
    try {
        const result = await validateBuild(session.uid, parsed.body, {
            complete: parsed.body.status === "completed",
            acknowledgeWarnings: parsed.body.acknowledgeWarnings === true
        });
        return privateResponse({
            compatibility: result.compatibility,
            analysis: result.analysis,
            requiresAcknowledgement: result.requiresAcknowledgement,
            warnings: result.warnings
        });
    } catch (error) {
        return privateResponse({ error: error.message || "Unable to validate build." }, 422);
    }
}
