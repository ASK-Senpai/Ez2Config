import { Suspense } from "react";

import BuildComparison from "@/components/builds/BuildComparison";
import { requireAuth } from "@/server/auth/requireAuth";
import { getBillingStatus } from "@/server/billing/entitlements";

export const metadata = { title: "Compare builds | EZConfig" };

async function CompareContent() {
    const user = await requireAuth();
    const billing = await getBillingStatus(user.uid).catch(() => null);
    const premiumAccess = billing ? billing.membership ? "premium" : "free" : "unavailable";
    return <BuildComparison initialPremiumAccess={premiumAccess} />;
}

export default function ComparePage() {
    return <Suspense fallback={<p className="text-sm text-secondary">Loading comparison...</p>}><CompareContent /></Suspense>;
}
