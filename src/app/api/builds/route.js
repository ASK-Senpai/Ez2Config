import { isCatalogueAvailable } from "@/server/repositories/hardware.repository";
import { getSession } from "@/server/auth/session";
import { isValidOrigin } from "@/server/auth/origin";
import { createBuild, buildRepository } from "@/server/services/build-v2.service";
import { privateResponse, readBuildBody } from "@/server/http/build-request";
import { getHardwareById } from "@/server/services/hardware.service";

export async function GET(request) {
    const session = await getSession();
    if (!session) return privateResponse({ error: "Unauthorized" }, 401);
    const page = Number(request.nextUrl.searchParams.get("page") ?? 1);
    const limit = Number(request.nextUrl.searchParams.get("limit") ?? 20);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
        return privateResponse({ error: "Invalid pagination." }, 400);
    }
    try {
        const result = await buildRepository.list(session.uid, { page, limit });
        if (request.nextUrl.searchParams.get("view") !== "cards") {
            return privateResponse({ ...result, items: result.items.map(({ userId: _owner, ...build }) => build) });
        }
        const catalogueAvailable = await isCatalogueAvailable();
        const lookups = new Map();
        async function componentNames(build) {
            const named = await Promise.all(Object.entries(build.components ?? {}).map(async ([category, id]) => {
                if (!id) return [category, null];
                const savedName = build.componentNames?.[category];
                if (savedName || !catalogueAvailable) return [category, savedName ?? null];
                const key = `${category}:${id}`;
                if (!lookups.has(key)) lookups.set(key, getHardwareById(category, id).catch(() => null));
                return [category, (await lookups.get(key))?.name ?? null];
            }));
            return Object.fromEntries(named);
        }
        const items = await Promise.all(result.items.map(async ({ userId: _owner, ...build }) => ({
            ...build, componentNames: await componentNames(build)
        })));
        return privateResponse({ ...result, items });
    } catch {
        return privateResponse({ error: "Unable to load builds." }, 500);
    }
}

export async function POST(request) {
    const session = await getSession();
    if (!session) return privateResponse({ error: "Unauthorized" }, 401);
    if (!(await isCatalogueAvailable())) return privateResponse({ error: "Build storage unavailable" }, 503);
    if (!isValidOrigin(request)) return privateResponse({ error: "Invalid request origin." }, 403);
    const parsed = await readBuildBody(request);
    if (parsed.error) return privateResponse({ error: parsed.error }, parsed.status);
    const allowed = new Set(["name", "status", "components", "analysisOptions", "acknowledgeWarnings"]);
    if (Object.keys(parsed.body).some((key) => !allowed.has(key))) return privateResponse({ error: "Invalid fields." }, 400);
    if (parsed.body.name !== undefined && typeof parsed.body.name !== "string") return privateResponse({ error: "Invalid build name." }, 400);
    if (parsed.body.acknowledgeWarnings !== undefined && typeof parsed.body.acknowledgeWarnings !== "boolean") return privateResponse({ error: "Invalid warning acknowledgement." }, 400);
    try {
        const result = await createBuild(session.uid, parsed.body);
        if (result.requiresAcknowledgement) return privateResponse({ requiresAcknowledgement: true, warnings: result.warnings, error: "Acknowledge the listed compatibility warnings to complete this build." }, 422);
        const { userId: _owner, ...build } = result;
        return privateResponse({ build }, 201);
    } catch {
        return privateResponse({ error: "Unable to save build. Check the selected components and completion requirements." }, 422);
    }
}
