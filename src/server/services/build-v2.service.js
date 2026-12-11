import "server-only";

import { checkCompatibility } from "@/lib/hardware/compatibility";
import { analyzeBuild } from "@/lib/hardware/analysis";
import { BUILDER_CATEGORIES } from "@/lib/hardware/schema";
import { getHardwareById } from "@/server/services/hardware.service";
import { getCpuSupport } from "@/server/services/compatibility.service";
import { buildRepository } from "@/server/repositories/build.repository";
import { isCatalogueAvailable } from "@/server/repositories/hardware.repository";

const defaults = { resolution: "1080p", preset: "high" };
const validResolutions = ["1080p", "1440p", "2160p"];
const validPresets = ["low", "medium", "high", "ultra"];
const essentialUnknowns = new Set([
    "CPU_SOCKET_UNKNOWN", "CPU_SUPPORT_UNKNOWN", "RAM_TYPE_UNKNOWN", "RAM_TYPE_MISMATCH",
    "RAM_CAPACITY_UNKNOWN", "RAM_SLOTS_UNKNOWN", "CPU_RAM_TYPE_UNKNOWN", "CPU_RAM_TYPE_MISMATCH",
    "CPU_RAM_CAPACITY", "STORAGE_INTERFACE_UNKNOWN", "SATA_UNKNOWN", "SATA_UNSUPPORTED",
    "M2_DETAILS", "M2_UNSUPPORTED", "PSU_REQUIREMENT_UNKNOWN", "GPU_SLOT_UNKNOWN",
    "GPU_SLOT_MISSING", "GRAPHICS_MISSING", "GRAPHICS_UNKNOWN"
]);

function validateSelections(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid build.");
    if (Object.keys(input).some((key) => !BUILDER_CATEGORIES.includes(key))) throw new Error("Invalid component category.");
    const components = {};
    for (const category of BUILDER_CATEGORIES) {
        const id = input[category] ?? null;
        if (id !== null && (typeof id !== "string" || !/^[a-z0-9-]{1,150}$/.test(id))) {
            throw new Error(`Invalid ${category} selection.`);
        }
        components[category] = id;
    }
    return components;
}

function validateOptions(input = {}) {
    if (!input || typeof input !== "object" || Array.isArray(input)
        || Object.keys(input).some((key) => !["resolution", "preset"].includes(key))) {
        throw new Error("Invalid analysis options.");
    }
    const options = { ...defaults, ...input };
    if (!validResolutions.includes(options.resolution) || !validPresets.includes(options.preset)) {
        throw new Error("Invalid analysis options.");
    }
    return options;
}

export async function validateBuild(userId, input, {
    complete = false, acknowledgeWarnings = false, retainedIds = {}
} = {}) {
    if (!userId || !(await isCatalogueAvailable())) throw new Error("Build validation unavailable.");
    const ids = validateSelections(input.components ?? input);
    const resolved = await Promise.all(BUILDER_CATEGORIES.filter((category) => ids[category]).map(async (category) => {
        const item = await getHardwareById(category, ids[category]);
        if (!item && (complete || retainedIds[category] !== ids[category])) {
            throw new Error(`Invalid or unavailable ${category} selection.`);
        }
        return [category, item];
    }));
    const components = Object.fromEntries(resolved);
    const unavailable = Object.fromEntries(resolved
        .filter(([, item]) => !item)
        .map(([category]) => [category, ids[category]]));

    const options = validateOptions(input.analysisOptions);
    let integratedGraphics = null;
    if (components.cpu?.specifications?.hasIntegratedGraphics === true) {
        const id = components.cpu.specifications.integratedGraphicsId;
        if (id) integratedGraphics = await getHardwareById("vgpu", id);
        if (complete && !components.gpu && !integratedGraphics) {
            throw new Error("The processor's integrated graphics profile could not be resolved.");
        }
    }

    const support = components.cpu && components.motherboard
        ? await getCpuSupport(components.cpu.id, components.motherboard.id)
        : null;
    const compatibility = checkCompatibility(components, support);
    const analysis = analyzeBuild(components, integratedGraphics, { ...options, compatibility });

    let warnings = [];
    if (complete) {
        const missing = ["cpu", "motherboard", "ram", "storage", "psu"].filter((key) => !components[key]);
        if (!components.gpu && components.cpu?.specifications?.hasIntegratedGraphics !== true) missing.push("usable graphics device");
        if (missing.length) throw new Error(`Complete build requires: ${missing.join(", ")}.`);
        if (compatibility.issues.some((item) => item.severity === "error")) throw new Error("Build has critical compatibility errors.");
        if (compatibility.issues.some((item) => item.severity === "unverified" && essentialUnknowns.has(item.code))) {
            throw new Error("Essential compatibility checks are unverified.");
        }
        warnings = compatibility.issues.filter((item) => item.severity === "warning" || item.severity === "unverified");
        if (warnings.length && !acknowledgeWarnings) {
            return { components, ids, options, compatibility, analysis, warnings, requiresAcknowledgement: true };
        }
    }

    return { components, ids, options, compatibility, analysis, unavailable, warnings, requiresAcknowledgement: false };
}

