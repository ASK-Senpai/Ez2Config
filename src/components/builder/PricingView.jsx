import { formatPrice } from "@/lib/hardware/builder";
import RatingValue from "./RatingValue";

const card = "rounded-md border border-border bg-surface p-4";

function priceRange(low, high) {
    return low == null ? "Price unavailable" : high > low
        ? formatPrice(low) + " – " + formatPrice(high) : formatPrice(low);
}

export function RetailerOffers({ offers }) {
    if (!offers?.length) return <p className="text-sm text-muted">No recorded offers.</p>;

    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
                <thead className="text-secondary">
                    <tr>{["Retailer", "Price", "Stock", "Last checked", "Product page"].map((label) =>
                        <th key={label} scope="col" className="p-2">{label}</th>)}</tr>
                </thead>
                <tbody>{offers.map((offer, index) => (
                    <tr key={offer.url + "-" + index} className="border-t border-border">
                        <td className="p-2">{offer.retailer}</td>
                        <td className="whitespace-nowrap p-2">{formatPrice(offer.price)}</td>
                        <td className="p-2">{({ "in-stock": "Reported in stock", "out-of-stock": "Out of stock · historical", limited: "Limited", unknown: "Unverified" })[offer.availability] ?? "Unverified"}</td>
                        <td className="whitespace-nowrap p-2">{offer.checkedAt?.slice(0, 10) ?? "Unknown"}</td>
                        <td className="p-2">{offer.url && <a className="text-accent underline" href={offer.url} target="_blank" rel="noreferrer">View offer</a>}</td>
                    </tr>
                ))}</tbody>
            </table>
        </div>
    );
}

export default function PricingView({ pricing }) {
    const { assessment } = pricing;
    return (
        <div className="space-y-6">
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <div className={card}>
                    <h3 className="text-xs text-secondary">{pricing.totalPrice == null ? "Known component subtotal" : "Estimated component cost"}</h3>
                    <p className="mt-2 text-xl font-semibold">{formatPrice(pricing.totalPrice ?? pricing.knownMinimum)}</p>
                </div>
                {["overall", "gaming", "productivity"].map((metric) => (
                    <div key={metric} className={card}>
                        <h3 className="mb-2 text-xs capitalize text-secondary">{metric} component value</h3>
                        <RatingValue rating={assessment[metric]} label={metric + " component value"} value bar />
                    </div>
                ))}
                <div className={card}>
                    <h3 className="text-xs text-secondary">Price coverage</h3>
                    <p className="mt-2 text-xl font-semibold">{pricing.pricedCount}/{pricing.selectedCount}</p>
                    <p className="text-xs text-muted">{pricing.totalPrice == null ? "Incomplete build cost" : "Complete estimated cost"}</p>
                </div>
            </section>
            <section className={card}>
                <h3 className="font-medium">Value Verdict</h3>
                <p className="mt-1 text-sm text-secondary">Component value is estimated against priced peers using the same benchmark method. A comparable whole-build value reference is unavailable.</p>
                {assessment.overall.available && <p className="mt-2 text-sm">
                    The priced benchmarked components in this build rate {assessment.overall.category.toLowerCase()} for value.
                </p>}
                {assessment.verdict.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                    {assessment.verdict.map((line) => <li key={line}>{line}</li>)}
                </ul>}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {pricing.components.filter((item) => ["cpu", "gpu"].includes(item.category)).map((item) => (
                        <div key={item.id} className="rounded-md border border-border p-3">
                            <p className="text-sm font-medium">{item.name}</p>
                            <p className="mb-2 text-xs text-secondary">{formatPrice(item.minPrice)}</p>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {["gaming", "productivity"].map((metric) => <div key={metric} className="text-xs">
                                    <p className="capitalize text-secondary">{metric}</p><RatingValue rating={item.valueRatings?.[metric]} value />
                                </div>)}
                            </div>
                            {item.valueRatings?.overall?.available && <p className="mt-2 text-xs text-muted">{item.valueRatings.overall.category} Value</p>}
                        </div>
                    ))}
                </div>
            </section>
            <section>
                <h3 className="mb-3 font-medium">Retailer Comparison</h3>
                {pricing.retailerTotals.length ? (
                    <div className="grid gap-3 md:grid-cols-2">
                        {pricing.retailerTotals.map((retailer) => <article key={retailer.retailer} className={card}>
                            <h4 className="text-sm font-medium">{retailer.retailer}</h4>
                            <p className="mt-1 text-sm">{formatPrice(retailer.subtotal)}</p>
                            <p className="text-xs text-muted">{retailer.pricedComponents}/{retailer.selectedComponents} selected parts · {retailer.complete ? "Complete coverage" : "Partial subtotal"}</p>
                        </article>)}
                    </div>
                ) : <p className="text-sm text-muted">{pricing.components.some((item) => item.priceSummaryOnly)
                    ? "Retailer listings are private."
                    : "No reported in-stock offers."}</p>}
            </section>
            <section>
                <h3 className="mb-3 font-medium">Component Prices</h3>
                <div className="grid gap-3 lg:grid-cols-2">
                    {pricing.components.map((item) => <article key={item.id} className={card}>
                        <h4 className="text-sm font-medium">{item.name}</h4>
                        <p className={item.minPrice == null ? "text-sm text-muted" : "text-sm text-accent"}>{priceRange(item.minPrice, item.maxPrice)}</p>
                        {item.recordedOffers.length > 0 && <details className="mt-2 text-xs text-secondary">
                            <summary className="cursor-pointer">Recorded offers ({item.recordedOffers.length})</summary>
                            <RetailerOffers offers={item.recordedOffers} />
                        </details>}
                    </article>)}
                </div>
            </section>
            <p className="text-xs text-muted">Prices are recorded observations. Checkout availability, shipping and taxes can change.</p>
        </div>
    );
}
