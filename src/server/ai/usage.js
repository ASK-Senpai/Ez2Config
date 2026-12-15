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

export function checkBudget(record, window, tier, tokens, now, resetAt) {
  const limit = providerLimits[window];
  const leases = Object.values(activeLeases(record, now));
  const allTokens = (record.tokens ?? 0) + leases.reduce((sum, lease) => sum + lease.tokens, 0);
  const free = leases.filter((lease) => lease.tier === "free");
  const freeTokens = (record.freeTokens ?? 0) + free.reduce((sum, lease) => sum + lease.tokens, 0);
  const freePercent = 100 - premiumCapacityPercent;
  if ((record.requests ?? 0) + leases.length + 1 > limit.requests ||
      allTokens + tokens > limit.tokens ||
      (tier === "free" && ((record.freeRequests ?? 0) + free.length + 1 > Math.floor(limit.requests * freePercent / 100) ||
        freeTokens + tokens > Math.floor(limit.tokens * freePercent / 100)))) {
    throw new AiError("global_capacity_exhausted", { retryAt: resetAt });
  }
}
