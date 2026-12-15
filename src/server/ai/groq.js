import "server-only";

import { Buffer } from "node:buffer";
import Groq from "groq-sdk";

import { getGroqConfig } from "./config";
import { AiError } from "./errors";

const requestTimeout = 15_000;
const maxCompletionTokens = 2_048;
const maxRequestBytes = 24_000;

function providerError(error) {
  if (error instanceof Groq.APIConnectionTimeoutError || error?.status === 408) {
    return new AiError("request_timeout");
  }
  if (error?.status === 429) {
    const now = Date.now();
    const value = error.headers?.get("retry-after");
    const retryAt = value && /^\d+(?:\.\d+)?$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
    return new AiError("provider_rate_limited", { retryAt: retryAt > now && Number.isFinite(retryAt) ? retryAt : now + 60_000 });
  }
  if (error?.code === "json_validate_failed") return new AiError("invalid_response");
  if ([400, 401, 403, 404, 422].includes(error?.status)) {
    return new AiError("ai_configuration_unavailable");
  }
  return new AiError("provider_unavailable");
}

function jsonObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Call only from an authorized feature service with a trusted prompt, schema,
// validator, and an allowlisted hardware context.
export function prepareGroqRequest({ tier, systemPrompt, context, schema, validate }) {
  const { apiKey, model } = getGroqConfig(tier);
  if (typeof systemPrompt !== "string" || !systemPrompt.trim() ||
      !jsonObject(context) || !jsonObject(schema) || schema.type !== "object" ||
      typeof validate !== "function") {
    throw new AiError("ai_configuration_unavailable");
  }

  let payload;
  let schemaJson;
  try {
    payload = JSON.stringify(context);
    schemaJson = JSON.stringify(schema);
  } catch {
    throw new AiError("ai_configuration_unavailable");
  }
  const bytes = [systemPrompt, payload ?? "", schemaJson ?? ""].reduce((size, text) => size + Buffer.byteLength(text), 0);
  if (typeof payload !== "string" || typeof schemaJson !== "string" || bytes > maxRequestBytes) {
    throw new AiError("ai_configuration_unavailable");
  }

  const client = new Groq({
    apiKey,
    baseURL: "https://api.groq.com",
    timeout: requestTimeout,
    maxRetries: 0,
    logLevel: "off",
  });

  // Reserve a conservative byte-based input estimate plus completion tokens,
  // which include any hidden reasoning tokens.
  return { model, reservedTokens: bytes + 256 + maxCompletionTokens,
    execute: () => requestJson(client, { model, systemPrompt, payload, schemaJson, validate }) };
}

async function requestJson(client, { model, systemPrompt, payload, schemaJson, validate }) {
  let completion;
  try {
    completion = await client.chat.completions.create({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: payload },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "feature_result", strict: true, schema: JSON.parse(schemaJson) },
      },
      include_reasoning: false,
      max_completion_tokens: maxCompletionTokens,
    });
  } catch (error) {
    throw providerError(error);
  }

  const total = completion?.usage?.total_tokens;
  const providerTokens = Number.isSafeInteger(total) && total > 0 ? total : null;
  const choice = completion?.choices?.[0];
  const content = choice?.message?.content;
  if (choice?.finish_reason !== "stop" || choice.message?.refusal || choice.message?.tool_calls?.length ||
      typeof content !== "string") {
    throw new AiError("invalid_response", { providerTokens });
  }

  try {
    const result = JSON.parse(content);
    if (jsonObject(result) && validate(result) === true) {
      return { content: result, usedTokens: providerTokens };
    }
  } catch {
    // Provider output and validator errors are never exposed to callers.
  }
  throw new AiError("invalid_response", { providerTokens });
}

export async function generateStructuredJson(options) {
  const { content } = await prepareGroqRequest(options).execute();
  return content;
}
