import { Suspense } from "react";

import { requireAuth } from "@/server/auth/requireAuth";
import { getUserProfile } from "@/server/services/user.service";
import { getUserBuilds } from "@/server/services/build.service";

import DashboardOverview from "@/components/dashboard/DashboardOverview";

export const metadata = {
  title: "Dashboard | EZConfig",
};

async function DashboardContent() {
  await requireAuth();

  const [user, builds] = await Promise.all([
    getUserProfile(),
    getUserBuilds(5),
  ]);

  return (
    <DashboardOverview
      user={user}
      builds={builds}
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