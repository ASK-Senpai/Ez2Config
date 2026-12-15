import "server-only";

import { randomUUID } from "node:crypto";
import { adminDb } from "@/server/firebase/admin";
import { pricing } from "@/lib/config/pricing";
import { billingMode, checkout, credentials } from "./config";
import { billingCollections, timestamp, nowSeconds } from "./store";
import { BillingError, providerId, razorpay, validSignature } from "./razorpay";
import { providerState, reconcileSubscription } from "./reconcile";
import { currentPaidPeriod, getBillingStatus, terminalStatuses } from "./entitlements";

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

async function checkPlan(client) {
  const plan = await client.plans.fetch(checkout.planId);
  const { amountPaise, currency, period, interval } = pricing.premium;
  if (plan.id !== checkout.planId || plan.item?.amount !== amountPaise ||
      plan.item?.currency !== currency || plan.period !== period || plan.interval !== interval) {
    console.error("Razorpay plan does not match the advertised subscription.");
    throw new BillingError(503, "Checkout is unavailable because the subscription plan could not be confirmed.");
  }
}

export async function createCheckout(user) {
  if (!checkout.enabled) throw new BillingError(503, "Checkout is unavailable.");
  const { accounts, subscriptions, payments } = billingCollections();
  const client = razorpay();
  const accountRef = accounts.doc(user.uid);
  const previous = (await accountRef.get()).data();
  if (previous?.reservation) await recoverReservation(client, accountRef, previous.reservation);

  const account = (await accountRef.get()).data();
  const currentId = account?.subscriptionId;
  if (currentId) await reconcileSubscription(client, currentId, { uid: user.uid });
  await checkPlan(client);

  const startedAt = nowSeconds();
  const reservation = {
    token: randomUUID(),
    planId: checkout.planId,
    planName: pricing.premium.name,
    amountPaise: pricing.premium.amountPaise,
    totalCycles: checkout.cycles,
    startedAt,
    expiresAt: startedAt + authorizationWindow,
  };

  const reusableId = await adminDb.runTransaction(async (transaction) => {
    const current = (await transaction.get(accountRef)).data();
    if (current?.reservation || currentId !== current?.subscriptionId) {
      throw new BillingError(409, "Another billing request is already in progress.");
    }
    if (currentId) {
      const record = (await transaction.get(subscriptions.doc(currentId))).data();
      if (record?.uid !== user.uid || record.mode !== billingMode) throw new Error("Subscription ownership mismatch.");
      if (record.providerStatus === "created" && record.expiresAt > nowSeconds() &&
          record.planId === reservation.planId && record.totalCycles === reservation.totalCycles &&
          record.amountPaise === reservation.amountPaise) return currentId;
      if (!terminalStatuses.has(record.providerStatus)) {
        throw new BillingError(409, "Manage or cancel your existing subscription before starting another.");
      }
      const paid = await transaction.get(payments.where("subscriptionId", "==", currentId));
      if (currentPaidPeriod(paid.docs.map((doc) => doc.data()), billingMode)) {
        throw new BillingError(409, "You still have an active Premium period.");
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
  };
}

export async function verifyCheckout(user, body) {
  const { accounts } = billingCollections();
  const client = razorpay();
  const account = (await accounts.doc(user.uid).get()).data();
  const id = account?.subscriptionId;
  const paymentId = body?.razorpay_payment_id;
  if (!providerId(paymentId, "pay_") || !id || body.razorpay_subscription_id !== id ||
      typeof body.razorpay_signature !== "string" ||
      !validSignature(`${paymentId}|${id}`, body.razorpay_signature, credentials.keySecret)) {
    throw new BillingError(400, "The payment confirmation could not be verified.");
  }
  const result = await reconcileSubscription(client, id, { uid: user.uid, paymentId });
  return { ...(await getBillingStatus(user.uid)), paymentVerified: result.verified };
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
    if (status.providerStatus === "cancelled" || status.subscription?.cancellationAt) return status;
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
