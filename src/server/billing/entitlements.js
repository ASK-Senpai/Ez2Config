import "server-only";

import { billingMode, checkout } from "./config";
import { billingCollections, nowSeconds } from "./store";
import { providerId } from "./razorpay";

export const terminalStatuses = new Set(["cancelled", "completed", "expired"]);

export function matchesAgreement(payment, agreement) {
  return agreement && payment.uid === agreement.uid && payment.mode === agreement.mode &&
    payment.subscriptionId === agreement.subscriptionId &&
    payment.currency === "INR" && payment.currency === agreement.currency &&
    Number.isSafeInteger(payment.amountPaise) && payment.amountPaise > 0 &&
    payment.amountPaise === agreement.amountPaise &&
    providerId(payment.paymentId, "pay_") && providerId(payment.invoiceId, "inv_") &&
    Number.isSafeInteger(payment.periodStart) && payment.periodStart > 0 &&
    Number.isSafeInteger(payment.periodEnd) && payment.periodEnd > payment.periodStart &&
    Number.isSafeInteger(payment.amountRefunded) && payment.amountRefunded >= 0;
}

export function verifiedPayment(payment) {
  return payment.verifiedAt?.seconds > 0;
}

export function coversPaidTime(payment, now = nowSeconds()) {
  return payment.amountRefunded < payment.amountPaise && payment.periodEnd > now;
}

export function reusableAttempt(agreement, now = nowSeconds()) {
  return agreement?.providerStatus === "created" && agreement.expiresAt > now &&
    !agreement.confirmationPaymentId && agreement.planId === checkout.planId &&
    agreement.amountPaise === checkout.amountPaise && agreement.totalCycles === checkout.cycles;
}

function describeMembership(agreement, payment, payments) {
  const provider = agreement.providerStatus;
  const status = terminalStatuses.has(provider) ? provider
    : agreement.cancellationAt ? "cancellation_scheduled"
      : provider === "pending" ? "renewal_pending"
        : ["halted", "paused"].includes(provider) ? provider : "active";
  const paidCycles = new Set(payments.filter((item) => item.subscriptionId === agreement.subscriptionId)
    .map((item) => item.invoiceId)).size;

  return {
    subscriptionId: agreement.subscriptionId,
    paymentId: payment.paymentId,
    name: agreement.planName,
    amountPaise: agreement.amountPaise,
    status,
    paidPeriodStart: payment.periodStart,
    activatedAt: payment.activatedAt ?? null,
    paidAccessEnds: payment.periodEnd,
    nextBillingAt: !agreement.cancellationAt && ["active", "pending"].includes(provider)
      && agreement.remainingCycles !== 0 ? agreement.nextBillingAt : null,
    remainingCycles: terminalStatuses.has(provider) || agreement.cancellationAt
      ? null : agreement.remainingCycles,
    cancellationAt: agreement.cancellationAt ?? null,
    paidCycles,
  };
}

export async function readBillingRecords(uid) {
  const { accounts, subscriptions, payments } = billingCollections();
  const [account, subscriptionDocs, paymentDocs] = await Promise.all([
    accounts.doc(uid).get(),
    subscriptions.where("uid", "==", uid).get(),
    payments.where("uid", "==", uid).get(),
  ]);
  const agreements = new Map(subscriptionDocs.docs.map((doc) => [doc.id, doc.data()])
    .filter(([id, agreement]) => agreement.mode === billingMode && agreement.subscriptionId === id));
  const records = paymentDocs.docs.map((doc) => doc.data())
    .filter((payment) => matchesAgreement(payment, agreements.get(payment.subscriptionId)));
  return { account: account.data(), agreements, records };
}

export async function getBillingStatus(uid) {
  const mode = billingMode;
  const initial = {
    mode, status: "free", providerStatus: null, entitlement: "free",
    membership: null, attempt: null, cancellationAt: null, canCheckout: false, canCancel: false, history: [],
  };
  if (!mode) return initial;

  const { account, agreements, records } = await readBillingRecords(uid);
  const verified = records.filter(verifiedPayment).sort((a, b) => b.periodEnd - a.periodEnd);
  const now = nowSeconds();
  const latest = agreements.get(account?.subscriptionId);
  const paid = verified.find((item) => item.periodStart <= now && coversPaidTime(item, now));
  const membership = paid ? describeMembership(agreements.get(paid.subscriptionId), paid, verified) : null;
  const legacyPending = records.some((item) => !verifiedPayment(item) && coversPaidTime(item, now));
  const futurePaid = verified.some((item) => item.periodStart > now && coversPaidTime(item, now));
  const liveAgreement = latest && !terminalStatuses.has(latest.providerStatus);
  const canResume = !legacyPending && !futurePaid && !membership && reusableAttempt(latest, now);
  const hasBilledAgreement = verified.some((item) => item.subscriptionId === latest?.subscriptionId);

  let attempt = null;
  if (!membership && (legacyPending || futurePaid ||
      (latest?.confirmationPaymentId && !terminalStatuses.has(latest.providerStatus)))) {
    attempt = { status: "verification_pending", canResume: false };
  } else if (!membership && (account?.reservation || liveAgreement)) {
    const provider = latest?.providerStatus;
    const status = account?.reservation ? "checkout_pending"
      : provider === "created" ? latest.expiresAt <= now ? "expiry_pending" : "checkout_incomplete"
        : provider === "halted" ? "payment_failed"
          : provider === "pending" ? "payment_pending"
            : provider === "paused" ? "paused" : "verification_pending";
    attempt = { status, canResume: Boolean(account?.reservation || canResume) };
  }

  const history = [...agreements.values()].map((agreement) => {
    const payments = verified.filter((item) => item.subscriptionId === agreement.subscriptionId);
    return {
      id: agreement.subscriptionId,
      name: agreement.planName,
      amountPaise: agreement.amountPaise,
      status: agreement.providerStatus,
      paidCycles: new Set(payments.map((item) => item.invoiceId)).size,
      payments: payments.map((item) => ({
        id: item.paymentId,
        invoiceId: item.invoiceId,
        invoiceUrl: item.invoiceUrl ?? null,
        currency: item.currency,
        date: item.paidAt ?? item.periodStart,
        amountPaise: item.amountPaise,
        amountRefunded: item.amountRefunded,
        refunds: item.refunds ?? [],
      })),
    };
  }).filter((item) => item.payments.length > 0)
    .sort((a, b) => (b.payments[0]?.date ?? 0) - (a.payments[0]?.date ?? 0));

  return {
    ...initial,
    providerStatus: latest?.providerStatus ?? null,
    status: membership?.status ?? attempt?.status ?? "free",
    entitlement: membership ? mode === "live" ? "premium" : "test_premium" : "free",
    membership,
    attempt,
    cancellationAt: latest?.cancellationAt ?? null,
    canCheckout: !membership && !legacyPending && !futurePaid && !account?.reservation &&
      (!liveAgreement || canResume),
    canCancel: Boolean(liveAgreement && hasBilledAgreement && !latest.cancellationAt &&
      (latest.providerStatus !== "active" || latest.remainingCycles !== 0)),
    history,
  };
}

// Call only with a UID obtained from a verified session.
export async function getPremiumEntitlement(uid) {
  const { entitlement, membership } = await getBillingStatus(uid);
  return { entitlement, paidAccessEnds: membership?.paidAccessEnds ?? null };
}
