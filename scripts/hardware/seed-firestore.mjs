import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { parseArgs, isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { HARDWARE_CATEGORIES } from "../../src/lib/hardware/schema.js";
import { priceApprovalKey, publicComponent } from "../../src/lib/hardware/catalogue-projection.mjs";
import { validateRecord } from "./validate-record.mjs";

const root = new URL("../../", import.meta.url);
const read = async (file) => JSON.parse(await readFile(new URL(file, root), "utf8"));
const validId = (id) => typeof id === "string" && /^[a-z0-9-]{1,150}$/.test(id);
const validDate = (date) => typeof date === "string" && Number.isFinite(Date.parse(date));
const validationReportPath = "data/hardware/final/validation-report.json";

function requireValid(condition, message) {
    if (!condition) throw new Error(message);
}

function canPublish(report) {
    return report.seedReady === true && report.dataReuseVerified === true
        && report.priceApprovalComplete === true;
}

function safeUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password;
    } catch {
        return false;
    }
}

export function batchWrites(writes) {
    const batches = [];
    let batch = [];
    let bytes = 0;
    for (const write of writes) {
        const size = Buffer.byteLength(JSON.stringify(write), "utf8");
        requireValid(size <= 800 * 1024, `Document exceeds safe size budget: ${write.path}`);
        if (batch.length === 100 || bytes + size > 6 * 1024 * 1024) {
            batches.push(batch);
            batch = [];
            bytes = 0;
        }
        batch.push(write);
        bytes += size;
    }
    if (batch.length) batches.push(batch);
    return batches;
}

