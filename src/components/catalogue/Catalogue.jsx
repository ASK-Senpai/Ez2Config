import Link from "next/link";
import { ArrowRight, CircuitBoard, Cpu, Gpu, HardDrive, MemoryStick, PlugZap } from "lucide-react";
import { AddToBuild } from "@/components/builder/BuilderWorkspace";
import RatingValue from "@/components/builder/RatingValue";
import { RetailerOffers } from "@/components/builder/PricingView";
import { calculatePerformanceRating } from "@/lib/hardware/analysis/ratings";
import { canonicalRetailer } from "@/lib/hardware/analysis/pricing";
import { formatPrice, getComponentSpecificationSummary } from "@/lib/hardware/builder";
import { catalogueCategories, fieldLabel, filterCatalogue, filterValue, formatSpecification, performanceCategories, scoreSorts, specificationsForDisplay, stockLabels } from "@/lib/hardware/catalogue";

const icons = { cpu: Cpu, gpu: Gpu, motherboard: CircuitBoard, ram: MemoryStick, storage: HardDrive, psu: PlugZap, vgpu: Gpu };
const card = "rounded-lg border border-border bg-surface p-4";
const input = "w-full rounded-md border border-border bg-background p-2 text-sm focus-visible:outline-2 focus-visible:outline-accent";
const link = "text-sm font-medium text-accent hover:underline";

export function CatalogueFailure() {
    return <section className={card} role="alert"><h1 className="font-semibold">Catalogue request failed</h1>
        <p className="mt-2 text-sm text-secondary">Hardware is temporarily unavailable. Reload the page to try again.</p></section>;
}

function readQuery(query) {
    return Object.fromEntries(Object.entries(query ?? {}).filter(([, value]) => typeof value === "string" && value.length <= 100));
}

function Price({ item }) {
    if (item.category === "vgpu") return <p className="text-sm text-muted">Included in compatible processors</p>;
    const { minPrice, maxPrice, availability } = item.pricing;
    return <div className="text-sm">
        <p className={minPrice ? "text-accent" : "text-muted"}>{minPrice
            ? formatPrice(minPrice) + (maxPrice > minPrice ? " – " + formatPrice(maxPrice) : "")
            : "Price unavailable"}</p>
        <p className="text-xs text-muted">{stockLabels[availability] ?? "Unverified"}</p>
    </div>;
}

function ComponentRating({ item, details = false }) {
    if (!performanceCategories.includes(item.category)) return null;
    return <div className="grid grid-cols-2 gap-3">
        {["gaming", "productivity"].map((metric) => {
            const rating = calculatePerformanceRating(item, metric);
            return <div key={metric} className="min-w-0">
                <p className="text-xs capitalize text-secondary">{metric}</p>
                <RatingValue rating={rating} label={metric} bar={details} />
                {details && rating.available && <p className="mt-1 text-xs text-muted">Estimated · {rating.confidence} confidence</p>}
                {details && rating.benchmarkVersion && <details className="mt-2 break-words text-xs text-muted">
                    <summary className="cursor-pointer">Benchmark methodology</summary>
                    <p>{rating.benchmarkVersion}</p><p>Original score: {rating.benchmarkScore}</p>
                    {rating.reference && <p>Reference score: {rating.reference.referenceScore} · {rating.scaleVersion}</p>}
                </details>}
            </div>;
        })}
    </div>;
}

function ComponentCard({ item }) {
    const url = `/components/${item.category}/${item.id}`;
    return <article className={`${card} flex min-w-0 flex-col gap-3`}>
        <div><p className="text-xs text-muted">{item.brand}</p><h2 className="break-words font-semibold"><Link href={url} className="hover:text-accent">{item.name}</Link></h2></div>
        <p className="text-sm text-secondary">{getComponentSpecificationSummary(item.category, item.specifications).join(" · ") || "Specifications unavailable"}</p>
        <ComponentRating item={item} /><Price item={item} />
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
            <Link href={url} className={link}>View Details</Link>
            {item.category === "vgpu"
                ? <Link className={link} href={`/components/cpu?igpu=${item.id}`}>View Compatible Processors</Link>
                : <AddToBuild category={item.category} id={item.id} />}
        </div>
    </article>;
}

