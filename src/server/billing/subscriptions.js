import "server-only";

import { randomUUID } from "node:crypto";
import { adminDb } from "@/server/firebase/admin";
import { billingMode, checkout, credentials, getCheckoutConfiguration } from "./config";
import { billingCollections, timestamp, nowSeconds } from "./store";
import { BillingError, providerId, razorpay, validSignature } from "./razorpay";
import { providerState, reconcileSubscription } from "./reconcile";
import {
  coversPaidTime, getBillingStatus, matchesAgreement, readBillingRecords,
  reusableAttempt, terminalStatuses, verifiedPayment,
} from "./entitlements";

const authorizationWindow = 30 * 60;

export async function attachReservation(accountRef, reservation, provider) {
  if (!providerId(provider.id, "sub_") || provider.notes?.ez2config_attempt !== reservation.token ||
      provider.plan_id !== reservation.planId || provider.quantity !== 1 ||
      provider.total_count !== reservation.totalCycles) {
    throw new Error("Subscription does not match the creation reservation.");
  }
  const { subscriptions } = billingCollections();
  const subscriptionRef = subscriptions.doc(provider.id);
  await adminDb.runTransaction(async (transaction) => {
    const account = (await transaction.get(accountRef)).data();
    const existing = (await transaction.get(subscriptionRef)).data();
    if (existing) {
      if (existing.uid !== accountRef.id || existing.mode !== billingMode || existing.attemptToken !== reservation.token) {
        throw new Error("Subscription ownership mismatch.");
      }
      return;
    }
    if (account?.reservation?.token !== reservation.token) {
      throw new BillingError(409, "Another billing request is already in progress.");
    }
    transaction.create(subscriptionRef, {
      ...providerState(provider),
      uid: accountRef.id,
      subscriptionId: provider.id,
      mode: billingMode,
      attemptToken: reservation.token,
      planId: reservation.planId,
      planName: reservation.planName,
      amountPaise: reservation.amountPaise,
      currency: "INR",
      billingInterval: 1,
      billingPeriod: "monthly",
      totalCycles: reservation.totalCycles,
      cancellationAt: null,
      createdAt: timestamp(),
      updatedAt: timestamp(),
    });
    transaction.update(accountRef, { subscriptionId: provider.id, reservation: null, updatedAt: timestamp() });
  });
}

async function recoverReservation(client, accountRef, reservation) {
  if (nowSeconds() - reservation.startedAt < 15) {
    throw new BillingError(409, "Checkout creation is still in progress. Try again shortly.");
  }
  for (let skip = 0; skip < 500; skip += 100) {
    const { items } = await client.subscriptions.all({
      plan_id: reservation.planId,
      from: reservation.startedAt - 300,
      to: reservation.expiresAt + 300,
      count: 100,
      skip,
    });
    const found = items.find((item) => item.notes?.ez2config_attempt === reservation.token);
    if (found) {
      await attachReservation(accountRef, reservation, found);
      return;
    }
    if (items.length < 100) break;
  }
  // A missing list result cannot prove an uncertain create did not succeed.
  // Retain the reservation until Razorpay confirms the outcome.
  throw new BillingError(409, "The earlier checkout could not be confirmed. Try again shortly or contact support.");
}

