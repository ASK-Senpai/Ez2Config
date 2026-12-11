import { createHardwareTemplate, createSourceTemplate, createM2SlotTemplate,
    createMeasurementTemplate, createOfferTemplate } from "../../src/lib/hardware/schema.js";

const STRING_SPECS = new Set(['architecture', 'socket', 'chipset', 'formFactor', 'memoryType', 'memoryFormFactor',
    'integratedGraphicsId', 'cpuSupportListUrl', 'storageType', 'interface', 'efficiencyRating', 'modularity', 'atxVersion']);
const BOOLEAN_SPECS = new Set(['hasIntegratedGraphics', 'rayTracingSupport', 'cpuSupportListComplete', 'wifi',
    'ecc', 'registered', 'xmpSupport', 'expoSupport', 'sharedMemory']);
const FRACTIONAL_SPECS = new Set(['baseClockGHz', 'boostClockGHz', 'l3CacheMB', 'voltageV', 'memoryBandwidthGBps',
    'boardPowerWatts', 'estimatedPowerWatts', 'maxPowerWatts', 'basePowerWatts', 'pcieGeneration', 'enduranceTBW']);
const AVAILABILITY = new Set(['in-stock', 'out-of-stock', 'limited', 'unknown']);

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const validDate = value => nonempty(value) && /^\d{4}-\d{2}-\d{2}(?:T.*(?:Z|[+-]\d{2}:\d{2}))?$/.test(value) && Number.isFinite(Date.parse(value));
const number = value => Number.isFinite(value) && value >= 0;
const keyed = (value, template) => value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === Object.keys(template).length && Object.keys(template).every(key => Object.hasOwn(value, key));
const strings = value => Array.isArray(value) && value.every(nonempty);

function webUrl(value) {
    try {
        const url = new URL(value);
        return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url : null;
    } catch { return null; }
}

export function validOffer(offer, research = false) {
    return nonempty(offer?.retailer) && nonempty(offer.productName) && number(offer.price) && offer.price > 0
        && Boolean(webUrl(offer.url)) && (validDate(offer.checkedAt) || (research && offer.checkedAt === null))
        && AVAILABILITY.has(offer.availability);
}

