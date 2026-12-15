import { isPositive } from "./common";

const standardPSUSizes = [
    350, 450, 500, 550, 650,
    750, 850, 1000, 1200,
    1300, 1500, 1600, 2000
];

export function analyzePower(build, quantities = {}) {
    const cpu = build.cpu?.specifications;
    const gpu = build.gpu?.specifications;
    const ram = build.ram?.specifications;
    const storage = build.storage?.specifications;
    const psu = build.psu?.specifications;

    const components = [];
    const missing = [];
    const assumptions = [];

    function add(name, watts, type) {
        if (isPositive(watts)) {
            components.push({ name, watts, type });
        } else {
            missing.push(name);
        }
    }

    if (build.cpu) {
        if (isPositive(cpu?.maxPowerWatts)) {
            add("CPU", cpu.maxPowerWatts, "manufacturer-maximum");
        } else {
            missing.push("CPU maximum power");

            if (isPositive(cpu?.basePowerWatts)) {
                add("CPU", cpu.basePowerWatts, "manufacturer-base");
                assumptions.push("CPU base power substitutes for missing maximum power in the provisional estimate.");
            } else {
                missing.push("CPU base power");
            }
        }
    } else {
        missing.push("CPU");
    }

    if (build.gpu) {
        add("GPU", gpu?.boardPowerWatts, "manufacturer-board-power");
    }

    if (build.motherboard) {
        add("Motherboard and fans", 50, "allowance");
        assumptions.push("50W motherboard and standard fan allowance.");
    } else {
        missing.push("Motherboard");
    }

    if (build.ram) {
        const modules = ram?.moduleCount;

        if (isPositive(modules)) {
            add("RAM", modules * 5, "allowance");
            assumptions.push("5W allowance per RAM module.");
        } else {
            missing.push("RAM module count");
        }
    } else {
        missing.push("RAM");
    }

    if (build.storage) {
        // V2 calls this field storageType (SSD/HDD).
        const type = String(storage?.storageType ?? "").toLowerCase();

        if (type.includes("hdd")) {
            add("Storage", 15 * (quantities.storage ?? 1), "allowance");
        } else if (type.includes("ssd")) {
            add("Storage", 10 * (quantities.storage ?? 1), "allowance");
        } else {
            missing.push("Storage type");
        }

        assumptions.push("Drive allowance: 15W HDD or 10W SSD.");
    } else {
        missing.push("Storage");
    }

    if (!build.gpu && build.cpu && cpu?.hasIntegratedGraphics !== true) {
        missing.push("Usable graphics device");
    }

    // Integrated graphics shares the CPU package power budget.
    const knownWatts = components.reduce((total, item) => total + item.watts, 0);
    const complete = missing.length === 0;
    const estimatedWatts = complete ? Math.ceil(knownWatts) : null;
    const basePowerEstimate = missing.length === 1 && missing[0] === "CPU maximum power"
        ? Math.ceil(knownWatts) : null;
    const selectedPSU = isPositive(psu?.wattage) ? psu.wattage : null;
    const manufacturerRecommendation = isPositive(gpu?.recommendedPsuWatts)
        ? gpu.recommendedPsuWatts
        : null;
    const demand = estimatedWatts ?? basePowerEstimate;
    const minimumTarget = demand !== null
        ? Math.max(demand * 1.3, manufacturerRecommendation ?? 0)
        : null;
    const recommendedPSU = minimumTarget !== null
        ? standardPSUSizes.find((size) => size >= minimumTarget)
            ?? Math.ceil(minimumTarget / 100) * 100
        : null;

    let status = "unverified";

    if (selectedPSU && manufacturerRecommendation && selectedPSU < manufacturerRecommendation) {
        status = "below-recommendation";
    }

    if (selectedPSU && complete) {
        if (selectedPSU < estimatedWatts) {
            status = "insufficient";
        } else if (selectedPSU < minimumTarget) {
            status = "below-recommendation";
        } else {
            status = "meets-estimated-target";
        }
    }

    return {
        components,
        knownWatts: components.length ? Math.ceil(knownWatts) : null,
        estimatedWatts,
        basePowerEstimate,
        recommendedPSU,
        recommendationProvisional: basePowerEstimate !== null,
        manufacturerRecommendation,
        selectedPSU,
        estimatedLoadPercent: complete && selectedPSU
            ? Math.round(estimatedWatts / selectedPSU * 100)
            : null,
        status,
        missing,
        assumptions
    };
}
