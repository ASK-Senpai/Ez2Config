import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/server/firebase/admin";
import { BillingError } from "./razorpay";

export function billingRecords(kind) {
  return adminDb.collection("billing_test").doc(kind).collection("records");
}

export const accounts = billingRecords("accounts");
export const subscriptions = billingRecords("subscriptions");
export const payments = billingRecords("payments");
export const events = billingRecords("events");
export const timestamp = () => FieldValue.serverTimestamp();
export const nowSeconds = () => Math.floor(Date.now() / 1000);

export async function rateLimit(uid, action, limit) {
  const ref = accounts.doc(uid).collection("rate_limits").doc(action);
  const minute = Math.floor(nowSeconds() / 60);
  await adminDb.runTransaction(async (transaction) => {
    const data = (await transaction.get(ref)).data();
    const count = data?.minute === minute ? data.count : 0;
    if (count >= limit) throw new BillingError(429, "Too many billing requests. Try again shortly.");
    transaction.set(ref, { minute, count: count + 1 });
  });
}
