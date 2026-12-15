"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { componentSlots, formatPrice } from "@/lib/hardware/builder";
import { modalButton } from "@/components/ui/Modal";
import RenameBuildDialog from "./RenameBuildDialog";
import DeleteBuildDialog from "./DeleteBuildDialog";

const compatibilityLabels = {
    compatible: "Compatible for checked items",
    warning: "Warnings",
    incompatible: "Issues found",
    unverified: "Unverified",
    incomplete: "Incomplete"
};

function BuildCard({ build, onAction }) {
    const snapshot = build.pricingSnapshot;
    const partial = snapshot?.knownMinimum != null && (snapshot.missingPrices?.length > 0
        || componentSlots.some(({ key }) => key !== "gpu" && !build.components[key]));
    const components = componentSlots.filter(({ key }) => build.components[key]);

    return (
        <article className="space-y-4 rounded-lg border border-border bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="break-all font-semibold">{build.name}</h2>
                <span className={`rounded-md border border-border px-2 py-1 text-xs ${build.status === "completed" ? "text-accent" : "text-secondary"}`}>
                    {build.status === "completed" ? "Completed" : "Draft"}
                </span>
            </div>
            {components.length ? (
                <ul className="space-y-1 text-sm text-secondary">
                    {components.map(({ key, label }) => <li key={key}>{build.componentNames?.[key] ?? `${label} name unavailable`}</li>)}
                </ul>
            ) : <p className="text-sm text-secondary">No components selected</p>}
            <dl className="grid gap-1 text-sm text-secondary">
                <div><dt className="inline">{partial ? "Partial price" : "Known price"}: </dt><dd className="inline font-medium text-foreground">{formatPrice(snapshot?.knownMinimum)}</dd></div>
                <div><dt className="inline">Compatibility: </dt><dd className="inline">{compatibilityLabels[build.compatibilityStatus] ?? "Unknown"}</dd></div>
                {build.updatedAt && <div><dt className="inline">Updated: </dt><dd className="inline"><time dateTime={build.updatedAt}>{new Date(build.updatedAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}</time></dd></div>}
            </dl>
            <div className="flex flex-wrap items-start gap-2 border-t border-border pt-4">
                <Link className={modalButton} href={`/builds/${build.id}`}>View Report</Link>
                <Link className={modalButton} href={`/builder?buildId=${build.id}`}>Edit</Link>
                <Link className={modalButton} href={`/compare?first=${build.id}`}>Compare</Link>
                <details className="relative" onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        event.currentTarget.open = false;
                        event.currentTarget.querySelector("summary")?.focus();
                    }
                }}>
                    <summary className={`${modalButton} cursor-pointer`}>More</summary>
                    <div className="absolute right-0 z-10 mt-1 w-36 rounded-md border border-border bg-surface-elevated p-1">
                        <button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-surface"
                            onClick={() => onAction("rename", build)}>Rename</button>
                        <button type="button" className="block w-full px-3 py-2 text-left text-sm text-error hover:bg-surface"
                            onClick={() => onAction("delete", build)}>Delete</button>
                    </div>
                </details>
            </div>
        </article>
    );
}

export default function BuildsList({ hasLegacyBuilds = false, legacyUnavailable = false }) {
    const router = useRouter();
    const [builds, setBuilds] = useState([]);
    const [query, setQuery] = useState("");
    const [sort, setSort] = useState("updated");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [loading, setLoading] = useState(true);
    const [request, setRequest] = useState(0);
    const [dialog, setDialog] = useState(null);

    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            try {
                const response = await fetch("/api/builds?limit=50&view=cards", { cache: "no-store", signal: controller.signal });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error ?? "Unable to load builds.");
                if (!controller.signal.aborted) setBuilds(data.items);
            } catch {
                if (!controller.signal.aborted) setError("Unable to load builds.");
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        }
        load();
        return () => controller.abort();
    }, [request]);

    const visible = useMemo(() => builds
        .filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()))
        .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name)
            : (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")), [builds, query, sort]);

    function retry() {
        setError("");
        setLoading(true);
        setRequest((previous) => previous + 1);
    }

    function deleted(id) {
        setBuilds((items) => items.filter((item) => item.id !== id));
        setDialog(null);
        setNotice("Build deleted.");
        if (typeof BroadcastChannel !== "undefined") {
            const channel = new BroadcastChannel("ezconfig-builds");
            channel.postMessage({ deletedId: id });
            channel.close();
        }
        router.refresh();
    }

    function renamed(updated) {
        setBuilds((items) => items.map((item) => item.id === updated.id ? { ...item, name: updated.name, updatedAt: updated.updatedAt } : item));
        setDialog(null);
        setNotice("Build renamed.");
        router.refresh();
    }

    return (
        <section className="space-y-4">
            <div className="flex flex-wrap gap-3">
                <input aria-label="Search builds" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search builds" className="min-h-10 rounded-md border border-border bg-surface px-3 text-sm" />
                <select aria-label="Sort builds" value={sort} onChange={(event) => setSort(event.target.value)} className="rounded-md border border-border bg-surface px-3 text-sm">
                    <option value="updated">Recently updated</option><option value="name">Name</option>
                </select>
            </div>
            {notice && <p role="status" className="rounded-md border border-border bg-surface p-3 text-sm text-accent">{notice}</p>}
            {loading ? <p role="status" className="text-sm text-secondary">Loading builds...</p> : error ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-4 text-sm">
                    <p role="alert" className="text-error">{error}</p>
                    <button type="button" onClick={retry} className={modalButton}>Retry</button>
                </div>
            ) : !visible.length ? (
                <p className="rounded-lg border border-border p-8 text-center text-sm text-secondary">
                    {query.trim() && builds.length ? "No matching builds."
                        : hasLegacyBuilds || legacyUnavailable ? "No current builds." : "No saved builds yet."}
                </p>
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {visible.map((build) => <BuildCard key={build.id} build={build} onAction={(type, item) => setDialog({ type, item })} />)}
                </div>
            )}
            {dialog?.type === "rename" && <RenameBuildDialog build={dialog.item} onClose={() => setDialog(null)} onSaved={renamed} />}
            {dialog?.type === "delete" && <DeleteBuildDialog build={dialog.item} onClose={() => setDialog(null)} onDeleted={deleted} />}
        </section>
    );
}

