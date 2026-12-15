import { billingWebhook } from "@/server/billing/webhook";

// Backward-compatible endpoint for existing Test Mode webhooks.
export const POST = billingWebhook("test");
