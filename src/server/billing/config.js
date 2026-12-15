import "server-only";

import { pricing } from "@/lib/config/pricing";

const keyId = process.env.RAZORPAY_KEY_ID?.trim();
const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
const planId = process.env.RAZORPAY_PLAN_ID?.trim();
const cycles = Number(process.env.RAZORPAY_BILLING_CYCLES?.trim() || "12");

function validOrigin() {
  try {
    const url = new URL(process.env.APP_URL);
    return url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
  } catch {
    return false;
  }
}

export const testCredentials = /^rzp_test_[a-zA-Z0-9]+$/.test(keyId || "") && keySecret
  ? { keyId, keySecret }
  : null;

export const testWebhookSecret = webhookSecret;
export const testCheckout = {
  planId,
  cycles,
  enabled: Boolean(
    process.env.RAZORPAY_TEST_CHECKOUT_ENABLED === "true" &&
    process.env.PAYMENTS_ENABLED === "false" &&
    testCredentials && webhookSecret && validOrigin() &&
    /^plan_[a-zA-Z0-9]+$/.test(planId || "") &&
    Number.isInteger(cycles) && cycles >= 1 && cycles <= 1200 &&
    pricing.premium.amountPaise
  ),
};
