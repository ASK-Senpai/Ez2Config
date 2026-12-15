import { billingHandler } from "@/server/billing/http";
import { createCheckout } from "@/server/billing/subscriptions";

export const POST = billingHandler("create", createCheckout);