export async function planSeed(version) {
    const report = await read(validationReportPath);
    requireValid(canPublish(report),
        "Apply blocked. Dataset, reuse permissions and pricing decisions must all be approved.");
    const [mapping, manifest, ...categories] = await Promise.all([
        read("data/hardware/final/motherboard-cpu-support.json"),
        read("data/hardware/final/price-approval-decisions.json"),
        ...HARDWARE_CATEGORIES.map((key) => read(`data/hardware/final/${key}.json`))
    ]);
    requireValid(report.validationPassed === true && Array.isArray(report.errors) && report.errors.length === 0,
        "The final validation report must pass.");
    const approved = new Set(manifest.decisions.filter((row) =>
        row.decision === "approved" && validDate(row.reviewedAt)
    ).map(priceApprovalKey));
    const records = new Map();
    const counts = {};
    const writes = [];
    const errors = [];
    for (const [index, category] of HARDWARE_CATEGORIES.entries()) {
        const entries = categories[index];
        requireValid(Array.isArray(entries) && entries.length > 0 && entries.length <= 2000
            && entries.length === report.categories[category]?.records, `Invalid count for ${category}.`);
        counts[category] = entries.length;
        for (const record of entries) {
            requireValid(record.category === category && validId(record.id) && !records.has(record.id),
                `Invalid or duplicate hardware identity in ${category}.`);
            validateRecord(record, errors, report.benchmarkSources);
            if (errors.length) throw new Error(errors.join("\n"));
            records.set(record.id, record);
            const offerKeys = new Set();
            for (const offer of record.pricing?.offers ?? []) {
                const key = priceApprovalKey({ ...offer, hardwareId: record.id, category });
                requireValid(approved.has(key) && !offerKeys.has(key) && safeUrl(offer.url)
                    && ["in-stock", "out-of-stock"].includes(offer.availability),
                `Invalid, duplicate or unapproved offer: ${record.id}`);
                offerKeys.add(key);
            }
            const projected = publicComponent(record, approved, { includeMeasurements: true });
            const sourceIds = new Set(record.benchmarks?.measurements.map(
                (measurement) => measurement.testConfiguration.sourceId
            ));
            const benchmarkProvenance = [...sourceIds].map((id) => {
                const { publisher, url, license, licenseUrl, verifiedAt, sha256 } = report.benchmarkSources[id];
                return { id, publisher, url, license, licenseUrl: licenseUrl ?? null,
                    verifiedAt: verifiedAt ?? null, sha256: sha256 ?? null };
            });
            writes.push({
                path: `components_v2/${category}/items/${record.id}`,
                data: { ...projected, schemaVersion: 2, catalogueVersion: version,
                    pricing: record.pricing === null ? null : projected.pricing,
                    searchTokens: record.searchTokens, sources: record.sources, benchmarkProvenance }
            });
        }
    }
    for (const record of categories[0]) {
        const { integratedGraphicsId, hasIntegratedGraphics } = record.specifications;
        requireValid(integratedGraphicsId === null || (hasIntegratedGraphics === true
            && records.get(integratedGraphicsId)?.category === "vgpu"), `Broken iGPU link: ${record.id}`);
    }

    const activeBoards = new Set(mapping.activeMotherboardIds);
    const expectedBoards = Object.entries(mapping.boardSelectionStatus)
        .filter(([, status]) => status.readyForSelection === true).map(([id]) => id);
    requireValid(activeBoards.size > 0 && mapping.activeMotherboardIds.length === activeBoards.size
        && expectedBoards.length === activeBoards.size && expectedBoards.every((id) => activeBoards.has(id)),
    "Verified motherboard selection is inconsistent.");
    const covered = new Set();
    const boardLinks = new Map();
    for (const row of mapping.coverage) {
        const cpu = records.get(row.cpuId);
        requireValid(cpu?.category === "cpu" && !covered.has(row.cpuId)
            && row.socket === cpu.specifications.socket, `Invalid CPU support row: ${row.cpuId}`);
        covered.add(row.cpuId);
        const verifiedLinks = [];
        const seenLinks = new Set();
        for (const link of row.verifiedLinks) {
            const board = records.get(link.motherboardId);
            const key = JSON.stringify(link);
            requireValid(!seenLinks.has(key) && board?.category === "motherboard"
                && board.specifications.socket === row.socket && link.cpuId === row.cpuId
                && row.socketCandidates.includes(board.id) && safeUrl(link.sourceUrl)
                && validDate(link.verifiedAt) && (link.minimumBios || /^all$/i.test(link.manufacturerBiosRequirement)),
            `Invalid verified support link: ${row.cpuId}/${link.motherboardId}`);
            seenLinks.add(key);
            if (!activeBoards.has(board.id)) continue;
            if (!boardLinks.has(board.id)) boardLinks.set(board.id, new Set());
            boardLinks.get(board.id).add(row.cpuId);
            verifiedLinks.push(link);
        }
        requireValid(verifiedLinks.length > 0, `CPU has no selectable motherboard: ${row.cpuId}`);
        writes.push({ path: `motherboard_support_v2/${row.cpuId}`,
            data: { cpuId: row.cpuId, verifiedLinks, catalogueVersion: version } });
    }
    requireValid(covered.size === counts.cpu, "Incomplete CPU support coverage.");
    for (const boardId of activeBoards) {
        const fromMapping = boardLinks.get(boardId);
        const ids = records.get(boardId)?.specifications.supportedCpuIds;
        requireValid(fromMapping?.size > 0 && ids?.length === fromMapping.size
            && new Set(ids).size === ids.length && ids.every((id) => fromMapping.has(id))
            && mapping.boardSelectionStatus[boardId].verifiedCpuCount === ids.length,
        `Motherboard support mismatch: ${boardId}`);
    }
    const approval = {
        seedReady: report.seedReady === true,
        dataReuseVerified: report.dataReuseVerified === true,
        priceApprovalComplete: report.priceApprovalComplete === true
    };
    const metadata = {
        ...approval, schemaVersion: 2, version, counts, supportCount: covered.size,
        activeMotherboardIds: [...activeBoards]
    };
    return { metadata, batches: batchWrites(writes), count: writes.length };
}

