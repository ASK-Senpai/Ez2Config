import "server-only";

function limit(name, fallback, max) {
  const raw = process.env[name]?.trim();
  const value = Number(raw);
  return /^\d+$/.test(raw ?? "") && Number.isSafeInteger(value) && value >= 1 && value <= max
    ? value : fallback;
}

export const dailyLimits = {
  free: { basic: limit("AI_FREE_BASIC_DAILY_LIMIT", 3, 1000) },
  premium: {
    basic: limit("AI_PREMIUM_BASIC_DAILY_LIMIT", 10, 1000),
    advanced: limit("AI_PREMIUM_ADVANCED_DAILY_LIMIT", 5, 1000),
    optimizer: limit("AI_PREMIUM_OPTIMIZER_DAILY_LIMIT", 10, 1000),
  },
};

export const providerLimits = {
  minute: { requests: limit("AI_GLOBAL_MODEL_RPM", 8, 120), tokens: limit("AI_GLOBAL_MODEL_TPM", 6500, 10_000_000) },
  day: { requests: limit("AI_GLOBAL_MODEL_RPD", 80, 10_000), tokens: limit("AI_GLOBAL_MODEL_TPD", 160000, 100_000_000) },
};
export const premiumCapacityPercent = limit("AI_PREMIUM_CAPACITY_PERCENT", 25, 99);
