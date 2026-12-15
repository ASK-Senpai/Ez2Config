"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import Modal from "@/components/ui/Modal";
import { getBuildSummary, formatPrice } from "@/lib/hardware/builder";

const endpoint = "/api/ai/optimize";
const adjustments = [-10000, -5000, 0, 5000, 10000];
const priorities = [
    ["gaming", "Gaming"], ["productivity", "Productivity"], ["balanced", "Balanced"],
    ["future_proof", "Future-Proofing"], ["value", "Price-to-Performance"],
];
const categories = [
    ["cpu", "Processor"], ["gpu", "Graphics card"], ["motherboard", "Motherboard"],
    ["ram", "Memory"], ["storage", "Storage"], ["psu", "Power supply"],
];
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const displayScore = (value) => Number.isFinite(value) ? `${Math.round(value)}/100` : "Unavailable";
const typeLabels = { best_objective: "Best for your priority", best_value: "Best value", best_future_proof: "Best future-proof option" };

function Rating({ label, value, baseline, difference }) {
    return <p className="text-sm"><span className="text-secondary">{label}: </span>{displayScore(baseline)} → {displayScore(value)}
        {Number.isFinite(difference) && <span className={difference >= 0 ? "text-accent" : "text-warning"}> ({difference >= 0 ? "+" : ""}{difference.toFixed(1)} pts)</span>}
    </p>;
}

function Alternative({ result, baseline, stale, onApply }) {
    const parts = new Map(result.analysis.components.map((item) => [item.category, item]));
    const changed = new Set(result.changes.map((item) => item.category));
    const names = Object.fromEntries(categories);
    const descriptions = result.analysis.compatibility.issues.map((item) => item.message ?? item.code ?? String(item));
    return <article className="space-y-4 rounded-md border border-border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="font-medium">{typeLabels[result.type] ?? "Alternative build"}</h3>
                <p className="mt-1 text-sm text-secondary">{currency.format(result.analysis.totalPrice)}
                    {Number.isFinite(result.differences.priceInr) && <> · {result.differences.priceInr > 0 ? "+" : ""}{currency.format(result.differences.priceInr)} vs current</>}</p>
            </div>
            <button type="button" disabled={stale} onClick={onApply}
                className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-black disabled:opacity-50">Apply Build</button>
        </div>
        <div className="grid gap-1 sm:grid-cols-2">
            <Rating label="Gaming" value={result.analysis.gamingRating} baseline={baseline.gamingRating} difference={result.differences.gaming.points} />
            <Rating label="Productivity" value={result.analysis.productivityRating} baseline={baseline.productivityRating} difference={result.differences.productivity.points} />
            <Rating label="Future-Proof" value={result.analysis.futureProofRating} baseline={baseline.futureProofRating} difference={result.differences.futureProofPoints} />
            <Rating label="Price-to-performance" value={result.analysis.valueScore} baseline={baseline.valueScore}
                difference={Number.isFinite(result.analysis.valueScore) && Number.isFinite(baseline.valueScore) ? result.analysis.valueScore - baseline.valueScore : null} />
        </div>
        <div>
            <h4 className="text-sm font-medium">Components</h4>
            <ul className="mt-1 grid gap-1 text-sm sm:grid-cols-2">
                {categories.map(([category]) => {
                    const item = parts.get(category);
                    if (!item) return null;
                    return <li key={category} className={changed.has(category) ? "text-accent" : "text-secondary"}>
                        {names[category]}: {item.name}{item.quantity > 1 ? ` × ${item.quantity}` : ""}
                        {changed.has(category) ? " · changed" : " · retained"}
                    </li>;
                })}
            </ul>
        </div>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
            <p><span className="text-secondary">Compatibility: </span>{result.analysis.compatibility.status}{result.analysis.compatibility.requiresVerification ? " · verification needed" : ""}</p>
            <p><span className="text-secondary">Power: </span>{result.analysis.power.status}{Number.isFinite(result.analysis.power.estimatedWatts) ? ` · estimated ${result.analysis.power.estimatedWatts} W` : ""}</p>
        </div>
        {descriptions.length > 0 && <ul className="list-disc space-y-1 pl-5 text-xs text-warning">{descriptions.map((item, index) => <li key={index}>{item}</li>)}</ul>}
        {result.tradeOffs.length > 0 && <ul className="list-disc space-y-1 pl-5 text-xs text-secondary">{result.tradeOffs.map((item, index) => <li key={index}>{item}</li>)}</ul>}
        {result.explanationFacts && <p className="text-xs text-muted">{result.explanationFacts.priceWithinBudget ? "Within the target budget. " : ""}{result.explanationFacts.repairedKnownIssue ? "Repairs a known compatibility or power issue. " : ""}{result.explanationFacts.benchmarkRatingsAreEstimates ? "Ratings are benchmark-based estimates." : ""}{result.explanationFacts.locked?.length ? ` Locked: ${result.explanationFacts.locked.join(", ")}.` : ""}</p>}
    </article>;
}

