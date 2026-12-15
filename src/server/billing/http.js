import "server-only";

import { getSession } from "@/server/auth/session";
import { isValidOrigin } from "@/server/auth/origin";
import { BillingError } from "./razorpay";
import { rateLimit } from "./store";
import { billingMode } from "./config";

export function billingResponse(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function readBody(request, maxBytes) {
  if (Number(request.headers.get("content-length")) > maxBytes) {
    throw new BillingError(413, "Billing request is too large.");
  }
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new BillingError(413, "Billing request is too large.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
}

export function parseJson(raw) {
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    throw new BillingError(400, "Invalid billing request.");
  }
}

export function billingFailure(error, action) {
  if (error instanceof BillingError) return billingResponse({ message: error.message }, error.status);
  console.error("Razorpay billing operation failed", { action, providerStatus: Number(error?.statusCode) || undefined });
  return billingResponse({ message: "Billing could not be updated. Please try again or contact support." }, 502);
}

const requestLimits = { create: 5, verify: 12, status: 12, cancel: 5 };

export function billingHandler(action, handler) {
  return async function handle(request) {
    try {
      if (request.method !== "GET" && !isValidOrigin(request)) {
        throw new BillingError(403, "Invalid request origin.");
      }
      // Prevent cross-site requests from consuming the account's status refresh quota.
      if (request.headers.get("sec-fetch-site") === "cross-site") {
        throw new BillingError(403, "Invalid request origin.");
      }
      const user = await getSession();
      if (!user) throw new BillingError(401, "Sign in to manage your subscription.");
      if (billingMode || action !== "status") await rateLimit(user.uid, action, requestLimits[action]);
      const body = ["create", "verify"].includes(action) ? parseJson(await readBody(request, 2048)) : undefined;
      return billingResponse(await handler(user, body));
    } catch (error) {
      return billingFailure(error, action);
    }
  };
}
