export const HARDWARE_SCHEMA_VERSION = 2;
export const HARDWARE_COLLECTION = "components_v2";
export const BUILDS_COLLECTION = "builds_v2";

export const HARDWARE_CATEGORIES = Object.freeze([
    "cpu",
    "gpu",
    "motherboard",
    "ram",
    "storage",
    "psu",
    "vgpu",
]);

export const BUILDER_CATEGORIES = Object.freeze([
    "cpu",
    "gpu",
    "motherboard",
    "ram",
    "storage",
    "psu",
]);

export const GPU_REFERENCE_ID = "nvidia-rtx-4090";
export const GPU_REFERENCE_SCORE = 1000;

// These templates define the expected keys and missing-value defaults.
// A template is not a valid seed record until its identity and sources are filled.
export function createSpecificationTemplate(category) {
    switch (category) {
        case "cpu":
            return {
                architecture: null,
                socket: null,
                cores: null,
                threads: null,
                performanceCores: null,
                efficiencyCores: null,
                baseClockGHz: null,
                boostClockGHz: null,
                l3CacheMB: null,
                basePowerWatts: null,
                maxPowerWatts: null,
                memoryTypes: [],
                maxMemoryMTs: null,
                maxMemoryGB: null,
                memoryChannels: null,
                pcieGeneration: null,
                integratedGraphicsId: null,
                hasIntegratedGraphics: null,
            };

        case "gpu":
            return {
                architecture: null,
                vramGB: null,
                memoryType: null,
                memoryBusBits: null,
                memoryBandwidthGBps: null,
                boardPowerWatts: null,
                recommendedPsuWatts: null,
                pcieGeneration: null,
                pcieLanes: null,
                rayTracingSupport: null,
                upscalingTechnologies: [],
            };

        case "motherboard":
            return {
                socket: null,
                chipset: null,
                formFactor: null,
                memoryType: null,
                memoryFormFactor: null,
                memorySlots: null,
                maxMemoryGB: null,
                maxMemoryMTs: null,
                supportedCpuIds: [],
                cpuSupportListComplete: false,
                cpuSupportListUrl: null,
                pcieX16Generation: null,
                pcieX16Lanes: null,
                m2Slots: [],
                sataPorts: null,
                wifi: null,
                estimatedPowerWatts: null,
            };

        case "ram":
            return {
                memoryType: null,
                formFactor: null,
                capacityGB: null,
                moduleCount: null,
                speedMTs: null,
                casLatency: null,
                voltageV: null,
                ecc: null,
                registered: null,
                xmpSupport: null,
                expoSupport: null,
                estimatedPowerWatts: null,
            };

        case "storage":
            return {
                storageType: null,
                capacityGB: null,
                interface: null,
                formFactor: null,
                pcieGeneration: null,
                pcieLanes: null,
                sequentialReadMBps: null,
                sequentialWriteMBps: null,
                enduranceTBW: null,
                maxPowerWatts: null,
            };

        case "psu":
            return {
                wattage: null,
                efficiencyRating: null,
                formFactor: null,
                modularity: null,
                atxVersion: null,
                connectors: {
                    motherboard24Pin: null,
                    cpuEps4Plus4Pin: null,
                    pcie6Plus2Pin: null,
                    pcie12VHPWR: null,
                    pcie12V2x6: null,
                    sataPower: null,
                },
            };

        case "vgpu":
            return {
                architecture: null,
                computeUnits: null,
                executionUnits: null,
                graphicsCores: null,
                maxClockMHz: null,
                sharedMemory: true,
                rayTracingSupport: null,
            };

        default:
            throw new Error(`Unsupported hardware category: ${category}`);
    }
}

export function createBenchmarkTemplate(category) {
    if (!["cpu", "gpu", "vgpu"].includes(category)) {
        return null;
    }

    return {
        measurements: [],
        normalized: {
            gamingScore: null,
            productivityScore: null,
            scoreVersion: null,
            calculatedAt: null,
        },
    };
}

export function createMeasurementTemplate() {
    return {
        testId: null,
        testVersion: null,
        metric: null,
        value: null,
        unit: null,
        testConfiguration: null,
        sourceUrl: null,
        collectedAt: null,
    };
}

export function createPricingTemplate(category) {
    if (category === "vgpu") {
        return null;
    }

    return {
        currency: "INR",
        minPrice: null,
        maxPrice: null,
        availability: "unknown",
        lastCheckedAt: null,
        offers: [],
    };
}

export function createOfferTemplate() {
    return {
        retailer: null,
        productName: null,
        price: null,
        url: null,
        availability: "unknown",
        checkedAt: null,
    };
}

export function createSourceTemplate() {
    return {
        publisher: null,
        url: null,
        fields: [],
        verifiedAt: null,
    };
}

export function createM2SlotTemplate() {
    return {
        interfaces: [],
        formFactors: [],
        pcieGeneration: null,
        pcieLanes: null,
    };
}

export function createHardwareTemplate(category) {
    return {
        schemaVersion: HARDWARE_SCHEMA_VERSION,
        id: null,
        category: category,
        brand: null,
        name: null,
        model: null,
        nameLowercase: null,
        searchTokens: [],
        launchYear: null,
        marketStatus: "unknown",
        specifications: createSpecificationTemplate(category),
        benchmarks: createBenchmarkTemplate(category),
        pricing: createPricingTemplate(category),
        sources: [],
        updatedAt: null,
    };
}

export function getHardwareCollectionPath(category) {
    if (!HARDWARE_CATEGORIES.includes(category)) {
        throw new Error(`Unsupported hardware category: ${category}`);
    }

    return `${HARDWARE_COLLECTION}/${category}/items`;
}
