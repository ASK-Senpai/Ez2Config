import "server-only";

import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/server/firebase/admin";
import { AiError } from "./errors";
import { cachedReport } from "./reports";
import {
  activeLeases, budgetRefs, checkBudget, dailyLimit, providerCooldownRef,
  quotaDetails, usageWindows, userUsageRef,
} from "./usage";

const leaseMs = 60_000;
const timestamp = () => FieldValue.serverTimestamp();

function withoutLease(record, id, now) {
  const leases = activeLeases(record, now);
  delete leases[id];
  return leases;
}

async function readCounters(transaction, lease) {
  const refs = [...lease.budgets.map((budget) => budget.ref)];
  if (lease.userRef) refs.push(lease.userRef);
  const snapshots = refs.length ? await transaction.getAll(...refs) : [];
  return {
    budgets: snapshots.slice(0, lease.budgets.length).map((snapshot) => snapshot.data() ?? {}),
    user: lease.userRef ? snapshots.at(-1).data() ?? {} : null,
  };
}

export async function reserveGeneration({ access, identity, group, provider, validate }) {
  const reservationId = randomUUID();
  const jobRef = adminDb.collection("ai_generation_jobs").doc(identity.jobId);
  const limit = group ? dailyLimit(access, group) : null;

  return adminDb.runTransaction(async (transaction) => {
    const now = Date.now();
    const windows = usageWindows(now);
    const expiresAt = now + leaseMs;
    const report = cachedReport(await transaction.get(identity.ref), identity, access, validate, now);
    if (report) return { state: "cached", report };

    const job = (await transaction.get(jobRef)).data();
    if (["pending", "generating"].includes(job?.state) && job.expiresAt > now) {
      return { state: "in_progress", retryAt: Math.min(job.expiresAt, now + 3000) };
    }

    const lease = {
      reservationId, jobRef, identity, expiresAt, windows, access, limit, group,
      userRef: group ? userUsageRef(access.uid, group, windows.day) : null,
      budgets: provider ? budgetRefs(provider.model, windows) : [],
      tokens: provider?.reservedTokens ?? 0,
    };
    const counters = await readCounters(transaction, lease);
    if (provider) {
      const cooldown = (await transaction.get(providerCooldownRef())).data()?.retryAt;
      if (cooldown > now) {
        console.warn("[ai.capacity] reservation_rejected", {
          feature: identity.featureId,
          model: provider.model,
          reason: "provider_cooldown",
          scope: "organization",
          configuredTokenLimit: null,
          usedTokens: null,
          reservedTokens: null,
          remainingTokens: null,
          premium: access.tier === "premium",
          providerDispatched: false,
        });
        throw new AiError("global_capacity_exhausted", { retryAt: cooldown });
      }
    }

    if (lease.userRef) {
      const usage = quotaDetails(counters.user, limit, windows.resetAt, now);
      if (!usage.remaining || (counters.user.attempts ?? 0) >= limit * 2) {
        throw new AiError("daily_quota_exhausted", { retryAt: usage.resetAt, usage });
      }
    }

    lease.budgets.forEach((budget, index) => {
      checkBudget(counters.budgets[index], budget.window, access.tier, lease.tokens, now, budget.resetAt,
        { scope: budget.scope, model: provider.model, feature: identity.featureId });
    });

    transaction.set(jobRef, {
      ownerUid: access.uid,
      reportId: identity.id,
      reservationId,
      state: "pending",
      expiresAt,
      updatedAt: timestamp(),
    });
    if (lease.userRef) {
      transaction.set(lease.userRef, {
        ...counters.user, uid: access.uid, group, day: windows.day,
        leases: { ...activeLeases(counters.user, now), [reservationId]: { expiresAt } },
        updatedAt: timestamp(),
      });
    }
    lease.budgets.forEach(({ ref, scope, key, window, bucket }, index) => {
      const record = counters.budgets[index];
      transaction.set(ref, {
        ...record, scope, key, window, bucket,
        leases: { ...activeLeases(record, now), [reservationId]: { expiresAt, tokens: lease.tokens, tier: access.tier } },
        updatedAt: timestamp(),
      });
    });
    return { state: "reserved", lease };
  });
}

