import { isPositive } from "./common.js";
import { resolveBenchmark } from "./ratings.js";
import { availableOffers, recordedPriceRange, summarizeBuildValue } from "./value.js";

const categories = [
    "cpu",
    "gpu",
    "motherboard",
    "ram",
    "storage",
    "psu"
];

function round(value) {
    return Math.round(value * 100) / 100;
}

function valuePerThousand(value, price) {
    if (!isPositive(value) || !isPositive(price)) {
        return null;
    }

    return round(value / price * 1000);
}

const retailerAliases = Object.fromEntries(Object.entries({
    MDComputers: ["mdcomputers", "mdcomputersin"],
    "Vedant Computers": ["vedant", "vedantcomputers"],
    PrimeABGB: ["primeabgb"],
    PCStudio: ["pcstudio", "pcstudioin"],
    EliteHubs: ["elitehubs"]
}).flatMap(([name, aliases]) => aliases.map((alias) => [alias, name])));

export function canonicalRetailer(name) {
    const label = typeof name === "string" ? name.trim() : "";
    const key = label.toLowerCase().replace(/[^a-z0-9]/g, "");
    return Object.hasOwn(retailerAliases, key) ? retailerAliases[key] : label;
}

function analyzeComponent(component) {
    const pricing = component.pricing ?? {};
    const offers = availableOffers(component);
    const { minPrice, maxPrice } = recordedPriceRange(component, offers);
    const recordedOffers = (pricing.offers ?? []).map((offer) => ({
        ...offer, retailer: canonicalRetailer(offer.retailer)
    }));
    const gaming = resolveBenchmark(component, "gaming");
    const productivity = resolveBenchmark(component, "productivity");

    return {
        id: component.id,
        category: component.category,
        name: component.name,
        minPrice,
        maxPrice,
        availability: pricing.availability ?? "unknown",
        priceSummaryOnly: pricing.basis === "recorded-in-stock-summary",
        bestOffer: offers[0] ?? null,
        recordedOffers,
        availableOffers: recordedOffers.filter((offer) => offer.availability === "in-stock"),
        valueRatings: component.valueRatings ?? null,
        potentialSavings: minPrice !== null && maxPrice !== null && maxPrice >= minPrice
            ? round(maxPrice - minPrice)
            : null,
        value: {
            productivity: valuePerThousand(
                productivity.available ? productivity.benchmarkScore : null,
                minPrice
            ),
            gaming: valuePerThousand(
                gaming.available ? gaming.benchmarkScore : null,
                minPrice
            )
        },
        scoreVersion: component.benchmarks?.normalized?.scoreVersion ?? null
    };
}

export function analyzePricing(build, analysis = null, quantities = {}) {
    const components = categories
        .map((category) => build[category])
        .filter(Boolean)
        .map(analyzeComponent);
    const priced = components.filter((item) => item.minPrice !== null);
    const missingPrices = components.filter((item) => item.minPrice === null);
    const knownMinimum = priced.reduce((total, item) => total + item.minPrice * (quantities[item.category] ?? 1), 0);
    const knownMaximum = priced.reduce(
        (total, item) => total + (item.maxPrice ?? item.minPrice) * (quantities[item.category] ?? 1),
        0
    );
    const required = ["cpu", "motherboard", "ram", "storage", "psu"];
    const missingComponents = required.filter((category) => !build[category]);
    const usableGraphics = Boolean(build.gpu)
        || build.cpu?.specifications?.hasIntegratedGraphics === true;
    const complete = missingComponents.length === 0 && usableGraphics;
    const allPricesKnown = components.length > 0 && missingPrices.length === 0;
    const totalPrice = complete && allPricesKnown ? knownMinimum : null;
    const valuePrice = totalPrice;
    const retailers = new Map();

    for (const component of components) {
        for (const offer of component.availableOffers) {
            if (!offer.retailer) {
                continue;
            }

            if (!retailers.has(offer.retailer)) {
                retailers.set(offer.retailer, new Map());
            }

            const retailerItems = retailers.get(offer.retailer);
            const existing = retailerItems.get(component.id);

            if (!existing || offer.price < existing.price) {
                retailerItems.set(component.id, { ...offer, quantity: quantities[component.category] ?? 1 });
            }
        }
    }

    const retailerTotals = [];

    for (const [retailer, items] of retailers) {
        const offers = [...items.values()];
        const subtotal = offers.reduce((total, offer) => total + offer.price * offer.quantity, 0);

        retailerTotals.push({
            retailer,
            pricedComponents: offers.length,
            selectedComponents: components.length,
            subtotal,
            complete: complete && offers.length === components.length
        });
    }

    retailerTotals.sort((a, b) =>
        b.pricedComponents - a.pricedComponents || a.subtotal - b.subtotal
    );

    const games = (analysis?.games ?? []).map((game) => ({
        id: game.id,
        name: game.name,
        fpsPerThousand: valuePerThousand(game.fps, valuePrice)
    }));
    const applications = (analysis?.applications ?? []).map((app) => ({
        id: app.id,
        name: app.name,
        suitabilityPerThousand: valuePerThousand(app.score, valuePrice)
    }));

    return {
        components,
        selectedCount: components.length,
        pricedCount: priced.length,
        coverage: components.length
            ? Math.round(priced.length / components.length * 100)
            : null,
        knownMinimum: priced.length ? round(knownMinimum) : null,
        knownMaximum: priced.length ? round(knownMaximum) : null,
        missingPrices,
        missingComponents,
        complete,
        allPricesKnown,
        provisional: totalPrice === null,
        assessment: summarizeBuildValue(build, totalPrice, analysis?.performance),
        totalPrice,
        retailerTotals,
        value: { games, applications }
    };
}
