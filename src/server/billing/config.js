import "server-only";

import Razorpay from "razorpay";
import { pricing } from "@/lib/config/pricing";

const keyId = process.env.RAZORPAY_KEY_ID?.trim();
const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
const planId = process.env.RAZORPAY_PLAN_ID?.trim();
const cycles = Number(process.env.RAZORPAY_BILLING_CYCLES?.trim() || "12");

export const billingMode = /^rzp_(test|live)_[a-zA-Z0-9]+$/.exec(keyId || "")?.[1] ?? null;
export const credentials = billingMode && keySecret ? { keyId, keySecret } : null;
export const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();

function validCheckoutOrigin() {
  try {
    const url = new URL(process.env.APP_URL);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return billingMode === "live"
      ? url.protocol === "https:" && !loopback
      : url.protocol === "https:" || (url.protocol === "http:" && loopback);
  } catch {
    return false;
  }
}

export const checkout = {
  planId,
  cycles,
  ...pricing.premium,
};

export function billingClient() {
  return credentials && new Razorpay({ key_id: credentials.keyId, key_secret: credentials.keySecret });
}

async function fetchPlan() {
  let timer;
  try {
    return await Promise.race([
      billingClient().plans.fetch(planId),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Plan lookup timed out.")), 5000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function getCheckoutConfiguration() {
  let reason = null;
  if (!credentials) reason = "credentials_missing_or_invalid";
  else if (process.env.PAYMENTS_ENABLED !== "true") reason = "disabled";
  else if (!webhookSecret || !validCheckoutOrigin() ||
    !/^plan_[a-zA-Z0-9]+$/.test(planId || "") ||
    !Number.isInteger(cycles) || cycles < 1 || cycles > 1200 ||
    !checkout.amountPaise) reason = "configuration_incomplete";

  if (!reason) {
    try {
      const plan = await fetchPlan();
      if (plan.id !== planId || plan.item?.amount !== checkout.amountPaise ||
          plan.item?.currency !== checkout.currency || plan.period !== checkout.period ||
          plan.interval !== checkout.interval) reason = "plan_mismatch";
    } catch (error) {
      reason = [401, 403].includes(Number(error?.statusCode))
        ? "provider_credentials_rejected"
        : [400, 404].includes(Number(error?.statusCode)) ? "plan_unavailable" : "provider_unavailable";
    }
  }

  if (reason && reason !== "disabled") {
    console.warn("Razorpay checkout unavailable", { mode: billingMode, reason });
  }
  return {
    mode: billingMode,
    available: reason === null || reason === "disabled",
    enabled: reason === null,
    planName: checkout.name,
    monthlyPrice: checkout.monthlyPrice,
    amountPaise: checkout.amountPaise,
    currency: checkout.currency,
    period: checkout.period,
    cycles,
  };
}
