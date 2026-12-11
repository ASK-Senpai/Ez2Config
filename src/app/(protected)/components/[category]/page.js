import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAuth } from "@/server/auth/requireAuth";
import { getCatalogueCategory } from "@/server/services/hardware.service";
import { catalogueCategories } from "@/lib/hardware/catalogue";
import { CatalogueFailure, CatalogueList } from "@/components/catalogue/Catalogue";

async function Content({ params, searchParams }) {
    await requireAuth();
    const [{ category }, query] = await Promise.all([params, searchParams]);
    if (!Object.hasOwn(catalogueCategories, category)) notFound();

    let records;
    try {
        records = await getCatalogueCategory(category);
    } catch {
        return <CatalogueFailure />;
    }
    return <CatalogueList category={category} records={records} search={query} />;
}

export default function CategoryPage(props) {
    return <Suspense fallback={<p role="status" className="text-sm text-secondary">Loading category…</p>}><Content {...props} /></Suspense>;
}
