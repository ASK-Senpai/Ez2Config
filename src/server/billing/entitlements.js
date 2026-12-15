import "server-only";

import { accounts, subscriptions, payments, nowSeconds } from "./store";

export const terminalStatuses = new Set(["cancelled", "completed", "expired"]);

export function currentPaidPeriod(records, now = nowSeconds()) {
  return records.filter((payment) =>
    payment.mode === "test" && payment.amountRefunded < payment.amountPaise &&
    payment.periodStart <= now && now < payment.periodEnd
  ).sort((a, b) => b.periodEnd - a.periodEnd)[0] ?? null;
}

export async function getBillingStatus(uid) {
  const account = (await accounts.doc(uid).get()).data();
  const [subscription, history] = await Promise.all([
    account?.subscriptionId ? subscriptions.doc(account.subscriptionId).get() : null,
    payments.where("uid", "==", uid).get(),
  ]);
  const stored = subscription?.data();
  const record = stored?.uid === uid && stored.mode === "test" ? stored : null;
  const records = history.docs.map((doc) => doc.data()).sort((a, b) => b.periodStart - a.periodStart);
  const paid = record && currentPaidPeriod(records.filter((payment) => payment.subscriptionId === record.subscriptionId));
  const providerStatus = record?.providerStatus ?? null;
  let status = "free";
  if (providerStatus === "cancelled") status = "cancelled";
  else if (terminalStatuses.has(providerStatus)) status = paid ? "test_premium" : "expired";
  else if (record?.cancellationAt) status = "cancellation_scheduled";
  else if (["pending", "halted", "paused"].includes(providerStatus)) status = "payment_failed";
  else if (paid) status = "test_premium";
  else if (["authenticated", "active"].includes(providerStatus)) status = "payment_pending";
  else if (record || account?.reservation) status = "checkout_pending";

  return {
    mode: "test",
    status,
    providerStatus,
    // Reserved for test demonstrations. It must never grant live Premium.
    hasTestPremium: Boolean(paid),
    checkoutPending: Boolean(account?.reservation),
    canCheckout: !account?.reservation && (!record ||
      (providerStatus === "created" && record.expiresAt > nowSeconds()) ||
      (terminalStatuses.has(providerStatus) && !paid)),
    canCancel: Boolean(record && !terminalStatuses.has(providerStatus) &&
      !record.cancellationAt && (providerStatus !== "active" || record.remainingCycles !== 0)),
    subscription: record && {
      name: record.planName,
      amountPaise: record.amountPaise,
      currency: record.currency,
      totalCycles: record.totalCycles,
      paidCycles: record.paidCycles,
      remainingCycles: record.remainingCycles,
      periodStart: paid?.periodStart ?? record.currentStart,
      periodEnd: paid?.periodEnd ?? record.currentEnd,
      paidAccessEnds: paid?.periodEnd ?? null,
      nextBillingAt: !record.cancellationAt && ["active", "authenticated", "pending"].includes(providerStatus)
        ? record.nextBillingAt : null,
      cancellationAt: record.cancellationAt ?? null,
    },
    payments: records.slice(0, 12).map((payment) => ({
      id: payment.paymentId,
      amountPaise: payment.amountPaise,
      date: payment.periodStart,
      status: payment.amountRefunded >= payment.amountPaise ? "refunded"
        : payment.amountRefunded > 0 ? "partially refunded" : "captured",
    })),
  };
}
