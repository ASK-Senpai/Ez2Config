import { calculatePerformanceRating } from "./analysis/ratings.js";
import { isPositive } from "./analysis/common.js";

export const catalogueCategories = {
    cpu: { title: "Processors", description: "Desktop processors from AMD and Intel.", filters: ["brand", "socket", "family", "cores", "hasIntegratedGraphics"] },
    gpu: { title: "Graphics Cards", description: "Dedicated graphics cards for gaming and compute.", filters: ["brand", "family", "vramGB", "memoryType"] },
    motherboard: { title: "Motherboards", description: "Motherboards by socket, chipset and memory type.", filters: ["brand", "socket", "chipset", "memoryType", "formFactor", "wifi"] },
    ram: { title: "Memory", description: "Desktop memory kits by capacity and speed.", filters: ["brand", "memoryType", "capacityGB", "moduleCount", "speedMTs"] },
    storage: { title: "Storage", description: "Solid-state and hard drives by interface and capacity.", filters: ["storageType", "interface", "capacityGB", "pcieGeneration"] },
    psu: { title: "Power Supplies", description: "Power supplies by wattage, efficiency and connectors.", filters: ["brand", "wattage", "efficiencyRating", "modularity", "atxVersion"] },
    vgpu: { title: "Integrated Graphics", description: "Graphics included in compatible processors.", filters: ["brand", "architecture", "computeUnits", "executionUnits"] }
};

export const performanceCategories = ["cpu", "gpu", "vgpu"];

const labels = {
    brand: "Brand", socket: "CPU socket", family: "Family / series", cores: "CPU cores", threads: "Threads",
    hasIntegratedGraphics: "Integrated graphics", vramGB: "Dedicated video memory", memoryType: "Memory type",
    memoryTypes: "Supported memory types", chipset: "Chipset", formFactor: "Form factor", wifi: "Wi-Fi",
    capacityGB: "Capacity", moduleCount: "Modules", speedMTs: "Memory speed", storageType: "Drive type",
    interface: "Interface", pcieGeneration: "PCIe generation", wattage: "Rated wattage",
    efficiencyRating: "Efficiency certification", modularity: "Modularity", atxVersion: "ATX standard",
    architecture: "Architecture", computeUnits: "Compute units", executionUnits: "Execution units", sharedMemory: "Shared memory",
    performanceCores: "Performance cores", efficiencyCores: "Efficiency cores", baseClockGHz: "Base clock",
    boostClockGHz: "Boost clock", l3CacheMB: "L3 cache", basePowerWatts: "Rated base power", maxPowerWatts: "Maximum power",
    maxMemoryMTs: "Maximum memory speed", maxMemoryGB: "Maximum memory capacity", memoryChannels: "Memory channels",
    memoryBusBits: "Memory bus width", memoryBandwidthGBps: "Memory bandwidth", boardPowerWatts: "Board power",
    recommendedPsuWatts: "Recommended PSU", pcieLanes: "PCIe lanes", rayTracingSupport: "Ray tracing",
    upscalingTechnologies: "Upscaling", memoryFormFactor: "Memory form factor", memorySlots: "Memory slots",
    pcieX16Generation: "PCIe x16 generation", pcieX16Lanes: "PCIe x16 lanes", sataPorts: "SATA ports",
    estimatedPowerWatts: "Estimated power", casLatency: "CAS latency", voltageV: "Voltage", ecc: "ECC",
    registered: "Registered memory", xmpSupport: "Intel XMP", expoSupport: "AMD EXPO",
    sequentialReadMBps: "Sequential read", sequentialWriteMBps: "Sequential write", enduranceTBW: "Rated endurance",
    graphicsCores: "Graphics cores", maxClockMHz: "Maximum clock", motherboard24Pin: "24-pin motherboard",
    cpuEps4Plus4Pin: "CPU EPS 4+4-pin", pcie6Plus2Pin: "PCIe 6+2-pin", pcie12VHPWR: "12VHPWR",
    pcie12V2x6: "12V-2×6", sataPower: "SATA power", connectors: "Power connectors", m2Slots: "M.2 slots",
    availability: "Stock status"
};

export const stockLabels = {
    "in-stock": "Reported in stock", "out-of-stock": "Out of stock",
    limited: "Limited", unknown: "Unverified"
};

export function fieldLabel(key) {
    return labels[key] ?? key;
}

