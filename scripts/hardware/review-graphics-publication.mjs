import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { resolveBenchmark } from "../../src/lib/hardware/analysis/ratings.js";
import { projectBenchmarkMeasurements } from "../../src/lib/hardware/catalogue-projection.mjs";
import {
    activeGraphicsRelease, graphicsBenchmarkDigest, graphicsBenchmarkSources, graphicsCategories, releaseDigest
} from "../../src/server/repositories/graphics-benchmark-release.js";
import { projectFromEnvironment } from "./seed-firestore.mjs";

const metadataPath = "hardware_metadata/catalogue_v2";
const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const validDigest = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const nonempty = (value) => typeof value === "string" && value.trim().length > 0;

function requireValid(condition, message) {
    if (!condition) throw new Error(message);
}

function validSource(url) {
    try {
        const parsed = new URL(url);
        return parsed.protocol === "https:" && !parsed.username && !parsed.password;
    } catch {
        return false;
    }
}

function measurementSources(item) {
    const sources = item.benchmarks.measurements.flatMap(({ sourceUrl, testConfiguration }) => [
        sourceUrl, ...Object.entries(testConfiguration ?? {})
            .filter(([key]) => /url$/i.test(key)).map(([, value]) => value)
    ]);
    return [...new Set([...sources, ...graphicsBenchmarkSources(item).map(({ url }) => url)])].sort();
}

function auditRecord(item, approval) {
    const path = `components_v2/${item.category}/items/${item.id}`;
    const digest = graphicsBenchmarkDigest(item);
    const sources = measurementSources(item);
    const projected = { ...item, benchmarks: {
        normalized: item.benchmarks.normalized, measurements: projectBenchmarkMeasurements(item)
    } };
    const ratings = ["gaming", "productivity"].map((metric) => resolveBenchmark(projected, metric));
    const blockers = [];
    if (!ratings.every(({ available }) => available)) blockers.push("unresolved benchmark method");
    if (!sources.length || sources.some((url) => !validSource(url))) blockers.push("invalid source URL");
    if (!approval) blockers.push("no signed-off provenance and reuse review");
    else {
        if (approval.digest !== digest) blockers.push("benchmark evidence has changed");
        if (!approval.sources || !sources.every((url) => Object.hasOwn(approval.sources, url)
            && nonempty(approval.sources[url]))) blockers.push("source permission evidence is incomplete");
        if (!nonempty(approval.methodologyReview) || !nonempty(approval.referenceReview)) {
            blockers.push("methodology or reference review is incomplete");
        }
    }
    return {
        category: item.category, id: item.id, path, digest, sources, scoreVersion: item.benchmarks.normalized.scoreVersion,
        provisional: ratings.some(({ measurementProvisional }) => measurementProvisional), blockers
    };
}

function releaseFor(catalogueVersion, records) {
    const entries = Object.fromEntries(records.map(({ category, id, digest }) => [`${category}/${id}`, digest]));
    return { id: releaseDigest([catalogueVersion, entries]), catalogueVersion, entries };
}

function requirePrivateMetadata(metadata) {
    requireValid(metadata?.visibility === "private-research" && metadata.published === false
        && metadata.schemaVersion === 2 && metadata.importState === "complete"
        && nonempty(metadata.version), "The active catalogue is not a complete V2 research import.");
}

async function openFirestore(project) {
    const { initializeApp, cert } = await import("firebase-admin/app");
    const { getFirestore } = await import("firebase-admin/firestore");
    const app = initializeApp({ credential: cert({
        projectId: project, clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n")
    }) });
    return getFirestore(app);
}

