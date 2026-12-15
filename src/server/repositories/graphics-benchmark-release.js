import { createHash } from "node:crypto";

export const graphicsCategories = ["gpu", "vgpu"];

function sortedJson(value) {
    return JSON.stringify(value, (_key, item) =>
        item && typeof item === "object" && !Array.isArray(item)
            ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
            : item);
}

export function releaseDigest(value) {
    return createHash("sha256").update(sortedJson(value)).digest("hex");
}

export function graphicsBenchmarkDigest(item) {
    return releaseDigest([item.category, item.id, item.benchmarks, graphicsBenchmarkSources(item)]);
}

export function graphicsBenchmarkSources(item) {
    return (item.sources ?? []).filter(({ fields }) =>
        Array.isArray(fields) && fields.some((field) => typeof field === "string" && field.startsWith("benchmarks.")))
        .map(({ publisher, url, verifiedAt }) => ({ publisher, url, verifiedAt: verifiedAt ?? null }));
}

export function activeGraphicsRelease(metadata) {
    const release = metadata?.graphicsBenchmarkRelease;
    return release?.catalogueVersion === metadata?.version && release?.catalogueVersion
        && typeof release.id === "string" && release.entries ? release : null;
}

export function hasApprovedGraphicsBenchmarks(item, metadata) {
    if (!graphicsCategories.includes(item.category)) return false;
    const release = activeGraphicsRelease(metadata);
    const approvedDigest = release?.entries?.[`${item.category}/${item.id}`];
    return typeof approvedDigest === "string" && approvedDigest === graphicsBenchmarkDigest(item);
}
