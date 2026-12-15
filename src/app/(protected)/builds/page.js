import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { getUserBuilds } from "@/server/services/build.service";
import { requireAuth } from "@/server/auth/requireAuth";
import RecentBuilds from "@/components/dashboard/RecentBuilds";
import BuildsList from "@/components/builds/BuildsList";

export const metadata = {
  title: "My builds | EZConfig",
};

async function BuildsContent() {
  await requireAuth();
  const builds = await getUserBuilds(50).catch(() => null);
  return (
    <div className="max-w-6xl mx-auto space-y-10">

      <section className="
        flex flex-wrap items-center
        justify-between gap-4
      ">
        <div>
          <h2 className="text-3xl font-medium tracking-tight">
            My builds
          </h2>

          <p className="mt-3 text-sm text-secondary">
            View your saved PC configurations.
          </p>
        </div>

        <Link
          href="/builder"
          className="
            inline-flex items-center gap-2
            min-h-11 px-5 rounded-md
            bg-accent text-black text-sm font-medium
            hover:bg-accent-hover transition-colors
          "
        >
          <Plus size={17} />
          New build
        </Link>
      </section>

      <BuildsList hasLegacyBuilds={Boolean(builds?.length)} legacyUnavailable={builds === null} />

      {(builds === null || builds.length > 0) && <RecentBuilds
        builds={builds ?? []}
        showViewAll={false}
        title="Legacy builds (read-only)"
        retryHref={builds === null ? "/builds" : null}
      />}

    </div>
  );
}

export default function BuildsPage() {
  return (
    <Suspense
      fallback={
        <p className="text-sm text-secondary">
          Loading builds...
        </p>
      }
    >
      <BuildsContent />
    </Suspense>
  );
}
