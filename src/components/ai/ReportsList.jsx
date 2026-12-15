"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReportViewer from "./ReportViewer";

const labels = { basic_summary: "Basic AI Summary", future_proof_rating: "Future-Proof Rating", advanced_report: "Advanced AI Report", build_optimizer: "Build Optimization", advanced_comparison: "Advanced AI Comparison" };
const button = "rounded-md border border-border px-3 py-2 text-sm text-secondary hover:bg-surface-elevated disabled:opacity-50";

export default function ReportsList() {
  const [reports, setReports] = useState([]);
  const [feature, setFeature] = useState("all");
  const [search, setSearch] = useState("");
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [actionId, setActionId] = useState(null);
  const [notice, setNotice] = useState("");
  const sequence = useRef(0);
  const controllerRef = useRef(null);
  const list = useCallback(async ({ append = false, cursor = null } = {}) => {
    const current = ++sequence.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    append ? setLoadingMore(true) : setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ limit: "20" });
      if (feature !== "all") query.set("feature", feature);
      if (cursor) query.set("cursor", cursor);
      const response = await fetch(`/api/ai/reports?${query}`, { cache: "no-store", credentials: "same-origin", signal: controller.signal });
      const data = await response.json();
      if (current !== sequence.current) return;
      if (!response.ok) throw new Error(data.error || "Unable to load reports.");
      setReports((previous) => {
        const combined = append ? [...previous, ...(data.reports ?? [])] : data.reports ?? [];
        return [...new Map(combined.map((item) => [item.id, item])).values()];
      });
      setNextCursor(data.pagination?.nextCursor ?? null);
      setHasMore(Boolean(data.pagination?.hasMore));
    } catch (caught) {
      if (caught.name !== "AbortError" && current === sequence.current) setError(caught.message || "Unable to load reports.");
    } finally {
      if (current === sequence.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [feature]);

  useEffect(() => { setReports([]); setNextCursor(null); setHasMore(false); list(); return () => controllerRef.current?.abort(); }, [list]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return reports.filter((item) => !query || `${item.title} ${item.featureLabel}`.toLowerCase().includes(query));
  }, [reports, search]);

  async function open(id) {
    setViewerLoading(true); setSelected(null); setError("");
    try {
      const response = await fetch(`/api/ai/reports/${encodeURIComponent(id)}`, { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load report.");
      setSelected(data);
    } catch (caught) { setError(caught.message || "Unable to load report."); }
    finally { setViewerLoading(false); }
  }

  async function rename(item) {
    const title = window.prompt("Report title", item.title);
    if (title === null || !title.trim()) return;
    setActionId(item.id); setNotice("");
    try {
      const response = await fetch(`/api/ai/reports/${encodeURIComponent(item.id)}`, { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to rename report.");
      setReports((current) => current.map((entry) => entry.id === item.id ? { ...entry, title: data.title } : entry));
      if (selected?.id === item.id) setSelected((current) => ({ ...current, title: data.title }));
    } catch (caught) { setNotice(caught.message || "Unable to rename report."); }
    finally { setActionId(null); }
  }

  async function remove(item) {
    if (!window.confirm("Remove this report from history? The report remains in the generation cache.")) return;
    setActionId(item.id); setNotice("");
    try {
      const response = await fetch(`/api/ai/reports/${encodeURIComponent(item.id)}`, { method: "DELETE", credentials: "same-origin" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to remove report.");
      setReports((current) => current.filter((entry) => entry.id !== item.id));
      if (selected?.id === item.id) setSelected(null);
    } catch (caught) { setNotice(caught.message || "Unable to remove report."); }
    finally { setActionId(null); }
  }

  return <div className="mx-auto max-w-6xl space-y-6">
    <header><h1 className="text-3xl font-medium tracking-tight">My Reports</h1><p className="mt-2 text-sm text-secondary">Saved AI analyses and recommendations for your builds.</p></header>
    <div className="flex flex-col gap-3 sm:flex-row">
      <label className="text-sm text-secondary">Report type <select value={feature} onChange={(event) => setFeature(event.target.value)} className="ml-2 rounded-md border border-border bg-background px-3 py-2"><option value="all">All reports</option>{Object.entries(labels).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="flex-1 text-sm text-secondary">Search loaded reports <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title or type" className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2" /></label>
    </div>
    <p className="text-xs text-muted">Search applies to reports currently loaded on this page.</p>
    {notice && <p role="alert" className="text-sm text-error">{notice}</p>}
    {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-error"><span>{error}</span><button className={button} onClick={() => list()}>Retry</button></div>}
    {loading ? <p role="status" className="text-sm text-muted">Loading reports…</p> : !error && visible.length === 0 ? <section className="rounded-lg border border-border bg-surface p-6 text-sm text-secondary"><p>{reports.length ? "No reports match this search." : "No reports generated yet."}</p>{!reports.length && <div className="mt-3 flex gap-4"><Link className="text-accent hover:underline" href="/builder">Open PC Builder</Link><Link className="text-accent hover:underline" href="/compare">Compare Builds</Link></div>}</section> : <div className="grid gap-3">{visible.map((item) => <article key={item.id} className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-surface p-4 sm:flex-row sm:items-center">
      <div className="min-w-0"><h2 className="truncate font-medium">{item.title || item.featureLabel}</h2><p className="mt-1 text-sm text-secondary">{item.featureLabel} · {item.premium ? "Premium" : "Free"}{item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString()}` : ""}</p>
        {item.buildReferences?.length > 0 && <p className="mt-1 text-xs text-muted">{item.buildReferences.map((build) => build.name).filter(Boolean).join(", ") || "Historical build"}</p>}
        <p className="mt-1 text-xs text-muted">{item.access === "available" ? `${item.outdatedStatus === "outdated" ? "Build changed since this report" : item.outdatedStatus === "historical" ? "Historical report" : "Saved report"}` : item.access === "premium_required" ? "Premium required to view report" : "Unavailable for this environment"}</p>
      </div><div className="flex flex-wrap gap-2">
        {item.access === "available" ? <button className={button} onClick={() => open(item.id)}>View</button> : item.access === "premium_required" ? <Link className="rounded-md border border-border px-3 py-2 text-sm text-accent" href="/pricing">Upgrade</Link> : null}
        <button className={button} disabled={actionId === item.id} onClick={() => rename(item)}>Rename</button><button className={button} disabled={actionId === item.id} onClick={() => remove(item)}>Remove from history</button>
      </div></article>)}</div>}
    {!loading && hasMore && <div className="text-center"><button className={button} disabled={loadingMore} onClick={() => nextCursor && list({ append: true, cursor: nextCursor })}>{loadingMore ? "Loading…" : "Load more"}</button></div>}
    {(viewerLoading || selected) && <div role="dialog" aria-modal="true" aria-label="Saved report" className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><div className="mx-auto my-8 max-w-3xl rounded-lg border border-border bg-surface p-5"><div className="mb-4 flex items-start justify-between gap-3"><div><h2 className="text-xl font-semibold">{selected?.title || "Saved report"}</h2>{selected?.freshness?.status && <p className="mt-1 text-xs text-muted">{selected.freshness.status === "outdated" ? "Outdated analysis" : selected.freshness.status === "historical" ? "Historical analysis" : selected.freshness.status === "current" ? "Current build context" : "Freshness unknown"}</p>}</div><button className={button} onClick={() => setSelected(null)}>Close</button></div>{viewerLoading ? <p role="status" className="text-sm text-muted">Loading report…</p> : <ReportViewer report={selected} />}</div></div>}
  </div>;
}
