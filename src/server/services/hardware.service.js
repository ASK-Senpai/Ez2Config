import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import { cache } from "react";
import { componentValueRatings, createValueDistribution, summarizeRecordedPrices } from "@/lib/hardware/analysis/value";
import { projectBenchmarkMeasurements, publicComponent } from "@/lib/hardware/catalogue-projection.mjs";
import { firestoreHardware, hardwareProvider } from "@/server/repositories/hardware.repository";
import {
    activeGraphicsRelease, graphicsBenchmarkSources, graphicsCategories, hasApprovedGraphicsBenchmarks
} from "@/server/repositories/graphics-benchmark-release";

export const categories = [
    "cpu",
    "gpu",
    "motherboard",
    "ram",
    "storage",
    "psu",
    "vgpu"
];

const datasetCache = new Map();
let researchPromise;

const licensedCpuMethods = {
    gaming: "fpshq-cpu-gaming-2026.10.10-div10-v1",
    productivity: "blender-cycles-4.5.0-cpu-v1-c6ff025790e6-a2eb802906-amd-ryzen-7800x3d"
};

function licensedCpuData(item, gamingIndex) {
    const normalized = {};
    const sources = [];
    if (item.category !== "cpu") return { normalized, sources };
    const original = item.benchmarks?.normalized;
    if (gamingIndex?.scoreVersion === licensedCpuMethods.gaming
        && gamingIndex.normalizedValue === original?.gamingScore) {
        normalized.gamingScore = original.gamingScore;
        normalized.gamingScoreVersion = licensedCpuMethods.gaming;
        sources.push({
            publisher: "FPSHQ CPU ranking · CC BY 4.0 · via GameIntelLab · rescaled by EZConfig",
            url: "https://fpshq.com/en/data/cpu-rating/",
            verifiedAt: null
        });
    }
    if (original?.scoreVersion === licensedCpuMethods.productivity
        && item.benchmarks.measurements?.length
        && item.benchmarks.measurements.every((entry) => entry.testConfiguration?.sourceId === "blender-open-data"
            && entry.sourceUrl?.startsWith("https://opendata.blender.org/"))) {
        normalized.productivityScore = original.productivityScore;
        normalized.productivityScoreVersion = licensedCpuMethods.productivity;
        sources.push({ publisher: "Blender Open Data · CC0 1.0", url: "https://opendata.blender.org/download/", verifiedAt: null });
    }
    return { normalized, sources };
}

async function readJson(filePath) {
    const file = await readFile(filePath, "utf8");
    return JSON.parse(file);
}

async function loadResearch() {
    researchPromise ??= readJson(path.join(
        process.cwd(), "data", "hardware", "final", "research-provenance.json"
    )).catch((error) => {
        researchPromise = undefined;
        throw error;
    });
    return researchPromise;
}

function projectHardware(item, research, restricted, metadata, researchMode) {
    const approvedGraphics = restricted && hasApprovedGraphicsBenchmarks(item, metadata);
    const researchBenchmarks = restricted && researchMode && !approvedGraphics
        && (item.category === "cpu" || graphicsCategories.includes(item.category));
    const component = publicComponent(item, null, {
        includeMeasurements: !restricted || approvedGraphics || researchBenchmarks
    });
    const gamingIndex = research?.gamingIndices?.[item.id] ?? item.gamingIndex;
    const normalized = component.benchmarks.normalized;
    if (gamingIndex?.scoreVersion && !normalized.gamingScoreVersion
        && gamingIndex.normalizedValue === normalized.gamingScore) {
        normalized.gamingScoreVersion = gamingIndex.scoreVersion;
    }
    if (restricted) {
        component.pricing = summarizeRecordedPrices(component);
        if (approvedGraphics || researchBenchmarks) {
            const sources = new Map(graphicsBenchmarkSources(item).map((source) => [source.url, source]));
            for (const { testId, sourceUrl } of component.benchmarks.measurements) {
                if (sourceUrl && !sources.has(sourceUrl)) sources.set(sourceUrl, { publisher: testId, url: sourceUrl });
            }
            return { ...component, approvedForProduction: false, researchRestricted: true,
                researchBenchmarks, sources: [...sources.values()] };
        }
        const { normalized, sources } = licensedCpuData(item, gamingIndex);
        component.benchmarks = {
            normalized,
            ...(normalized.productivityScore != null ? { measurements: projectBenchmarkMeasurements(item) } : {})
        };
        return { ...component, sources, approvedForProduction: false, researchRestricted: true };
    }
    return {
        ...component,
        ...(research && item.category === "cpu" ? { researchBenchmarks: true } : {}),
        approvedForProduction: research ? false : item.approvedForProduction ?? null
    };
}

