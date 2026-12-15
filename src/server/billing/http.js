import "server-only";

import { getSession } from "@/server/auth/session";
import { isValidOrigin } from "@/server/auth/origin";
import { BillingError } from "./razorpay";
import { rateLimit } from "./store";

export function billingResponse(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function readBody(request, maxBytes) {
  if (Number(request.headers.get("content-length")) > maxBytes) {
    throw new BillingError(413, "Billing request is too large.");
  }
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length > maxBytes) throw new BillingError(413, "Billing request is too large.");
  return raw;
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
  console.error("Razorpay Test Mode operation failed", { action, providerStatus: Number(error?.statusCode) || undefined });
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
      await rateLimit(user.uid, action, requestLimits[action]);
      const body = action === "verify" ? parseJson(await readBody(request, 2048)) : undefined;
      return billingResponse(await handler(user, body));
    } catch (error) {
      return billingFailure(error, action);
    }
  };
}
