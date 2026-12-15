import { createSpecificationTemplate } from "./schema.js";

function canonicalUrl(value) {
    try {
        const url = new URL(value);

        if (!['https:', 'http:'].includes(url.protocol)) {
            return '';
        }

        url.hash = '';
        url.hostname = url.hostname.replace(/^www\./, '');

        for (const key of [...url.searchParams.keys()]) {
            if (/^utm_|^(gclid|fbclid)$/i.test(key)) {
                url.searchParams.delete(key);
            }
        }

        url.searchParams.sort();
        url.pathname = url.pathname.replace(/\/$/, '') || '/';

        return url.href;
    } catch {
        return '';
    }
}

export function priceApprovalKey(row) {
    const availability = String(row.availability ?? '')
        .replaceAll('-', '_');

    return JSON.stringify([
        row.hardwareId,
        row.category,
        String(row.retailer ?? '').trim().toLowerCase(),
        canonicalUrl(row.url),
        row.checkedAt,
        row.price,
        availability,
        row.productName
    ]);
}

function publicSpecifications(item) {
    const template = createSpecificationTemplate(item.category);

    if (!template || !item.specifications) {
        return {};
    }

    const specifications = {};

    for (const key of Object.keys(template)) {
        if (!Object.hasOwn(item.specifications, key)) {
            continue;
        }

        const value = item.specifications[key];

        if (key === "connectors" && value && typeof value === "object") {
            const connectors = {};

            for (const connector of Object.keys(template.connectors)) {
                if (Object.hasOwn(value, connector)) {
                    connectors[connector] = value[connector];
                }
            }

            specifications.connectors = connectors;
        } else if (key === "m2Slots" && Array.isArray(value)) {
            specifications.m2Slots = value.map((slot) => ({
                interfaces: slot.interfaces ?? [],
                formFactors: slot.formFactors ?? [],
                pcieGeneration: slot.pcieGeneration ?? null,
                pcieLanes: slot.pcieLanes ?? null
            }));
        } else {
            specifications[key] = value;
        }
    }

    return specifications;
}

function projectOffers(offers) {
    return (Array.isArray(offers) ? offers : [])
        .filter((offer) =>
            Number.isFinite(offer.price) &&
            offer.price > 0 &&
            typeof offer.retailer === "string" &&
            ["in-stock", "out-of-stock", "limited", "unknown"].includes(offer.availability)
        )
        .map((offer) => {
            let url = null;

            try {
                const parsed = new URL(offer.url);

                if (
                    parsed.protocol === "https:" &&
                    !parsed.username &&
                    !parsed.password
                ) {
                    url = parsed.href;
                }
            } catch {
                // Invalid links remain unavailable.
            }

            return {
                retailer: offer.retailer,
                price: offer.price,
                availability: offer.availability,
                url,
                checkedAt: offer.checkedAt ?? null
            };
        });
}

export function projectBenchmarkMeasurements(item) {
    const fields = ["resolution", "preset", "reference", "referenceScore", "referenceFPS",
        "referenceHardwareId", "referenceValue", "estimateFactor", "backend", "games", "sampleCount",
        "referenceSampleCount", "variantSpecific", "device", "note"];
    return (Array.isArray(item.benchmarks?.measurements) ? item.benchmarks.measurements : [])
        .filter((entry) => typeof entry.testId === "string" && Number.isFinite(entry.value))
        .slice(0, 8)
        .map(({ metric, testId, testVersion, value, unit, testConfiguration, sourceUrl }) => ({
            metric, testId, testVersion: testVersion ?? null, value, unit,
            sourceUrl: typeof sourceUrl === "string" && sourceUrl.startsWith("https://") ? sourceUrl : null,
            testConfiguration: Object.fromEntries(fields.flatMap((field) => {
                const setting = testConfiguration?.[field];
                if (typeof setting === "string") return [[field, setting.slice(0, 200)]];
                return typeof setting === "boolean" || Number.isFinite(setting) ? [[field, setting]] : [];
            }))
        }));
}

export function publicComponent(item, approvedOffers, { includeMeasurements = false } = {}) {
    const normalized = item.benchmarks?.normalized;
    const retainedOffers = (item.pricing?.offers ?? []).filter((offer) =>
        approvedOffers === null || approvedOffers.has(priceApprovalKey({
            hardwareId: item.id,
            category: item.category,
            ...offer
        }))
    );

    return {
        id: item.id,
        category: item.category,
        brand: item.brand,
        name: item.name,
        model: item.model,
        specifications: publicSpecifications(item),
        benchmarks: {
            ...(includeMeasurements ? { measurements: projectBenchmarkMeasurements(item) } : {}),
            normalized: normalized ? {
                gamingScore: normalized.gamingScore ?? null,
                productivityScore: normalized.productivityScore ?? null,
                scoreVersion: normalized.scoreVersion ?? null,
                gamingScoreVersion: normalized.gamingScoreVersion ?? null,
                productivityScoreVersion: normalized.productivityScoreVersion ?? null,
                calculatedAt: normalized.calculatedAt ?? null
            } : {}
        },
        pricing: {
            currency: "INR",
            minPrice: item.pricing?.minPrice ?? null,
            maxPrice: item.pricing?.maxPrice ?? null,
            availability: item.pricing?.availability ?? "unknown",
            offers: projectOffers(retainedOffers),
            lastCheckedAt: item.pricing?.lastCheckedAt ?? null
        }
    };
}