export async function createCheckout(user, acceptedTerms) {
  const configuration = await getCheckoutConfiguration();
  if (!configuration.enabled) throw new BillingError(503, "Payment service currently unavailable.");
  // Compare the terms shown in the dialog with current server configuration.
  if (acceptedTerms?.mode !== configuration.mode || acceptedTerms.amountPaise !== checkout.amountPaise ||
      acceptedTerms.cycles !== checkout.cycles || acceptedTerms.planName !== checkout.name) {
    throw new BillingError(409, "Subscription terms changed. Reload the page and review them before paying.");
  }
  const { accounts, subscriptions, payments } = billingCollections();
  const client = razorpay();
  const accountRef = accounts.doc(user.uid);
  const previous = (await accountRef.get()).data();
  if (previous?.reservation) await recoverReservation(client, accountRef, previous.reservation);

  const account = (await accountRef.get()).data();
  const currentId = account?.subscriptionId;
  if (currentId) await reconcileSubscription(client, currentId, { uid: user.uid });

  const startedAt = nowSeconds();
  const reservation = {
    token: randomUUID(),
    planId: checkout.planId,
    planName: checkout.name,
    amountPaise: checkout.amountPaise,
    totalCycles: checkout.cycles,
    startedAt,
    expiresAt: startedAt + authorizationWindow,
  };

  const reusableId = await adminDb.runTransaction(async (transaction) => {
    const current = (await transaction.get(accountRef)).data();
    if (current?.reservation || currentId !== current?.subscriptionId) {
      throw new BillingError(409, "Another billing request is already in progress.");
    }

    // The latest checkout pointer cannot replace access from an earlier agreement.
    const agreements = await transaction.get(subscriptions.where("uid", "==", user.uid));
    const agreementById = new Map(agreements.docs.map((doc) => [doc.id, doc.data()]));
    const charges = await transaction.get(payments.where("uid", "==", user.uid));
    if (charges.docs.some((doc) => {
      const payment = doc.data();
      return payment.mode === billingMode &&
        matchesAgreement(payment, agreementById.get(payment.subscriptionId)) && coversPaidTime(payment);
    })) {
      throw new BillingError(409, "An existing paid period or payment awaiting verification requires your attention.");
    }

    if (currentId) {
      const record = agreementById.get(currentId);
      if (record?.uid !== user.uid || record.mode !== billingMode) throw new Error("Subscription ownership mismatch.");
      if (reusableAttempt(record)) return currentId;
      if (!terminalStatuses.has(record.providerStatus)) {
        throw new BillingError(409, "Refresh billing to check the existing checkout or subscription before starting another.");
      }
    }
    transaction.set(accountRef, { reservation, mode: billingMode, updatedAt: timestamp() }, { merge: true });
    return null;
  });

  let subscriptionId = reusableId;
  if (!subscriptionId) {
    let provider;
    try {
      provider = await client.subscriptions.create({
        plan_id: reservation.planId,
        quantity: 1,
        total_count: reservation.totalCycles,
        expire_by: reservation.expiresAt,
        customer_notify: false,
        notes: { ez2config_attempt: reservation.token },
      });
    } catch (error) {
      // Clear only a definitive provider rejection, never a timeout or ambiguous outcome.
      if ([400, 401, 403].includes(error?.statusCode) && error.error?.code === "BAD_REQUEST_ERROR") {
        await adminDb.runTransaction(async (transaction) => {
          const current = (await transaction.get(accountRef)).data();
          if (current?.reservation?.token === reservation.token) {
            transaction.update(accountRef, { reservation: null, updatedAt: timestamp() });
          }
        });
      }
      throw error;
    }
    await attachReservation(accountRef, reservation, provider);
    subscriptionId = provider.id;
  }

  return {
    keyId: credentials.keyId,
    mode: billingMode,
    subscriptionId,
    prefill: { name: user.name || "", email: user.email || "" },
    billing: await getBillingStatus(user.uid),
  };
}

export async function verifyCheckout(user, body) {
  const { subscriptions, payments } = billingCollections();
  const client = razorpay();
  const paymentId = body?.razorpay_payment_id;
  const submittedId = body?.razorpay_subscription_id;
  const agreement = providerId(submittedId, "sub_") && (await subscriptions.doc(submittedId).get()).data();
  const id = agreement?.subscriptionId;
  if (!providerId(paymentId, "pay_") || id !== submittedId || agreement?.uid !== user.uid ||
      agreement?.mode !== billingMode || typeof body.razorpay_signature !== "string" ||
      !validSignature(`${paymentId}|${id}`, body.razorpay_signature, credentials.keySecret)) {
    throw new BillingError(400, "The payment confirmation could not be verified.");
  }
  // A valid callback identifies the attempt, even if Razorpay's invoice API
  // is temporarily unavailable. Recording it blocks retries without granting access.
  const ref = subscriptions.doc(id);
  await adminDb.runTransaction(async (transaction) => {
    const stored = (await transaction.get(ref)).data();
    const payment = (await transaction.get(payments.doc(paymentId))).data();
    if (stored?.uid !== user.uid || stored.mode !== billingMode) {
      throw new BillingError(404, "Subscription not found.");
    }
    if (!terminalStatuses.has(stored.providerStatus) &&
        !(payment && matchesAgreement(payment, stored) && verifiedPayment(payment))) {
      transaction.update(ref, { confirmationPaymentId: paymentId });
    }
  });
  const result = await reconcileSubscription(client, id, { uid: user.uid, paymentId });
  const billing = await getBillingStatus(user.uid);
  return { ...billing, paymentVerified: result.verified, membershipActivated: Boolean(
    result.verified && billing.membership?.subscriptionId === id && billing.membership.paymentId === paymentId
  ) };
}

