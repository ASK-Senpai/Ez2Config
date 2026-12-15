import { billingHandler } from "@/server/billing/http";
import { refreshSubscription } from "@/server/billing/subscriptions";

export const GET = billingHandler("status", refreshSubscription);