function isResearchRestricted(category, metadata) {
    return metadata ? metadata.visibility === "private-research" : graphicsCategories.includes(category);
}

async function loadCategory(category) {
    if (!categories.includes(category)) {
        throw new Error("Invalid hardware category");
    }

    if (hardwareProvider() === "firestore") {
        const metadata = await firestoreHardware.getCatalogueMetadata();
        return {
            records: await firestoreHardware.listCategory(category, metadata),
            selectableMotherboardIds: new Set(metadata.activeMotherboardIds),
            research: null, version: metadata.version, metadata
        };
    }

    if (datasetCache.has(category)) {
        return datasetCache.get(category);
    }

    const filePath = path.join(
        process.cwd(),
        "data",
        "hardware",
        "final",
        `${category}.json`
    );

    const data = await readJson(filePath);
    const records = Array.isArray(data)
        ? data
        : data.records ?? data.items ?? data.components;

    if (!Array.isArray(records)) {
        throw new Error("Invalid hardware dataset");
    }

    const research = await loadResearch();

    let selectableMotherboardIds = null;

    if (category === "motherboard") {
        const mappingPath = path.join(
            process.cwd(),
            "data",
            "hardware",
            "final",
            "motherboard-cpu-support.json"
        );
        const mapping = await readJson(mappingPath);
        const activeIds = mapping.activeMotherboardIds;
        const statuses = mapping.boardSelectionStatus;

        if (
            mapping.seedReady !== false ||
            !Array.isArray(activeIds) ||
            activeIds.length === 0 ||
            new Set(activeIds).size !== activeIds.length ||
            !statuses ||
            typeof statuses !== "object"
        ) {
            throw new Error("Motherboard eligibility could not be established");
        }

        const recordIds = new Set(records.map((record) => record.id));
        const selectableIds = Object.entries(statuses)
            .filter(([, status]) => status?.readyForSelection === true)
            .map(([id]) => id)
            .sort();

        if (JSON.stringify([...activeIds].sort()) !== JSON.stringify(selectableIds)) {
            throw new Error("Motherboard eligibility could not be established");
        }

        for (const id of activeIds) {
            const status = statuses[id];
            const board = records.find((record) => record.id === id);

            if (
                !recordIds.has(id) ||
                status?.readyForSelection !== true ||
                !Number.isInteger(status.verifiedCpuCount) ||
                status.verifiedCpuCount < 0 ||
                !Array.isArray(board?.specifications?.supportedCpuIds) ||
                board.specifications.supportedCpuIds.length !== status.verifiedCpuCount
            ) {
                throw new Error("Motherboard eligibility could not be established");
            }
        }

        selectableMotherboardIds = new Set(activeIds);
    }

    const loaded = { records, selectableMotherboardIds, research };
    datasetCache.set(category, loaded);

    return loaded;
}

function isSelectable(item, category, selectableMotherboardIds) {
    if (category === "vgpu" || item.category === "vgpu") {
        return false;
    }

    if (category === "motherboard") {
        return selectableMotherboardIds?.has(item.id) === true;
    }

    return item.category === category;
}

const projectedCategories = new Map();

