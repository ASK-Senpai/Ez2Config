import "server-only";

import { business } from "./business";

function monthlyPaise(value) {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) return null;
  const [rupees, fraction = ""] = value.split(".");
  const amount = Number(rupees + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const amountPaise = monthlyPaise(process.env.NEXT_PUBLIC_PREMIUM_PRICE_INR?.trim() ?? "10");

export const pricing = {
  free: {
    name: "Free",
    monthlyPrice: inr.format(0),
    description: "Essential PC building and analysis tools",
  },
  premium: {
    name: process.env.RAZORPAY_PLAN_NAME?.trim() || `${business.name} Premium`,
    amountPaise,
    monthlyPrice: amountPaise === null ? null : inr.format(amountPaise / 100),
    currency: "INR",
    period: "monthly",
    interval: 1,
    description: "Premium analysis and optimization tools",
  },
  coreFeatures: [
    "PC Builder",
    "Components Catalogue",
    "Compatibility Analysis",
    "Bottleneck Analysis",
    "System Analysis",
    "Power Estimation",
    "Gaming & Productivity Ratings",
    "Gaming FPS Estimation",
    "Price-to-Performance Analysis",
    "Save and Manage Builds",
    "Ordinary Build Comparison",
  ],
  sharedFeatures: ["Basic AI Summary"],
  premiumFeatures: [
    "Future-Proof Rating",
    "Advanced AI Report",
    "Prioritized Upgrade Suggestions",
    "Intelligent Build Optimizer",
    "Advanced AI Build Comparison",
    "Increased Basic AI Summary allowance",
  ],
};
