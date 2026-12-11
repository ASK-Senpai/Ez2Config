import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAuth } from "@/server/auth/requireAuth";
import { getCatalogueCategory, getCatalogueComponentDetails } from "@/server/services/hardware.service";
import { catalogueCategories } from "@/lib/hardware/catalogue";
import { CatalogueFailure, ComponentDetails } from "@/components/catalogue/Catalogue";

async function getRelated(item) {
    if (item.category === "cpu") return (await getCatalogueCategory("motherboard")).filter((board) =>
        board.specifications.supportedCpuIds?.includes(item.id));
    if (item.category === "motherboard") {
        const ids = new Set(item.specifications.supportedCpuIds ?? []);
        return ids.size ? (await getCatalogueCategory("cpu")).filter((cpu) => ids.has(cpu.id)) : [];
    }
    if (item.category === "vgpu") return (await getCatalogueCategory("cpu")).filter((cpu) =>
        cpu.specifications.integratedGraphicsId === item.id);
    return [];
}

async function Content({ params }) {
    await requireAuth();
    const { category, componentId } = await params;
    if (!Object.hasOwn(catalogueCategories, category)) notFound();
    let item, related;
    try {
        item = await getCatalogueComponentDetails(category, componentId);
        if (item) related = await getRelated(item);
    } catch {
        return <CatalogueFailure />;
    }
    if (!item) notFound();
    return <ComponentDetails item={item} related={related} />;
}

export default function DetailsPage(props) {
    return <Suspense fallback={<p role="status" className="text-sm text-secondary">Loading specifications…</p>}><Content {...props} /></Suspense>;
}
