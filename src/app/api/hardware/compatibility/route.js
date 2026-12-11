import { isCatalogueAvailable } from "@/server/repositories/hardware.repository";
import { NextResponse } from "next/server";

import { getSession } from "@/server/auth/session";
import { getHardwareById } from "@/server/services/hardware.service";
import { getCpuSupport } from "@/server/services/compatibility.service";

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
        const cpuId = params.get("cpu");
        const motherboardId = params.get("motherboard");
        const validId = /^[a-z0-9-]{1,150}$/;

        if (!validId.test(cpuId ?? "") || !validId.test(motherboardId ?? "")) {
            return respond({ error: "Invalid component IDs" }, 400);
        }

        const [cpu, motherboard] = await Promise.all([
            getHardwareById("cpu", cpuId),
            getHardwareById("motherboard", motherboardId)
        ]);

        if (!cpu || !motherboard) {
            return respond({ error: "Component not found" }, 404);
        }

        const support = await getCpuSupport(cpuId, motherboardId);
        return respond(support);
    } catch {
        return respond({ error: "Unable to verify CPU support" }, 500);
    }
}
