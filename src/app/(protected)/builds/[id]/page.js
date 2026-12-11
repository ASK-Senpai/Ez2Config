import BuildReport from "@/components/builds/BuildReport";

export default async function BuildReportPage({ params }) {
    const { id } = await params;
    return <BuildReport buildId={id} />;
}
