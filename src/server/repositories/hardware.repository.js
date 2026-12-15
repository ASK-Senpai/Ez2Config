import "server-only";

import { adminDb } from "@/server/firebase/admin";
import { HARDWARE_CATEGORIES } from "@/lib/hardware/schema";
import { activeGraphicsRelease, graphicsCategories } from "./graphics-benchmark-release";

const pageSize = 100;
const maxCategorySize = 2000;
const catalogueCacheMs = 300_000;

function sameCatalogue(left, right) {
    return left.version === right.version && activeGraphicsRelease(left)?.id === activeGraphicsRelease(right)?.id;
}

export class CatalogueUnavailable extends Error {}

export function hardwareProvider() {
    const source = process.env.HARDWARE_DATA_SOURCE
        ?? (process.env.NODE_ENV === "development" ? "local" : "");
    if (source === "local" && process.env.NODE_ENV === "development") return source;
    if (source === "firestore") return source;
    throw new CatalogueUnavailable("Hardware provider unavailable.");
}

export function createFirestoreHardwareRepository(db) {
    let metadataCache;
    async function getCatalogueMetadata() {
        if (metadataCache?.expires > Date.now()) return metadataCache.data;
        const snapshot = await db.doc("hardware_metadata/catalogue_v2").get();
        const data = snapshot.data();
        const published = data?.published === true && data.seedReady === true
            && data.dataReuseVerified === true && data.priceApprovalComplete === true;
        const imported = data?.importState === "complete" && data.visibility === "private-research"
            && data.published === false;
        if (data?.schemaVersion !== 2 || !(published || imported)
            || typeof data.version !== "string" || !data.version
            || !HARDWARE_CATEGORIES.every((key) => Number.isSafeInteger(data.counts?.[key])
                && data.counts[key] > 0 && data.counts[key] <= maxCategorySize)
            || !Array.isArray(data.activeMotherboardIds)
            || data.activeMotherboardIds.length === 0
            || data.activeMotherboardIds.length > data.counts.motherboard
            || !data.activeMotherboardIds.every((id) => typeof id === "string" && /^[a-z0-9-]{1,150}$/.test(id))
            || new Set(data.activeMotherboardIds).size !== data.activeMotherboardIds.length) {
            throw new CatalogueUnavailable("Approved hardware catalogue unavailable.");
        }
        metadataCache = { data, expires: Date.now() + 15_000 };
        return data;
    }

    const cache = new Map();

    function items(category) {
        if (!HARDWARE_CATEGORIES.includes(category)) throw new Error("Invalid hardware category.");
        return db.collection(`components_v2/${category}/items`);
    }

    async function checkedDocument(ref, metadata) {
        const snapshot = await ref.get();
        const current = await getCatalogueMetadata();
        if (!sameCatalogue(current, metadata)) throw new CatalogueUnavailable("Catalogue changed.");
        const data = snapshot.data();
        return data?.catalogueVersion === metadata.version ? data : null;
    }

    return {
        getCatalogueMetadata,
        async getHardwareById(category, id, catalogue = null) {
            if (typeof id !== "string" || !/^[a-z0-9-]{1,150}$/.test(id)) return null;
            const metadata = catalogue ?? await getCatalogueMetadata();
            const data = await checkedDocument(items(category).doc(id), metadata);
            if (category === "motherboard" && !metadata.activeMotherboardIds.includes(id)) return null;
            return data?.id === id && data.category === category ? data : null;
        },
        async getCpuSupport(cpuId, catalogue = null) {
            if (typeof cpuId !== "string" || !/^[a-z0-9-]{1,150}$/.test(cpuId)) return null;
            const metadata = catalogue ?? await getCatalogueMetadata();
            return checkedDocument(db.collection("motherboard_support_v2").doc(cpuId), metadata);
        },
        async listCategory(category, metadata) {
            const collection = items(category);
            const cached = cache.get(category);
            const releaseId = graphicsCategories.includes(category) ? activeGraphicsRelease(metadata)?.id : undefined;
            if (cached?.version === metadata.version && cached.releaseId === releaseId
                && cached.expiresAt > Date.now()) return cached.records;

            const records = (async () => {
                const result = [];
                let cursor;
                const query = collection.where("catalogueVersion", "==", metadata.version);
                while (result.length < metadata.counts[category]) {
                    const bounded = query.limit(pageSize);
                    const snapshot = await (cursor ? bounded.startAfter(cursor) : bounded).get();
                    result.push(...snapshot.docs.map((doc) => doc.data()));
                    if (snapshot.size < pageSize) break;
                    cursor = snapshot.docs.at(-1);
                }
                const current = await getCatalogueMetadata();
                if (result.length !== metadata.counts[category] || !sameCatalogue(current, metadata)) {
                    throw new CatalogueUnavailable("Catalogue changed or is incomplete.");
                }
                return result;
            })();
            const entry = { version: metadata.version, releaseId, records, expiresAt: Date.now() + catalogueCacheMs };
            cache.set(category, entry);
            try {
                return await records;
            } catch (error) {
                if (cache.get(category) === entry) cache.delete(category);
                throw error;
            }
        }
    };
}

export const firestoreHardware = createFirestoreHardwareRepository(adminDb);

export async function isCatalogueAvailable() {
    try {
        if (hardwareProvider() === "firestore") await firestoreHardware.getCatalogueMetadata();
        return true;
    } catch {
        return false;
    }
}