export function formatSpecification(key, value) {
    if (value === null || value === undefined || Array.isArray(value) && !value.length) return "Not Available";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (key === "availability") return stockLabels[value] ?? "Unverified";
    if (key === "connectors") return Object.entries(value).filter(([, count]) => count !== null)
        .map(([connector, count]) => fieldLabel(connector) + " × " + count).join(", ") || "Not Available";
    if (key === "m2Slots") return value.map((slot) => [
        slot.interfaces?.join("/"), slot.formFactors?.join("/"),
        slot.pcieGeneration ? "PCIe " + slot.pcieGeneration : null, slot.pcieLanes ? "×" + slot.pcieLanes : null
    ].filter(Boolean).join(" ")).join("; ");
    if (Array.isArray(value)) return value.join(", ");
    const units = { GHz: "GHz", MHz: "MHz", GB: "GB", MB: "MB", Watts: "W", MTs: "MT/s",
        GBps: "GB/s", MBps: "MB/s", Bits: "bit", TBW: "TBW" };
    const unit = Object.keys(units).find((suffix) => key.endsWith(suffix));
    return typeof value === "number" && (unit || key === "wattage" || key === "voltageV")
        ? value + " " + (units[unit] ?? (key === "wattage" ? "W" : "V")) : String(value);
}

export function specificationsForDisplay(item) {
    return Object.entries(item.specifications ?? {}).filter(([key]) => Object.hasOwn(labels, key))
        .map(([key, value]) => [fieldLabel(key), formatSpecification(key, value)]);
}

export function filterValue(item, field) {
    if (field === "brand") return item.brand;
    if (field === "availability") return item.pricing?.availability ?? "unknown";
    if (field === "family") {
        const identity = item.id;
        if (item.category === "cpu") {
            const amd = identity.match(/^amd-ryzen-(\d)\d{3}/);
            const intel = identity.match(/^intel-core-i\d-(\d{2})\d{3}/);
            if (amd) return "Ryzen " + amd[1] + "000 series";
            if (intel) return "Intel Core " + intel[1] + "th generation";
            if (identity.startsWith("intel-core-ultra-")) return "Intel Core Ultra";
        }
        const gpu = identity.match(/(?:rtx|gtx|rx)-(\d{2})\d{2}/);
        if (gpu) {
            const family = identity.match(/(?:rtx|gtx|rx)/)?.[0].toUpperCase();
            return family + " " + gpu[1] + "00 series";
        }
        return null;
    }
    return item.specifications?.[field] ?? null;
}

export const scoreSorts = {
    gaming: "Gaming performance", productivity: "Productivity performance",
    gamingValue: "Gaming value", productivityValue: "Productivity value"
};

function scoreForSort(item, kind) {
    return kind.endsWith("Value") ? item.valueRatings?.[kind.replace("Value", "")]
        : calculatePerformanceRating(item, kind);
}

export function filterCatalogue(records, filters, query) {
    const selected = records.filter((item) => {
        const text = [item.name, item.brand, item.model, ...(item.searchTokens ?? [])].join(" ").toLowerCase();
        if (!query.q.toLowerCase().trim().split(/\s+/).every((word) => text.includes(word))) return false;
        if (!filters.every((field) => !query[field] || String(filterValue(item, field)) === query[field])) return false;
        if (query.igpu && item.specifications.integratedGraphicsId !== query.igpu) return false;
        const price = item.pricing?.minPrice;
        return !(query.min || query.max) || isPositive(price)
            && (!query.min || price >= Number(query.min)) && (!query.max || price <= Number(query.max));
    });
    // A rating is ordered only when every available score belongs to one comparison group.
    const allowedScores = Object.keys(scoreSorts).filter((kind) => {
        const scores = selected.map((item) => scoreForSort(item, kind)).filter((rating) => rating?.available);
        return scores.length >= 2 && new Set(scores.map((rating) => rating.comparisonKey)).size === 1;
    });
    const kind = query.sort;
    function metric(item) {
        if (kind === "price-low" || kind === "price-high") return item.pricing?.minPrice;
        if (kind === "year") return item.launchYear;
        if (allowedScores.includes(kind)) {
            const rating = scoreForSort(item, kind);
            return rating?.relativePercent ?? rating?.score;
        }
        return null;
    }
    selected.sort((a, b) => {
        const left = metric(a), right = metric(b);
        if (left != null && right != null && left !== right) return kind === "price-low" ? left - right : right - left;
        if (left != null && right == null) return -1;
        if (right != null && left == null) return 1;
        return a.name.localeCompare(b.name);
    });
    return { selected, allowedScores };
}
