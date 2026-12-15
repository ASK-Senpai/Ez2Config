import "server-only";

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
  enabled: Boolean(
    process.env.PAYMENTS_ENABLED === "true" &&
    credentials && webhookSecret && validCheckoutOrigin() &&
    /^plan_[a-zA-Z0-9]+$/.test(planId || "") &&
    Number.isInteger(cycles) && cycles >= 1 && cycles <= 1200 &&
    pricing.premium.amountPaise
  ),
};