export async function planResearchSeed() {
    const folder = "data/hardware/final/";
    const [report, mapping, provenance, ...datasets] = await Promise.all([
        read(validationReportPath), read(folder + "motherboard-cpu-support.json"),
        read(folder + "research-provenance.json"),
        ...HARDWARE_CATEGORIES.map((category) => read(folder + category + ".json"))
    ]);
    requireValid(report.validationPassed === true && report.errors?.length === 0, "Catalogue validation report failed.");
    const version = "research-" + createHash("sha256")
        .update(JSON.stringify([datasets, mapping, provenance.gamingIndices])).digest("hex").slice(0, 24);
    const writes = [];
    const counts = {};
    const records = new Map();
    const errors = [];
    for (const [index, category] of HARDWARE_CATEGORIES.entries()) {
        const entries = datasets[index];
        requireValid(Array.isArray(entries) && entries.length > 0 && entries.length === report.categories[category]?.records,
            `Invalid category count: ${category}`);
        counts[category] = entries.length;
        for (const record of entries) {
            requireValid(record.category === category && validId(record.id) && !records.has(record.id),
                `Invalid or duplicate ID: ${record.id}`);
            validateRecord(record, errors, {}, { research: true });
            records.set(record.id, record);
            writes.push({
                path: `components_v2/${category}/items/${record.id}`,
                data: {
                    ...record, catalogueVersion: version, approvedForProduction: false,
                    gamingIndex: provenance.gamingIndices[record.id] ?? null
                }
            });
        }
    }
    requireValid(errors.length === 0, errors.join("\n"));
    const boardIds = new Set(mapping.activeMotherboardIds);
    requireValid(boardIds.size === mapping.activeMotherboardIds.length
        && [...boardIds].every((id) => records.get(id)?.category === "motherboard"), "Invalid active boards.");
    for (const record of datasets[0]) {
        const { integratedGraphicsId, hasIntegratedGraphics } = record.specifications;
        requireValid(integratedGraphicsId === null || hasIntegratedGraphics === true && records.get(integratedGraphicsId)?.category === "vgpu",
            `Broken iGPU link: ${record.id}`);
    }
    const covered = new Set();
    for (const row of mapping.coverage) {
        const cpu = records.get(row.cpuId);
        requireValid(cpu?.category === "cpu" && !covered.has(row.cpuId) && row.socket === cpu.specifications.socket,
            `Invalid CPU support row: ${row.cpuId}`);
        covered.add(row.cpuId);
        for (const link of row.verifiedLinks) {
            const board = records.get(link.motherboardId);
            requireValid(boardIds.has(link.motherboardId) && link.cpuId === row.cpuId &&
                board?.specifications.socket === row.socket && board.specifications.supportedCpuIds.includes(row.cpuId) &&
                safeUrl(link.sourceUrl) && validDate(link.verifiedAt), `Invalid compatibility link: ${row.cpuId}`);
        }
        writes.push({ path: `motherboard_support_v2/${row.cpuId}`, data: { ...row, catalogueVersion: version } });
    }
    requireValid(covered.size === counts.cpu, "Missing CPU support rows.");
    for (const board of datasets[2]) {
        const mapped = mapping.coverage.filter((row) => row.verifiedLinks.some((link) => link.motherboardId === board.id))
            .map((row) => row.cpuId);
        requireValid(isDeepStrictEqual([...board.specifications.supportedCpuIds].sort(), mapped.sort()),
            `Motherboard support mismatch: ${board.id}`);
    }
    batchWrites(writes);
    requireValid(writes.length + 2 <= 500 && Buffer.byteLength(JSON.stringify(writes)) < 6 * 1024 * 1024,
        "Research import exceeds atomic transaction budget.");
    return {
        writes,
        metadata: {
            schemaVersion: 2, version, counts, supportCount: covered.size, activeMotherboardIds: [...boardIds],
            importState: "complete", visibility: "private-research", published: false,
            seedReady: false, dataReuseVerified: false, priceApprovalComplete: false
        }
    };
}

async function applyResearch(project, plan) {
    const { initializeApp, cert } = await import("firebase-admin/app");
    const { getFirestore, FieldValue } = await import("firebase-admin/firestore");
    const db = getFirestore(initializeApp({ projectId: project, credential: cert({
        projectId: project, clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n")
    }) }));
    const metadata = db.doc("hardware_metadata/catalogue_v2");
    await db.runTransaction(async (tx) => {
        const previous = await tx.get(metadata);
        if (previous.data()?.version === plan.metadata.version
            && previous.data().importState === "complete") return;
        if (previous.exists) tx.set(db.doc("hardware_metadata/catalogue_v2_previous"), previous.data());
        for (const { path, data } of plan.writes) tx.set(db.doc(path), data);
        tx.set(metadata, { ...plan.metadata, importedAt: FieldValue.serverTimestamp() });
    });
    const counts = {};
    for (const category of HARDWARE_CATEGORIES) {
        const collection = db.collection(`components_v2/${category}/items`);
        counts[category] = (await collection.where("catalogueVersion", "==", plan.metadata.version).count().get()).data().count;
        requireValid(counts[category] === plan.metadata.counts[category], `Count confirmation failed: ${category}`);
        const sample = plan.writes.find(({ path }) => path.startsWith(`components_v2/${category}/items/`));
        requireValid(isDeepStrictEqual((await db.doc(sample.path).get()).data(), sample.data), `Sample verification failed: ${category}`);
    }
    const supportCount = (await db.collection("motherboard_support_v2").where("catalogueVersion", "==", plan.metadata.version).count().get()).data().count;
    requireValid(supportCount === plan.metadata.supportCount, "Support count confirmation failed.");
    console.log(JSON.stringify({ project, counts, supportCount, version: plan.metadata.version, visibility: plan.metadata.visibility }, null, 2));
}

