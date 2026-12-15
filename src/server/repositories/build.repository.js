import "server-only";

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/server/firebase/admin";

const directory = path.join(process.cwd(), ".local-data");
const filePath = path.join(directory, "builds-v2.json");
let writes = Promise.resolve();

async function readStore() {
    try {
        const data = JSON.parse(await readFile(filePath, "utf8"));
        return Array.isArray(data.builds) ? data.builds : [];
    } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
    }
}

function serializeWrite(operation) {
    const next = writes.then(operation, operation);
    writes = next.catch(() => {});
    return next;
}

async function saveStore(builds) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = `${filePath}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify({ schemaVersion: 2, builds }, null, 2), { mode: 0o600 });
    await rename(temporary, filePath);
}

const localBuilds = {
    async count(userId) {
        return (await readStore()).filter((build) => build.userId === userId).length;
    },
    async recent(userId, limit) {
        return (await localBuilds.list(userId, { limit })).items;
    },
    async create(userId, build) {
        return serializeWrite(async () => {
            const builds = await readStore();
            const record = { ...build, id: randomUUID(), userId };
            builds.push(record);
            await saveStore(builds);
            return record;
        });
    },
    async list(userId, pagination = {}) {
        const page = Math.max(1, pagination.page ?? 1);
        const limit = Math.min(50, Math.max(1, pagination.limit ?? 20));
        const builds = (await readStore())
            .filter((build) => build.userId === userId)
            .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
        return { items: builds.slice((page - 1) * limit, page * limit), total: builds.length, page, limit };
    },
    async get(userId, buildId) {
        return (await readStore()).find((build) => build.userId === userId && build.id === buildId) ?? null;
    },
    async update(userId, buildId, changes, expectedUpdatedAt) {
        return serializeWrite(async () => {
            const builds = await readStore();
            const index = builds.findIndex((build) => build.userId === userId && build.id === buildId);
            if (index < 0) return null;
            if (expectedUpdatedAt && builds[index].updatedAt !== expectedUpdatedAt) throw new BuildConflict();
            builds[index] = { ...builds[index], ...changes, updatedAt: new Date().toISOString() };
            await saveStore(builds);
            return builds[index];
        });
    },
    async delete(userId, buildId) {
        return serializeWrite(async () => {
            const builds = await readStore();
            const next = builds.filter((build) => !(build.userId === userId && build.id === buildId));
            if (next.length === builds.length) return false;
            await saveStore(next);
            return true;
        });
    }
};

export class BuildConflict extends Error {}

function isoTimestamp(value) {
    const date = typeof value === "string" ? new Date(value) : value?.toDate?.();
    return date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function logBuildReadFailure(operation, error) {
    console.error("Saved builds could not be read", {
        operation,
        code: Number.isInteger(error?.code) ? error.code : null,
        indexRequired: Number(error?.code) === 9 && /requires an index/i.test(error?.message ?? "")
    });
}

function serialize(snapshot) {
    const data = snapshot.data();
    return {
        ...data,
        id: snapshot.id,
        createdAt: isoTimestamp(data.createdAt),
        updatedAt: isoTimestamp(data.updatedAt),
        pricingSnapshot: {
            ...data.pricingSnapshot,
            calculatedAt: isoTimestamp(data.pricingSnapshot?.calculatedAt)
        }
    };
}

export function createFirestoreBuildRepository(db) {
    const collection = db.collection("builds_v2");
    const owned = (userId) => collection.where("userId", "==", userId);
    const ordered = (userId) => owned(userId).orderBy("updatedAt", "desc");
    const byId = (id) => collection.doc(id);
    const isOwner = (snapshot, userId) => Boolean(userId) && snapshot.data()?.userId === userId;

    function fields(build) {
        return {
            schemaVersion: 2,
            name: build.name,
            status: build.status,
            components: build.components,
            componentNames: build.componentNames ?? {},
            analysisOptions: build.analysisOptions,
            analysisVersion: build.analysisVersion,
            compatibilityStatus: build.compatibilityStatus,
            acknowledgedWarnings: build.acknowledgedWarnings,
            pricingSnapshot: {
                ...build.pricingSnapshot,
                calculatedAt: FieldValue.serverTimestamp()
            },
            updatedAt: FieldValue.serverTimestamp()
        };
    }

    return {
        async create(userId, build) {
            const ref = collection.doc(randomUUID());
            await ref.create({
                ...fields(build),
                userId,
                createdAt: FieldValue.serverTimestamp()
            });
            return serialize(await ref.get());
        },
        async count(userId) {
            return (await owned(userId).count().get()).data().count;
        },
        async recent(userId, limit) {
            const snapshot = await ordered(userId).limit(limit).get();
            return snapshot.docs.map(serialize);
        },
        async list(userId, { page = 1, limit = 20 } = {}) {
            if (!Number.isSafeInteger(page) || page < 1 || page > 100
                || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
                throw new RangeError("Invalid pagination.");
            }
            const [snapshot, count] = await Promise.all([
                ordered(userId).offset((page - 1) * limit).limit(limit).get(),
                this.count(userId)
            ]);
            return { items: snapshot.docs.map(serialize), total: count, page, limit };
        },
        async get(userId, id) {
            const snapshot = await byId(id).get();
            return isOwner(snapshot, userId) ? serialize(snapshot) : null;
        },
        async update(userId, id, build, expectedUpdatedAt) {
            const ref = byId(id);
            const updated = await db.runTransaction(async (transaction) => {
                const snapshot = await transaction.get(ref);
                if (!isOwner(snapshot, userId)) return false;
                if (expectedUpdatedAt && isoTimestamp(snapshot.data().updatedAt) !== expectedUpdatedAt) {
                    throw new BuildConflict();
                }
                const changes = Object.keys(build).length === 1 && Object.hasOwn(build, "name")
                    ? { name: build.name, updatedAt: FieldValue.serverTimestamp() }
                    : fields(build);
                transaction.update(ref, changes);
                return true;
            });
            return updated ? this.get(userId, id) : null;
        },
        async delete(userId, id) {
            const ref = byId(id);
            return db.runTransaction(async (transaction) => {
                if (!isOwner(await transaction.get(ref), userId)) return false;
                transaction.delete(ref);
                return true;
            });
        }
    };
}

function provider(userId) {
    if (typeof userId !== "string" || !userId.trim()) throw new Error("Build owner required.");
    const source = process.env.BUILD_DATA_SOURCE
        ?? (process.env.NODE_ENV === "development" ? "local" : "firestore");
    if (source === "local" && process.env.NODE_ENV === "development") return localBuilds;
    if (source === "firestore") return createFirestoreBuildRepository(adminDb);
    throw new Error("Invalid BUILD_DATA_SOURCE.");
}

export const buildRepository = {
    create: (uid, ...args) => provider(uid).create(uid, ...args),
    async list(uid, ...args) {
        try {
            return await provider(uid).list(uid, ...args);
        } catch (error) {
            logBuildReadFailure("builds_v2.list", error);
            throw error;
        }
    },
    get: (uid, ...args) => provider(uid).get(uid, ...args),
    async recent(uid, limit) {
        try {
            return await provider(uid).recent(uid, limit);
        } catch (error) {
            logBuildReadFailure("builds_v2.recent", error);
            throw error;
        }
    },
    update: (uid, ...args) => provider(uid).update(uid, ...args),
    delete: (uid, ...args) => provider(uid).delete(uid, ...args),
    async count(uid) {
        try {
            return await provider(uid).count(uid);
        } catch (error) {
            logBuildReadFailure("builds_v2.count", error);
            throw error;
        }
    }
};
