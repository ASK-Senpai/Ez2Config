"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";

import { formatPrice, getComponentSpecificationSummary } from "@/lib/hardware/builder";

export default function ComponentSelector({ category, label, onSelect, onClose }) {
    const dialogRef = useRef(null);
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [items, setItems] = useState([]);
    const [totalPages, setTotalPages] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const dialog = dialogRef.current;

        if (dialog && !dialog.open) {
            dialog.showModal();
        }

        return () => {
            if (dialog?.open) {
                dialog.close();
            }
        };
    }, []);

    useEffect(() => {
        const controller = new AbortController();

        const timeout = setTimeout(async () => {
            try {
                setLoading(true);
                setError("");

                const params = new URLSearchParams({
                    category,
                    search,
                    page: String(page),
                    limit: "20"
                });
                const response = await fetch(`/api/hardware?${params}`, {
                    signal: controller.signal,
                    cache: "no-store"
                });
                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.error || "Unable to load components");
                }

                if (!controller.signal.aborted) {
                    setItems(data.items);
                    setTotalPages(data.totalPages);
                }
            } catch (fetchError) {
                if (!controller.signal.aborted) {
                    setError(fetchError.message);
                    setItems([]);
                    setTotalPages(0);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }, 250);

        return () => {
            clearTimeout(timeout);
            controller.abort();
        };
    }, [category, search, page]);

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby="component-selector-title"
            onCancel={(event) => {
                event.preventDefault();
                onClose();
            }}
            className="fixed inset-0 m-auto max-h-[85vh] w-[94%] max-w-3xl overflow-hidden rounded-lg border border-border bg-surface p-0 text-foreground backdrop:bg-black/70"
        >
            <div className="flex max-h-[85vh] flex-col">
                <header className="border-b border-border p-4">
                    <div className="flex items-center justify-between">
                        <h2 id="component-selector-title" className="text-lg font-semibold">
                            Select {label}
                        </h2>

                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close selector"
                            className="rounded p-1 text-secondary hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-accent"
                        >
                            <X size={20} />
                        </button>
                    </div>

                    <div className="mt-4 flex items-center gap-3 rounded-md border border-border bg-background px-3">
                        <Search size={17} className="text-secondary" />
                        <input
                            autoFocus
                            aria-label={`Search ${label}`}
                            value={search}
                            maxLength={100}
                            onChange={(event) => {
                                setSearch(event.target.value);
                                setPage(1);
                            }}
                            placeholder={`Search ${label.toLowerCase()}...`}
                            className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted"
                        />
                    </div>
                </header>

                <div aria-busy={loading} className="min-h-64 flex-1 overflow-y-auto p-4">
                    {loading ? (
                        <p className="py-12 text-center text-sm text-secondary">Loading components...</p>
                    ) : error ? (
                        <p role="alert" className="py-12 text-center text-sm text-error">{error}</p>
                    ) : items.length === 0 ? (
                        <p className="py-12 text-center text-sm text-secondary">No matching components found.</p>
                    ) : (
                        <div className="space-y-2">
                            {items.map((item) => {
                                const details = getComponentSpecificationSummary(item.category, item.specifications);

                                return (
                                    <button
                                        type="button"
                                        key={item.id}
                                        onClick={() => onSelect(item)}
                                        className="flex w-full items-center justify-between gap-4 rounded-md border border-border p-3 text-left hover:border-accent hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-accent"
                                    >
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium">{item.name}</p>
                                            <p className="mt-1 text-xs text-secondary">{item.brand}</p>
                                            {details.length > 0 && (
                                                <p className="mt-1 text-xs text-muted">{details.join(" · ")}</p>
                                            )}
                                        </div>
                                        <span className="shrink-0 text-sm font-medium text-accent">
                                            {formatPrice(item.pricing?.minPrice)}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                <footer className="flex items-center justify-between border-t border-border p-4">
                    <button
                        type="button"
                        disabled={page <= 1 || loading}
                        onClick={() => setPage((current) => current - 1)}
                        aria-label="Previous page"
                        className="rounded-md border border-border p-2 disabled:opacity-30"
                    >
                        <ChevronLeft size={17} />
                    </button>
                    <span className="text-sm text-secondary">
                        Page {page} of {Math.max(totalPages, 1)}
                    </span>
                    <button
                        type="button"
                        disabled={page >= totalPages || loading}
                        onClick={() => setPage((current) => current + 1)}
                        aria-label="Next page"
                        className="rounded-md border border-border p-2 disabled:opacity-30"
                    >
                        <ChevronRight size={17} />
                    </button>
                </footer>
            </div>
        </dialog>
    );
}
