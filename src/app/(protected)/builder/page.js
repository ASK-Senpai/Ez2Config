import { isCatalogueAvailable } from "@/server/repositories/hardware.repository";
import { Suspense } from "react";

import PCBuilder from "@/components/builder/PCBuilder";
import { requireAuth } from "@/server/auth/requireAuth";
import { getBillingStatus } from "@/server/billing/entitlements";

export const metadata = {
    title: "PC Builder | EZConfig"
};

async function BuilderContent() {
    const user = await requireAuth();

    if (!(await isCatalogueAvailable())) {
        return (
            <section>
                <h1 className="text-2xl font-semibold">PC Builder</h1>
                <p className="mt-3 text-secondary">
                    The hardware catalogue is currently unavailable.
                </p>
            </section>
        );
    }

    const billing = await getBillingStatus(user.uid).catch(() => null);
    const premiumAccess = billing ? billing.membership ? "premium" : "free" : "unavailable";
    return <PCBuilder initialPremiumAccess={premiumAccess} />;
}

export default function BuilderPage() {
    return (
        <Suspense
            fallback={
                <p className="text-sm text-secondary">Loading builder...</p>
            }
        >
            <BuilderContent />
        </Suspense>
    );
}
