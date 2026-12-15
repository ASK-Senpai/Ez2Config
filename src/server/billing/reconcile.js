import "server-only";

import { adminDb } from "@/server/firebase/admin";
import { BillingError, providerId } from "./razorpay";
import { events, payments, subscriptions, timestamp } from "./store";
import { terminalStatuses } from "./entitlements";

export function providerState(subscription) {
  return {
    providerStatus: subscription.status,
    currentStart: subscription.current_start || null,
    currentEnd: subscription.current_end || null,
    nextBillingAt: subscription.charge_at || null,
    paidCycles: subscription.paid_count ?? 0,
    remainingCycles: subscription.remaining_count ?? null,
    expiresAt: subscription.expire_by || null,
  };
}

function isPaidInvoice(invoice, record) {
  return invoice.status === "paid" &&
    (!invoice.subscription_id || invoice.subscription_id === record.subscriptionId) &&
    invoice.amount_paid === record.amountPaise && invoice.currency === record.currency &&
    providerId(invoice.payment_id, "pay_") &&
    Number.isSafeInteger(invoice.billing_start) && invoice.billing_start > 0 &&
    Number.isSafeInteger(invoice.billing_end) && invoice.billing_end > invoice.billing_start;
}

async function loadCharge(client, record, provider, paymentId) {
  if (!(provider.paid_count > 0)) return null;
  if (provider.plan_id !== record.planId || provider.quantity !== 1) return null;

  // Invoices returned by this filter belong to the stored subscription. An
  // authorization-only payment has no matching paid invoice for a billing period.
  for (let skip = 0; skip < record.totalCycles + 100; skip += 100) {
    const { items } = await client.invoices.all({ subscription_id: record.subscriptionId, count: 100, skip });
    const invoice = items.filter((item) => isPaidInvoice(item, record) && (!paymentId || item.payment_id === paymentId))
      .sort((a, b) => b.billing_end - a.billing_end)[0];
    if (invoice) {
      const payment = await client.payments.fetch(invoice.payment_id);
      const linked = payment.invoice_id === invoice.id ||
        (!payment.invoice_id && invoice.order_id && invoice.order_id === payment.order_id);
      if (linked && payment.id === invoice.payment_id && payment.captured === true &&
          ["captured", "refunded"].includes(payment.status) &&
          payment.amount === record.amountPaise && payment.currency === record.currency) {
        return {
          uid: record.uid,
          mode: "test",
          subscriptionId: record.subscriptionId,
          paymentId: payment.id,
          invoiceId: invoice.id,
          amountPaise: payment.amount,
          amountRefunded: payment.status === "refunded" ? payment.amount : payment.amount_refunded ?? 0,
          currency: payment.currency,
          periodStart: invoice.billing_start,
          periodEnd: invoice.billing_end,
        };
      }
      return null;
    }
    if (!paymentId || items.length < 100) break;
  }
  return null;
}

export async function reconcileSubscription(client, subscriptionId, options = {}) {
  const ref = subscriptions.doc(subscriptionId);
  const eventRef = options.eventId ? events.doc(options.eventId) : null;
  if (eventRef && (await eventRef.get()).exists) return { handled: true };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const snapshot = await ref.get();
    const record = snapshot.data();
    if (!record || record.mode !== "test" || (options.uid && options.uid !== record.uid)) {
      throw new BillingError(404, "Subscription not found.");
    }
    const provider = await client.subscriptions.fetch(subscriptionId);
    if (provider.id !== subscriptionId) throw new Error("Provider subscription mismatch.");
    const charge = await loadCharge(client, record, provider, options.paymentId);
    const state = providerState(provider);
    const paymentRef = charge ? payments.doc(charge.paymentId) : null;
    const handled = !options.waitForCharge || Boolean(charge);

    const result = await adminDb.runTransaction(async (transaction) => {
      const current = await transaction.get(ref);
      const event = eventRef && await transaction.get(eventRef);
      const existingPayment = paymentRef && (await transaction.get(paymentRef)).data();
      if (event?.exists) return { handled: true };
      if (!current.updateTime?.isEqual(snapshot.updateTime)) return null;

      if (existingPayment && (existingPayment.subscriptionId !== subscriptionId ||
          existingPayment.uid !== record.uid || existingPayment.invoiceId !== charge.invoiceId)) {
        throw new Error("Payment ownership mismatch.");
      }
      if (charge) {
        transaction.set(paymentRef, {
          ...charge,
          // Refund totals cannot decrease when a provider response is delayed.
          amountRefunded: Math.max(charge.amountRefunded, existingPayment?.amountRefunded ?? 0),
          createdAt: existingPayment?.createdAt ?? timestamp(),
          updatedAt: timestamp(),
        });
      }
      transaction.set(ref, {
        ...state,
        cancellationAt: terminalStatuses.has(provider.status) ? null
          : options.cancellationAt ?? record.cancellationAt ?? null,
        updatedAt: timestamp(),
      }, { merge: true });

      if (eventRef && handled) {
        transaction.create(eventRef, { subscriptionId, type: options.eventType, processedAt: timestamp() });
      }
      return { handled, verified: Boolean(charge && charge.amountRefunded < charge.amountPaise) };
    });

    if (result) return result;
  }
  throw new BillingError(409, "Billing is being updated. Please try again.");
}