function Results({ items, path, query }) {
    const pageSize = 18;
    const last = Math.max(1, Math.ceil(items.length / pageSize));
    const page = Math.min(last, Math.max(1, parseInt(query.page, 10) || 1));
    const href = (number) => path + "?" + new URLSearchParams({ ...query, page: String(number) });
    return <>
        {items.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {items.slice((page - 1) * pageSize, page * pageSize).map((item) => <ComponentCard key={item.id} item={item} />)}
        </div> : <p className="rounded-lg border border-border p-4 text-sm text-muted">No matching components.</p>}
        {last > 1 && <nav className="flex items-center justify-between text-sm" aria-label="Results pages">
            {page > 1 ? <Link className={link} href={href(page - 1)}>Previous</Link> : <span />}
            <span className="text-secondary">Page {page} of {last}</span>
            {page < last ? <Link className={link} href={href(page + 1)}>Next</Link> : <span />}
        </nav>}
    </>;
}

export function CatalogueHome({ counts, results, search }) {
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    return <main className="space-y-5">
        <header><h1 className="text-2xl font-semibold">Components</h1><p className="mt-1 text-sm text-secondary">Explore {total} hardware records, review specifications and add parts to your build.</p></header>
        <form action="/components" className="flex gap-2">
            <input className={input} name="q" aria-label="Search all components" placeholder="Search all hardware" maxLength={100} defaultValue={search.q ?? ""} />
            <button className="rounded-md bg-accent px-4 text-sm font-medium text-black">Search</button>
        </form>
        {results ? <><h2 className="font-medium">{results.length} search results</h2><Results items={results} path="/components" query={search} /></> :
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {Object.entries(catalogueCategories).map(([category, item]) => {
                    const Icon = icons[category];
                    return <Link href={`/components/${category}`} key={category} className={`${card} space-y-3 hover:border-accent`}>
                        <div className="flex justify-between"><Icon size={21} className="text-accent" /><ArrowRight size={16} className="text-secondary" /></div>
                        <div><h2 className="font-semibold">{item.title}</h2><p className="text-xs text-muted">{counts[category] ?? 0} records</p></div>
                        <p className="text-sm text-secondary">{item.description}</p>
                    </Link>;
                })}
            </div>}
    </main>;
}