function buildRecord(userId, name, status, validated, previous = null) {
    const now = new Date().toISOString();
    const pricing = validated.analysis.pricing;
    return {
        schemaVersion: 2,
        id: previous?.id,
        userId,
        name,
        status,
        components: validated.ids,
        componentNames: Object.fromEntries(BUILDER_CATEGORIES.filter((category) =>
            validated.ids[category] && (validated.components[category]?.name
                || previous?.components[category] === validated.ids[category] && previous?.componentNames?.[category])
        ).map((category) => [category, validated.components[category]?.name ?? previous.componentNames[category]])),
        analysisOptions: validated.options,
        analysisVersion: validated.analysis.version,
        compatibilityStatus: validated.compatibility.status,
        acknowledgedWarnings: validated.warnings.map(({ code, message }) => ({ code, message })),
        pricingSnapshot: {
            currency: "INR",
            knownMinimum: pricing.knownMinimum,
            knownMaximum: pricing.knownMaximum,
            missingPrices: pricing.missingPrices.map((item) => item.id),
            calculatedAt: now
        },
        createdAt: previous?.createdAt ?? now,
        updatedAt: now
    };
}

export async function createBuild(userId, input) {
    if (input.status !== undefined && !["draft", "completed"].includes(input.status)) throw new Error("Invalid build status.");
    const status = input.status ?? "draft";
    const validated = await validateBuild(userId, input, { complete: status === "completed", acknowledgeWarnings: input.acknowledgeWarnings === true });
    if (validated.requiresAcknowledgement) return validated;
    const name = typeof input.name === "string" ? input.name.trim() : "Untitled build";
    if (!name || name.length > 80) throw new Error("Enter a build name of 1 to 80 characters.");
    return buildRepository.create(userId, buildRecord(userId, name, status, validated));
}

export async function updateBuild(userId, id, input) {
    const existing = await buildRepository.get(userId, id);
    if (!existing) return null;
    const name = input.name === undefined ? existing.name : input.name.trim();
    if (!name || name.length > 80) throw new Error("Enter a build name of 1 to 80 characters.");
    if (Object.keys(input).length === 1 && Object.hasOwn(input, "name")) {
        return buildRepository.update(userId, id, { name }, existing.updatedAt);
    }
    const status = input.status ?? existing.status;
    if (!["draft", "completed"].includes(status)) throw new Error("Invalid build status.");
    const merged = {
        components: input.components ?? existing.components,
        analysisOptions: input.analysisOptions ?? existing.analysisOptions
    };
    const validated = await validateBuild(userId, merged, {
        complete: status === "completed",
        acknowledgeWarnings: input.acknowledgeWarnings === true,
        retainedIds: existing.components
    });
    if (validated.requiresAcknowledgement) return validated;
    const record = buildRecord(userId, name, status, validated, existing);
    return buildRepository.update(userId, id, record, existing.updatedAt);
}

export async function getBuildReport(userId, id, analysisOptions = null) {
    const saved = await buildRepository.get(userId, id);
    if (!saved) return null;
    const validated = await validateBuild(userId, {
        ...saved,
        analysisOptions: analysisOptions ?? saved.analysisOptions
    }, { retainedIds: saved.components });
    const { userId: _owner, ...publicSaved } = saved;
    return { saved: publicSaved, ...validated };
}

export { buildRepository };
