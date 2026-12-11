import { Suspense } from "react";
import { requireAuth } from "@/server/auth/requireAuth";
import { categories, getCatalogueCategory, getCatalogueMetadata, matchesHardwareSearch } from "@/server/services/hardware.service";
import { CatalogueFailure, CatalogueHome } from "@/components/catalogue/Catalogue";

export const metadata = { title: "Components | EZConfig" };

async function Content({ searchParams }) {
    await requireAuth();
    const { q, page } = await searchParams;
    const query = typeof q === "string" ? q.trim().slice(0, 100) : "";
    let counts, results;
    try {
        ({ counts } = await getCatalogueMetadata());
        results = query ? (await Promise.all(categories.map((category) => getCatalogueCategory(category)))).flat()
            .filter((item) => matchesHardwareSearch(item, query)).sort((a, b) => a.name.localeCompare(b.name)) : null;
    } catch {
        return <CatalogueFailure />;
    }
    return <CatalogueHome counts={counts} results={results}
        search={{ q: query, ...(typeof page === "string" && /^\d{1,4}$/.test(page) ? { page } : {}) }} />;
}

export default function ComponentsPage({ searchParams }) {
    return <Suspense fallback={<p role="status" className="text-sm text-secondary">Loading components…</p>}>
        <Content searchParams={searchParams} />
    </Suspense>;
}