export function CatalogueList({ category, records, search }) {
    const info = catalogueCategories[category];
    const path = `/components/${category}`;
    const query = { ...readQuery(search), q: readQuery(search).q ?? "" };
    const filters = [...info.filters, ...(["cpu", "gpu"].includes(category) ? ["availability"] : [])];
    const options = filters.map((field) => [field, [...new Set(records.map((item) => filterValue(item, field)).filter((value) => value !== null))]
        .sort((a, b) => String(a).localeCompare(String(b), "en", { numeric: true }))]).filter(([, values]) => values.length > 1);
    const { selected, allowedScores } = filterCatalogue(records, filters, query);
    return <main className="space-y-5">
        <nav aria-label="Breadcrumb" className="text-sm text-secondary"><Link href="/components" className={link}>Components</Link> / {info.title}</nav>
        <header><h1 className="text-2xl font-semibold">{info.title}</h1>
            <p className="mt-1 text-sm text-secondary">{selected.length} of {records.length} records · {info.description}</p>
        </header>
        <form action={path} className={`${card} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}>
            {query.igpu && <input type="hidden" name="igpu" value={query.igpu} />}
            <label className="space-y-1 text-xs text-secondary">Search<input name="q" defaultValue={query.q} maxLength={100} className={input} /></label>
            {options.map(([field, values]) => <label key={field} className="space-y-1 text-xs text-secondary">
                {fieldLabel(field)}<select className={input} name={field} defaultValue={query[field] ?? ""}><option value="">Any</option>
                    {values.map((value) => <option key={String(value)} value={String(value)}>{formatSpecification(field, value)}</option>)}
                </select>
            </label>)}
            {category !== "vgpu" && ["min", "max"].map((key) => <label key={key} className="space-y-1 text-xs text-secondary">
                {key === "min" ? "Minimum price (INR)" : "Maximum price (INR)"}
                <input type="number" min="0" name={key} defaultValue={query[key] ?? ""} className={input} />
            </label>)}
            <label className="space-y-1 text-xs text-secondary">Sort by<select className={input} name="sort" defaultValue={query.sort ?? "name"}>
                <option value="name">Name A–Z</option>
                {category !== "vgpu" && <><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option></>}
                {records.some((item) => item.launchYear) && <option value="year">Newest release year</option>}
                {allowedScores.map((kind) => <option key={kind} value={kind}>{scoreSorts[kind]}</option>)}
            </select></label>
            <div className="flex items-end gap-3"><button className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-black">Apply</button><Link className={link} href={path}>Clear</Link></div>
        </form>
        {!records.length ? <p className="text-sm text-muted">No components are available in this category.</p>
            : <Results items={selected} path={path} query={query} />}
    </main>;
}

export function ComponentDetails({ item, related }) {
    const info = catalogueCategories[item.category];
    const offers = item.pricing?.offers.map((offer) => ({ ...offer, retailer: canonicalRetailer(offer.retailer) }));
    return <main className="space-y-5">
        <nav className="text-sm text-secondary" aria-label="Breadcrumb">
            <Link href="/components" className={link}>Components</Link> / <Link href={`/components/${item.category}`} className={link}>{info.title}</Link>
        </nav>
        <header className={`${card} flex flex-wrap justify-between gap-4`}>
            <div className="min-w-0"><p className="text-xs text-muted">{item.brand} · {info.title}</p><h1 className="my-2 break-words text-2xl font-semibold">{item.name}</h1><Price item={item} /></div>
            <div>{item.category === "vgpu" ? <Link href={`/components/cpu?igpu=${item.id}`} className={link}>View Compatible Processors</Link>
                : <AddToBuild category={item.category} id={item.id} />}</div>
        </header>
        {item.researchRestricted && <p className="text-sm text-muted">Prices are recorded estimates. Retailer listings and restricted benchmark data are private.</p>}
        <section className={card}><h2 className="mb-3 font-semibold">Overview</h2>
            <p className="text-sm text-secondary">{getComponentSpecificationSummary(item.category, item.specifications).join(" · ") || "No summary specifications available."}</p>
        </section>
        <section className={card}>
            <h2 className="mb-3 font-semibold">Specifications</h2>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{specificationsForDisplay(item).map(([label, value]) => (
                <div key={label} className="border-t border-border pt-2"><dt className="text-xs text-secondary">{label}</dt><dd className="break-words text-sm">{value}</dd></div>
            ))}</dl>
        </section>
        {performanceCategories.includes(item.category) && <section className={card}><h2 className="mb-3 font-semibold">Performance</h2><ComponentRating item={item} details /></section>}
        {["cpu", "gpu"].includes(item.category) && <section className={card}>
            <h2 className="mb-3 font-semibold">Value for Money</h2>
            <div className="grid grid-cols-2 gap-3">{["gaming", "productivity"].map((metric) => <div key={metric}>
                <p className="capitalize text-secondary">{metric}</p><RatingValue rating={item.valueRatings?.[metric]} value />
                {item.valueRatings?.[metric]?.available && <p className="text-xs text-muted">{item.valueRatings[metric].peerCount} comparable components · {item.valueRatings[metric].confidence} confidence</p>}
            </div>)}</div>
        </section>}
        <section className={card}><h2 className="mb-3 font-semibold">Compatibility</h2>
            {["cpu", "motherboard", "vgpu"].includes(item.category) && (related.length
                ? <ul className="grid gap-2 text-sm sm:grid-cols-2">{related.map((record) => <li key={record.id}><Link className={link} href={`/components/${record.category}/${record.id}`}>{record.name}</Link></li>)}</ul>
                : <p className="text-sm text-muted">No exact compatibility links are verified in this catalogue.</p>)}
            <p className="mt-2 text-xs text-secondary">
                {item.category === "motherboard" || item.category === "cpu"
                    ? "Check board revision and BIOS before installation. A missing link can mean support is unverified."
                    : "Check the listed requirements against the rest of your configuration in the Builder."}
            </p>
        </section>
        {item.category !== "vgpu" && <section className={card}><h2 className="mb-1 font-semibold">Retailer Offers</h2><p className="mb-3 text-xs text-muted">Recorded observations. Check stock and prices with the retailer.</p><RetailerOffers offers={offers} /></section>}
        {item.sources?.length > 0 && <details className={card}><summary className="cursor-pointer font-semibold">Sources</summary>
            <ul className="mt-2 space-y-2 text-xs">{item.sources.map((source, index) => <li key={source.url + "-" + index}>
                <a className={link} href={source.url} target="_blank" rel="noreferrer">{source.publisher}</a>
                {source.verifiedAt && <span className="ml-2 text-muted">{source.verifiedAt.slice(0, 10)}</span>}
            </li>)}</ul>
        </details>}
    </main>;
}
