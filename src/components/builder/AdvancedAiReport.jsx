"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const endpoint = "/api/ai/advanced-report";
const labels = {
    cpu: "CPU", gpu: "Graphics card", vgpu: "Integrated graphics", motherboard: "Motherboard",
    ram: "Memory", storage: "Storage", psu: "Power supply",
};
const score = (value) => value === null ? "Unavailable" : `${value}/100`;

function Paragraph({ title, text, detail }) {
    return (
        <div>
            <h3 className="font-medium">{title}</h3>
            {detail && <p className="mt-1 text-xs text-muted">{detail}</p>}
            <p className="mt-1 text-secondary">{text}</p>
        </div>
    );
}

function ReportList({ title, items, ordered = false }) {
    if (!items.length) return null;
    const List = ordered ? "ol" : "ul";
    return (
        <div>
            <h3 className="font-medium">{title}</h3>
            <List className={`mt-1 space-y-1 pl-5 text-secondary ${ordered ? "list-decimal" : "list-disc"}`}>
                {items.map((item, index) => <li key={index}>{item}</li>)}
            </List>
        </div>
    );
}

function ReportContent({ report, evidence }) {
    const { balance, power, pricing, futureProof } = evidence;
    const valueDetails = ["gaming", "productivity"].flatMap((metric) => Number.isFinite(pricing.value?.[metric])
        ? [`${metric === "gaming" ? "Gaming" : "Productivity"} ${pricing.value[metric].toFixed(2)} points per ₹1,000`]
        : []);
    return (
        <div className="space-y-4 text-sm">
            <Paragraph title="Overall assessment" text={report.overall} />
            <div className="grid gap-4 sm:grid-cols-2">
                {Object.entries(report.components).map(([key, text]) => (
                    <Paragraph key={key} title={labels[key]} text={text} detail={evidence.components[key]} />
                ))}
                <Paragraph title="Gaming suitability" text={report.gaming} detail={score(evidence.gaming)} />
                <Paragraph title="Productivity suitability" text={report.productivity} detail={score(evidence.productivity)} />
                <Paragraph title="Gaming balance" text={report.bottleneck} detail={balance
                    ? `${balance.limitingComponent} · ${balance.confidence} confidence · ${balance.resolution}` : null} />
                <Paragraph title="Compatibility" text={report.compatibility} detail={evidence.compatibility} />
                <Paragraph title="Power" text={report.power} detail={power.watts !== null
                    ? `Estimated ${power.watts} W${power.recommended ? ` · Recommended PSU ${power.recommended} W` : ""}`
                    : null} />
                <Paragraph title="Price-to-performance" text={report.value} detail={pricing.complete && pricing.total !== null
                    ? `Recorded build price ${new Intl.NumberFormat("en-IN", { style: "currency", currency: pricing.currency }).format(pricing.total)}`
                    : "Complete recorded price unavailable"} />
                <Paragraph title="Future-Proof Rating" text={report.futureProof}
                    detail={`${score(futureProof.score)} · ${futureProof.confidence} confidence`} />
            </div>
            <ReportList title="Recorded price-to-performance" items={valueDetails} />
            <ReportList title="Compatibility and power findings" items={evidence.warnings} />
            <ReportList title="Strengths" items={report.strengths} />
            <ReportList title="Weaknesses" items={report.weaknesses} />
            <ReportList title="Prioritized upgrades" items={report.upgrades} ordered />
            <Paragraph title="Final verdict" text={report.verdict} />
        </div>
    );
}

