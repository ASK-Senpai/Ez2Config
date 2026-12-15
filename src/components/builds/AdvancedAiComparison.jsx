"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

const endpoint = "/api/ai/compare";
const priorities = [["gaming", "Gaming"], ["productivity", "Productivity"], ["balanced", "Balanced"],
    ["future_proof", "Future-Proofing"], ["value", "Price-to-Performance"]];
const panel = "mt-5 space-y-4 rounded-lg border border-border bg-surface p-5";

function Assessment({ item, label }) {
    return <article className="rounded-md border border-border p-4">
        <h3 className="font-medium">{label}</h3>
        <p className="mt-2 text-sm text-secondary">{item.summary}</p>
        {item.strengths.length > 0 && <div className="mt-3"><h4 className="text-xs font-medium">Strengths</h4>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-secondary">{item.strengths.map((text, index) => <li key={index}>{text}</li>)}</ul></div>}
        {item.limitations.length > 0 && <div className="mt-3"><h4 className="text-xs font-medium">Limitations</h4>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-secondary">{item.limitations.map((text, index) => <li key={index}>{text}</li>)}</ul></div>}
    </article>;
}

function TextSection({ title, text }) {
    return <section><h3 className="text-sm font-medium">{title}</h3><p className="mt-1 text-sm text-secondary">{text}</p></section>;
}

function winnerLabel(winner, names) {
    if (winner.status === "incomparable_methods") return "Methods are not comparable";
    if (winner.status === "insufficient_evidence") return "Insufficient comparable evidence";
    if (!winner.winners.length) return "Unavailable";
    const labels = winner.winners.map((key) => `${key} · ${names[key] ?? "Saved build"}`).join(" and ");
    return winner.status === "tie" ? `Tie: ${labels}` : labels;
}

export default function AdvancedAiComparison({ selectedBuildIds, builds, resolution, initialAccess }) {
    const [priority, setPriority] = useState("balanced");
    const [access, setAccess] = useState(initialAccess);
    const [usage, setUsage] = useState(null);
    const [report, setReport] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const sequence = useRef(0);
    const activeRequest = useRef(null);
    const selectionKey = useMemo(() => {
        const rows = selectedBuildIds.map((id) => {
            const build = builds.find((item) => item.id === id);
            return [id, JSON.stringify({ components: build?.components ?? null, analysisOptions: build?.analysisOptions ?? null })];
        }).sort(([left], [right]) => left.localeCompare(right));
        return JSON.stringify({ rows, priority, resolution });
    }, [selectedBuildIds, builds, priority, resolution]);
    const outdated = Boolean(report && report.inputKey !== selectionKey);
    const names = Object.fromEntries((report?.buildMapping ?? []).map(({ buildKey, savedBuildId }) => [
        buildKey, builds.find((item) => item.id === savedBuildId)?.name ?? "Saved build",
    ]));

    useEffect(() => {
        setAccess(initialAccess);
        if (initialAccess !== "premium") {
            setUsage(null);
            setReport(null);
            activeRequest.current?.abort();
            activeRequest.current = null;
            setLoading(false);
            return undefined;
        }
        const controller = new AbortController();
        fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async (response) => {
            const data = await response.json();
            if (controller.signal.aborted) return;
            if (response.ok) { setAccess("premium"); setUsage(data.usage); }
            else if (data.code === "premium_required") setAccess("free");
            else if (data.code === "authentication_required") setAccess("login");
            else setAccess(data.error || "Advanced AI Comparison is temporarily unavailable.");
        }).catch(() => { if (!controller.signal.aborted) setAccess("Advanced AI Comparison is temporarily unavailable."); });
        return () => controller.abort();
    }, [initialAccess]);

    useEffect(() => () => {
        sequence.current += 1;
        activeRequest.current?.abort();
        activeRequest.current = null;
        setLoading(false);
    }, [selectionKey]);

    async function generate() {
        if (loading || activeRequest.current || selectedBuildIds.length < 2 || selectedBuildIds.length > 3) return;
        const currentSequence = ++sequence.current;
        const controller = new AbortController();
        activeRequest.current?.abort();
        activeRequest.current = controller;
        setLoading(true);
        setError("");
        const inputKey = selectionKey;
        try {
            const response = await fetch(endpoint, {
                method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
                signal: controller.signal,
                body: JSON.stringify({ buildIds: selectedBuildIds, priority, resolution }),
            });
            const data = await response.json();
            if (currentSequence !== sequence.current) return;
            if (data.usage) setUsage(data.usage);
            if (data.code === "premium_required") {
                setAccess("free");
                setReport(null);
                setUsage(null);
                return;
            }
            if (data.code === "authentication_required") {
                setAccess("login");
                setReport(null);
                setUsage(null);
                return;
            }
            if (!response.ok) throw new Error(data.error || "Unable to generate comparison.");
            setReport({ ...data, inputKey });
        } catch (failure) {
            if (failure.name !== "AbortError" && currentSequence === sequence.current) {
                setError(failure.message || "Unable to generate comparison.");
            }
        } finally {
            if (currentSequence === sequence.current) {
                activeRequest.current = null;
                setLoading(false);
            }
        }
    }

    return <section className={panel}>
        <div><h2 className="text-lg font-semibold">Advanced AI Build Comparison</h2>
            <p className="mt-1 text-sm text-secondary">Get a concise explanation of the differences between your selected saved builds.</p></div>
        {access === null && <p role="status" className="text-sm text-muted">Checking Premium access…</p>}
        {access === "free" && <Link href="/pricing" className="text-sm text-accent hover:underline">Upgrade to Premium</Link>}
        {access === "login" && <Link href="/login?next=compare" className="text-sm text-accent hover:underline">Sign in to use AI comparison</Link>}
        {access && !["free", "premium", "login"].includes(access) && <p role="alert" className="text-sm text-muted">{access}</p>}
        {access === "premium" && <>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted" aria-live="polite">{usage
                    ? `${usage.remaining} of ${usage.allowed} daily advanced generations remaining`
                    : "Daily allowance unavailable"}</p>
                <label className="text-sm">Priority
                    <select value={priority} onChange={(event) => setPriority(event.target.value)} className="ml-2 rounded-md border border-border bg-background p-2">
                        {priorities.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                </label>
            </div>
            <p className="text-xs text-muted">Resolution: {resolution === "2160p" ? "4K" : resolution}</p>
            <button type="button" onClick={generate} disabled={loading || selectedBuildIds.length < 2 || selectedBuildIds.length > 3}
                className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-black disabled:opacity-50">
                {loading ? "Generating comparison…" : "Generate AI Comparison"}
            </button>
            {error && <p role="alert" className="text-sm text-error">{error}</p>}
            {report && <div className="space-y-4 border-t border-border pt-4">
                <p role="status" className={outdated ? "text-xs text-warning" : "text-xs text-muted"}>
                    {outdated ? "Outdated comparison. Generate again for the current selection and settings."
                        : report.cached ? "Saved comparison reused" : "Comparison saved"}
                </p>
                <TextSection title="Overall comparison" text={report.report.overview} />
                <div className="grid gap-3 md:grid-cols-2">
                    {report.report.buildAssessments.map((item) => <Assessment key={item.buildKey} item={item}
                        label={`${item.buildKey} · ${names[item.buildKey] ?? "Saved build"}`} />)}
                </div>
                <TextSection title="Gaming analysis" text={report.report.gamingAnalysis} />
                <TextSection title="Productivity analysis" text={report.report.productivityAnalysis} />
                <TextSection title="Value assessment" text={report.report.valueAnalysis} />
                <TextSection title="Future-proof analysis" text={report.report.futureProofAnalysis} />
                {report.report.keyTradeOffs.length > 0 && <div><h3 className="text-sm font-medium">Key trade-offs</h3>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-secondary">{report.report.keyTradeOffs.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
                <TextSection title="Recommendation" text={report.report.recommendation} />
                {report.report.evidenceLimitations.length > 0 && <div><h3 className="text-sm font-medium">Evidence limitations</h3>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-secondary">{report.report.evidenceLimitations.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
                {report.deterministic?.winners && <div className="border-t border-border pt-3"><h3 className="text-sm font-medium">Deterministic comparison facts</h3>
                    <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                        {[["Gaming", report.deterministic.winners.gaming], ["Productivity", report.deterministic.winners.productivity],
                            ["Future-Proof", report.deterministic.winners.futureProof], ["Lowest recorded price", report.deterministic.winners.lowestPrice],
                            ["Gaming value", report.deterministic.winners.valueByWorkload.gaming],
                            ["Productivity value", report.deterministic.winners.valueByWorkload.productivity]].map(([label, winner]) =>
                            <div key={label}><dt className="text-muted">{label}</dt><dd>{winnerLabel(winner, names)}</dd></div>)}
                    </dl>
                </div>}
            </div>}
        </>}
    </section>;
}