export async function beginGeneration(lease) {
  await adminDb.runTransaction(async (transaction) => {
    const now = Date.now();
    const job = (await transaction.get(lease.jobRef)).data();
    const windows = usageWindows(now);
    const counters = await readCounters(transaction, lease);
    const cooldown = lease.budgets.length
      ? (await transaction.get(providerCooldownRef())).data()?.retryAt : null;
    if (job?.reservationId !== lease.reservationId || job.state !== "pending" ||
        job.expiresAt - now < 20_000 ||
        (lease.userRef && windows.day !== lease.windows.day) ||
        (lease.budgets.length && windows.minute !== lease.windows.minute)) {
      throw new AiError("reservation_expired");
    }
    if (cooldown > now) {
      console.warn("[ai.capacity] reservation_rejected", {
        feature: lease.identity.featureId,
        model: lease.budgets.find(({ scope }) => scope === "model")?.key ?? null,
        reason: "provider_cooldown",
        scope: "organization",
        configuredTokenLimit: null,
        usedTokens: null,
        reservedTokens: null,
        remainingTokens: null,
        premium: lease.access.tier === "premium",
        providerDispatched: false,
      });
      throw new AiError("global_capacity_exhausted", { retryAt: cooldown });
    }
    if (lease.userRef && (counters.user.attempts ?? 0) >= lease.limit * 2) {
      throw new AiError("daily_quota_exhausted", { retryAt: lease.windows.resetAt });
    }

    transaction.update(lease.jobRef, { state: "generating", startedAt: timestamp(), updatedAt: timestamp() });
    if (lease.userRef) {
      transaction.update(lease.userRef, { attempts: (counters.user.attempts ?? 0) + 1, updatedAt: timestamp() });
    }
    lease.budgets.forEach(({ ref }, index) => {
      const record = counters.budgets[index];
      const free = lease.access.tier === "free";
      transaction.update(ref, {
        leases: withoutLease(record, lease.reservationId, now),
        requests: (record.requests ?? 0) + 1,
        tokens: (record.tokens ?? 0) + lease.tokens,
        freeRequests: (record.freeRequests ?? 0) + Number(free),
        freeTokens: (record.freeTokens ?? 0) + (free ? lease.tokens : 0),
        updatedAt: timestamp(),
      });
    });
  });
}

export async function finishGeneration(lease, { report, usedTokens, retryAt, notDispatched = false } = {}) {
  return adminDb.runTransaction(async (transaction) => {
    const now = Date.now();
    const job = (await transaction.get(lease.jobRef)).data();
    const counters = await readCounters(transaction, lease);
    const previous = report ? await transaction.get(lease.identity.ref) : null;
    const cooldownRef = retryAt ? providerCooldownRef() : null;
    const cooldown = cooldownRef ? (await transaction.get(cooldownRef)).data()?.retryAt : null;

    if (cooldownRef && retryAt > (cooldown ?? now)) {
      transaction.set(cooldownRef, { retryAt, updatedAt: timestamp() });
    }
    if (job?.reservationId !== lease.reservationId || !["pending", "generating"].includes(job.state) ||
        (report && (job.state !== "generating" || job.expiresAt <= now))) return false;

    const undoDispatch = job.state === "generating" && notDispatched && !report;
    if (lease.userRef) {
      transaction.update(lease.userRef, {
        leases: withoutLease(counters.user, lease.reservationId, now),
        ...(undoDispatch && { attempts: (counters.user.attempts ?? 0) - 1 }),
        delivered: (counters.user.delivered ?? 0) + Number(Boolean(report)),
        updatedAt: timestamp(),
      });
    }
    lease.budgets.forEach(({ ref }, index) => {
      const record = counters.budgets[index];
      if (job.state === "pending") {
        transaction.update(ref, { leases: withoutLease(record, lease.reservationId, now), updatedAt: timestamp() });
      } else if (undoDispatch) {
        const free = lease.access.tier === "free";
        transaction.update(ref, {
          requests: (record.requests ?? 0) - 1,
          tokens: (record.tokens ?? 0) - lease.tokens,
          freeRequests: (record.freeRequests ?? 0) - Number(free),
          freeTokens: (record.freeTokens ?? 0) - (free ? lease.tokens : 0),
          updatedAt: timestamp(),
        });
      } else if (Number.isSafeInteger(usedTokens) && usedTokens > 0) {
        const adjustment = usedTokens - lease.tokens;
        transaction.update(ref, {
          tokens: (record.tokens ?? 0) + adjustment,
          freeTokens: (record.freeTokens ?? 0) + (lease.access.tier === "free" ? adjustment : 0),
          updatedAt: timestamp(),
        });
      }
    });
    if (report) {
      const previousHistory = previous?.data()?.history ?? {};
      transaction.set(lease.identity.ref, {
        ...report,
        createdAt: previous.data()?.createdAt ?? timestamp(),
        history: {
          ...previousHistory,
          ...report.history,
          hidden: false,
          title: previousHistory.title ?? report.history?.title ?? null,
        },
        updatedAt: timestamp(),
      });
    }
    transaction.update(lease.jobRef, { state: report ? "completed" : "failed", updatedAt: timestamp() });
    return true;
  });
}
