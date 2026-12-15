import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/server/firebase/admin";
import { billingMode } from "./config";
import { BillingError } from "./razorpay";

export function billingCollections(mode = billingMode) {
  if (mode !== "test" && mode !== "live") {
    throw new BillingError(503, "Billing is temporarily unavailable.");
  }
  const root = adminDb.collection(mode === "live" ? "billing_live" : "billing_test");
  return {
    accounts: root.doc("accounts").collection("records"),
    subscriptions: root.doc("subscriptions").collection("records"),
    payments: root.doc("payments").collection("records"),
    events: root.doc("events").collection("records"),
  };
}

export const timestamp = () => FieldValue.serverTimestamp();
export const nowSeconds = () => Math.floor(Date.now() / 1000);

export async function rateLimit(uid, action, limit) {
  const { accounts } = billingCollections();
  const ref = accounts.doc(uid).collection("rate_limits").doc(action);
  const minute = Math.floor(nowSeconds() / 60);
  await adminDb.runTransaction(async (transaction) => {
    const data = (await transaction.get(ref)).data();
    const count = data?.minute === minute ? data.count : 0;
    if (count >= limit) throw new BillingError(429, "Too many billing requests. Try again shortly.");
    transaction.set(ref, { minute, count: count + 1 });
  });
}
