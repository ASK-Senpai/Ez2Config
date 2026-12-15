"use client";

const sections = [
  ["overallAssessment", "Overall assessment"], ["gamingSuitability", "Gaming suitability"],
  ["productivitySuitability", "Productivity suitability"], ["finalRecommendation", "Recommendation"],
  ["overview", "Overview"], ["gamingAnalysis", "Gaming analysis"],
  ["productivityAnalysis", "Productivity analysis"], ["valueAnalysis", "Value analysis"],
  ["futureProofAnalysis", "Future-proof analysis"], ["recommendation", "Recommendation"],
  ["verdict", "Verdict"],
];

function TextList({ title, items }) {
  if (!Array.isArray(items) || !items.length) return null;
  return <section><h3 className="font-medium">{title}</h3><ul className="mt-1 list-disc space-y-1 pl-5 text-secondary">{items.filter((item) => typeof item === "string").map((item, index) => <li key={index}>{item}</li>)}</ul></section>;
}

function Paragraph({ title, value }) {
  return typeof value === "string" && value ? <section><h3 className="font-medium">{title}</h3><p className="mt-1 text-secondary">{value}</p></section> : null;
}

function Summary({ value }) {
  return <div className="space-y-4">{sections.slice(0, 4).map(([key, title]) => <Paragraph key={key} title={title} value={value?.[key]} />)}
    <TextList title="Strengths" items={value?.strengths} /><TextList title="Limitations" items={value?.limitations} />
    <TextList title="Compatibility warnings" items={value?.compatibilityWarnings} /></div>;
}

function FutureRating({ value }) {
  return <div className="space-y-4"><Paragraph title="Verdict" value={value?.verdict} />
    <p className="text-secondary">{Number.isFinite(value?.overall) ? `${value.overall}/100` : "Overall score unavailable"} · Confidence {value?.confidence ?? "unknown"}</p>
    {Array.isArray(value?.categories) && <div className="grid gap-2 sm:grid-cols-2">{value.categories.map((item) => <div className="rounded-md border border-border p-3" key={item.id}><p>{item.label}</p><p className="text-secondary">{Number.isFinite(item.score) ? `${item.score}/100` : "Unavailable"}</p></div>)}</div>}
    <TextList title="Strengths" items={value?.strengths} /><TextList title="Limitations" items={value?.limitations} /></div>;
}

function Advanced({ value, evidence }) {
  const labels = { cpu: "Processor", gpu: "Graphics card", vgpu: "Integrated graphics", motherboard: "Motherboard", ram: "Memory", storage: "Storage", psu: "Power supply" };
  return <div className="space-y-4"><Paragraph title="Overall assessment" value={value?.overall} />
    <div className="grid gap-4 sm:grid-cols-2">{Object.entries(value?.components ?? {}).map(([key, text]) => <Paragraph key={key} title={labels[key] ?? "Component"} value={text} />)}</div>
    {["gaming", "productivity", "bottleneck", "compatibility", "power", "value", "futureProof"].map((key) => <Paragraph key={key} title={key === "futureProof" ? "Future-proof rating" : key[0].toUpperCase() + key.slice(1)} value={value?.[key]} />)}
    <TextList title="Strengths" items={value?.strengths} /><TextList title="Weaknesses" items={value?.weaknesses} /><TextList title="Prioritized upgrades" items={value?.upgrades} /><Paragraph title="Final verdict" value={value?.verdict} />
    {evidence?.futureProof?.score !== null && <p className="text-xs text-muted">Deterministic Future-Proof Rating: {evidence.futureProof.score}/100</p>}</div>;
}

function Optimizer({ value }) {
  const money = (amount) => Number.isFinite(amount) ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount) : "Unavailable";
  return <div className="space-y-4"><p className="text-secondary">Historical optimization · Priority: {value?.priority ?? "unknown"} · Target budget: {money(value?.targetBudget)}</p>
    {Array.isArray(value?.baseline?.components) && <Paragraph title="Original configuration" value={value.baseline.components.map((item) => item.name ?? item.id).filter(Boolean).join(", ")} />}
    {Array.isArray(value?.results) && value.results.map((result, index) => <article key={result.id ?? index} className="space-y-3 rounded-md border border-border p-4">
      <h3 className="font-medium">{result.type?.replaceAll("_", " ") ?? `Alternative ${index + 1}`} · {money(result.analysis?.totalPrice)}</h3>
      <p className="text-secondary">Price difference: {money(result.differences?.priceInr)} · Gaming {result.analysis?.gamingRating ?? "Unavailable"}/100 · Productivity {result.analysis?.productivityRating ?? "Unavailable"}/100 · Future-proof {result.analysis?.futureProofRating ?? "Unavailable"}/100</p>
      <TextList title="Configuration" items={(result.analysis?.components ?? result.components ?? []).map((part) => `${part.category}: ${part.name ?? part.id}${part.quantity > 1 ? ` × ${part.quantity}` : ""}`)} />
      <TextList title="Changes" items={(result.changes ?? []).map((change) => typeof change === "string" ? change : `${change.category ?? "Component"}: ${change.before?.name ?? change.before?.id ?? "—"} → ${change.after?.name ?? change.after?.id ?? "—"}`)} />
      <TextList title="Trade-offs" items={result.tradeOffs} /><TextList title="Explanation" items={result.explanationFacts} />
      <p className="text-xs text-muted">Historical recommendation. Recheck current availability, price and compatibility before acting.</p>
    </article>)}</div>;
}

function Comparison({ value, references, deterministic }) {
  const names = Object.fromEntries((references ?? []).map((item) => [item.buildKey, item.name]));
  return <div className="space-y-4"><Paragraph title="Overview" value={value?.overview} />
    {Array.isArray(value?.buildAssessments) && value.buildAssessments.map((item) => <article key={item.buildKey} className="space-y-2 rounded-md border border-border p-4"><h3 className="font-medium">{item.buildKey}{names[item.buildKey] ? ` · ${names[item.buildKey]}` : " · Historical build"}</h3><Paragraph title="Assessment" value={item.summary} /><TextList title="Strengths" items={item.strengths} /><TextList title="Limitations" items={item.limitations} /></article>)}
    {sections.slice(5, 9).map(([key, title]) => <Paragraph key={key} title={title} value={value?.[key]} />)}
    {deterministic?.winners && <p className="text-xs text-muted">Deterministic comparison metrics are retained with this historical report.</p>}
    <TextList title="Key trade-offs" items={value?.keyTradeOffs} /><Paragraph title="Recommendation" value={value?.recommendation} /><TextList title="Evidence limitations" items={value?.evidenceLimitations} /></div>;
}

export default function ReportViewer({ report }) {
  const value = report?.report;
  if (!value || typeof value !== "object") return <p className="text-sm text-muted">This report format is unavailable.</p>;
  switch (report.feature) {
    case "basic_summary": return <Summary value={value} />;
    case "future_proof_rating": return <FutureRating value={value} />;
    case "advanced_report": return <Advanced value={value} evidence={report.evidence} />;
    case "build_optimizer": return <Optimizer value={value} />;
    case "advanced_comparison": return <Comparison value={value} references={report.buildReferences} deterministic={report.deterministic} />;
    default: return <p className="text-sm text-muted">This report format is unavailable.</p>;
  }
}
