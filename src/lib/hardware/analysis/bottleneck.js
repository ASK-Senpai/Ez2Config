import { isPositive } from "./common";

export function analyzeBottleneck(fpsResult) {
    const unavailable = {
        status: "unavailable",
        limitingComponent: null,
        imbalancePercent: null
    };

    if (!fpsResult || fpsResult.method !== "calibrated-estimate") {
        return unavailable;
    }

    const cpu = fpsResult.cpuLimit;
    const gpu = fpsResult.gpuLimit;

    if (!isPositive(cpu) || !isPositive(gpu)) {
        return unavailable;
    }

    if (isPositive(fpsResult.fpsCap) && fpsResult.fpsCap <= Math.min(cpu, gpu)) {
        return {
            status: "frame-rate-capped",
            limitingComponent: null,
            imbalancePercent: null
        };
    }

    const difference = Math.round(
        (1 - Math.min(cpu, gpu) / Math.max(cpu, gpu)) * 100
    );

    if (difference <= 10) {
        return {
            status: "balanced",
            limitingComponent: null,
            imbalancePercent: difference
        };
    }

    return {
        status: "limited",
        limitingComponent: cpu < gpu ? "CPU" : "GPU",
        imbalancePercent: difference
    };
}