export default function BuildOptimizer({ components, preferences, contextKey, build, onApply, initialAccess }) {
    const summary = getBuildSummary(build);
    const [access, setAccess] = useState(initialAccess);
    const [usage, setUsage] = useState(null);
    const [budgetAdjustmentInr, setBudgetAdjustmentInr] = useState(0);
    const [priority, setPriority] = useState("balanced");
    const [lockedCategories, setLockedCategories] = useState([]);
    const [pending, setPending] = useState(false);
    const [message, setMessage] = useState("");
    const [result, setResult] = useState(null);
    const [confirmation, setConfirmation] = useState(null);
    const active = useRef(null);
    const selections = useMemo(() => Object.fromEntries(Object.entries(components).map(([category, item]) =>
        [category, item ? { id: item.id, quantity: item.quantity ?? 1 } : null])), [components]);
    const request = useMemo(() => ({ components: selections, budgetAdjustmentInr, priority,
        resolution: preferences.resolution, lockedCategories }), [selections, budgetAdjustmentInr, priority, preferences.resolution, lockedCategories]);
    const requestBody = JSON.stringify(request);
    const resultKey = JSON.stringify([contextKey, requestBody]);
    const stale = Boolean(result && result.key !== resultKey);
    const currentPrice = summary.selectedCount > 0 && summary.missingPrices === 0 ? summary.subtotal : null;
    const targetBudget = currentPrice === null ? null : currentPrice + budgetAdjustmentInr;

    useEffect(() => {
        setAccess(initialAccess);
        if (initialAccess !== "premium") {
            setUsage(null);
            setResult(null);
            setMessage("");
            active.current?.abort();
            active.current = null;
            setPending(false);
            return undefined;
        }
        const controller = new AbortController();
        fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async (response) => {
            const data = await response.json();
            if (controller.signal.aborted) return;
            if (response.ok) {
                setAccess("premium");
                setUsage(data.usage);
            } else if (data.code === "premium_required") setAccess("free");
            else if (data.code === "authentication_required") {
                setAccess("authentication_required");
                setUsage(null);
                setResult(null);
            }
            else setAccess(data.error || "Build Optimizer is temporarily unavailable.");
        }).catch(() => { if (!controller.signal.aborted) setAccess("Build Optimizer is temporarily unavailable."); });
        return () => controller.abort();
    }, [initialAccess]);

    useEffect(() => () => {
        active.current?.abort();
        active.current = null;
        setPending(false);
    }, [resultKey]);

    async function optimize() {
        if (pending || !Object.keys(components).length || targetBudget <= 0) return;
        const controller = new AbortController();
        active.current = controller;
        setPending(true);
        setMessage("");
        try {
            const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
                body: requestBody, signal: controller.signal });
            const data = await response.json();
            if (controller.signal.aborted) return;
            if (data.code === "premium_required" || data.code === "authentication_required") {
                setAccess(data.code === "premium_required" ? "free" : "authentication_required");
                setUsage(null);
                setResult(null);
                return;
            }
            if (data.usage) setUsage(data.usage);
            if (!response.ok) throw new Error(data.error || "Unable to optimize this build.");
            setResult({ ...data, key: resultKey });
            const messages = {
                no_improvement: "No meaningful improvement was found for these settings.",
                no_feasible_build: "No compatible configuration fits the selected budget.",
                insufficient_evidence: "There is not enough comparable benchmark evidence to rank alternatives.",
            };
            setMessage(messages[data.status] ?? "");
        } catch (error) {
            if (!controller.signal.aborted) setMessage(error.message || "Unable to optimize this build.");
        } finally {
            if (active.current === controller) active.current = null;
            if (!controller.signal.aborted) setPending(false);
        }
    }

    async function apply(resultRow) {
        if (stale || result?.key !== resultKey) throw new Error("The original build changed. Run the optimizer again before applying this result.");
        const original = selections;
        const rows = resultRow.analysis.components.filter(({ category }) => category !== "vgpu");
        const locked = new Set(lockedCategories);
        for (const category of locked) {
            const before = original[category];
            const after = rows.find((item) => item.category === category);
            if (before?.id !== after?.id || (before?.quantity ?? 1) !== (after?.quantity ?? 1)) {
                throw new Error("The result does not preserve the locked components.");
            }
        }
        const resolved = await Promise.all(rows.map(async (item) => {
            const query = new URLSearchParams({ category: item.category, id: item.id });
            const response = await fetch(`/api/hardware?${query}`, { cache: "no-store" });
            const data = await response.json();
            if (!response.ok || data.item?.id !== item.id || data.item?.category !== item.category) {
                throw new Error(`Unable to load the recommended ${item.category}.`);
            }
            return [item.category, { ...data.item, quantity: item.quantity }];
        }));
        if (stale || result?.key !== resultKey) throw new Error("The original build changed. Run the optimizer again before applying this result.");
        onApply(Object.fromEntries(resolved));
        setConfirmation(null);
        setMessage("Alternative applied to the current Builder. Save it explicitly if you want to keep it.");
    }

    return <section className="mt-5 space-y-4 rounded-lg border border-border bg-surface p-5">
        <h2 className="text-lg font-semibold">Build Optimizer</h2>
        {access === null && <p role="status" className="text-sm text-muted">Checking Premium access…</p>}
        {access === "free" && <Link href="/pricing" className="text-sm text-accent hover:underline">Upgrade to Premium</Link>}
        {access === "authentication_required" && <Link href="/login?next=builder" className="text-sm text-accent hover:underline">Sign in to continue</Link>}
        {access && !["free", "premium", "authentication_required"].includes(access) && <p role="alert" className="text-sm text-muted">{access}</p>}
        {access === "premium" && <>
            <div className="grid gap-4 sm:grid-cols-2">
                <div><p className="text-xs text-secondary">Current build price</p><p className="mt-1 text-sm">{currentPrice === null ? "Incomplete price" : currency.format(currentPrice)}</p></div>
                <div><p className="text-xs text-secondary">Maximum target budget</p><p className="mt-1 text-sm">{targetBudget === null ? "Unavailable until all selected prices are known" : currency.format(targetBudget)}</p></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Budget adjustment
                    <select value={budgetAdjustmentInr} onChange={(event) => setBudgetAdjustmentInr(Number(event.target.value))} className="mt-1 w-full rounded-md border border-border bg-background p-2">
                        {adjustments.map((amount) => <option key={amount} value={amount}>{amount > 0 ? "+" : ""}{currency.format(amount)}</option>)}
                    </select>
                </label>
                <label className="text-sm">Priority
                    <select value={priority} onChange={(event) => setPriority(event.target.value)} className="mt-1 w-full rounded-md border border-border bg-background p-2">
                        {priorities.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                </label>
            </div>
            <fieldset className="space-y-2"><legend className="text-sm font-medium">Lock components to keep them unchanged</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-2">{categories.map(([category, label]) => <label key={category} className="flex items-center gap-2 text-xs text-secondary">
                    <input type="checkbox" checked={lockedCategories.includes(category)} disabled={!components[category]}
                        onChange={(event) => setLockedCategories((current) => event.target.checked
                            ? [...current, category] : current.filter((item) => item !== category))} />{label}
                </label>)}</div>
            </fieldset>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="text-xs text-muted" aria-live="polite">{usage ? `${usage.remaining} of ${usage.allowed} daily optimizations remaining` : "Daily allowance unavailable"}</p>
                    <p className="mt-1 text-xs text-muted">Using {preferences.resolution} from System Analysis.</p></div>
                <button type="button" onClick={optimize} disabled={pending || currentPrice === null || targetBudget <= 0}
                    className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-black disabled:opacity-50">{pending ? "Optimizing…" : "Optimize Build"}</button>
            </div>
            {message && <p role="status" className="text-sm text-secondary">{message}</p>}
            {result && (result.search?.limitReached || result.search?.deadlineReached) && <p className="text-xs text-warning">Bounded search reached a search limit; recommendations are not guaranteed to be globally optimal.</p>}
            {result?.results?.length > 0 && <div className="space-y-3 border-t border-border pt-4">
                <p className={stale ? "text-xs text-warning" : "text-xs text-muted"}>{stale ? "Results are outdated for the current build or settings." : result.cached ? "Saved optimization reused" : "Optimization complete"}</p>
                {result.results.map((row) => <Alternative key={row.id} result={row} baseline={result.baseline} stale={stale} onApply={() => setConfirmation(row)} />)}
            </div>}
        </>}
        {confirmation && <Modal title="Apply optimized build?" submitLabel="Apply Build" onClose={() => setConfirmation(null)}
            onSubmit={() => apply(confirmation)}>
            <p className="text-sm text-secondary">This replaces the current Builder selections with the returned component IDs and quantities. Your saved build will not be changed unless you choose Save afterward.</p>
            {stale && <p className="text-sm text-warning">The current build/settings changed after this result was generated. Generate a fresh result before applying it.</p>}
        </Modal>}
    </section>;
}
