import { requireAuth } from "@/server/auth/requireAuth";
import ReportsList from "@/components/ai/ReportsList";

export const metadata = { title: "My Reports | EZConfig" };

export default async function ReportsPage() {
  await requireAuth();
  return <ReportsList />;
}
