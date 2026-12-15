import "server-only";

import { createHash } from "node:crypto";
import { AiError } from "./errors";

export function canonicalJson(value) {
  function encode(item, depth) {
    if (depth > 24) throw new AiError("invalid_analysis_input");
    if (item === null || typeof item === "string" || typeof item === "boolean" ||
        (typeof item === "number" && Number.isFinite(item))) return JSON.stringify(item);
    if (Array.isArray(item)) {
      return "[" + Array.from(item, (entry) => encode(entry, depth + 1)).join(",") + "]";
    }
    if (item && (Object.getPrototypeOf(item) === Object.prototype || Object.getPrototypeOf(item) === null)) {
      return "{" + Object.keys(item).sort().map((key) =>
        JSON.stringify(key) + ":" + encode(item[key], depth + 1)
      ).join(",") + "}";
    }
    throw new AiError("invalid_analysis_input");
  }
  const result = encode(value, 0);
  if (Buffer.byteLength(result) > 128_000) throw new AiError("invalid_analysis_input");
  return result;
}

export function fingerprint(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}
