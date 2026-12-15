import { createHash } from "node:crypto";

import { testWebhookSecret } from "@/server/billing/config";
import { billingFailure, billingResponse, parseJson, readBody } from "@/server/billing/http";
import { BillingError, providerId, razorpay, validSignature } from "@/server/billing/razorpay";
import { accounts, events, payments, subscriptions } from "@/server/billing/store";
import { attachReservation } from "@/server/billing/subscriptions";
import { reconcileSubscription } from "@/server/billing/reconcile";

const lifecycleEvents = new Set([
  "subscription.authenticated", "subscription.activated", "subscription.charged",
  "subscription.pending", "subscription.halted", "subscription.cancelled",
  "subscription.completed", "subscription.updated", "subscription.paused", "subscription.resumed",
]);

export async function POST(request) {
  try {
    if (!testWebhookSecret) throw new BillingError(503, "Test Mode webhook is unavailable.");
    const raw = await readBody(request, 256 * 1024);
    if (!validSignature(raw, request.headers.get("x-razorpay-signature"), testWebhookSecret)) {
      throw new BillingError(401, "Invalid webhook signature.");
    }
    const deliveryId = request.headers.get("x-razorpay-event-id");
    if (!deliveryId || deliveryId.length > 200) throw new BillingError(400, "Invalid webhook event ID.");

    const eventId = createHash("sha256").update(deliveryId).digest("hex");
    if ((await events.doc(eventId).get()).exists) return billingResponse({ received: true });

    const event = parseJson(raw);
    const eventType = event?.event;
    const payload = event?.payload;
    const lifecycle = lifecycleEvents.has(eventType);
    if (!lifecycle && eventType !== "refund.processed") return billingResponse({ received: true });

    let subscriptionId = payload?.subscription?.entity?.id;
    let paymentId = eventType === "subscription.charged" ? payload?.payment?.entity?.id : undefined;
    if (eventType === "refund.processed") {
      paymentId = payload?.refund?.entity?.payment_id;
      if (!providerId(paymentId, "pay_")) throw new BillingError(400, "Invalid refund event.");
      const record = (await payments.doc(paymentId).get()).data();
      // An unrecorded payment confers no entitlement. Its later verification
      // reads the current refund state directly from Razorpay.
      if (!record) return billingResponse({ received: true });
      subscriptionId = record.subscriptionId;
    }
    if (!providerId(subscriptionId, "sub_") ||
        (paymentId !== undefined && !providerId(paymentId, "pay_"))) {
      throw new BillingError(400, "Invalid subscription event.");
    }

    const client = razorpay();
    if (!(await subscriptions.doc(subscriptionId).get()).exists) {
      const provider = await client.subscriptions.fetch(subscriptionId);
      const token = provider.notes?.ez2config_attempt;
      if (typeof token !== "string" || !/^[a-f0-9-]{36}$/.test(token)) return billingResponse({ received: true });

      const candidates = await accounts.where("reservation.token", "==", token).limit(1).get();
      const candidate = candidates.docs[0];
      if (candidate) await attachReservation(candidate.ref, candidate.data().reservation, provider);
      else if (!(await subscriptions.doc(subscriptionId).get()).exists) {
        throw new BillingError(409, "The subscription association is not yet available.");
      }
    }

    const result = await reconcileSubscription(client, subscriptionId, {
      paymentId, eventId, eventType,
      waitForCharge: eventType === "subscription.charged" || eventType === "refund.processed",
    });
    if (!result.handled) throw new BillingError(503, "Payment confirmation is pending.");
    return billingResponse({ received: true });
  } catch (error) {
    return billingFailure(error, "webhook");
  }
}
