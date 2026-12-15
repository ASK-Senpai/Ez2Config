import "server-only";

import { adminDb } from "@/server/firebase/admin";
import { billingMode } from "./config";
import { BillingError, providerId } from "./razorpay";
import { fetchProcessedRefunds } from "./refunds";
import { billingCollections, nowSeconds, timestamp } from "./store";
import { terminalStatuses, verifiedPayment } from "./entitlements";

export function providerState(subscription) {
  return {
    providerStatus: subscription.status,
    currentStart: subscription.current_start || null,
    currentEnd: subscription.current_end || null,
    nextBillingAt: subscription.charge_at || null,
    providerPaidCycles: subscription.paid_count ?? 0,
    remainingCycles: subscription.remaining_count ?? null,
    expiresAt: subscription.expire_by || null,
  };
}

function invoiceUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "rzp.io" && !url.username && !url.password
      ? url.href : null;
  } catch {
    return null;
  }
}

function isPaidInvoice(invoice, record) {
  return providerId(invoice.id, "inv_") && invoice.status === "paid" &&
    (!invoice.subscription_id || invoice.subscription_id === record.subscriptionId) &&
    invoice.amount_paid === record.amountPaise && invoice.currency === record.currency &&
    providerId(invoice.payment_id, "pay_") &&
    Number.isSafeInteger(invoice.billing_start) && invoice.billing_start > 0 &&
    Number.isSafeInteger(invoice.billing_end) && invoice.billing_end > invoice.billing_start;
}

async function findPaidInvoice(client, record, paymentId) {
  const count = 100;
  for (let skip = 0; skip < record.totalCycles + count; skip += count) {
    const { items } = await client.invoices.all({ subscription_id: record.subscriptionId, count, skip });
    const invoice = items.filter((item) => isPaidInvoice(item, record) && (!paymentId || item.payment_id === paymentId))
      .sort((a, b) => b.billing_end - a.billing_end)[0];
    if (invoice) return invoice;
    if (!paymentId || items.length < count) break;
  }
  return null;
}

async function loadCharge(client, record, provider, options, payments) {
  // A refund may arrive long after the original charge. A previously verified
  // invoice association lets us reconcile it without scanning old invoice pages.
  const previous = options.paymentId && (await payments.doc(options.paymentId).get()).data();
  const known = previous?.subscriptionId === record.subscriptionId && previous.uid === record.uid &&
    previous.mode === record.mode && verifiedPayment(previous);
  if (!known && (provider.plan_id !== record.planId || provider.quantity !== 1)) return null;
  const invoice = known ? await client.invoices.fetch(previous.invoiceId)
    : await findPaidInvoice(client, record, options.paymentId);
  if (!invoice || !isPaidInvoice(invoice, record)) return null;

  const paymentId = known ? previous.paymentId : invoice.payment_id;
  const payment = await client.payments.fetch(paymentId);
  const linked = payment.invoice_id === invoice.id ||
    (!payment.invoice_id && invoice.order_id && invoice.order_id === payment.order_id);
  const captured = payment.captured === true || (known && payment.status === "refunded");
  if (!linked || payment.id !== paymentId || !captured ||
      !["captured", "refunded"].includes(payment.status) ||
      payment.amount !== record.amountPaise || payment.currency !== record.currency ||
      (known && (invoice.id !== previous.invoiceId ||
        (invoice.subscription_id && invoice.subscription_id !== record.subscriptionId) ||
        (invoice.payment_id && invoice.payment_id !== paymentId)))) return null;

  const refunds = await fetchProcessedRefunds(client, payment);
  if (options.refund) refunds.push(options.refund);

  return {
    uid: record.uid,
    mode: record.mode,
    subscriptionId: record.subscriptionId,
    paymentId,
    invoiceId: invoice.id,
    invoiceUrl: invoiceUrl(invoice.short_url),
    amountPaise: payment.amount,
    amountRefunded: payment.status === "refunded" ? payment.amount : 0,
    currency: payment.currency,
    periodStart: invoice.billing_start,
    periodEnd: invoice.billing_end,
    paidAt: Number.isSafeInteger(invoice.paid_at) && invoice.paid_at > 0 ? invoice.paid_at : null,
    refunds,
  };
}