export function validateRecord(record, errors, benchmarkSources, { research = false } = {}) {
    const invalid = field => errors.push(`${record.id}: invalid ${field}`);
    const template = createHardwareTemplate(record.category);
    if (!keyed(record, template)) invalid('V2 record keys');
    if (record.schemaVersion !== template.schemaVersion || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(record.id)) invalid('identity');
    for (const field of ['brand', 'name', 'model', 'nameLowercase']) if (!nonempty(record[field])) invalid(field);
    if (record.nameLowercase !== record.name?.toLowerCase() || !strings(record.searchTokens)) invalid('search identity');
    if (record.launchYear !== null && (!Number.isInteger(record.launchYear) || record.launchYear < 1900)) invalid('launchYear');
    if (!['unknown', 'current', 'legacy', 'discontinued'].includes(record.marketStatus)) invalid('marketStatus');
    if (record.updatedAt !== null && !validDate(record.updatedAt)) invalid('updatedAt');
    if (!Array.isArray(record.sources) || !record.sources.length || !record.sources.every(source =>
        keyed(source, createSourceTemplate()) && nonempty(source.publisher) && webUrl(source.url) && strings(source.fields)
        && (source.verifiedAt === null || validDate(source.verifiedAt)))) invalid('sources');

    const specs = record.specifications;
    if (!keyed(specs, template.specifications)) invalid('specification keys');
    for (const [key, value] of Object.entries(specs ?? {})) {
        if (value === null) continue;
        let valid;
        if (key === 'connectors') valid = keyed(value, template.specifications.connectors)
            && Object.values(value).every(count => count === null || number(count) && Number.isInteger(count));
        else if (key === 'm2Slots') valid = Array.isArray(value) && value.every(slot => keyed(slot, createM2SlotTemplate())
            && strings(slot.interfaces) && strings(slot.formFactors)
            && (slot.pcieGeneration === null || number(slot.pcieGeneration) && slot.pcieGeneration > 0)
            && (slot.pcieLanes === null || Number.isInteger(slot.pcieLanes) && slot.pcieLanes > 0));
        else if (Array.isArray(template.specifications[key])) valid = strings(value);
        else if (STRING_SPECS.has(key)) valid = nonempty(value);
        else if (BOOLEAN_SPECS.has(key)) valid = typeof value === 'boolean';
        else valid = number(value) && (FRACTIONAL_SPECS.has(key) || Number.isInteger(value));
        if (!valid) invalid(`specifications.${key}`);
    }
    for (const [key, allowed] of Object.entries({ memoryType: ['DDR4', 'DDR5'], memoryFormFactor: ['DIMM', 'SO-DIMM'],
        storageType: ['SSD', 'HDD'], interface: ['NVMe', 'SATA'], modularity: ['non-modular', 'semi-modular', 'fully-modular'] })) {
        if (record.category === 'gpu' && key === 'memoryType') continue;
        if (specs?.[key] != null && !allowed.includes(specs[key])) invalid(`specifications.${key} value`);
    }

    const benchmarks = record.benchmarks;
    if (template.benchmarks === null) {
        if (benchmarks !== null) invalid('benchmarks');
    } else if (!keyed(benchmarks, template.benchmarks) || !Array.isArray(benchmarks.measurements)
        || !keyed(benchmarks.normalized, template.benchmarks.normalized)) invalid('benchmark shape');
    else {
        const seen = new Set();
        for (const measurement of benchmarks.measurements) {
            const config = measurement?.testConfiguration;
            const key = research
                ? JSON.stringify(measurement)
                : JSON.stringify([measurement?.testId, measurement?.metric, config?.sourceId, config?.submissionId ?? config?.sourceRecordId]);
            if (!keyed(measurement, createMeasurementTemplate()) || !nonempty(measurement.testId) || !nonempty(measurement.metric)
                || !nonempty(measurement.unit)
                || !(number(measurement.value) || (research && measurement.unit === 'percent'
                    && measurement.metric === 'relativePerformanceDifference' && Number.isFinite(measurement.value)))
                || !webUrl(measurement.sourceUrl)
                || !validDate(measurement.collectedAt) || (measurement.testVersion !== null && !nonempty(measurement.testVersion))
                || (!research && (!benchmarkSources[config?.sourceId]?.license || !(config?.submissionId || config?.sourceRecordId)))
                || seen.has(key)) invalid('benchmark measurement or duplicate');
            seen.add(key);
        }
        const { gamingScore, productivityScore, scoreVersion, calculatedAt } = benchmarks.normalized;
        const scores = [gamingScore, productivityScore];
        if (!scores.every(value => value === null || number(value) && value > 0)
            || (scores.some(value => value !== null) && (!nonempty(scoreVersion) || !validDate(calculatedAt) || !benchmarks.measurements.length))
            || (scores.every(value => value === null) && (scoreVersion !== null || calculatedAt !== null))) invalid('normalized benchmark');
    }
    const pricing = record.pricing;
    if (template.pricing === null) {
        if (pricing !== null) invalid('pricing');
    } else if (!keyed(pricing, template.pricing) || pricing.currency !== 'INR' || !AVAILABILITY.has(pricing.availability)
        || !Array.isArray(pricing.offers) || !pricing.offers.every(offer => keyed(offer, createOfferTemplate()) && validOffer(offer, research))
        || (pricing.lastCheckedAt !== null && !validDate(pricing.lastCheckedAt))) invalid('pricing');
    else {
        const prices = pricing.offers.filter(offer => offer.availability === 'in-stock').map(offer => offer.price);
        if (pricing.minPrice !== (prices.length ? Math.min(...prices) : null)
            || pricing.maxPrice !== (prices.length ? Math.max(...prices) : null)) invalid('price range');
    }
}