async function manageRelease(db, options, manifest, eligible, counts) {
    const ref = db.doc(metadataPath);
    await db.runTransaction(async (transaction) => {
        const metadata = (await transaction.get(ref)).data();
        requirePrivateMetadata(metadata);
        const current = activeGraphicsRelease(metadata);

        if (options.rollback) {
            requireValid(current?.id === options.rollback, "The active graphics release does not match.");
            const { FieldValue } = await import("firebase-admin/firestore");
            transaction.update(ref, { graphicsBenchmarkRelease: FieldValue.delete() });
            return;
        }

        requireValid(metadata.version === manifest.catalogueVersion, "The active catalogue version has changed.");
        requireValid(graphicsCategories.every((category) => metadata.counts?.[category] === counts[category]),
            "The active catalogue counts differ from the reviewed dataset.");
        requireValid(current?.id === options["replace-release"] || (!current && !options["replace-release"]),
            "The active graphics release has changed. Review it before explicitly replacing it.");
        const snapshots = await transaction.getAll(...eligible.map(({ path }) => db.doc(path)));
        for (const [index, snapshot] of snapshots.entries()) {
            const item = snapshot.data();
            const row = eligible[index];
            requireValid(snapshot.ref.path === row.path && item?.catalogueVersion === metadata.version
                && row.path === `components_v2/${item.category}/items/${item.id}`
                && graphicsBenchmarkDigest(item) === row.digest, `Live benchmark does not match review: ${row.path}`);
        }
        if (options.apply) {
            transaction.update(ref, {
                graphicsBenchmarkRelease: releaseFor(metadata.version, eligible)
            });
        }
    }, options["dry-run"] ? { readOnly: true } : undefined);
}

async function main() {
    const { values: options } = parseArgs({ options: {
        "dry-run": { type: "boolean" }, apply: { type: "boolean" }, rollback: { type: "string" },
        approval: { type: "string" }, project: { type: "string" },
        "confirm-project": { type: "string" }, "replace-release": { type: "string" }
    } });
    requireValid([options["dry-run"], options.apply, options.rollback].filter(Boolean).length === 1,
        "Choose exactly one action: --dry-run, --apply or --rollback RELEASE_ID.");
    if (options.apply || options.rollback) {
        requireValid(options.project && options["confirm-project"] === options.project, "Confirm the target project.");
    }
    if (options.rollback) {
        requireValid(validDigest(options.rollback) && !options.approval && !options["replace-release"], "Invalid rollback options.");
    }

    let eligible = [];
    let manifest;
    const counts = {};
    if (!options.rollback) {
        if (options.approval) {
            manifest = await readJson(options.approval);
            requireValid(nonempty(manifest.catalogueVersion) && nonempty(manifest.reviewedBy)
                && /^\d{4}-\d{2}-\d{2}$/.test(manifest.reviewedAt)
                && Number.isFinite(Date.parse(manifest.reviewedAt)) && Array.isArray(manifest.records)
                && manifest.records.every((row) => graphicsCategories.includes(row.category)
                    && /^[a-z0-9-]{1,150}$/.test(row.id) && validDigest(row.digest)), "Invalid approval manifest.");
        }
        const approvals = new Map((manifest?.records ?? []).map((row) => [`${row.category}/${row.id}`, row]));
        requireValid(approvals.size === (manifest?.records.length ?? 0), "Duplicate approval records.");
        const report = await readJson(new URL("../../data/hardware/final/validation-report.json", import.meta.url));
        requireValid(report.schemaVersion === 2 && report.validationPassed === true && report.errors?.length === 0,
            "The local hardware validation report must pass first.");
        const records = [];
        for (const category of graphicsCategories) {
            const items = await readJson(new URL(`../../data/hardware/final/${category}.json`, import.meta.url));
            counts[category] = items.length;
            requireValid(items.length === report.categories[category]?.records, `Unexpected record count: ${category}`);
            for (const item of items) {
                requireValid(item.category === category && /^[a-z0-9-]{1,150}$/.test(item.id),
                    `Invalid record identity in ${category}`);
                const key = `${category}/${item.id}`;
                records.push(auditRecord(item, approvals.get(key)));
                approvals.delete(key);
            }
        }
        requireValid(approvals.size === 0, "Approval manifest contains unknown hardware IDs.");
        eligible = records.filter(({ blockers }) => !blockers.length);
        console.log(JSON.stringify({
            counts, eligible: eligible.length, requiringReview: records.length - eligible.length,
            releaseId: eligible.length ? releaseFor(manifest.catalogueVersion, eligible).id : null, records
        }, null, 2));
        requireValid(!manifest || (eligible.length > 0 && eligible.length === manifest.records.length),
            "Every submitted approval must pass review before applying a release.");
        if (!options.project) return;
        requireValid(manifest && eligible.length > 0, "Supply a reviewed approval manifest for Firestore validation.");
    }
    requireValid(options.project === projectFromEnvironment(), "Project must match the configured Firebase project.");
    const db = await openFirestore(options.project);
    try {
        await manageRelease(db, options, manifest, eligible, counts);
        console.log(options["dry-run"] ? "Active metadata and reviewed records match." : "Graphics release metadata updated.");
    } finally {
        await db.terminate();
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
