"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const endpoint = "/api/ai/future-proof";
const button = "rounded-md bg-accent px-4 py-2 text-sm font-medium text-black disabled:opacity-50";

function RatingResult({ rating }) {
    return (
        <div className="space-y-4 border-t border-border pt-4 text-sm">
            <div>
                <p className="text-xl font-semibold">{rating.overall === null ? "Overall score unavailable" : `${rating.overall}/100`}</p>
                <p className="text-muted">Confidence {rating.confidence.toLowerCase()} · {rating.coverage}% evidence coverage</p>
                <p className="mt-2 text-secondary">{rating.verdict}</p>
            </div>
            <dl className="grid gap-2 sm:grid-cols-2">
                {rating.categories.map(({ id, label, score, weight, evidence }) => (
                    <div key={id} className="rounded-md border border-border p-3">
                        <dt className="text-secondary">{label} ({weight}%)</dt>
                        <dd className="mt-1 font-medium">{score === null ? "Unavailable" : `${score}/100`}</dd>
                        {score !== null && evidence < 100 && <dd className="text-xs text-muted">Partial evidence</dd>}
                    </div>
                ))}
            </dl>
            {[["Main strengths", rating.strengths], ["Future limitations", rating.limitations]].map(([title, items]) => (
                <div key={title}>
                    <h3 className="font-medium">{title}</h3>
                    {items.length ? (
                        <ul className="mt-1 list-disc space-y-1 pl-5 text-secondary">
                            {items.map((item) => <li key={item}>{item}</li>)}
                        </ul>
                    ) : <p className="mt-1 text-muted">None identified from the available evidence.</p>}
                </div>
            ))}
        </div>
    );
}

function RatingRequest({ body, hasComponents, onPremiumRequired }) {
    const [rating, setRating] = useState(null);
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);
    const active = useRef(null);
    useEffect(() => () => active.current?.abort(), []);

    async function calculate() {
        if (active.current || !hasComponents) return;
        const controller = new AbortController();
        active.current = controller;
        setPending(true);
        setError("");
        try {
            const response = await fetch(endpoint, {
                method: "POST", headers: { "Content-Type": "application/json" }, body, signal: controller.signal,
            });
            const data = await response.json();
            if (controller.signal.aborted) return;
            if (data.code === "premium_required" || data.code === "authentication_required") onPremiumRequired(data.code);
            else if (!response.ok) setError(data.error || "Unable to calculate the rating.");
            else setRating(data.rating);
        } catch {
            if (!controller.signal.aborted) setError("Unable to calculate the rating. Try again.");
        } finally {
            active.current = null;
            if (!controller.signal.aborted) setPending(false);
        }
    }

    return (
        <>
            <button type="button" className={button} disabled={pending || !hasComponents} onClick={calculate}>
                {pending ? "Calculating…" : "Calculate Rating"}
            </button>
            {error && <p role="alert" className="text-sm text-error">{error}</p>}
            {rating && <RatingResult rating={rating} />}
        </>
    );
}

export default function FutureProofPanel({ components, preferences, contextKey, initialAccess }) {
    const [access, setAccess] = useState(initialAccess);
    const [workload, setWorkload] = useState("balanced");
    useEffect(() => {
        setAccess(initialAccess);
    }, [initialAccess]);

    const body = JSON.stringify({ components, preferences: { ...preferences, workload } });
    return (
        <section className="mt-5 space-y-4 rounded-lg border border-border bg-surface p-5">
            <h2 className="text-lg font-semibold">Future-Proof Rating</h2>
            {access === null && <p role="status" className="text-sm text-muted">Checking Premium access…</p>}
            {access === "free" && <Link href="/pricing" className="text-sm text-accent hover:underline">Upgrade to Premium</Link>}
            {access === "authentication_required" && <Link href="/login?next=builder" className="text-sm text-accent hover:underline">Sign in to continue</Link>}
            {access === "unavailable" && <p className="text-sm text-muted">Future-Proof Rating is currently unavailable.</p>}
            {access === "premium" && (
                <>
                    <p className="text-sm text-muted">Estimates upgrade potential from available hardware evidence.</p>
                    <label className="flex items-center gap-3 text-sm text-secondary">
                        Workload
                        <select value={workload} onChange={(event) => setWorkload(event.target.value)}
                            className="rounded-md border border-border bg-background px-2 py-1">
                            <option value="balanced">Balanced</option>
                            <option value="gaming">Gaming</option>
                            <option value="productivity">Productivity</option>
                        </select>
                    </label>
                    <RatingRequest key={JSON.stringify([body, contextKey])} body={body}
                        hasComponents={Object.keys(components).length > 0}
                        onPremiumRequired={(code) => setAccess(code === "premium_required" ? "free" : "authentication_required")} />
                </>
            )}
        </section>
    );
}
