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
  const session = await requireAuth();
  const [user, legacyBuilds, legacyBuildCount, currentBuilds, currentBuildCount] = await Promise.all([
    getUserProfile(),
    getUserBuilds(5).catch(() => null),
    getUserBuildCount().catch(() => null),
    buildRepository.recent(session.uid, 5).catch(() => null),
    buildRepository.count(session.uid).catch(() => null),
  ]);
  const currentRows = (currentBuilds ?? []).map((item) => ({
    id: item.id, name: item.name, totalPrice: item.pricingSnapshot?.knownMinimum ?? null,
    updatedAt: item.updatedAt, href: `/builds/${item.id}`
  }));
  const builds = [...currentRows, ...(legacyBuilds ?? [])]
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
    .slice(0, 5);

  return (
    <DashboardOverview
      user={user}
      builds={builds}
      buildsUnavailable={currentBuilds === null || legacyBuilds === null}
      buildCount={currentBuildCount === null || legacyBuildCount === null ? null : currentBuildCount + legacyBuildCount}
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
