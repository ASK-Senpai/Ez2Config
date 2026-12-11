import { isCatalogueAvailable } from "@/server/repositories/hardware.repository";
import { Suspense } from "react";

import PCBuilder from "@/components/builder/PCBuilder";
import { requireAuth } from "@/server/auth/requireAuth";

export const metadata = {
    title: "PC Builder | EZConfig"
};

async function BuilderContent() {
    await requireAuth();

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

    return <PCBuilder />;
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
