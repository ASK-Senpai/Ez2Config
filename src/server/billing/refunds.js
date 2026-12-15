import "server-only";

import { providerId } from "./razorpay";

export function verifiedRefund(refund, paymentId, currency) {
  if (!providerId(refund?.id, "rfnd_") || refund.payment_id !== paymentId ||
      refund.currency !== currency || refund.status !== "processed" ||
      !Number.isSafeInteger(refund.amount) || refund.amount <= 0) return null;

  return { id: refund.id, amountPaise: refund.amount, currency, status: "processed" };
}

export async function fetchProcessedRefunds(client, payment) {
  if (!payment.amount_refunded && payment.status !== "refunded") return [];
  const refunds = [];
  const pageSize = 100;
  for (let skip = 0; ; skip += pageSize) {
    const { items } = await client.payments.fetchMultipleRefund(payment.id, { count: pageSize, skip });
    for (const item of items) {
      const refund = verifiedRefund(item, payment.id, payment.currency);
      if (refund) refunds.push(refund);
    }
    if (items.length < pageSize) return refunds;
  }
}
