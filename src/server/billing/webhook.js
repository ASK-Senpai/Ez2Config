import "server-only";

import { createHash } from "node:crypto";

import { adminDb } from "@/server/firebase/admin";
import { billingMode, webhookSecret } from "./config";
import { billingFailure, billingResponse, parseJson, readBody } from "./http";
import { BillingError, providerId, razorpay, validSignature } from "./razorpay";
import { verifiedRefund } from "./refunds";
import { billingCollections, timestamp } from "./store";
import { attachReservation } from "./subscriptions";
import { reconcileSubscription } from "./reconcile";

const lifecycleEvents = new Set([
  "subscription.authenticated", "subscription.activated", "subscription.charged",
  "subscription.pending", "subscription.halted", "subscription.cancelled",
  "subscription.completed", "subscription.updated", "subscription.paused", "subscription.resumed",
]);

async function findSubscription(client, subscriptionId, { subscriptions, accounts }) {
  if ((await subscriptions.doc(subscriptionId).get()).exists) return true;
  const provider = await client.subscriptions.fetch(subscriptionId);
  const token = provider.notes?.ez2config_attempt;
  if (typeof token !== "string" || !/^[a-f0-9-]{36}$/.test(token)) return false;

  const candidates = await accounts.where("reservation.token", "==", token).limit(1).get();
  const candidate = candidates.docs[0];
  if (candidate) await attachReservation(candidate.ref, candidate.data().reservation, provider);
  else if (!(await subscriptions.doc(subscriptionId).get()).exists) {
    throw new BillingError(409, "The subscription association is not yet available.");
  }
  return true;
}

async function handleRefund(client, eventRef, refundEntity, { payments }) {
  const { id, payment_id: paymentId } = refundEntity ?? {};
  if (!providerId(id, "rfnd_") || !providerId(paymentId, "pay_")) {
    throw new BillingError(400, "Invalid refund event.");
  }

  const providerRefund = await client.payments.fetchRefund(paymentId, id);
  const refund = verifiedRefund(providerRefund, paymentId, "INR");
  if (!refund || refund.id !== id) throw new BillingError(503, "Refund confirmation is pending.");

  // A refund can precede the charge webhook. Record the verified receipt
  // durably and let the charge transaction link it when the invoice is verified.
  const knownPayment = await adminDb.runTransaction(async (transaction) => {
    const event = await transaction.get(eventRef);
    const payment = (await transaction.get(payments.doc(paymentId))).data();
    if (event.exists) return null;
    if (payment) {
      if (payment.mode !== billingMode || payment.currency !== refund.currency ||
          refund.amountPaise > payment.amountPaise) throw new Error("Refund ownership or amount mismatch.");
      return payment;
    }
    transaction.create(eventRef, {
      mode: billingMode,
      type: "refund.processed",
      status: "awaiting_payment",
      paymentId,
      refundId: refund.id,
      amountPaise: refund.amountPaise,
      currency: refund.currency,
      receivedAt: timestamp(),
    });
    return null;
  });

  if (!knownPayment) return;
  const result = await reconcileSubscription(client, knownPayment.subscriptionId, {
    paymentId,
    refund,
    eventId: eventRef.id,
    eventType: "refund.processed",
    waitForCharge: true,
  });
  if (!result.handled) throw new BillingError(503, "Refund confirmation is pending.");
}

export function billingWebhook(endpointMode) {
  return async function handle(request) {
    try {
      if (!billingMode || !webhookSecret) throw new BillingError(503, "Billing webhook is unavailable.");
      if (endpointMode !== billingMode) throw new BillingError(404, "Webhook endpoint unavailable.");
      const raw = await readBody(request, 256 * 1024);
      if (!validSignature(raw, request.headers.get("x-razorpay-signature"), webhookSecret)) {
        throw new BillingError(401, "Invalid webhook signature.");
      }
      const deliveryId = request.headers.get("x-razorpay-event-id");
      if (!deliveryId || deliveryId.length > 200) throw new BillingError(400, "Invalid webhook event ID.");

      const eventId = createHash("sha256").update(deliveryId).digest("hex");
      const store = billingCollections();
      const eventRef = store.events.doc(eventId);
      if ((await eventRef.get()).exists) return billingResponse({ received: true });

      const event = parseJson(raw);
      const eventType = event?.event;
      const payload = event?.payload;
      if (!lifecycleEvents.has(eventType) && eventType !== "refund.processed") {
        return billingResponse({ received: true });
      }
      const client = razorpay();
      if (eventType === "refund.processed") {
        await handleRefund(client, eventRef, payload?.refund?.entity, store);
        return billingResponse({ received: true });
      }

      const subscriptionId = payload?.subscription?.entity?.id;
      const paymentId = eventType === "subscription.charged" ? payload?.payment?.entity?.id : undefined;
      if (!providerId(subscriptionId, "sub_") ||
          (paymentId !== undefined && !providerId(paymentId, "pay_"))) {
        throw new BillingError(400, "Invalid subscription event.");
      }
      if (!(await findSubscription(client, subscriptionId, store))) return billingResponse({ received: true });

      const result = await reconcileSubscription(client, subscriptionId, {
        paymentId, eventId, eventType, waitForCharge: eventType === "subscription.charged",
      });
      if (!result.handled) throw new BillingError(503, "Payment confirmation is pending.");
      return billingResponse({ received: true });
    } catch (error) {
      return billingFailure(error, "webhook");
    }
  };
}
