import { Plus, RefreshCw, X } from "lucide-react";

import { formatPrice, getComponentSpecificationSummary } from "@/lib/hardware/builder";

export default function ComponentSlot({ label, component, onSelect, onRemove }) {
    const details = component
        ? getComponentSpecificationSummary(component.category, component.specifications)
        : [];

    return (
        <section className="flex h-full flex-col rounded-lg border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-secondary">{label}</h3>

                {component && (
                    <button
                        type="button"
                        onClick={onRemove}
                        aria-label={`Remove ${label}`}
                        className="rounded p-1 text-muted hover:text-error focus-visible:outline-2 focus-visible:outline-accent"
                    >
                        <X size={16} />
                    </button>
                )}
            </div>

            {component ? (
                <div className="mt-3 flex flex-1 flex-col">
                    <p className="font-medium">{component.name}</p>
                    <p className="mt-1 text-sm text-secondary">{component.brand}</p>

                    {details.length > 0 && (
                        <p className="mt-2 text-xs text-muted">{details.join(" · ")}</p>
                    )}

                    <div className="mt-auto flex items-center justify-between pt-4">
                        <span className={`font-medium ${typeof component.pricing?.minPrice === "number" && component.pricing.minPrice > 0 ? "text-accent" : "text-muted"}`}>
                            {formatPrice(component.pricing?.minPrice)}
                        </span>

                        <button
                            type="button"
                            onClick={onSelect}
                            className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-accent"
                        >
                            <RefreshCw size={14} />
                            Replace
                        </button>
                    </div>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={onSelect}
                className="mt-auto flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-border py-5 text-sm text-secondary hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
                >
                    <Plus size={17} />
                    Select {label}
                </button>
            )}
        </section>
    );
}
