import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { HARDWARE_CATEGORIES } from "../../src/lib/hardware/schema.js";
import { priceApprovalKey } from "../../src/lib/hardware/catalogue-projection.mjs";
import { validOffer, validateRecord } from "./validate-record.mjs";

const input = new URL("../../data/hardware/new/", import.meta.url);
const output = new URL("../../data/hardware/final/", import.meta.url);
const inputs = (await readdir(input)).filter((file) => file.toLowerCase().endsWith(".json")).sort();
const records = new Map();
const research = {};
const gamingIndices = {};
const graphicsLinks = new Map();
const suppliedSupport = [];
const observations = [];
const unmatchedEvidence = [];
const errors = [];

for (const file of inputs) {
    const batch = JSON.parse(await readFile(new URL(file, input), "utf8"));
    const { records: rows, ...metadata } = Array.isArray(batch) ? { records: batch } : batch;
    if (!Array.isArray(rows)) throw new Error(`Missing records in ${file}`);
    research[file] = metadata;
    for (const record of rows) {
        if (records.has(record.id) && !isDeepStrictEqual(records.get(record.id), record)) {
            throw new Error(`Conflicting records share ID ${record.id} in ${file}`);
        }
        if (!HARDWARE_CATEGORIES.includes(record.category)) throw new Error(`Unknown category in ${file}`);
        records.set(record.id, record);
    }
    for (const { cpuId, integratedGraphicsId } of metadata.cpuIntegratedGraphicsLinks ?? []) {
        if (graphicsLinks.has(cpuId) && graphicsLinks.get(cpuId) !== integratedGraphicsId) {
            throw new Error(`Conflicting iGPU links for ${cpuId}`);
        }
        graphicsLinks.set(cpuId, integratedGraphicsId);
    }
    suppliedSupport.push(...(metadata.motherboardSupport ?? []).flatMap((row) => row.verifiedLinks));
    observations.push(...(metadata.observations ?? []), ...(metadata.priceReview ?? []));
}

const categories = Object.fromEntries(HARDWARE_CATEGORIES.map((category) => [
    category, [...records.values()].filter((record) => record.category === category)
        .sort((a, b) => a.id.localeCompare(b.id))
]));
for (const [category, entries] of Object.entries(categories)) {
    if (!entries.length) errors.push(`Missing hardware category: ${category}`);
}

for (const [cpuId, gpuId] of graphicsLinks) {
    const cpu = records.get(cpuId);
    if (cpu?.category !== "cpu" || (gpuId !== null &&
        (records.get(gpuId)?.category !== "vgpu" || cpu.specifications.hasIntegratedGraphics !== true))) {
        errors.push(`Invalid iGPU mapping: ${cpuId} -> ${gpuId}`);
        continue;
    }
    if (cpu.specifications.integratedGraphicsId && cpu.specifications.integratedGraphicsId !== gpuId) {
        errors.push(`Conflicting embedded iGPU mapping: ${cpuId}`);
    }
    cpu.specifications.integratedGraphicsId = gpuId;
}
for (const cpu of categories.cpu) {
    const { integratedGraphicsId, hasIntegratedGraphics } = cpu.specifications;
    if (integratedGraphicsId !== null &&
        (hasIntegratedGraphics !== true || records.get(integratedGraphicsId)?.category !== "vgpu")) {
        errors.push(`Broken iGPU reference: ${cpu.id}`);
    }
}

const supportByCpu = new Map(categories.cpu.map((cpu) => [cpu.id, new Map()]));
function addSupport(link) {
    const board = records.get(link.motherboardId);
    const cpu = records.get(link.cpuId);
    if (!board || !cpu) {
        unmatchedEvidence.push(link);
        return;
    }
    const source = new URL(link.sourceUrl);
    if (board.category !== "motherboard" || cpu.category !== "cpu" ||
        !cpu.specifications.socket || cpu.specifications.socket !== board.specifications.socket ||
        source.protocol !== "https:" || source.username || source.password ||
        !/(^|\.)(asus\.com|aorus\.com|gigabyte\.com|msi\.com)$/.test(source.hostname) ||
        !Number.isFinite(Date.parse(link.verifiedAt)) || !link.listedCpu) {
        errors.push(`Invalid motherboard support evidence: ${link.cpuId}/${link.motherboardId}`);
        return;
    }
    const key = JSON.stringify([link.motherboardId, link.boardRevision, link.cpuStepping,
        link.minimumBios, link.manufacturerBiosRequirement, link.sourceUrl]);
    supportByCpu.get(cpu.id).set(key, link);
}
for (const link of suppliedSupport) addSupport(link);
for (const board of categories.motherboard) {
    const url = board.specifications.cpuSupportListUrl;
    const evidence = board.sources.find((source) =>
        source.url === url && source.fields.includes("specifications.supportedCpuIds") && source.verifiedAt);
    for (const cpuId of board.specifications.supportedCpuIds) {
        const detailedLinks = supportByCpu.get(cpuId);
        if ([...(detailedLinks?.values() ?? [])].some((link) => link.motherboardId === board.id)) continue;
        const link = {
            cpuId, motherboardId: board.id, sourceUrl: url,
            verifiedAt: evidence?.verifiedAt ?? null, listedCpu: records.get(cpuId)?.model ?? cpuId,
            minimumBios: null, manufacturerBiosRequirement: null, boardRevision: null, cpuStepping: null
        };
        if (evidence) addSupport(link);
        else unmatchedEvidence.push(link);
    }
}

