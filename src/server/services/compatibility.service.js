import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { firestoreHardware, hardwareProvider } from "@/server/repositories/hardware.repository";

let supportCache = null;

async function loadSupport() {
    if (supportCache) {
        return supportCache;
    }

    const filePath = path.join(
        process.cwd(),
        "data",
        "hardware",
        "final",
        "motherboard-cpu-support.json"
    );
    const file = await readFile(filePath, "utf8");
    const data = JSON.parse(file);

    if (!Array.isArray(data.coverage)) {
        throw new Error("Invalid CPU support mapping");
    }

    supportCache = data.coverage;
    return supportCache;
}

export async function getCpuSupport(cpuId, motherboardId, catalogue = null) {
    const cpu = hardwareProvider() === "firestore"
        ? await firestoreHardware.getCpuSupport(cpuId, catalogue)
        : (await loadSupport()).find((entry) => entry.cpuId === cpuId);
    const links = (cpu?.verifiedLinks ?? []).filter((link) =>
        link.cpuId === cpuId && link.motherboardId === motherboardId
    );

    if (!links.length) {
        return {
            status: "unverified",
            minimumBiosVersions: [],
            revisionRequirements: []
        };
    }

    const revisionRequirements = new Map();

    for (const link of links) {
        const minimumBios = link.minimumBios || link.manufacturerBiosRequirement || null;
        const requirement = {
            boardRevision: link.boardRevision ?? null,
            minimumBios,
            sourceUrl: link.sourceUrl ?? null
        };
        const key = JSON.stringify(requirement);
        revisionRequirements.set(key, requirement);
    }

    return {
        status: "verified",
        minimumBiosVersions: [
            ...new Set([...revisionRequirements.values()]
                .map((item) => item.minimumBios)
                .filter(Boolean))
        ],
        revisionRequirements: [...revisionRequirements.values()]
    };
}
