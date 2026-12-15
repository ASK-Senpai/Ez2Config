import Link from "next/link";

import {
  Cpu,
  ArrowRight,
  Database,
  GitCompare,
} from "lucide-react";

import RecentBuilds from "./RecentBuilds";

export default function DashboardOverview({
  user,
  builds,
  buildsUnavailable,
  buildCount = builds.length,
}) {
  const firstName = user.name?.trim().split(" ")[0] || "User";

  return (
    <div className="max-w-6xl mx-auto space-y-10">

      {/* Welcome */}
      <section>
        <h2 className="
          text-3xl md:text-4xl
          font-medium tracking-tight
        ">
          Welcome back, {firstName}.
        </h2>

        <p className="mt-3 text-sm text-secondary">
          Plan and manage your PC configurations.
        </p>
      </section>

      <p className="text-sm text-secondary">
        {buildCount === null ? "Saved build count unavailable" : `${buildCount} saved build${buildCount === 1 ? "" : "s"}`}
      </p>

      {/* Main builder entry point */}
      <section className="
        bg-surface border border-border
        rounded-lg p-6 md:p-8
      ">

        <Cpu
          size={32}
          strokeWidth={1.5}
          className="text-accent mb-6"
        />

        <h2 className="
          text-2xl md:text-3xl
          font-medium tracking-tight
        ">
          Build your next PC.
        </h2>

        <p className="
          mt-3 max-w-lg
          text-sm text-secondary leading-relaxed
        ">
          Choose your hardware and create a configuration
          that fits your requirements and budget.
        </p>

        <Link
          href="/builder"
          className="
            inline-flex items-center justify-center gap-3
            mt-6 min-h-11 px-5
            bg-accent text-black
            rounded-md text-sm font-medium
            hover:bg-accent-hover transition-colors
          "
        >
          New Build
          <ArrowRight size={17} strokeWidth={1.7} />
        </Link>

      </section>

      {/* Saved builds */}
      <RecentBuilds builds={builds} retryHref={buildsUnavailable ? "/dashboard" : null} />

      <section>

        <h2 className="text-lg font-medium mb-5">
          Explore
        </h2>

        <div className="border-t border-border">

          <div className="
            flex items-center gap-4 py-5
            border-b border-border
          ">
            <Database
              size={21}
              strokeWidth={1.5}
              className="text-muted"
            />

            <div className="flex-1">
              <h3 className="text-sm font-medium">
                Hardware components
              </h3>

              <p className="mt-1 text-xs text-secondary">
                Explore hardware specifications and pricing.
              </p>
            </div>

            <span className="text-xs text-muted shrink-0">
              <Link href="/components" className="text-xs text-accent hover:underline">Explore Components</Link>
            </span>
          </div>

          <div className="
            flex items-center gap-4 py-5
            border-b border-border
          ">
            <GitCompare
              size={21}
              strokeWidth={1.5}
              className="text-muted"
            />

            <div className="flex-1">
              <h3 className="text-sm font-medium">
                Compare configurations
              </h3>

              <p className="mt-1 text-xs text-secondary">
                Compare performance and component choices.
              </p>
            </div>

            <span className="text-xs text-muted shrink-0">
              <Link href="/compare" className="text-xs text-accent hover:underline">Compare Builds</Link>
            </span>
          </div>

        </div>
      </section>

    </div>
  );
}
