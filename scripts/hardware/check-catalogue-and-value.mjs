import assert from "node:assert/strict";
import { analyzePricing, canonicalRetailer } from "../../src/lib/hardware/analysis/pricing.js";
import { calculatePerformanceRating } from "../../src/lib/hardware/analysis/ratings.js";
import { analyzePerformance } from "../../src/lib/hardware/analysis/performance.js";
import { buildVerdict, compareGame, compareRatings } from "../../src/lib/hardware/analysis/compare.js";
import { createValueDistribution, componentValueRatings } from "../../src/lib/hardware/analysis/value.js";
import { filterCatalogue, formatSpecification } from "../../src/lib/hardware/catalogue.js";
import { formatPrice } from "../../src/lib/hardware/builder.js";

const offer = (price, retailer = "MDComputers", availability = "in-stock") => ({ price, retailer, availability });
function part(category, index, price, method = "reference-method") {
    return {
        id: category + "-" + index, category, brand: "Test", name: category + " " + index,
        model: String(index), searchTokens: ["fixture"], launchYear: 2025,
        specifications: {}, pricing: { minPrice: price, offers: price === null ? [] : [offer(price)] },
        benchmarks: { normalized: { gamingScore: 10 * index, productivityScore: 20 * index, scoreVersion: method } }
    };
}
const cpus = [1, 2, 3, 4, 5, 6].map((i) => part("cpu", i, 2000));
const gpus = [1, 2, 3, 4, 5, 6].map((i) => part("gpu", i, 3000));
const cohorts = createValueDistribution([...cpus, ...gpus, part("gpu", 10, 200, "another-method")]);
const rated = (item) => ({ ...item, valueRatings: componentValueRatings(item, cohorts, "fixture-version") });
const cpu = rated(cpus[5]);
const gpu = rated(gpus[4]);
assert.equal(cpu.valueRatings.gaming.peerCount, 6);
assert.equal(cpu.valueRatings.gaming.score, 92);
assert.equal(componentValueRatings(part("gpu", 5, 300, "another-method"), cohorts, "test").gaming.score, null);
assert.equal(componentValueRatings({ ...gpu, pricing: { offers: [offer(1, "Store", "out-of-stock")] } },
    cohorts, "test").gaming.score, null);
assert.equal(compareRatings(cpu.valueRatings.gaming, rated(cpus[0]).valueRatings.gaming), "A");

const system = {
    cpu, gpu, motherboard: part("motherboard", 1, 1000), ram: part("ram", 1, 1000),
    storage: part("storage", 1, 1000), psu: part("psu", 1, 1000)
};
system.motherboard.pricing.offers.push(offer(500, "MD Computers", "out-of-stock"), offer(900, "MD Computers"));
system.gpu.pricing.offers.push(offer(2900, "Vedant"));
assert.equal(canonicalRetailer("MD Computers"), canonicalRetailer("mdcomputers"));
assert.notEqual(canonicalRetailer("Prime Computers"), canonicalRetailer("PrimeABGB"));
const pricing = analyzePricing(system, null, { status: "warning" });
assert.equal(pricing.totalPrice, 8800);
assert.equal(pricing.retailerTotals.length, 2);
assert.deepEqual(pricing.retailerTotals.map(({ retailer, pricedComponents, subtotal, complete }) =>
    [retailer, pricedComponents, subtotal, complete]), [
    ["MDComputers", 6, 8900, true], ["Vedant Computers", 1, 2900, false]
]);
assert.equal(pricing.assessment.basis, "component-fallback");
assert(Number.isFinite(pricing.assessment.overall.score));
assert.equal(analyzePricing({ ...system, storage: part("storage", 1, null) }).totalPrice, null);
assert.equal(formatPrice(1234567), "₹12,34,567");
assert.equal(formatPrice(null), "N/A");

const method = "fpshq-cpu-gaming-2026.10.10-div10-v1";
const example = part("cpu", 63, 10000, method);
assert.equal(calculatePerformanceRating(example, "gaming").score, 63);
assert.equal(analyzePerformance({ cpu: example }).overall.gaming.score, null);
const syntheticGpu = part("gpu", 77, 10000, "tom-raster-2022-24-blender-4.5.0-4090-research-v2");
assert.equal(analyzePerformance({ cpu: example, gpu: syntheticGpu }).overall.gaming.score, 72);
const rating = (score, comparisonKey = "same-reference", confidence = "Medium") => ({ score, comparisonKey, confidence });
assert.equal(compareRatings(rating(75), rating(73)), "Tie");
assert.equal(compareRatings(rating(75), rating(72)), "A");
assert.equal(compareRatings(rating(75, "first"), rating(15, "second")), "Different methods");
assert.equal(compareRatings(rating(75, "same-reference", "Low"), rating(72)), "Tie");
assert.equal(compareGame({ fps: 70, comparisonProtocol: "one" }, { fps: 100, comparisonProtocol: "two" }), "Different methods");
assert.equal(compareGame({ fps: null }, { fps: 100 }), "Unavailable");

function report(score, total, issues = []) {
    return {
        compatibility: { issues, complete: true, status: issues.length ? "warning" : "compatible" },
        analysis: { performance: { overall: { gaming: rating(score), productivity: rating(score) } },
            pricing: { totalPrice: total, assessment: { overall: rating(score) } }, power: {} }
    };
}
const unsafe = report(95, 12000, [{ severity: "warning", code: "PSU_BELOW_RECOMMENDATION", message: "PSU too small" }]);
const alternative = report(70, 9500);
const verdict = buildVerdict(unsafe, alternative);
assert.equal(verdict.gaming, "A");
assert.equal(verdict.lowerCost, "B");
assert.match(verdict.recommended, /Build B/);
assert.match(verdict.explanation, /PSU too small/);
assert.equal(buildVerdict(unsafe, unsafe).recommended, "Neither as configured");

const catalogue = [
    { ...part("ram", 1, 2000), specifications: { memoryType: "DDR5" } },
    { ...part("ram", 2, 1000), specifications: { memoryType: "DDR4" } },
    { ...part("ram", 3, null), specifications: { memoryType: "DDR5" } },
    { ...part("ram", 4, 1500), specifications: { memoryType: "DDR5" } }
];
assert.deepEqual(filterCatalogue(catalogue, ["memoryType"], { q: "fixture", memoryType: "DDR5", sort: "price-high" })
    .selected.map((item) => item.id), ["ram-1", "ram-4", "ram-3"]);
assert.equal(formatSpecification("memoryBandwidthGBps", 360), "360 GB/s");
console.log("Pricing, retailer aliases, rating cohorts, comparison safety, search, filters and sorting passed.");
