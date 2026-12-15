import {
    componentSlots,
    formatPrice,
    getBuildSummary,
    getGraphicsStatus
} from "@/lib/hardware/builder";

export default function BuildSummary({ build, integratedGraphics }) {
    const summary = getBuildSummary(build);
    const graphics = getGraphicsStatus(build);
    const integratedGraphicsActive = graphics.type === "integrated";
    const requiredSlots = integratedGraphicsActive ? 5 : 6;
    const requiredSelected = summary.selectedCount - (integratedGraphicsActive && !build.gpu ? 1 : 0);

    return (
        <section className="rounded-lg border border-border bg-surface p-5">
            <h2 className="text-lg font-semibold">Build Summary</h2>
            <p className="mt-1 text-sm text-secondary">
                {integratedGraphicsActive
                    ? `${requiredSelected} of ${requiredSlots} required components selected`
                    : `${summary.selectedCount} of 6 component slots selected`}
            </p>

            <div className="mt-3 h-2 overflow-hidden rounded-full bg-border">
                <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${Math.min(requiredSelected / requiredSlots, 1) * 100}%` }}
                />
            </div>

            <div className="mt-4 space-y-2">
                {componentSlots.map((slot) => (
                    <div key={slot.key} className="flex items-start justify-between gap-3 text-sm">
                        <div className="min-w-0">
                            <p className="text-secondary">{slot.key === "gpu" && integratedGraphicsActive && !build.gpu ? "Dedicated graphics (optional)" : slot.label}</p>
                            <p className="mt-1 break-words text-xs">
                                {build[slot.key]?.name ?? (slot.key === "gpu" && integratedGraphicsActive ? "Using integrated graphics" : "Not selected")}
                                {build[slot.key]?.quantity > 1 ? ` × ${build[slot.key].quantity}` : ""}
                            </p>
                        </div>
                        <span className="shrink-0">
                            {formatPrice((build[slot.key]?.pricing?.minPrice ?? 0) * (build[slot.key]?.quantity ?? 1))}
                        </span>
                    </div>
                ))}
            </div>

            <div className="mt-4 border-t border-border pt-3">
                <p className="text-sm text-secondary">
                    {summary.missingPrices === 0 && summary.selectedCount > 0
                        ? "Total estimated component cost"
                        : "Known component subtotal"}
                </p>
                <p className={`mt-2 text-2xl font-semibold ${summary.subtotal > 0 ? "text-accent" : "text-muted"}`}>
                    {formatPrice(summary.subtotal)}
                </p>
                {summary.missingPrices > 0 && (
                    <p className="mt-2 text-xs text-warning">
                        {summary.missingPrices} selected components have no available price.
                    </p>
                )}
                <p className="mt-2 text-xs text-muted">
                    Based on recorded retail prices, not live quotations.
                </p>
            </div>

            {graphics.type === "integrated" && (
                <div className="mt-3 rounded-md border border-border p-3 text-sm">
                    <p className="text-accent">Integrated graphics</p>
                    <p className="mt-1 text-secondary">
                        {integratedGraphics?.name ?? "CPU integrated graphics detected"}
                    </p>
                    <p className="mt-2 text-xs text-muted">
                        Motherboard display output compatibility must still be checked.
                    </p>
                </div>
            )}

            {graphics.type === "unknown" && (
                <p className="mt-4 text-sm text-warning">
                    Integrated graphics support could not be verified.
                </p>
            )}
        </section>
    );
}