export async function reconcileSubscription(client, subscriptionId, options = {}) {
  const { subscriptions, payments, events } = billingCollections();
  const ref = subscriptions.doc(subscriptionId);
  const eventRef = options.eventId ? events.doc(options.eventId) : null;
  if (eventRef && (await eventRef.get()).data()?.processedAt) return { handled: true };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const snapshot = await ref.get();
    const record = snapshot.data();
    if (!record || record.mode !== billingMode || (options.uid && options.uid !== record.uid)) {
      throw new BillingError(404, "Subscription not found.");
    }
    const provider = await client.subscriptions.fetch(subscriptionId);
    if (provider.id !== subscriptionId) throw new Error("Provider subscription mismatch.");
    const state = providerState(provider);
    const charge = provider.paid_count > 0 || options.paymentId || record.confirmationPaymentId
      ? await loadCharge(client, record, provider, options, payments)
      : null;
    const paymentRef = charge ? payments.doc(charge.paymentId) : null;
    const handled = !options.waitForCharge || Boolean(charge);
    const verifiedTime = nowSeconds();

    const result = await adminDb.runTransaction(async (transaction) => {
      const current = await transaction.get(ref);
      const event = eventRef && await transaction.get(eventRef);
      const existingPayment = paymentRef && (await transaction.get(paymentRef)).data();
      const deferred = charge ? await transaction.get(events.where("paymentId", "==", charge.paymentId)) : null;
      if (event?.data()?.processedAt) return { handled: true };
      if (!current.updateTime?.isEqual(snapshot.updateTime)) return null;

      if (existingPayment && (existingPayment.subscriptionId !== subscriptionId || existingPayment.mode !== record.mode ||
          existingPayment.uid !== record.uid || existingPayment.invoiceId !== charge.invoiceId)) {
        throw new Error("Payment ownership mismatch.");
      }

      let paymentVerified = false;
      if (charge) {
        const deferredRefunds = (deferred?.docs ?? []).map((doc) => doc.data())
          .filter((item) => item.mode === record.mode && item.status === "awaiting_payment" &&
            providerId(item.refundId, "rfnd_") && item.currency === charge.currency &&
            Number.isSafeInteger(item.amountPaise) && item.amountPaise > 0 && item.amountPaise <= charge.amountPaise)
          .map((item) => ({ id: item.refundId, amountPaise: item.amountPaise, currency: item.currency, status: "processed" }));
        const refunds = [...new Map([...(existingPayment?.refunds ?? []), ...deferredRefunds, ...charge.refunds]
          .map((refund) => [refund.id, refund])).values()];
        const confirmedTotal = refunds.reduce((sum, refund) => sum + refund.amountPaise, 0);
        const amountRefunded = Math.min(charge.amountPaise,
          Math.max(charge.amountRefunded, existingPayment?.amountRefunded ?? 0, confirmedTotal));
        paymentVerified = amountRefunded < charge.amountPaise;
        transaction.set(paymentRef, {
          ...charge,
          refunds,
          amountRefunded,
          refundStatus: amountRefunded === charge.amountPaise ? "full" : amountRefunded > 0 ? "partial" : "none",
          verifiedAt: verifiedPayment(existingPayment ?? {}) ? existingPayment.verifiedAt : timestamp(),
          activatedAt: existingPayment?.activatedAt ?? (paymentVerified && verifiedTime < charge.periodEnd
            ? Math.max(verifiedTime, charge.periodStart) : null),
          createdAt: existingPayment?.createdAt ?? timestamp(),
          updatedAt: timestamp(),
        });
        const refundIds = new Set(refunds.map(({ id }) => id));
        for (const doc of deferred?.docs ?? []) {
          const { refundId, processedAt } = doc.data();
          if (doc.id !== eventRef?.id && !processedAt && refundIds.has(refundId)) {
            transaction.update(doc.ref, { subscriptionId, status: "processed", processedAt: timestamp() });
          }
        }
      }
      transaction.set(ref, {
        ...(!terminalStatuses.has(record.providerStatus) || terminalStatuses.has(provider.status) ? state : {}),
        confirmationPaymentId: charge || terminalStatuses.has(provider.status) || terminalStatuses.has(record.providerStatus)
          ? null : record.confirmationPaymentId ?? null,
        cancellationAt: terminalStatuses.has(provider.status) || terminalStatuses.has(record.providerStatus) ? null
          : record.cancellationAt ?? null,
        updatedAt: timestamp(),
      }, { merge: true });

      if (eventRef && handled) {
        transaction.set(eventRef, {
          mode: record.mode,
          subscriptionId,
          type: options.eventType,
          status: "processed",
          ...(options.refund && { refundId: options.refund.id, paymentId: charge.paymentId }),
          processedAt: timestamp(),
        }, { merge: true });
      }
      return { handled, verified: paymentVerified };
    });

    if (result) return result;
  }
  throw new BillingError(409, "Billing is being updated. Please try again.");
}