export function projectFromEnvironment() {
    for (const file of [".env.local", ".env"]) {
        try {
            process.loadEnvFile(new URL(file, root));
        } catch (error) {
            if (error.code !== "ENOENT") throw new Error("Unable to load Firebase environment configuration.");
        }
    }
    const project = process.env.FIREBASE_PROJECT_ID;
    requireValid(project && project === process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        "Configure matching Firebase project IDs.");
    return project;
}

async function applySeed(project, plan) {
    const { initializeApp, cert } = await import("firebase-admin/app");
    const { getFirestore, FieldValue } = await import("firebase-admin/firestore");
    const app = initializeApp({
        projectId: project,
        credential: cert({
            projectId: project,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n")
        })
    });
    const db = getFirestore(app);
    const meta = db.doc("hardware_metadata/catalogue_v2");
    await meta.set({ ...plan.metadata, published: false, startedAt: FieldValue.serverTimestamp() });

    async function guard(transaction) {
        const current = (await transaction.get(meta)).data();
        requireValid(current?.version === plan.metadata.version && current.published === false,
            "Import was superseded.");
    }

    for (const batch of plan.batches) {
        await db.runTransaction(async (transaction) => {
            await guard(transaction);
            for (const { path, data } of batch) transaction.set(db.doc(path), data);
        });
    }
    for (const batch of plan.batches) {
        const snapshots = await db.getAll(...batch.map(({ path }) => db.doc(path)));
        requireValid(snapshots.every((snapshot, index) => snapshot.ref.path === batch[index].path
            && isDeepStrictEqual(snapshot.data(), batch[index].data)), "Written document verification failed.");
    }
    await db.runTransaction(async (transaction) => {
        await guard(transaction);
        transaction.update(meta, { published: true, publishedAt: FieldValue.serverTimestamp() });
    });
}

async function main() {
    const { values } = parseArgs({ options: {
        "dry-run": { type: "boolean" }, apply: { type: "boolean" },
        project: { type: "string" }, "confirm-project": { type: "string" }, research: { type: "boolean" }
    } });
    requireValid(Boolean(values["dry-run"]) !== Boolean(values.apply),
        "Choose exactly one of --dry-run or --apply.");
    if (values.research) {
        const plan = await planResearchSeed();
        if (values["dry-run"]) {
            console.log(JSON.stringify({ ...plan.metadata, proposedWrites: plan.writes.length }, null, 2));
            return;
        }
        const project = projectFromEnvironment();
        requireValid(values.project === project && values["confirm-project"] === project,
            "Confirm the configured target using --project and --confirm-project.");
        await applyResearch(project, plan);
        return;
    }
    const report = await read(validationReportPath);
    if (values["dry-run"] && !canPublish(report)) {
        requireValid(report.validationPassed === true && report.errors?.length === 0,
            "The final validation report must pass.");
        console.log(JSON.stringify({
            seedReady: false,
            recordWrites: 0,
            reason: "Research catalogue is pending publication approval.",
            categories: report.categories
        }, null, 2));
        return;
    }
    const project = projectFromEnvironment();
    requireValid(values.project === project, "Supply --project matching the configured Firebase project.");
    const plan = await planSeed(randomUUID());
    const { seedReady, dataReuseVerified, priceApprovalComplete, counts, supportCount } = plan.metadata;
    console.log(JSON.stringify({ project, counts, supportCount, recordWrites: plan.count,
        metadataWrites: 2, batches: plan.batches.length, seedReady, dataReuseVerified,
        priceApprovalComplete }, null, 2));
    if (values["dry-run"]) return;
    requireValid(values["confirm-project"] === project, "Confirm the target using --confirm-project.");
    requireValid(seedReady && dataReuseVerified && priceApprovalComplete,
        "Apply blocked. Dataset, reuse permissions and pricing decisions must all be approved.");
    try {
        await applySeed(project, plan);
    } catch {
        throw new Error("Import failed or was superseded. Check the target and rerun the approved import.");
    }
    console.log("Catalogue published.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
