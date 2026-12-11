import { Suspense } from "react";

import { requireAuth } from "@/server/auth/requireAuth";
import { getUserProfile } from "@/server/services/user.service";
import { getUserBuildCount, getUserBuilds } from "@/server/services/build.service";
import { buildRepository } from "@/server/services/build-v2.service";

import DashboardOverview from "@/components/dashboard/DashboardOverview";

export const metadata = {
  title: "Dashboard | EZConfig",
};

async function DashboardContent() {
  await requireAuth();

  const [user, legacyBuilds, legacyBuildCount, session] = await Promise.all([
    getUserProfile(),
    getUserBuilds(5),
    getUserBuildCount(),
    requireAuth(),
  ]);
  const result = await buildRepository.list(session.uid, { limit: 5 })
    .catch(() => null);
  const builds = [...(result?.items ?? []).map((item) => ({ id: item.id, name: item.name, totalPrice: item.pricingSnapshot.knownMinimum, updatedAt: item.updatedAt, href: `/builds/${item.id}` })), ...legacyBuilds]
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
    .slice(0, 5);

  return (
    <DashboardOverview
      user={user}
      builds={builds}
      buildCount={result ? result.total + legacyBuildCount : null}
    />
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <p className="text-sm text-secondary">
          Loading dashboard...
        </p>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
