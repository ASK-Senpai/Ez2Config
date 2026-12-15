import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import Razorpay from "razorpay";

import { credentials } from "./config";

export class BillingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function razorpay() {
  if (!credentials) {
    throw new BillingError(503, "Razorpay billing is unavailable.");
  }
  return new Razorpay({
    key_id: credentials.keyId,
    key_secret: credentials.keySecret,
  });
}

// Both the subscription callback and the raw webhook body use HMAC SHA-256.
export function validSignature(data, signature, secret) {
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature || "")) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(data).digest(),
    Buffer.from(signature, "hex")
  );
}

export function providerId(value, prefix) {
  return typeof value === "string" && value.length <= 64 &&
    value.startsWith(prefix) && /^[a-z]+_[a-zA-Z0-9]+$/.test(value);
}
