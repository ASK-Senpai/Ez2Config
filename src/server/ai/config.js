import "server-only";

import { AiError } from "./errors";

const models = {
  free: process.env.GROQ_FREE_MODEL?.trim() ?? "openai/gpt-oss-20b",
  premium: process.env.GROQ_PREMIUM_MODEL?.trim() ?? "openai/gpt-oss-120b",
};

export function assertAiEnabled() {
  if (process.env.AI_ENABLED !== "true") throw new AiError("ai_disabled");
}

export function getAiModel(tier) {
  const model = tier === "free" || tier === "premium" ? models[tier] : null;
  if (!model || !/^[a-z0-9][a-z0-9._/-]{0,127}$/i.test(model)) {
    throw new AiError("ai_configuration_unavailable");
  }
  return model;
}

export function getGroqConfig(tier) {
  assertAiEnabled();
  const model = getAiModel(tier);
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey || /\s/.test(apiKey)) throw new AiError("ai_configuration_unavailable");
  return { apiKey, model };
}
