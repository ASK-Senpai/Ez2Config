import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/server/firebase/admin";
import { AiError } from "./errors";
import { fingerprint } from "./fingerprint";
import { dailyLimits, premiumCapacityPercent, providerLimits } from "./limits";

const minuteMs = 60_000;
const dayMs = 86_400_000;
const istOffset = 19_800_000;

export function usageWindows(now) {
  const day = Math.floor((now + istOffset) / dayMs);
  const minute = Math.floor(now / minuteMs);
  return { day, minute, resetAt: (day + 1) * dayMs - istOffset, minuteEndsAt: (minute + 1) * minuteMs };
}

export function userUsageRef(uid, group, day) {
  return adminDb.collection("ai_usage").doc(fingerprint(["daily", uid, group, day]));
}

export function activeLeases(record, now) {
  return Object.fromEntries(Object.entries(record.leases ?? {}).filter(([, lease]) => lease.expiresAt > now));
}

export function quotaDetails(record, limit, resetAt, now) {
  const used = record.delivered ?? 0;
  const remaining = Math.max(0, limit - used - Object.keys(activeLeases(record, now)).length);
  return { used, allowed: limit, remaining, resetAt };
}

export function dailyLimit(access, group) {
  const tier = dailyLimits[access.tier];
  if (!tier || !Object.hasOwn(tier, group)) throw new AiError("premium_required");
  return tier[group];
}

export async function getAiUsage(access, group) {
  const now = Date.now();
  const { day, resetAt } = usageWindows(now);
  const limit = dailyLimit(access, group);
  const record = (await userUsageRef(access.uid, group, day).get()).data() ?? {};
  return quotaDetails(record, limit, resetAt, now);
}

export async function limitAiRequests(uid) {
  const ref = adminDb.collection("ai_usage").doc(fingerprint(["requests", uid]));
  await adminDb.runTransaction(async (transaction) => {
    const now = Date.now();
    const { minute, minuteEndsAt } = usageWindows(now);
    const record = (await transaction.get(ref)).data();
    const count = record?.minute === minute ? record.count : 0;
    if (count >= 20) throw new AiError("request_rate_limited", { retryAt: minuteEndsAt });
    transaction.set(ref, { uid, minute, count: count + 1, updatedAt: FieldValue.serverTimestamp() });
  });
}

export function budgetRefs(model, windows) {
  const collection = adminDb.collection("ai_global_usage");
  return [["organization", "shared"], ["model", model]].flatMap(([scope, key]) =>
    ["minute", "day"].map((window) => ({
      ref: collection.doc(fingerprint([scope, key, window, windows[window]])),
      scope, key, window, bucket: windows[window],
      resetAt: window === "minute" ? windows.minuteEndsAt : windows.resetAt,
    }))
  );
}

export function providerCooldownRef() {
  return adminDb.collection("ai_global_usage").doc("organization_cooldown");
}

export function checkBudget(record, window, tier, tokens, now, resetAt, { scope, model, feature } = {}) {
  const limit = providerLimits[window];
  const leases = Object.values(activeLeases(record, now));
  const usedRequests = record.requests ?? 0;
  const reservedRequests = leases.length;
  const usedTokens = record.tokens ?? 0;
  const reservedTokens = leases.reduce((sum, lease) => sum + lease.tokens, 0);
  const allTokens = usedTokens + reservedTokens;
  const free = leases.filter((lease) => lease.tier === "free");
  const freeUsedRequests = record.freeRequests ?? 0;
  const freeReservedRequests = free.length;
  const freeUsedTokens = record.freeTokens ?? 0;
  const freeReservedTokens = free.reduce((sum, lease) => sum + lease.tokens, 0);
  const freeTokens = freeUsedTokens + freeReservedTokens;
  const freePercent = 100 - premiumCapacityPercent;
  const freeRequestLimit = Math.floor(limit.requests * freePercent / 100);
  const freeTokenLimit = Math.floor(limit.tokens * freePercent / 100);
  const checks = [
    { blocked: usedRequests + reservedRequests + 1 > limit.requests, reason: `${window}_requests`, kind: "request_count", used: usedRequests, reserved: reservedRequests, cap: limit.requests },
    { blocked: allTokens + tokens > limit.tokens, reason: `${window}_tokens`, kind: "token_count", used: usedTokens, reserved: reservedTokens, cap: limit.tokens },
    { blocked: tier === "free" && freeUsedRequests + freeReservedRequests + 1 > freeRequestLimit,
      reason: `free_reserved_${window}_requests`, kind: "free_request_count", used: freeUsedRequests, reserved: freeReservedRequests, cap: freeRequestLimit },
    { blocked: tier === "free" && freeTokens + tokens > freeTokenLimit,
      reason: `free_reserved_${window}_tokens`, kind: "free_token_count", used: freeUsedTokens, reserved: freeReservedTokens, cap: freeTokenLimit },
  ];
  const rejection = checks.find(({ blocked }) => blocked);
  if (rejection) {
    console.warn("[ai.capacity] reservation_rejected", {
      feature: feature ?? null,
      model: model ?? null,
      reason: rejection.reason,
      scope: scope ?? "unknown",
      window,
      requestedTokens: tokens,
      configuredTokenLimit: limit.tokens,
      usedTokens: usedTokens,
      reservedTokens: reservedTokens,
      remainingTokens: Math.max(0, limit.tokens - allTokens),
      configuredRequestLimit: limit.requests,
      usedRequests,
      reservedRequests,
      remainingRequests: Math.max(0, limit.requests - usedRequests - reservedRequests),
      freeTokenLimit,
      freeRequestLimit,
      freeUsedTokens,
      freeReservedTokens,
      freeUsedRequests,
      freeReservedRequests,
      blockedCounterKind: rejection.kind,
      blockedCounterUsed: rejection.used,
      blockedCounterReserved: rejection.reserved,
      blockedCounterLimit: rejection.cap,
      premium: tier === "premium",
      providerDispatched: false,
    });
    throw new AiError("global_capacity_exhausted", { retryAt: resetAt });
  }
}
