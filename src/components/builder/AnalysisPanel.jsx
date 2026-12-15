"use client";

import { useMemo, useState } from "react";

import { analyzeBuild } from "@/lib/hardware/analysis";
import { benchmarkUnavailableMessage } from "@/lib/hardware/analysis/ratings";
import PricingView from "./PricingView";
import RatingValue from "./RatingValue";

const tabs = [
    { id: "performance", label: "Performance" },
    { id: "gaming", label: "Gaming" },
    { id: "power", label: "Power" },
    { id: "applications", label: "Software" },
    { id: "pricing", label: "Pricing & Value" }
];

function display(value, suffix = "") {
    return value === null || value === undefined ? "N/A" : `${value}${suffix}`;
}

function Metric({ label, value }) {
    return (
        <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-secondary">{label}</span>
            <span className="font-medium">{value}</span>
        </div>
    );
}

function PerformanceRating({ label, rating }) {
    return (
        <div>
            <Metric
                label={label}
                value={<RatingValue rating={rating} label={label} />}
            />
            {rating.score !== null && (
                <div className="mt-2">
                    <div
                        role="meter"
                        aria-label={label}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={rating.score}
                        className="h-1.5 overflow-hidden rounded-full bg-border"
                    >
                        <div className="h-full bg-accent" style={{ width: `${rating.score}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-muted">
                        {rating.provisional ? "Provisional benchmark data" : "Estimated rating"}
                    </p>
                </div>
            )}
            {rating.reason && <p className="mt-1 text-xs text-muted">{benchmarkUnavailableMessage(rating.reason)}</p>}
        </div>
    );
}

function PerformanceView({ performance }) {
    const groups = [
        { title: "Processor", ratings: performance.ratings.cpu },
        { title: performance.graphicsType === "integrated" ? "Integrated graphics" : "Graphics", ratings: performance.ratings.gpu }
    ];

    return (
        <div className="grid gap-4 md:grid-cols-2">
            <p className="text-xs text-muted md:col-span-2">
                Performance ratings are estimates based on available benchmark data. Actual performance may vary.
            </p>
            <section className="grid grid-cols-2 gap-4 rounded-md border border-border p-4 md:col-span-2">
                <div><h3 className="mb-2 text-sm text-secondary">Build gaming suitability</h3><RatingValue rating={performance.overall.gaming} label="Build gaming suitability" bar /></div>
                <div><h3 className="mb-2 text-sm text-secondary">Build productivity suitability</h3><RatingValue rating={performance.overall.productivity} label="Build productivity suitability" bar /></div>
                <p className="col-span-2 text-xs text-muted">{performance.reason ??
                    "Weighted estimate from separate CPU and graphics ratings. Individual games and applications have their own requirements."}</p>
            </section>
            {groups.map((group) => (
                <section key={group.title} className="rounded-md border border-border p-4">
                    <h3 className="mb-4 text-sm font-medium">{group.title}</h3>
                    <div className="space-y-3">
                        <PerformanceRating label="Productivity" rating={group.ratings.productivity} />
                        <PerformanceRating label="Gaming" rating={group.ratings.gaming} />
                    </div>
                    <details className="mt-4 text-xs text-muted">
                        <summary className="cursor-pointer">Benchmark methodology</summary>
                        {Object.entries(group.ratings).map(([metric, rating]) => (
                            <div key={metric} className="mt-2 break-words">
                                <p>{metric === "gaming" ? "Gaming" : "Productivity"} stored index {display(rating.benchmarkScore)}</p>
                                {rating.methodology && <p>{rating.methodology}</p>}
                                {rating.benchmarkVersion && <p>Stored methodology {rating.benchmarkVersion}</p>}
                                {rating.reference && (
                                    <p>{rating.relativePercent.toFixed(2)}% of {rating.reference.referenceId}.
                                        Reference index {rating.reference.referenceScore}. Confidence {rating.confidence.toLowerCase()}.</p>
                                )}
                                {rating.measurement && (
                                    <>
                                        <p>{rating.measurement.testId} {rating.measurement.testVersion} · {rating.measurement.value} {rating.measurement.unit}
                                            {rating.measurement.testConfiguration?.resolution && ` · ${rating.measurement.testConfiguration.resolution}`}
                                            {rating.measurement.testConfiguration?.backend && ` · ${rating.measurement.testConfiguration.backend}`}
                                            {rating.measurement.testConfiguration?.sampleCount && ` · ${rating.measurement.testConfiguration.sampleCount} samples`}</p>
                                        {rating.measurement.testConfiguration?.variantSpecific === false && <p>Measurement is shared or based on a different variant.</p>}
                                        {rating.measurement.testConfiguration?.note && <p>{rating.measurement.testConfiguration.note}</p>}
                                        {rating.measurement.sourceUrl && (
                                            <a className="underline" href={rating.measurement.sourceUrl} target="_blank" rel="noreferrer">
                                                {rating.sourcePublisher ?? "Benchmark source"}
                                            </a>
                                        )}
                                    </>
                                )}
                            </div>
                        ))}
                    </details>
                </section>
            ))}
            <p className="text-xs text-muted md:col-span-2">Compare ratings only for the same component type and benchmark method.</p>
        </div>
    );
}

function GamingView({ games, valueGames, resolution, preset, setResolution, setPreset }) {
    const allUnavailable = games.length > 0 && games.every((game) => game.fps === null);
    const gamingValue = new Map(valueGames.map((game) => [game.id, game.fpsPerThousand]));

    return (
        <div>
            <div className="mb-4 grid max-w-xl grid-cols-2 gap-3">
                <select aria-label="Resolution" value={resolution} onChange={(event) => setResolution(event.target.value)} className="rounded-md border border-border bg-background p-2 text-sm focus-visible:outline-2 focus-visible:outline-accent">
                    <option value="1080p">1080p</option>
                    <option value="1440p">1440p</option>
                    <option value="2160p">4K</option>
                </select>
                <select aria-label="Graphics quality" value={preset} onChange={(event) => setPreset(event.target.value)} className="rounded-md border border-border bg-background p-2 text-sm focus-visible:outline-2 focus-visible:outline-accent">
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="ultra">Ultra</option>
                </select>
            </div>
            <p className="mb-4 text-xs text-muted">Native rendering, with ray tracing, upscaling and frame generation off.</p>
            {allUnavailable && <p className="mb-4 text-sm text-muted">{games.some((game) => game.gpuReference)
                ? "Build FPS is unavailable. The CSV values below refer to the GPU only. Their test method is unverified."
                : games.every((game) => game.reason === games[0].reason)
                    ? games[0].reason : "No reviewed game references match this hardware and these settings."}</p>}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {games.map((game) => (
                    <article key={game.id} className="rounded-md border border-border p-4">
                        <h3 className="text-sm font-medium">{game.name}</h3>
                        {game.fps !== null || !game.gpuReference ? (
                            <p className={`mt-3 text-xl font-semibold ${game.fps === null ? "text-muted" : "text-foreground"}`}>
                                {display(game.fps, " FPS")}
                            </p>
                        ) : (
                            <div className="mt-3 space-y-1">
                                <p className="text-sm font-medium text-secondary">{game.gpuReference.fps} FPS GPU reference</p>
                                <p className="text-xs text-muted">
                                    {game.gpuReference.gpuName}{game.gpuReference.limitation && ` · ${game.gpuReference.limitation}`}
                                </p>
                                <details className="text-xs text-muted">
                                    <summary className="cursor-pointer">CSV source and requirements</summary>
                                    {game.gpuReference.minRamGB && <p>Listed minimum RAM: {game.gpuReference.minRamGB} GB</p>}
                                    {game.gpuReference.minimumGraphics && <p>Listed minimum graphics: {game.gpuReference.minimumGraphics}</p>}
                                    {game.gpuReference.reportedFpsCap && <p>Reported cap: {game.gpuReference.reportedFpsCap} FPS</p>}
                                    <a className="underline" href={game.gpuReference.sourceUrl} target="_blank" rel="noreferrer">Source page</a>
                                </details>
                            </div>
                        )}
                        {game.fps !== null && <p className="mt-1 text-xs text-secondary">
                            {game.method === "reference-measurement" ? "Measured average" : "Estimated average"}
                            {game.fpsRange && ` · ${game.fpsRange.min}–${game.fpsRange.max} FPS range`}
                        </p>}
                        {!allUnavailable && game.fps === null && game.reason && <p className="mt-2 text-xs text-muted">{game.reason}</p>}
                        {game.bottleneck?.imbalancePercent !== null && game.bottleneck?.imbalancePercent !== undefined && (
                            <p className="mt-2 text-xs text-warning">
                                {game.bottleneck.limitingComponent ? `${game.bottleneck.limitingComponent} limited` : "Balanced estimate"}
                                {" · "}{game.bottleneck.imbalancePercent}% estimated imbalance
                            </p>
                        )}
                        {game.bottleneck?.status === "frame-rate-capped" && <p className="mt-2 text-xs text-secondary">Frame-rate capped</p>}
                        {gamingValue.get(game.id) !== null && gamingValue.get(game.id) !== undefined && (
                            <p className="mt-3 border-t border-border pt-2 text-xs text-secondary">{gamingValue.get(game.id)} FPS / ₹1,000</p>
                        )}
                    </article>
                ))}
            </div>
        </div>
    );
}

function PowerView({ power }) {
    const messages = {
        unverified: "Power estimate is incomplete.",
        insufficient: "Selected PSU is below estimated system demand.",
        "below-recommendation": "Selected PSU is below the recommended target.",
        "meets-estimated-target": "Selected PSU meets the estimated wattage target."
    };
    const mainMetrics = [
        ["Estimated system power", power.estimatedWatts, "W"],
        ["Recommended PSU", power.recommendedPSU, "W"],
        ["Selected PSU", power.selectedPSU, "W"],
        ["Estimated PSU load", power.estimatedLoadPercent, "%"]
    ];

    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {mainMetrics.map(([label, value, suffix]) => (
                    <div key={label} className="rounded-md border border-border p-4">
                        <p className="text-xs text-secondary">{label}</p>
                        <p className={`mt-2 text-lg font-semibold ${value === null || value === undefined ? "text-muted" : "text-foreground"}`}>{display(value, suffix)}</p>
                    </div>
                ))}
            </div>
            <Metric label="GPU manufacturer PSU recommendation" value={display(power.manufacturerRecommendation, "W")} />
            <Metric label="Known power contributions" value={display(power.knownWatts, "W")} />
            {power.basePowerEstimate !== null && <Metric label="Provisional estimate using CPU base power" value={display(power.basePowerEstimate, "W")} />}
            <p className={power.status === "meets-estimated-target" ? "text-sm text-accent" : "text-sm text-warning"}>{messages[power.status]}</p>
            {power.missing.length > 0 && <p className="text-xs text-muted">Unavailable inputs: {power.missing.join(", ")}</p>}
            <details className="text-xs text-secondary">
                <summary className="cursor-pointer">Calculation details</summary>
                <div className="mt-3 space-y-2">
                    {power.components.map((item) => <Metric key={`${item.name}-${item.type}`} label={`${item.name} (${item.type})`} value={`${item.watts}W`} />)}
                </div>
                {power.assumptions.map((item) => <p key={item} className="mt-2">{item}</p>)}
            </details>
            <p className="text-xs text-muted">Approximate component-side demand, not measured wall power.</p>
        </div>
    );
}

function ApplicationsView({ applications }) {
    const [search, setSearch] = useState("");
    const filtered = applications.filter((app) => app.name.toLowerCase().includes(search.trim().toLowerCase()));

    return (
        <div>
            <input aria-label="Search applications" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search software..." className="mb-4 w-full rounded-md border border-border bg-background px-3 py-2 text-sm placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent" />
            <p className="mb-4 text-xs text-muted">Estimated hardware suitability, not measured application performance.</p>
            <div className="grid gap-3 md:grid-cols-2">
                {filtered.map((app) => (
                    <article key={app.id} className="rounded-md border border-border p-4">
                        <div className="flex items-start justify-between gap-3">
                            <div><h3 className="text-sm font-medium">{app.name}</h3><p className="mt-1 text-xs text-muted">{app.workload}</p></div>
                            <span className={`shrink-0 text-sm font-medium ${app.score === null ? "text-muted" : "text-accent"}`}>{display(app.score, "/100")}</span>
                        </div>
                        {app.score !== null && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-accent" style={{ width: `${app.score}%` }} /></div>}
                        <p className="mt-2 text-xs font-medium">{app.rating}</p>
                        <p className="mt-2 text-xs text-secondary">{app.experience}</p>
                        {app.minimum.status === "below" && <p className="mt-2 text-xs text-error">Below recorded minimum requirements</p>}
                        {app.minimum.status === "meets-listed" && <p className="mt-2 text-xs text-secondary">Meets evaluated minimum specifications</p>}
                        {app.minimum.status === "unverified" && <p className="mt-2 text-xs text-muted">Official minimum requirements are not verified.</p>}
                        {app.recommended.status === "meets-listed" && <p className="mt-2 text-xs text-secondary">Meets evaluated recommended specifications</p>}
                        {app.recommended.status === "unverified" && <p className="mt-2 text-xs text-muted">Official recommended requirements are not verified.</p>}
                        {app.limitingComponent && <p className="mt-2 text-xs text-warning">Limiting factor: {app.limitingComponent}</p>}
                        {app.upgradeSuggestion && <p className="mt-1 text-xs text-secondary">{app.upgradeSuggestion}</p>}
                        {app.missing.length > 0 && <p className="mt-2 text-xs text-muted">Unavailable: {app.missing.join(", ")}</p>}
                        {app.source && (
                            <details className="mt-3 border-t border-border pt-2 text-xs text-muted">
                                <summary className="cursor-pointer">Method and sources</summary>
                                {app.source && <a href={app.source} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-secondary underline focus-visible:outline-2 focus-visible:outline-accent">Requirements source</a>}
                            </details>
                        )}
                    </article>
                ))}
            </div>
            {!filtered.length && <p className="text-sm text-muted">No matching applications.</p>}
        </div>
    );
}

export default function AnalysisPanel({ build, integratedGraphics, compatibility, resolution = "1080p", preset = "high", quantities = {}, onResolutionChange, onPresetChange }) {
    const [tab, setTab] = useState("performance");
    const [localResolution, setLocalResolution] = useState(resolution);
    const [localPreset, setLocalPreset] = useState(preset);
    const selectedResolution = onResolutionChange ? resolution : localResolution;
    const selectedPreset = onPresetChange ? preset : localPreset;
    const result = useMemo(() => analyzeBuild(
        build,
        integratedGraphics,
        { resolution: selectedResolution, preset: selectedPreset, quantities, compatibility }
    ), [build, integratedGraphics, selectedResolution, selectedPreset, quantities, compatibility]);
    const hasSelection = Object.values(build).some(Boolean);

    return (
        <section className="rounded-lg border border-border bg-surface p-5">
            <h2 className="text-lg font-semibold">System Analysis</h2>
            {!hasSelection ? (
                <p className="mt-3 text-sm text-muted">Select components to analyze your system.</p>
            ) : (
                <>
                    <div className="my-4 flex flex-wrap gap-2 border-b border-border pb-4">
                        {tabs.map((item) => <button type="button" key={item.id} aria-pressed={tab === item.id} onClick={() => setTab(item.id)} className={`rounded-md px-3 py-2 text-xs focus-visible:outline-2 focus-visible:outline-accent ${tab === item.id ? "bg-accent font-medium text-black" : "bg-surface-elevated text-secondary hover:text-foreground"}`}>{item.label}</button>)}
                    </div>
                    {tab === "performance" && <PerformanceView performance={result.performance} />}
                    {tab === "gaming" && <GamingView games={result.games} valueGames={result.pricing.value.games} resolution={selectedResolution} preset={selectedPreset} setResolution={onResolutionChange ?? setLocalResolution} setPreset={onPresetChange ?? setLocalPreset} />}
                    {tab === "power" && <PowerView power={result.power} />}
                    {tab === "applications" && <ApplicationsView applications={result.applications} />}
                    {tab === "pricing" && <PricingView pricing={result.pricing} />}
                </>
            )}
        </section>
    );
}
