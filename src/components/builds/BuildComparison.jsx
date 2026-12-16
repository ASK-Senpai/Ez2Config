"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { componentSlots, formatPrice, getComponentSpecificationSummary } from "@/lib/hardware/builder";
import { presets, resolutions } from "@/lib/hardware/analysis/fps";
import { buildVerdict, compareGame, compareRatings } from "@/lib/hardware/analysis/compare";
import { analyzeBuild } from "@/lib/hardware/analysis";
import RatingValue from "@/components/builder/RatingValue";
import AdvancedAiComparison from "./AdvancedAiComparison";

const panel = "rounded-lg border border-border bg-surface p-4 sm:p-5";
const control = "min-w-0 rounded-md border border-border bg-surface p-2 text-sm";
const text = (winner) => ["A", "B"].includes(winner) ? "Build " + winner : winner;
const watts = (value) => value == null ? "Unavailable" : value + " W";
const graphics = (report) => report.components.gpu ?? report.integratedGraphics;

async function read(url, signal) {
    const response = await fetch(url, { cache: "no-store", signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load saved builds.");
    return data;
}

async function loadBuilds(signal) {
    const rows = [];
    for (let page = 1; page <= 100; page++) {
        const data = await read(`/api/builds?limit=50&page=${page}`, signal);
        rows.push(...data.items);
        if (!data.items.length || rows.length >= data.total) break;
    }
    return rows;
}

function RatingRow({ label, a, b, winner = compareRatings(a, b) }) {
    return (
        <div className="grid gap-2 border-t border-border py-3 sm:grid-cols-[1.2fr_1fr_1fr_8rem]">
            <p className="font-medium">{label}</p>
            {[a, b].map((rating, index) => <div key={index} className={index ? "text-secondary" : "text-accent"}>
                <span className="block text-xs sm:sr-only">Build {index ? "B" : "A"}</span><RatingValue rating={rating} label={label + (index ? " B" : " A")} bar />
            </div>)}
            <p className="text-sm text-secondary">{text(winner)}</p>
        </div>
    );
}

function Table({ title, headers, rows }) {
    return <section className={panel}>
        <h2 className="mb-3 text-lg font-semibold">{title}</h2>
        <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
                <thead><tr>{headers.map((header) => <th key={header} scope="col" className="p-2 text-secondary">{header}</th>)}</tr></thead>
                <tbody>{rows.map(([name, ...values]) => <tr key={name} className="border-t border-border">
                    <th scope="row" className="p-2 text-left font-medium">{name}</th>
                    {values.map((value, index) => <td key={index} className="p-2 align-top">{value}</td>)}
                </tr>)}</tbody>
            </table>
        </div>
    </section>;
}

function RatingHeaders({ verdict = true }) {
    return <div className="hidden gap-2 pb-2 text-xs text-muted sm:grid sm:grid-cols-[1.2fr_1fr_1fr_8rem]">
        <span>Metric</span><span className="text-accent">Build A</span><span>Build B</span><span>{verdict ? "Result" : ""}</span>
    </div>;
}

function Cost({ pricing }) {
    return <>{pricing.totalPrice == null && "Partial · "}{formatPrice(pricing.totalPrice ?? pricing.knownMinimum)}</>;
}

function fps(game) {
    if (game?.fps == null) return "Unavailable";
    return game.fps + " FPS" + (game.fpsRange ? ` (${game.fpsRange.min}–${game.fpsRange.max})` : "");
}

function BuildOverview({ report, label }) {
    const { analysis, compatibility } = report;
    return <article className={panel}>
        <p className={label === "A" ? "text-xs text-accent" : "text-xs text-secondary"}>Build {label}</p>
        <h2 className="mt-1 break-words text-lg font-semibold">{report.saved.name}</h2>
        <div className="mt-3 space-y-1 text-sm">
            <p>{report.components.cpu?.name ?? "Processor unavailable"}</p>
            <p>{graphics(report)?.name ?? "Graphics unavailable"}</p>
            <p><Cost pricing={analysis.pricing} /> · {watts(analysis.power.estimatedWatts)} estimated demand</p>
            <p className="capitalize text-secondary">Compatibility · {compatibility.status}</p>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div><p className="text-xs text-secondary">Gaming</p><RatingValue rating={analysis.performance.overall.gaming} /></div>
            <div><p className="text-xs text-secondary">Productivity</p><RatingValue rating={analysis.performance.overall.productivity} /></div>
            <div><p className="text-xs text-secondary">Component value</p><RatingValue rating={analysis.pricing.assessment.overall} /></div>
        </div>
    </article>;
}

export function ComparisonResults({ a, b }) {
    const reports = [a, b];
    const [pa, pb] = reports.map((report) => report.analysis.performance);
    const [costA, costB] = reports.map((report) => report.analysis.pricing.totalPrice);
    const verdict = buildVerdict(a, b);
    const difference = costA != null && costB != null ? costB - costA : null;
    const headers = ["Metric", "Build A", "Build B"];
    return (
        <div className="space-y-5">
            <section className="grid gap-4 md:grid-cols-2"><BuildOverview report={a} label="A" /><BuildOverview report={b} label="B" /></section>
            <section className={panel}>
                <h2 className="mb-3 text-lg font-semibold">Performance Comparison</h2>
                <RatingHeaders />
                <RatingRow label="Overall gaming" a={pa.overall.gaming} b={pb.overall.gaming} />
                <RatingRow label="Overall productivity" a={pa.overall.productivity} b={pb.overall.productivity} />
                {["cpu", "gpu"].flatMap((device) => ["gaming", "productivity"].map((metric) =>
                    <RatingRow key={device + metric} label={device.toUpperCase() + " " + metric}
                        a={pa.ratings[device][metric]} b={pb.ratings[device][metric]} />))}
                <p className="text-xs text-muted">Different benchmark methods can yield independently valid ratings. Close estimates are treated as ties.</p>
            </section>
            <Table title="Gaming FPS" headers={["Game", "Build A", "Build B", "Result"]}
                rows={a.analysis.games.map((game) => {
                    const other = b.analysis.games.find((entry) => entry.id === game.id);
                    return [game.name, fps(game), fps(other), text(compareGame(game, other))];
                })} />
            <section className={panel}>
                <h2 className="mb-3 text-lg font-semibold">Productivity by Application</h2>
                <RatingHeaders />
                <RatingRow label="Overall productivity" a={pa.overall.productivity} b={pb.overall.productivity} />
                {a.analysis.applications.map((app) => {
                    const other = b.analysis.applications.find((item) => item.id === app.id);
                    const rating = (item) => ({ score: item?.score, category: item?.rating, confidence: "Low", comparisonKey: app.id });
                    return <RatingRow key={app.id} label={app.name} a={rating(app)} b={rating(other)} />;
                })}
            </section>
            <section className={panel}>
                <h2 className="mb-3 text-lg font-semibold">Pricing & Value</h2>
                <p className="mb-3 text-sm">Build A <Cost pricing={a.analysis.pricing} /> · Build B <Cost pricing={b.analysis.pricing} /></p>
                <p className="mb-3 text-sm text-secondary">{difference == null
                    ? "Both builds need complete recorded pricing before a lower-cost build can be identified."
                    : difference === 0 ? "Recorded totals are equal."
                        : `Build B is ${formatPrice(Math.abs(difference))} (${Math.abs(difference / costA * 100).toFixed(1)}%) ${difference > 0 ? "more" : "less"} than Build A.`}</p>
                <RatingHeaders />
                {["gaming", "productivity", "overall"].map((metric) => <RatingRow key={metric}
                    label={metric[0].toUpperCase() + metric.slice(1) + " component value"}
                    a={a.analysis.pricing.assessment[metric]} b={b.analysis.pricing.assessment[metric]} />)}
                <p className="text-xs text-muted">These value ratings cover priced benchmarked components. A full-build value percentile is unavailable.</p>
            </section>
            <Table title="Power and Compatibility" headers={headers} rows={[
                ["Estimated demand", ...reports.map((r) => watts(r.analysis.power.estimatedWatts))],
                ["Selected PSU", ...reports.map((r) => watts(r.analysis.power.selectedPSU))],
                ["Recommended PSU", ...reports.map((r) => watts(r.analysis.power.recommendedPSU))],
                ["Bottleneck", ...reports.map(({ analysis: { balance } }) => balance.available
                    ? `${balance.score}% · ${balance.limitingComponent} · ${balance.confidence} confidence` : "Unavailable")],
                ["Compatibility", ...reports.map((r) => <span key={r.saved.id} className="capitalize">{r.compatibility.status}</span>)],
                ["Warnings", ...reports.map((r) => r.compatibility.issues.length ? <ul key={r.saved.id} className="space-y-1">
                    {r.compatibility.issues.map((item) => <li key={item.code} className={item.severity === "error" ? "text-error" : "text-warning"}>{item.message}</li>)}
                </ul> : "None reported")]
            ]} />
            <Table title="Components" headers={["Component", "Build A", "Build B"]} rows={componentSlots.map(({ key, label }) => [
                label, ...reports.map((report) => {
                    const item = key === "gpu" ? graphics(report) : report.components[key];
                    if (!item) return report.unavailable?.[key] ? (report.saved.componentNames?.[key] ?? "Saved component") + " · Unavailable" : "Not selected";
                    return <div key={report.saved.id}><p>{item.name}</p><p className="text-xs text-secondary">{getComponentSpecificationSummary(item.category, item.specifications).join(" · ")}</p></div>;
                })
            ])} />
            <section className={panel}>
                <h2 className="text-lg font-semibold">Final Verdict</h2>
                <dl className="mt-3 grid gap-3 sm:grid-cols-3">
                    {[
                        ["Gaming", text(verdict.gaming)], ["Productivity", text(verdict.productivity)],
                        ["Value for money (component fallback)", text(verdict.componentValue)], ["Lower cost", text(verdict.lowerCost)],
                        ["Power efficiency", "Unavailable without comparable work and power measurements"], ["Recommendation", verdict.recommended]
                    ].map(([label, result]) => <div key={label}><dt className="text-xs text-secondary">{label}</dt><dd className="text-sm">{result}</dd></div>)}
                </dl>
                <p className="mt-4 text-sm text-secondary">{verdict.explanation}</p>
            </section>
        </div>
    );
}

export default function BuildComparison({ initialPremiumAccess = "unavailable" }) {
    const params = useSearchParams();
    const [builds, setBuilds] = useState(null);
    const [first, setFirst] = useState(params.get("first") ?? "");
    const [second, setSecond] = useState(params.get("second") ?? "");
    const [third, setThird] = useState(params.get("third") ?? "");
    const [options, setOptions] = useState({ resolution: "1080p", preset: "high" });
    const [request, setRequest] = useState(null);
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        const deleted = new Set();
        const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("ezconfig-builds");
        if (channel) channel.onmessage = ({ data }) => {
            if (typeof data?.deletedId !== "string") return;
            deleted.add(data.deletedId);
            setBuilds((rows) => rows?.filter((item) => item.id !== data.deletedId) ?? null);
        };
        loadBuilds(controller.signal).then((rows) => setBuilds(rows.filter((item) => !deleted.has(item.id))))
            .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
        return () => { controller.abort(); channel?.close(); };
    }, []);
    const valid = first && second && first !== second && [first, second].every((id) => builds?.some((item) => item.id === id));
    const selectedBuildIds = useMemo(() => builds ? [...new Set([first, second, third]
        .filter((id) => id && builds.some((item) => item.id === id)))] : [], [builds, first, second, third]);
    const active = Boolean(valid && request?.first === first && request?.second === second);
    useEffect(() => {
        if (!active) return;
        const controller = new AbortController();
        Promise.all([first, second].map((id) => read(`/api/builds/${encodeURIComponent(id)}`, controller.signal)))
            .then((reports) => { if (!controller.signal.aborted) setResult({ request, reports }); })
            .catch((failure) => { if (!controller.signal.aborted) setResult({ request, error: failure.message }); });
        return () => controller.abort();
    }, [active, first, second, request]);
    const shown = active && result?.request === request ? result : null;
    const reports = useMemo(() => shown?.reports?.map((report) => ({
        ...report, analysis: analyzeBuild(report.components, report.integratedGraphics, {
            ...options, compatibility: report.compatibility
        })
    })), [shown, options]);
    return <div className="mx-auto min-h-full w-full min-w-0 max-w-6xl space-y-5">
        <header><h1 className="text-2xl font-semibold">Compare Builds</h1><p className="mt-1 text-sm text-secondary">Compare current hardware, recorded prices and compatibility under the same analysis settings.</p></header>
        {error && <p role="alert" className="text-error">{error}</p>}
        {!builds && !error && <p role="status" className="text-secondary">Loading saved builds…</p>}
        {builds?.length < 2 && <p className="text-sm text-muted">Save at least two builds to compare them.</p>}
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
            {[[first, setFirst, [second, third], "A"], [second, setSecond, [first, third], "B"], [third, setThird, [first, second], "C (optional)"]].map(([value, setter, others, label]) => (
                <select key={label} aria-label={"Build " + label} value={builds?.some((x) => x.id === value) ? value : ""}
                    onChange={(event) => { setter(event.target.value); if (label !== "C (optional)") setRequest(null); }} className={control}>
                    <option value="">{label.startsWith("C") ? "Optional build C" : "Select build " + label}</option>
                    {builds?.map((item) => <option key={item.id} value={item.id} disabled={others.includes(item.id)}>{item.name}</option>)}
                </select>
            ))}
            <button type="button" disabled={!valid || (active && !shown)}
                onClick={() => setRequest({ first, second })}
                className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-black disabled:opacity-40">Compare</button>
        </div>
        <div className="flex flex-wrap gap-2">
            {[[resolutions, "resolution", "Resolution"], [presets, "preset", "Graphics quality"]].map(([values, key, label]) => (
                <select key={key} aria-label={label} className={control} value={options[key]}
                    onChange={(event) => setOptions((current) => ({ ...current, [key]: event.target.value }))}>
                    {values.map((value) => <option key={value} value={value}>{value === "2160p" ? "4K" : value[0].toUpperCase() + value.slice(1)}</option>)}
                </select>
            ))}
        </div>
        {active && !shown && <p role="status" className="text-sm text-secondary">Calculating comparison…</p>}
        {shown?.error && <p role="alert" className="text-error">{shown.error}</p>}
        {reports && <ComparisonResults a={reports[0]} b={reports[1]} />}
        <AdvancedAiComparison selectedBuildIds={selectedBuildIds} builds={builds ?? []} resolution={options.resolution} initialAccess={initialPremiumAccess} />
    </div>;
}
