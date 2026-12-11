"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AnalysisPanel from "@/components/builder/AnalysisPanel";
import CompatibilityPanel from "@/components/builder/CompatibilityPanel";
import { componentSlots, formatPrice } from "@/lib/hardware/builder";

export default function BuildReport({ buildId }) {
    const [report, setReport] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            try {
                const response = await fetch(`/api/builds/${encodeURIComponent(buildId)}`, {
                    signal: controller.signal, cache: "no-store"
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load report.");
                if (!controller.signal.aborted) setReport(data);
            } catch (reason) {
                if (!controller.signal.aborted) setError(reason.message);
            }
        }
        load();
        return () => controller.abort();
    }, [buildId]);

    if (error) return <p role="alert" className="text-sm text-error">{error}</p>;
    if (!report) return <p className="text-sm text-secondary">Loading build report…</p>;
    const { saved, components: build, unavailable } = report;
    return (
        <main className="mx-auto max-w-5xl space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold">{saved.name}</h1>
                    <p className="mt-2 text-sm text-secondary capitalize">{saved.status} · Recalculated from current hardware data</p>
                </div>
                <Link className="text-sm text-accent" href={`/builder?buildId=${buildId}`}>Edit build</Link>
            </header>
            <section className="rounded-lg border border-border bg-surface p-5">
                <h2 className="font-medium">Selected components</h2>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {componentSlots.map(({ key, label }) => {
                        const name = build[key]?.name ?? (key === "gpu" ? report.integratedGraphics?.name : null);
                        const missing = unavailable?.[key];
                        return <p key={key} className="text-sm"><span className="text-secondary">{label}: </span>
                            {missing ? <span className="text-warning">{saved.componentNames?.[key] ?? "Saved component"} · Unavailable</span>
                                : name ?? "Not selected"}
                        </p>;
                    })}
                </div>
            </section>
            <p className="text-xs text-secondary">
                Saved price snapshot: {formatPrice(saved.pricingSnapshot?.knownMinimum)} · Current recorded subtotal: {formatPrice(report.analysis.pricing.knownMinimum)}
            </p>
            <CompatibilityPanel build={build} />
            <AnalysisPanel build={build} integratedGraphics={report.integratedGraphics} compatibility={report.compatibility}
                resolution={saved.analysisOptions?.resolution} preset={saved.analysisOptions?.preset} />
        </main>
    );
}
