export const componentSlots = [
    { key: "cpu", label: "Processor" },
    { key: "gpu", label: "Graphics Card" },
    { key: "motherboard", label: "Motherboard" },
    { key: "ram", label: "Memory" },
    { key: "storage", label: "Storage" },
    { key: "psu", label: "Power Supply" }
];

export function createEmptyBuild() {
    return {
        cpu: null,
        gpu: null,
        motherboard: null,
        ram: null,
        storage: null,
        psu: null
    };
}

export function formatPrice(price) {
    if (
        typeof price !== "number" ||
        !Number.isFinite(price) ||
        price <= 0
    ) {
        return "N/A";
    }

    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0
    }).format(price);
}

export function getBuildSummary(build) {
    const selected = Object.values(build).filter(Boolean);
    let subtotal = 0;
    let missingPrices = 0;

    for (const component of selected) {
        const price = component.pricing?.minPrice;

        if (
            typeof price === "number" &&
            Number.isFinite(price) &&
            price > 0
        ) {
            subtotal += price * (Number.isSafeInteger(component.quantity) && component.quantity > 0 ? component.quantity : 1);
        } else {
            missingPrices++;
        }
    }

    return {
        subtotal,
        missingPrices,
        selectedCount: selected.length
    };
}

export function getGraphicsStatus(build) {
    if (build.gpu) {
        return {
            type: "dedicated",
            name: build.gpu.name
        };
    }

    if (!build.cpu) {
        return { type: "pending" };
    }

    const specs = build.cpu.specifications;

    if (specs?.hasIntegratedGraphics === false) {
        return { type: "missing" };
    }

    if (specs?.hasIntegratedGraphics === true) {
        return {
            type: "integrated",
            id: specs.integratedGraphicsId ?? null
        };
    }

    return { type: "unknown" };
}

export function getComponentSpecificationSummary(category, specs = {}) {
    const details = {
        cpu: [
            specs.cores != null ? `${specs.cores} cores` : null,
            specs.threads != null ? `${specs.threads} threads` : null,
            specs.socket,
            specs.boostClockGHz != null ? `Up to ${specs.boostClockGHz} GHz` : null
        ],
        gpu: [
            specs.vramGB != null ? `${specs.vramGB} GB VRAM` : null,
            specs.memoryType,
            specs.boardPowerWatts != null ? `${specs.boardPowerWatts} W board power` : null
        ],
        motherboard: [specs.socket, specs.chipset, specs.formFactor, specs.memoryType],
        ram: [
            specs.capacityGB != null ? `${specs.capacityGB} GB` : null,
            specs.memoryType,
            specs.speedMTs != null ? `${specs.speedMTs} MT/s` : null,
            specs.moduleCount != null ? `${specs.moduleCount} modules` : null
        ],
        storage: [
            specs.capacityGB != null ? `${specs.capacityGB} GB` : null,
            specs.storageType,
            specs.interface,
            specs.sequentialReadMBps != null ? `${specs.sequentialReadMBps} MB/s read` : specs.formFactor
        ],
        psu: [
            specs.wattage != null ? `${specs.wattage} W` : null,
            specs.efficiencyRating,
            specs.modularity,
            specs.atxVersion ? `ATX ${specs.atxVersion.replace(/^ATX\s*/i, "")}` : null
        ],
        vgpu: [
            specs.architecture,
            specs.computeUnits != null ? `${specs.computeUnits} compute units` : null,
            specs.executionUnits != null ? `${specs.executionUnits} execution units` : null,
            specs.maxClockMHz != null ? `Up to ${specs.maxClockMHz} MHz` : null,
            specs.sharedMemory ? "Shared memory" : null
        ]
    };

    return (details[category] ?? []).filter(Boolean).slice(0, 4);
}
