import "server-only";

import { billingMode } from "./config";
import { billingCollections, nowSeconds } from "./store";

export const terminalStatuses = new Set(["cancelled", "completed", "expired"]);

export function currentPaidPeriod(records, mode, now = nowSeconds()) {
  return records.filter((payment) =>
    payment.mode === mode && payment.amountRefunded < payment.amountPaise &&
    payment.periodStart <= now && now < payment.periodEnd
  ).sort((a, b) => b.periodEnd - a.periodEnd)[0] ?? null;
}

function billingState(record, hasReservation, paid) {
  const provider = record?.providerStatus;
  if (terminalStatuses.has(provider)) return provider;
  if (record?.cancellationAt) return "cancellation_scheduled";
  if (provider === "paused" || provider === "halted") return provider;
  if (provider === "pending") return record.paidCycles ? "payment_failed" : "payment_pending";
  if (paid) return record.mode === "live" ? "premium" : "test_premium";
  if (provider === "active" || provider === "authenticated") return "verification_pending";
  if (provider === "created") {
    if (record.expiresAt && record.expiresAt <= nowSeconds()) return "expired";
    return "authentication_pending";
  }
  return hasReservation ? "checkout_pending" : "free";
}

export async function getBillingStatus(uid) {
  const mode = billingMode;
  const initial = {
    mode,
    status: "free",
    providerStatus: null,
    entitlement: "free",
    hasPremium: false,
    hasTestPremium: false,
    checkoutPending: false,
    canCheckout: false,
    canCancel: false,
    subscription: null,
    payments: [],
  };
  if (!mode) return initial;

  const { accounts, subscriptions, payments } = billingCollections(mode);
  const account = (await accounts.doc(uid).get()).data();
  if (!account?.subscriptionId && !account?.reservation) return { ...initial, canCheckout: true };

  const [subscription, history] = await Promise.all([
    account.subscriptionId ? subscriptions.doc(account.subscriptionId).get() : null,
    payments.where("uid", "==", uid).get(),
  ]);
  const stored = subscription?.data();
  const record = stored?.uid === uid && stored.mode === mode ? stored : null;
  const records = history.docs.map((doc) => doc.data()).filter((payment) => payment.mode === mode)
    .sort((a, b) => b.periodStart - a.periodStart);
  const paid = record && currentPaidPeriod(records.filter((payment) => payment.subscriptionId === record.subscriptionId), mode);
  const providerStatus = record?.providerStatus ?? null;
  const hasPremium = Boolean(paid && mode === "live");
  const hasTestPremium = Boolean(paid && mode === "test");

  return {
    ...initial,
    status: billingState(record, Boolean(account?.reservation), paid),
    providerStatus,
    entitlement: hasPremium ? "premium" : hasTestPremium ? "test_premium" : "free",
    hasPremium,
    hasTestPremium,
    checkoutPending: Boolean(account.reservation),
    canCheckout: !account.reservation && (!record ||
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
    payments: records.map((payment) => ({
      id: payment.paymentId,
      invoiceId: payment.invoiceId,
      amountPaise: payment.amountPaise,
      amountRefunded: payment.amountRefunded,
      refunds: payment.refunds ?? [],
      date: payment.periodStart,
      status: payment.amountRefunded >= payment.amountPaise ? "refunded"
        : payment.amountRefunded > 0 ? "partially refunded" : "captured",
    })),
  };
}

// Call from trusted server code with a UID obtained from a verified session.
export async function getPremiumEntitlement(uid) {
  const { entitlement, subscription } = await getBillingStatus(uid);
  return { entitlement, paidAccessEnds: subscription?.paidAccessEnds ?? null };
}
