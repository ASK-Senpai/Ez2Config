import { billingHandler } from "@/server/billing/http";
import { cancelSubscription } from "@/server/billing/subscriptions";

export const POST = billingHandler("cancel", cancelSubscription);