const coverage = categories.cpu.map(({ id, specifications: { socket } }) => {
    const verifiedLinks = [...supportByCpu.get(id).values()];
    return {
        cpuId: id, socket, verifiedLinks,
        socketCandidates: socket ? categories.motherboard.filter((board) => board.specifications.socket === socket)
            .map((board) => board.id) : [],
        status: verifiedLinks.length ? "verified" : "unverified"
    };
});
const boardSelectionStatus = Object.fromEntries(categories.motherboard.map((board) => {
    const supported = coverage.filter((row) => row.verifiedLinks.some((link) => link.motherboardId === board.id));
    board.specifications.supportedCpuIds = supported.map((row) => row.cpuId);
    // These are catalogue-scoped links rather than a complete manufacturer support list.
    board.specifications.cpuSupportListComplete = false;
    return [board.id, {
        readyForSelection: true,
        compatibilityStatus: supported.length ? "partially-verified" : "unverified",
        verifiedCpuCount: supported.length
    }];
}));
const activeMotherboardIds = Object.keys(boardSelectionStatus);

const offerCandidates = new Map();
const suppliedPrices = {};
const pending = [];
for (const record of records.values()) {
    if (record.benchmarks?.gamingIndex) {
        gamingIndices[record.id] = record.benchmarks.gamingIndex;
        delete record.benchmarks.gamingIndex;
    }
    if (!record.pricing) continue;
    suppliedPrices[record.id] = record.pricing;
    offerCandidates.set(record.id, new Map());
    observations.push(...record.pricing.offers.map((offer) => ({
        hardwareId: record.id, category: record.category, offer
    })));
}
for (const observation of observations) {
    const { hardwareId, category, offer } = observation;
    const candidates = offerCandidates.get(hardwareId);
    if (category !== records.get(hardwareId)?.category || !candidates || !offer) continue;
    const normalized = { ...offer, availability: offer.availability?.replaceAll("_", "-") };
    if (!validOffer(normalized, true)) {
        pending.push(observation);
        continue;
    }
    const key = priceApprovalKey({ hardwareId, category, ...normalized });
    candidates.set(key, normalized);
}
for (const [id, candidates] of offerCandidates) {
    const record = records.get(id);
    const offers = [...candidates.values()];
    const prices = offers.filter((offer) => offer.availability === "in-stock").map((offer) => offer.price);
    const latestCheck = [record.pricing.lastCheckedAt, ...offers.map((offer) => offer.checkedAt)]
        .filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
    record.pricing = {
        ...record.pricing,
        offers,
        minPrice: prices.length ? Math.min(...prices) : null,
        maxPrice: prices.length ? Math.max(...prices) : null,
        availability: prices.length ? "in-stock" : record.pricing.availability.replaceAll("_", "-"),
        lastCheckedAt: latestCheck
    };
}
for (const record of records.values()) validateRecord(record, errors, {}, { research: true });

const report = {
    schemaVersion: 2,
    seedReady: false,
    dataReuseVerified: false,
    priceApprovalComplete: false,
    validationPassed: errors.length === 0,
    inputs,
    categories: Object.fromEntries(Object.entries(categories).map(([category, entries]) => [
        category, {
            records: entries.length,
            gScore: entries.filter((record) => record.benchmarks?.normalized.gamingScore != null).length,
            pScore: entries.filter((record) => record.benchmarks?.normalized.productivityScore != null).length,
            measurements: entries.reduce((total, record) => total + (record.benchmarks?.measurements.length ?? 0), 0),
            priced: entries.filter((record) => record.pricing?.minPrice != null).length,
            withOffers: entries.filter((record) => record.pricing?.offers.length > 0).length
        }
    ])),
    verifiedCpuCount: coverage.filter((row) => row.verifiedLinks.length).length,
    cpusWithoutVerifiedMotherboard: coverage.filter((row) => !row.verifiedLinks.length).map((row) => row.cpuId),
    boardsWithVerifiedLinks: Object.values(boardSelectionStatus).filter((status) => status.verifiedCpuCount).length,
    unmatchedSupportEvidence: unmatchedEvidence.length,
    integratedGraphicsLinks: categories.cpu.filter((cpu) => cpu.specifications.integratedGraphicsId !== null).length,
    errors
};
if (errors.length) throw new Error(errors.join("\n"));

await mkdir(output, { recursive: true });
const outputs = {
    ...categories,
    "motherboard-cpu-support": { seedReady: false, activeMotherboardIds, boardSelectionStatus, coverage },
    "price-approval-decisions": { seedReady: false, decisions: [] },
    "research-provenance": {
        approvedForProduction: false, gamingIndices, suppliedPrices, pending,
        unmatchedSupportEvidence: unmatchedEvidence, batches: research
    },
    "validation-report": report
};
for (const [name, value] of Object.entries(outputs)) {
    await writeFile(new URL(`${name}.json`, output), `${JSON.stringify(value, null, 2)}\n`);
}
console.log(JSON.stringify(report, null, 2));