export const getCatalogueCategory = cache(async function getCatalogueCategory(category) {
    const loaded = await loadCategory(category);
    const restricted = isResearchRestricted(category, loaded.metadata);
    const researchMode = process.env.HARDWARE_RESEARCH_MODE === "true";
    const version = loaded.version ?? "local-final-v2";
    const releaseId = activeGraphicsRelease(loaded.metadata)?.id ?? null;
    const previous = projectedCategories.get(category);
    if (previous?.version === version && previous.restricted === restricted && previous.researchMode === researchMode
        && previous.releaseId === releaseId && previous.sourceRecords === loaded.records) return previous.records;

    const rows = loaded.records.filter((item) =>
        category === "vgpu" ? item.category === category : isSelectable(item, category, loaded.selectableMotherboardIds));
    const records = rows.map((item) => ({
        ...projectHardware(item, loaded.research, restricted, loaded.metadata, researchMode),
        launchYear: item.launchYear ?? null,
        searchTokens: item.searchTokens ?? []
    }));
    if (["cpu", "gpu"].includes(category)) {
        const references = createValueDistribution(records);
        for (const item of records) item.valueRatings = componentValueRatings(item, references, version);
    }
    projectedCategories.set(category, { version, restricted, researchMode, releaseId, sourceRecords: loaded.records, records });
    return records;
});

export async function getHardwareById(category, id) {
    if (!categories.includes(category) || typeof id !== "string" || !/^[a-z0-9-]{1,150}$/.test(id)) return null;
    return (await getCatalogueCategory(category)).find((item) => item.id === id) ?? null;
}

// Resolve selected records without building the full category value distribution.
export async function getSelectedHardwareById(category, id, catalogue = null, { allowResearch = true } = {}) {
    if (!categories.includes(category) || typeof id !== "string" || !/^[a-z0-9-]{1,150}$/.test(id)) return null;

    let item;
    let research;
    let metadata;
    if (hardwareProvider() === "firestore") {
        metadata = catalogue ?? await firestoreHardware.getCatalogueMetadata();
        item = await firestoreHardware.getHardwareById(category, id, metadata);
    } else {
        const loaded = await loadCategory(category);
        item = loaded.records.find((record) => record.id === id &&
            (category === "vgpu" ? record.category === category
                : isSelectable(record, category, loaded.selectableMotherboardIds)));
        research = loaded.research;
    }
    if (!item) return null;

    const restricted = isResearchRestricted(category, metadata) || (!allowResearch && Boolean(research));
    const projected = projectHardware(item, research, restricted, metadata,
        allowResearch && process.env.HARDWARE_RESEARCH_MODE === "true");
    return { ...projected, launchYear: item.launchYear ?? null, sources: projected.sources ?? item.sources ?? [] };
}

export async function getCatalogueComponentDetails(category, id) {
    const item = await getHardwareById(category, id);
    if (!item || item.researchRestricted) return item;
    const { records } = await loadCategory(category);
    const raw = records.find((record) => record.id === id);
    const sources = (raw?.sources ?? []).map(({ publisher, url, verifiedAt }) => ({ publisher, url, verifiedAt }));
    for (const measurement of raw?.benchmarks?.measurements ?? []) {
        if (!sources.some((source) => source.url === measurement.sourceUrl)) {
            sources.push({ publisher: measurement.testId, url: measurement.sourceUrl, verifiedAt: measurement.collectedAt });
        }
    }
    return { ...item, sources: sources.filter(({ url }) => /^https:\/\//.test(url ?? "")) };
}

export function matchesHardwareSearch(item, value) {
    const text = [item.name, item.brand, item.model, ...item.searchTokens].filter(Boolean).join(" ").toLowerCase();
    return value.toLowerCase().trim().split(/\s+/).every((word) => text.includes(word));
}

export async function getHardwareList(category, search = "", page = 1, limit = 20) {
    const filtered = (await getCatalogueCategory(category)).filter((item) => matchesHardwareSearch(item, search));
    const start = (page - 1) * limit;
    return { items: filtered.slice(start, start + limit), total: filtered.length, page, limit,
        totalPages: Math.ceil(filtered.length / limit) };
}

export async function getCatalogueMetadata() {
    if (hardwareProvider() === "firestore") return firestoreHardware.getCatalogueMetadata();
    const entries = await Promise.all(categories.map(async (category) => [category, (await getCatalogueCategory(category)).length]));
    return { schemaVersion: 2, source: "local", counts: Object.fromEntries(entries), published: false };
}