export default function AdvancedAiReport({ components, preferences, contextKey, initialAccess }) {
    const [access, setAccess] = useState(initialAccess);
    const [usage, setUsage] = useState(null);
    const [feedback, setFeedback] = useState(null);
    const [pending, setPending] = useState(null);
    const [result, setResult] = useState(null);
    const active = useRef(null);
    const body = JSON.stringify({ components, preferences });
    const key = JSON.stringify([body, contextKey]);

    useEffect(() => {
        setAccess(initialAccess);
        if (initialAccess !== "premium") {
            setUsage(null);
            setResult(null);
            setFeedback(null);
            active.current?.controller.abort();
            active.current = null;
            setPending(null);
            return undefined;
        }
        const controller = new AbortController();
        fetch(endpoint, { cache: "no-store", signal: controller.signal })
            .then(async (response) => {
                const data = await response.json();
                if (controller.signal.aborted) return;
                if (response.ok) {
                    setAccess("premium");
                    setUsage(data.usage);
                } else {
                    setAccess(data.code === "premium_required" ? "free"
                        : data.code === "authentication_required" ? "authentication_required"
                            : data.error || "Advanced AI Report is temporarily unavailable.");
                    if (data.code === "premium_required" || data.code === "authentication_required") {
                        setResult(null);
                        setUsage(null);
                    }
                }
            }).catch(() => {
                if (!controller.signal.aborted) setAccess("Advanced AI Report is temporarily unavailable.");
            });
        return () => controller.abort();
    }, [initialAccess]);

    useEffect(() => () => {
        if (active.current?.key === key) {
            active.current.controller.abort();
            active.current = null;
        }
    }, [key]);

    async function generate() {
        if (active.current || !Object.keys(components).length) return;
        const job = { key, controller: new AbortController() };
        active.current = job;
        setPending(job);
        setFeedback(null);
        try {
            const response = await fetch(endpoint, {
                method: "POST", headers: { "Content-Type": "application/json" }, body, signal: job.controller.signal,
            });
            const data = await response.json();
            if (active.current !== job) return;
            if (data.usage) setUsage(data.usage);
            if (data.code === "premium_required") {
                setAccess("free");
                setResult(null);
            } else if (data.code === "authentication_required") {
                setAccess("authentication_required");
                setResult(null);
                setUsage(null);
            } else if (!response.ok) {
                setFeedback({ key, message: data.error || "Unable to generate the report." });
            } else {
                setResult({ ...data, key });
            }
        } catch {
            if (active.current === job) setFeedback({ key, message: "Unable to generate the report. Try again." });
        } finally {
            if (active.current === job) {
                active.current = null;
                setPending(null);
            }
        }
    }

    const loading = pending?.key === key && !pending.controller.signal.aborted;
    return (
        <section className="mt-5 space-y-4 rounded-lg border border-border bg-surface p-5">
            <h2 className="text-lg font-semibold">Advanced AI Report</h2>
            {access === null && <p role="status" className="text-sm text-muted">Checking Premium access…</p>}
            {access === "free" && <Link href="/pricing" className="text-sm text-accent hover:underline">Upgrade to Premium</Link>}
            {access === "authentication_required" && <Link href="/login?next=builder" className="text-sm text-accent hover:underline">Sign in to continue</Link>}
            {access && !["premium", "free", "authentication_required"].includes(access) && <p role="alert" className="text-sm text-muted">{access}</p>}
            {access === "premium" && (
                <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-muted" aria-live="polite">{usage
                            ? `${usage.remaining} of ${usage.allowed} daily advanced generations remaining`
                            : "Daily allowance unavailable"}</p>
                        <button type="button" onClick={generate} disabled={loading || !Object.keys(components).length}
                            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-black disabled:opacity-50">
                            {loading ? "Generating…" : "Generate Advanced Report"}
                        </button>
                    </div>
                    {feedback?.key === key && <p role="alert" className="text-sm text-error">{feedback.message}</p>}
                    {result && (
                        <div className="space-y-4 border-t border-border pt-4">
                            <p role="status" className={result.key !== key ? "text-xs text-warning" : "text-xs text-muted"}>
                                {result.key !== key ? "Outdated report. Generate again for the current build."
                                    : result.state === "cached" ? "Saved report reused" : "Report saved"}
                            </p>
                            <ReportContent report={result.report} evidence={result.evidence} />
                        </div>
                    )}
                </>
            )}
        </section>
    );
}