export async function refreshSubscription(user) {
  if (!credentials) return getBillingStatus(user.uid);
  const { accounts, subscriptions } = billingCollections();
  const accountRef = accounts.doc(user.uid);
  let account = (await accountRef.get()).data();
  const client = razorpay();

  if (account?.reservation) {
    try {
      await recoverReservation(client, accountRef, account.reservation);
      account = (await accountRef.get()).data();
    } catch (error) {
      if (!(error instanceof BillingError) || error.status !== 409) throw error;
    }
  }

  if (account?.subscriptionId) {
    const stored = (await subscriptions.doc(account.subscriptionId).get()).data();
    const lastUpdated = stored?.updatedAt?.seconds ?? 0;
    if (nowSeconds() - lastUpdated >= 8) {
      await reconcileSubscription(client, account.subscriptionId, { uid: user.uid });
    }
  }
  // Older payment records are retained. Only re-verify those that could
  // still affect access, and bound the provider work per request.
  const { records } = await readBillingRecords(user.uid);
  for (const payment of records.filter((item) => !verifiedPayment(item) && coversPaidTime(item)).slice(0, 3)) {
    await reconcileSubscription(client, payment.subscriptionId, { uid: user.uid, paymentId: payment.paymentId });
  }
  return getBillingStatus(user.uid);
}

export async function cancelSubscription(user) {
  const { accounts, subscriptions } = billingCollections();
  const client = razorpay();
  const account = (await accounts.doc(user.uid).get()).data();
  const id = account?.subscriptionId;
  if (!id) throw new BillingError(404, "Subscription not found.");
  await reconcileSubscription(client, id, { uid: user.uid });
  const record = (await subscriptions.doc(id).get()).data();
  if (terminalStatuses.has(record.providerStatus) || record.cancellationAt) return getBillingStatus(user.uid);
  if (!(await getBillingStatus(user.uid)).canCancel) {
    throw new BillingError(409, "Refresh billing to confirm the payment or let the unpaid checkout expire.");
  }

  // Use cycle-end cancellation for active subscriptions. Any other eligible
  // cancellation leaves verified paid periods intact in our payment records.
  const atCycleEnd = record.providerStatus === "active";
  if (record.providerStatus === "active" && record.remainingCycles === 0) {
    throw new BillingError(409, "This subscription is in its final cycle and has no more renewals.");
  }
  let cancelled;
  try {
    cancelled = await client.subscriptions.cancel(id, atCycleEnd);
  } catch (error) {
    await reconcileSubscription(client, id, { uid: user.uid });
    const status = await getBillingStatus(user.uid);
    if (status.providerStatus === "cancelled" || status.cancellationAt) return status;
    throw error;
  }
  if (cancelled.id !== id || (!atCycleEnd && cancelled.status !== "cancelled")) {
    throw new BillingError(409, "Razorpay has not yet confirmed cancellation.");
  }
  if (atCycleEnd && cancelled.status !== "cancelled") {
    const cancellationAt = cancelled.current_end || record.currentEnd;
    if (!cancellationAt) throw new BillingError(409, "Razorpay has not yet confirmed the cancellation date.");

    // Persist the confirmed schedule even if payment or invoice lookup is unavailable.
    const ref = subscriptions.doc(id);
    await adminDb.runTransaction(async (transaction) => {
      const latest = (await transaction.get(ref)).data();
      if (!latest || latest.uid !== user.uid || latest.mode !== billingMode) {
        throw new BillingError(404, "Subscription not found.");
      }
      if (!terminalStatuses.has(latest.providerStatus)) {
        transaction.update(ref, { cancellationAt, updatedAt: timestamp() });
      }
    });
  } else {
    await reconcileSubscription(client, id, { uid: user.uid });
  }
  return getBillingStatus(user.uid);
}
