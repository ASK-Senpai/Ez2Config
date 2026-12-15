import { billingHandler } from "@/server/billing/http";
import { verifyCheckout } from "@/server/billing/subscriptions";

export const POST = billingHandler("verify", verifyCheckout);
