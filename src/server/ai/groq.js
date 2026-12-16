import "server-only";

import { Buffer } from "node:buffer";
import Groq from "groq-sdk";

import { getGroqConfig } from "./config";
import { AiError } from "./errors";

const requestTimeout = 15_000;
const maxCompletionTokens = 2_048;
const maxRequestBytes = 24_000;
const estimatedBytesPerToken = 4;

function reasoningOptions(model) {
  return /^openai\/gpt-oss-(?:20b|120b)$/.test(model) ? { reasoning_effort: "low" } : {};
}

function providerError(error, model) {
  const status = Number.isInteger(error?.status) ? error.status
    : Number.isInteger(error?.statusCode) ? error.statusCode : null;
  const rawCode = error?.error?.code ?? error?.code ?? null;
  const code = typeof rawCode === "string" && /^[a-zA-Z0-9_.-]{1,80}$/.test(rawCode) ? rawCode : null;
  const timeout = error instanceof Groq.APIConnectionTimeoutError || status === 408;
  console.error("[ai.groq] provider_error", {
    model,
    providerStatus: status,
    providerCode: code,
    finishReason: null,
    completionTokens: null,
    contentExists: false,
    timeout,
    failureStage: timeout ? "timeout" : "provider_request",
  });
  if (timeout) {
    return new AiError("request_timeout");
  }
  if (status === 429) {
    const now = Date.now();
    const value = error.headers?.get("retry-after");
    const retryAt = value && /^\d+(?:\.\d+)?$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
    return new AiError("provider_rate_limited", { retryAt: retryAt > now && Number.isFinite(retryAt) ? retryAt : now + 60_000 });
  }
  if (code === "json_validate_failed") return new AiError("invalid_response");
  if ([400, 401, 403, 404, 422].includes(status)) {
    return new AiError("ai_configuration_unavailable");
  }
  return new AiError("provider_unavailable");
}

function jsonObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeSingleLineText(value) {
  return value.replace(/\s+/gu, " ").trim();
}

function normalizeMultilineText(value) {
  return value.replace(/\r\n?/g, "\n").replace(/[\t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function normalizeStructuredOutput(value, schema) {
  if (typeof value === "string" && schema?.type === "string") {
    if (Array.isArray(schema.enum)) return value;
    return normalizeMultilineText(value);
  }
  if (Array.isArray(value) && schema?.type === "array" && schema.items) {
    return value.map((item) => typeof item === "string" && schema.items.type === "string" && !schema.items.enum
      ? normalizeSingleLineText(item) : normalizeStructuredOutput(item, schema.items));
  }
  if (jsonObject(value) && schema?.type === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      key,
      schema.properties?.[key] ? normalizeStructuredOutput(item, schema.properties[key]) : item,
    ]));
  }
  return value;
}

function diagnosticFields(issues) {
  return issues.slice(0, 20).map((issue) => {
    if (typeof issue === "string") return { path: issue, constraint: "custom_validation" };
    const { path, constraint, expected, actualType, actualLength, actualCount } = issue;
    return {
      path,
      constraint,
      ...(expected !== undefined ? { expected } : {}),
      ...(actualType ? { actualType } : {}),
      ...(Number.isSafeInteger(actualLength) ? { actualLength } : {}),
      ...(Number.isSafeInteger(actualCount) ? { actualCount } : {}),
    };
  });
}

// Call only from an authorized feature service with a trusted prompt, schema,
// validator, and an allowlisted hardware context.
export function prepareGroqRequest({ tier, systemPrompt, context, schema, schemaName = "feature_result", validate }) {
  const { apiKey, model } = getGroqConfig(tier);
  if (typeof systemPrompt !== "string" || !systemPrompt.trim() ||
      !jsonObject(context) || !jsonObject(schema) || schema.type !== "object" ||
      typeof validate !== "function" || typeof schemaName !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(schemaName)) {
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

  // JSON, English text, and schema keys average multiple UTF-8 bytes per token.
  // Use a conservative 4-byte/token estimate, plus message overhead and the
  // exact completion budget sent below (including any hidden reasoning tokens).
  const estimatedInputTokens = Math.ceil(bytes / estimatedBytesPerToken);
  return { model, reservedTokens: estimatedInputTokens + 256 + maxCompletionTokens,
    execute: () => requestJson(client, { model, schemaName, systemPrompt, payload, schemaJson, validate }) };
}

async function requestJson(client, { model, schemaName, systemPrompt, payload, schemaJson, validate }) {
  let completion;
  try {
    completion = await client.chat.completions.create({
      model,
      stream: false,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: payload },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: schemaName, strict: true, schema: JSON.parse(schemaJson) },
      },
      include_reasoning: false,
      ...reasoningOptions(model),
      max_completion_tokens: maxCompletionTokens,
    });
  } catch (error) {
    throw providerError(error, model);
  }

  const completionTokens = Number.isSafeInteger(completion?.usage?.completion_tokens)
    && completion.usage.completion_tokens > 0 ? completion.usage.completion_tokens : null;
  const totalTokens = completion?.usage?.total_tokens;
  const providerTokens = Number.isSafeInteger(totalTokens) && totalTokens > 0 ? totalTokens : null;
  const choice = completion?.choices?.[0];
  const content = choice?.message?.content;
  const finishReason = choice?.finish_reason ?? null;
  if (finishReason !== "stop" || choice?.message?.refusal || choice?.message?.tool_calls?.length || typeof content !== "string") {
    console.error("[ai.groq] response_rejected", {
      model,
      providerStatus: 200,
      providerCode: choice?.message?.refusal ? "refusal" : choice?.message?.tool_calls?.length ? "unexpected_tool_call" : null,
      finishReason,
      completionTokens,
      totalTokens: providerTokens,
      contentExists: content !== null && content !== undefined,
      contentIsString: typeof content === "string",
      timeout: false,
      failureStage: finishReason === "length" ? "token_limit" : "response_shape",
    });
    throw new AiError("invalid_response", { providerTokens });
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    console.error("[ai.groq] response_rejected", {
      model, providerStatus: 200, providerCode: null, finishReason,
      completionTokens, totalTokens: providerTokens, contentExists: true, contentIsString: true,
      timeout: false, failureStage: "json_parse",
    });
    throw new AiError("invalid_response", { providerTokens });
  }

  const responseSchema = JSON.parse(schemaJson);
  const result = normalizeStructuredOutput(parsed, responseSchema);
  let issues = ["$"];
  try {
    if (jsonObject(result)) {
      if (typeof validate.diagnose === "function") issues = validate.diagnose(result);
      else issues = validate(result) === true ? [] : ["$"];
    }
  } catch {
    issues = ["$validator"];
  }
  if (issues.length) {
    console.error("[ai.groq] response_rejected", {
      model, providerStatus: 200, providerCode: null, finishReason,
      completionTokens, totalTokens: providerTokens, contentExists: true, contentIsString: true,
      timeout: false, failureStage: "schema_validation",
      invalidPaths: issues.slice(0, 20).map((issue) => typeof issue === "string" ? issue : issue.path),
      invalidFields: diagnosticFields(issues),
    });
    throw new AiError("invalid_response", { providerTokens });
  }
  return { content: result, usedTokens: providerTokens };
}

export async function generateStructuredJson(options) {
  const { content } = await prepareGroqRequest(options).execute();
  return content;
}
