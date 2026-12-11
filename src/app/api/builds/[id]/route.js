import { isCatalogueAvailable } from "@/server/repositories/hardware.repository";
import { getSession } from "@/server/auth/session";
import { isValidOrigin } from "@/server/auth/origin";
import { buildRepository, getBuildReport, updateBuild } from "@/server/services/build-v2.service";
import { privateResponse, readBuildBody } from "@/server/http/build-request";
import { BuildConflict } from "@/server/repositories/build.repository";

export async function GET(request, { params }) {
    const session = await getSession();
    if (!session) return privateResponse({ error: "Unauthorized" }, 401);
    if (!(await isCatalogueAvailable())) return privateResponse({ error: "Build storage unavailable" }, 503);
    const { id } = await params;
    if (!/^[a-z0-9-]{1,150}$/i.test(id)) return privateResponse({ error: "Invalid build ID." }, 400);
    try {
        const resolution = request.nextUrl.searchParams.get("resolution");
        const preset = request.nextUrl.searchParams.get("preset");
        const options = resolution || preset
            ? { resolution: resolution ?? "1080p", preset: preset ?? "high" }
            : null;
        const report = await getBuildReport(session.uid, id, options);
        return report ? privateResponse(report) : privateResponse({ error: "Build not found." }, 404);
    } catch {
        return privateResponse({ error: "Unable to load build." }, 500);
    }
}

export async function PATCH(request, { params }) {
    const session = await getSession();
    if (!session) return privateResponse({ error: "Unauthorized" }, 401);
    if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
    const { id } = await params;
    if (!/^[a-z0-9-]{1,150}$/i.test(id)) return privateResponse({ error: "Invalid build ID." }, 400);
    const parsed = await readBuildBody(request);
    if (parsed.error) return privateResponse({ error: parsed.error }, parsed.status);
    const allowed = new Set(["name", "status", "components", "analysisOptions", "acknowledgeWarnings"]);
    if (Object.keys(parsed.body).some((key) => !allowed.has(key))) return privateResponse({ error: "Invalid fields." }, 400);
    if (!(Object.keys(parsed.body).length === 1 && Object.hasOwn(parsed.body, "name"))
        && !(await isCatalogueAvailable())) return privateResponse({ error: "Hardware catalogue unavailable" }, 503);
    if (parsed.body.name !== undefined && typeof parsed.body.name !== "string") return privateResponse({ error: "Invalid build name." }, 400);
    if (parsed.body.acknowledgeWarnings !== undefined && typeof parsed.body.acknowledgeWarnings !== "boolean") return privateResponse({ error: "Invalid warning acknowledgement." }, 400);
    try {
        const build = await updateBuild(session.uid, id, parsed.body);
        if (!build) return privateResponse({ error: "Build not found." }, 404);
        if (build.requiresAcknowledgement) return privateResponse({ requiresAcknowledgement: true, warnings: build.warnings, error: "Acknowledge the listed compatibility warnings to complete this build." }, 422);
        const { userId: _owner, ...publicBuild } = build;
        return privateResponse({ build: publicBuild });
    } catch (error) {
        if (error instanceof BuildConflict) return privateResponse({ error: "Build changed. Reload it and try again." }, 409);
        return privateResponse({ error: "Unable to update build. Check the selected components and completion requirements." }, 422);
    }
}

export async function DELETE(request, { params }) {
    const session = await getSession();
    if (!session) return privateResponse({ error: "Unauthorized" }, 401);
    if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
    const { id } = await params;
    if (!/^[a-z0-9-]{1,150}$/i.test(id)) return privateResponse({ error: "Invalid build ID." }, 400);
    try {
        const deleted = await buildRepository.delete(session.uid, id);
        return deleted ? privateResponse({ success: true }) : privateResponse({ error: "Build not found." }, 404);
    } catch {
        return privateResponse({ error: "Unable to delete build." }, 500);
    }
}
