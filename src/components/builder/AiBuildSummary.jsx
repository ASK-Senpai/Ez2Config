"use client";

import { useEffect, useRef, useState } from "react";

const textSections = [
    ["overallAssessment", "Overall assessment"],
    ["gamingSuitability", "Gaming suitability"],
    ["productivitySuitability", "Productivity suitability"],
];

const listSections = [
    ["strengths", "Strengths"],
    ["limitations", "Limitations"],
    ["compatibilityWarnings", "Compatibility warnings"],
];

export default function AiBuildSummary({ components, preferences, contextKey }) {
    const [usage, setUsage] = useState(null);
    const [quotaLoading, setQuotaLoading] = useState(true);
    const [feedback, setFeedback] = useState(null);
    const [result, setResult] = useState(null);
    const [pending, setPending] = useState(null);
    const active = useRef(null);
    const quotaRead = useRef(null);
    const body = JSON.stringify({ components, preferences });
    const inputKey = JSON.stringify([body, contextKey]);
    const loading = pending?.key === inputKey && !pending.controller.signal.aborted;
    const outdated = result && result.key !== inputKey;

    useEffect(() => {
        const controller = new AbortController();
        quotaRead.current = controller;
        fetch("/api/ai/summary", { cache: "no-store", signal: controller.signal })
            .then(async (response) => {
                const data = await response.json();
                if (!controller.signal.aborted && response.ok) setUsage(data.usage);
            }).catch(() => {}).finally(() => {
                if (!controller.signal.aborted) setQuotaLoading(false);
            });
        return () => controller.abort();
    }, []);

    useEffect(() => () => {
        if (active.current?.key === inputKey) {
            active.current.controller.abort();
            active.current = null;
        }
    }, [inputKey]);

    async function generate() {
        if (active.current || !Object.keys(components).length) return;
        quotaRead.current?.abort();
        setQuotaLoading(false);
        const job = { key: inputKey, controller: new AbortController() };
        active.current = job;
        setPending(job);
        setFeedback(null);
        try {
            const response = await fetch("/api/ai/summary", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body,
                signal: job.controller.signal,
            });
            const data = await response.json();
            if (active.current !== job) return;
            if (data.usage) setUsage(data.usage);
            if (!response.ok) {
                setFeedback({ key: inputKey, message: data.error || "Unable to generate a summary. Try again." });
                return;
            }
            setResult({ key: inputKey, summary: data.summary, cached: data.state === "cached" });
        } catch {
            if (active.current === job) {
                setFeedback({ key: inputKey, message: "Unable to generate a summary. Try again." });
            }
        } finally {
            if (active.current === job) {
                active.current = null;
                setPending(null);
            }
        }
    }

    return (
        <section className="mt-5 space-y-4 rounded-lg border border-border bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold">AI Build Summary</h2>
                    <p className="mt-1 text-xs text-muted" aria-live="polite">
                        {quotaLoading ? "Loading daily allowance…" : usage
                            ? `${usage.remaining} of ${usage.allowed} daily generations remaining`
                            : "Daily allowance unavailable"}
                    </p>
                </div>
                <button type="button" onClick={generate} disabled={loading || !Object.keys(components).length}
                    className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-black disabled:opacity-50">
                    {loading ? "Generating…" : "Generate AI Summary"}
                </button>
            </div>
            {feedback?.key === inputKey && <p role="alert" className="text-sm text-error">{feedback.message}</p>}
            {result && (
                <div className="space-y-4 border-t border-border pt-4 text-sm">
                    <p role="status" className={outdated ? "text-warning" : "text-muted"}>
                        {outdated ? "Outdated summary. Generate again for the current build."
                            : result.cached ? "Saved summary reused" : "Summary saved"}
                    </p>
                    {textSections.map(([key, label]) => (
                        <div key={key}>
                            <h3 className="font-medium">{label}</h3>
                            <p className="mt-1 text-secondary">{result.summary[key]}</p>
                        </div>
                    ))}
                    {listSections.map(([key, label]) => result.summary[key].length > 0 && (
                        <div key={key}>
                            <h3 className="font-medium">{label}</h3>
                            <ul className="mt-1 list-disc space-y-1 pl-5 text-secondary">
                                {result.summary[key].map((item, index) => <li key={index}>{item}</li>)}
                            </ul>
                        </div>
                    ))}
                    <div>
                        <h3 className="font-medium">Final recommendation</h3>
                        <p className="mt-1 text-secondary">{result.summary.finalRecommendation}</p>
                    </div>
                </div>
            )}
        </section>
    );
}
