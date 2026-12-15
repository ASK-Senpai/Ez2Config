"use client";

import { useState } from "react";
import { analyzeWorkloadBottleneck, bottleneckResolutions } from "@/lib/hardware/analysis/workload-bottleneck";

const severityColor = {
    Balanced: "text-accent",
    Minor: "text-foreground",
    Moderate: "text-warning",
    High: "text-warning",
    Severe: "text-error"
};

function Reference({ label, reference }) {
    return (
        <p className="break-words">
            {label}: {reference.name ?? reference.id}
            {reference.gamingScore != null && ` · Gaming score ${reference.gamingScore}`}
            {reference.method && <> · {reference.method}</>}
            {reference.sourceUrl && (
                <> · <a className="underline" href={reference.sourceUrl} target="_blank" rel="noreferrer">Source</a></>
            )}
        </p>
    );
}

export default function BottleneckPanel({ build, integratedGraphics, compatibility }) {
    const [resolution, setResolution] = useState("1080p");
    const result = analyzeWorkloadBottleneck(build, integratedGraphics, resolution);
    const { available, limitingComponent, methodology, score } = result;
    const direction = limitingComponent === "CPU" ? -1 : limitingComponent === "GPU" ? 1 : 0;
    const position = 50 + direction * (score ?? 0) / 2;
    const provisional = methodology?.mode === "Provisional hardware balance";
    const safetyIssues = compatibility?.issues?.filter(({ severity, code }) =>
        severity === "error" || ["PSU_BELOW_RECOMMENDATION", "PSU_REQUIREMENT_UNKNOWN", "GPU_POWER_CONNECTORS"].includes(code)
    ) ?? [];
    const resolutionLabel = resolution === "2160p" ? "4K" : resolution;

    return (
        <section className="space-y-4 rounded-lg border border-border bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold">Bottleneck Analysis</h2>
                    <p className="text-xs text-muted">
                        Estimated gaming balance{provisional ? " · Provisional model" : ""}
                    </p>
                </div>
                <select aria-label="Bottleneck resolution" value={resolution}
                    onChange={(event) => setResolution(event.target.value)}
                    className="rounded-md border border-border bg-background p-2 text-sm focus-visible:outline-2 focus-visible:outline-accent">
                    {bottleneckResolutions.map((value) => (
                        <option key={value} value={value}>{value === "2160p" ? "4K" : value}</option>
                    ))}
                </select>
            </div>

            <div className="space-y-4" aria-live="polite">
                {result.scores && (
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                        {Object.entries(result.scores).map(([device, info]) => (
                            <div key={device}>
                                <dt className="text-secondary">{device.toUpperCase()} gaming rating</dt>
                                <dd>{info.rating === null ? "Unavailable" : `${info.rating}/100`}</dd>
                            </div>
                        ))}
                    </dl>
                )}
                {available && (
                    <>
                        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                            <div>
                                <dt className="text-secondary">Estimated imbalance</dt>
                                <dd className={`text-lg font-semibold ${severityColor[result.severity]}`}>
                                    {methodology.assumedReferenceBalance ? "Reference baseline" : `${score}%`}
                                </dd>
                            </div>
                            <div><dt className="text-secondary">Limiting component</dt><dd>{limitingComponent}</dd></div>
                            <div><dt className="text-secondary">Severity</dt><dd className={severityColor[result.severity]}>{result.severity}</dd></div>
                            <div><dt className="text-secondary">Confidence</dt><dd>{result.confidence}</dd></div>
                        </dl>
                        <div aria-hidden="true" className="space-y-2">
                            <div className="relative mx-1 h-2 rounded-full bg-[linear-gradient(to_right,var(--error),var(--warning),var(--accent),var(--warning),var(--error))]">
                                <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-background motion-safe:transition-[left] motion-safe:duration-300"
                                    style={{ left: `${position}%` }} />
                            </div>
                            <div className="flex justify-between text-xs text-secondary">
                                <span>CPU limited</span><span>Balanced</span><span>GPU limited</span>
                            </div>
                        </div>
                    </>
                )}
                <p className="text-sm text-secondary">{result.explanation}</p>
                {result.recommendation && <p className="text-sm text-secondary">{result.recommendation}</p>}
                {provisional && <p className="text-xs text-muted">Low confidence. The 1080p reference balance and the change in graphics load at other resolutions are modeled assumptions.</p>}
                {available && safetyIssues.length > 0 && (
                    <p className="text-xs text-warning">
                        The build has unresolved hardware or power compatibility checks. See the Compatibility panel before using this configuration.
                    </p>
                )}
            </div>

            <details className="space-y-2 text-xs text-muted">
                <summary className="cursor-pointer">Methodology and confidence</summary>
                <p>Imbalance is one minus the smaller capacity divided by the larger capacity, expressed as a percentage. It describes modeled balance rather than hardware utilization or FPS loss.</p>
                {result.scores && Object.entries(result.scores).map(([device, info]) => (
                    <p className="break-words" key={device}>
                        {device.toUpperCase()} stored gaming index {info.value ?? "Unavailable"} · {info.method ?? "Unknown method"}
                    </p>
                ))}
                {available && (
                    <>
                        <p>{methodology.mode} · {methodology.version} · {resolutionLabel}</p>
                        <Reference label="CPU reference" reference={methodology.cpuReference} />
                        <Reference label="GPU reference" reference={methodology.gpuReference} />
                        {methodology.graphicsAnchor && (
                            <p>Shared anchor: {methodology.graphicsAnchor.name}. Baseline evidence: {methodology.baselineAnchorEvidence}. Selected suite evidence: {methodology.anchorEvidence}.</p>
                        )}
                        <p>
                            Relative capacity: CPU {result.cpuRelativeCapacity.toFixed(2)}× · GPU {result.gpuRelativeCapacity.toFixed(2)}×.
                            {methodology.gpuCost && ` GPU rendering cost: ${methodology.gpuCost.toFixed(2)}× the baseline resolution.`}
                        </p>
                        {result.capacityUnit && <p>Calibrated ceilings: CPU {result.cpuCapacity.toFixed(0)} FPS · GPU {result.gpuCapacity.toFixed(0)} FPS.</p>}
                        {methodology.assumptions.map((assumption) => <p key={assumption}>{assumption}</p>)}
                    </>
                )}
                {result.missing.slice(1).map((input) => <p key={input}>{input}</p>)}
            </details>
        </section>
    );
}
