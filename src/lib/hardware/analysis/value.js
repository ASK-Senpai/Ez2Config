import { getRating, isPositive } from "./common.js";
import { resolveBenchmark } from "./ratings.js";
import { ratingPolicy, weightedRating } from "./rating-policy.js";

export const valueMetrics = ["gaming", "productivity"];

export function availableOffers(component) {
    return (component?.pricing?.offers ?? []).filter((offer) =>
        offer.availability === "in-stock" && isPositive(offer.price)).sort((a, b) => a.price - b.price);
}

export function recordedPriceRange(component, offers = availableOffers(component)) {
    if (offers.length) return { minPrice: offers[0].price, maxPrice: offers.at(-1).price };
    const pricing = component?.pricing;
    if (pricing?.basis !== "recorded-in-stock-summary" || pricing.currency !== "INR"
        || pricing.availability !== "in-stock" || !isPositive(pricing.minPrice)) {
        return { minPrice: null, maxPrice: null };
    }
    return {
        minPrice: pricing.minPrice,
        maxPrice: isPositive(pricing.maxPrice) && pricing.maxPrice >= pricing.minPrice
            ? pricing.maxPrice : pricing.minPrice
    };
}

export function summarizeRecordedPrices(component) {
    const offers = availableOffers(component);
    const { minPrice, maxPrice } = recordedPriceRange(component, offers);
    return {
        currency: "INR", minPrice, maxPrice,
        availability: minPrice !== null ? "in-stock" : "unknown",
        basis: "recorded-in-stock-summary",
        offers: [],
        lastCheckedAt: offers[0]?.checkedAt ?? component?.pricing?.lastCheckedAt ?? null
    };
}

function efficiency(component, benchmark) {
    const { minPrice: price } = recordedPriceRange(component);
    return benchmark.available && isPositive(price) ? benchmark.relativePercent / price * 1000 : null;
}

function groupKey(component, benchmark) {
    return ["cpu", "gpu"].includes(component?.category) ? benchmark.comparisonKey : null;
}

export function createValueDistribution(components) {
    const groups = new Map();
    for (const component of components) for (const metric of valueMetrics) {
        const benchmark = resolveBenchmark(component, metric);
        const key = groupKey(component, benchmark);
        const value = efficiency(component, benchmark);
        if (key && value !== null) {
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(value);
        }
    }
    return groups;
}

export function componentValueRatings(component, groups, version) {
    const ratings = Object.fromEntries(valueMetrics.map((metric) => {
        const benchmark = resolveBenchmark(component, metric);
        const key = groupKey(component, benchmark);
        const peers = groups.get(key) ?? [];
        const value = efficiency(component, benchmark);
        const score = peers.length >= 5 && value !== null
            ? Math.min(99, Math.round(peers.reduce((sum, peer) =>
                sum + (peer < value ? 1 : peer === value ? 0.5 : 0), 0) / peers.length * 100))
            : null;
        return [metric, {
            score, category: getRating(score), available: score !== null,
            peerCount: peers.length, confidence: score === null ? "Unavailable" : peers.length < 10 ? "Low" : "Medium",
            estimated: true, comparisonKey: score === null ? null : JSON.stringify([version, key])
        }];
    }));
    return { ...ratings, overall: weightedRating(valueMetrics.map((metric) => ratings[metric]), ratingPolicy.value) };
}

export function summarizeBuildValue(build, totalPrice, performance) {
    const components = [build.cpu, build.gpu];
    const fallback = Object.fromEntries(valueMetrics.map((metric) => {
        const ratings = components.map((item) => item?.valueRatings?.[metric]).filter((rating) => rating?.available);
        return [metric, weightedRating(ratings, ratings.map(() => 1 / ratings.length), "priced-component-fallback-v1")];
    }));
    const verdict = components.flatMap((item) => valueMetrics.flatMap((metric) => {
        const score = item?.valueRatings?.[metric]?.score;
        if (score == null || (score >= 40 && score < 75)) return [];
        return [item.name + " offers " + (score >= 75 ? "strong" : "limited") + " " + metric + " value within its comparison group."];
    }));
    return {
        basis: "component-fallback", ...fallback,
        overall: weightedRating([fallback.gaming, fallback.productivity], ratingPolicy.value),
        fullCostEfficiency: Object.fromEntries(valueMetrics.map((metric) => [metric,
            totalPrice && Number.isFinite(performance?.overall?.[metric]?.score)
                ? performance.overall[metric].score / totalPrice * 1000 : null])),
        verdict
    };
}
