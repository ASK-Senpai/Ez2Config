export function isPositive(value) {
    return typeof value === "number"
        && Number.isFinite(value)
        && value > 0;
}

export function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

export function getScore(component, type) {
    const score = component?.benchmarks?.normalized?.[type];

    return isPositive(score) ? score : null;
}

export function getEffectiveGPU(build, integratedGraphics) {
    if (build.gpu) {
        return build.gpu;
    }

    const specs = build.cpu?.specifications;

    if (
        specs?.hasIntegratedGraphics === true &&
        specs.integratedGraphicsId &&
        integratedGraphics?.id === specs.integratedGraphicsId
    ) {
        return integratedGraphics;
    }

    return null;
}

export function getRating(score) {
    if (!Number.isFinite(score)) return "Unavailable";
    if (score >= 90) return "Excellent";
    if (score >= 75) return "Very Good";
    if (score >= 60) return "Good";
    if (score >= 40) return "Moderate";
    if (score >= 20) return "Limited";

    return "Poor";
}
