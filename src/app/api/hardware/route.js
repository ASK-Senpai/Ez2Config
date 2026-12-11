import { isCatalogueAvailable } from "@/server/repositories/hardware.repository";
import { NextResponse } from "next/server";

import { getSession } from "@/server/auth/session";

import {
    categories,
    getHardwareById,
    getHardwareList
} from "@/server/services/hardware.service";

function respond(data, status = 200) {
    return NextResponse.json(data, {
        status,
        headers: {
            "Cache-Control": "private, no-store"
        }
    });
}

export async function GET(request) {
    try {
        const session = await getSession();

        if (!session) {
            return respond({ error: "Unauthorized" }, 401);
        }

        if (!(await isCatalogueAvailable())) {
            return respond({ error: "Hardware catalogue unavailable" }, 503);
        }

        const params = request.nextUrl.searchParams;
        const category = params.get("category");
        const id = params.get("id");
        const search = params.get("search") ?? "";
        const page = Number(params.get("page") ?? 1);
        const limit = Number(params.get("limit") ?? 20);

        if (!categories.includes(category)) {
            return respond({ error: "Invalid category" }, 400);
        }

        if (
            search.length > 100 ||
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 10000 ||
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 50
        ) {
            return respond({ error: "Invalid search parameters" }, 400);
        }

        if (id !== null) {
            if (!/^[a-z0-9-]{1,150}$/.test(id)) {
                return respond({ error: "Invalid component ID" }, 400);
            }

            const item = await getHardwareById(category, id);

            if (!item) {
                return respond({ error: "Component not found" }, 404);
            }

            return respond({ item });
        }

        if (category === "vgpu") {
            return respond({
                error: "Integrated graphics cannot be selected directly"
            }, 400);
        }

        const result = await getHardwareList(category, search, page, limit);

        return respond(result);
    } catch {
        return respond({ error: "Unable to load hardware" }, 500);
    }
}
