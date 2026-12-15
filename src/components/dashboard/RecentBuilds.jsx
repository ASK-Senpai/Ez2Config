import Link from "next/link";
import { Layers, ArrowUpRight } from "lucide-react";

const priceFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export default function RecentBuilds({
  builds = [],
  showViewAll = true,
  title = "Recent builds",
  retryHref = null,
}) {
  return (
    <section>

      <div className="flex items-center justify-between mb-5">
        <h2 className="text-lg font-medium">
          {title}
        </h2>

        {showViewAll && (builds.length > 0 || retryHref) && (
          <Link
            href="/builds"
            className="inline-flex items-center gap-2
                       text-sm text-secondary
                       hover:text-foreground transition-colors"
          >
            View all
            <ArrowUpRight size={15} />
          </Link>
        )}
      </div>

      {retryHref && (
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-error">Unable to load {builds.length ? "all recent builds" : "builds"}.</p>
          <form action={retryHref}>
            <button type="submit" className="text-accent hover:underline">Retry</button>
          </form>
        </div>
      )}

      {builds.length === 0 && !retryHref && (

        /* Empty state */
        <div className="
          flex flex-col items-center justify-center
          border border-border rounded-lg
          py-14 px-4 text-center
        ">
          <Layers
            size={30}
            strokeWidth={1.4}
            className="text-muted mb-4"
          />

          <h3 className="text-sm font-medium">
            No saved builds yet
          </h3>

          <p className="mt-2 text-sm text-secondary">
            Your saved configurations will appear here.
          </p>

          <Link
            href="/builder"
            className="mt-5 text-sm text-accent hover:underline"
          >
            Create your first build
          </Link>
        </div>

      )}

      {builds.length > 0 && (
        /* Saved builds list */
        <div className="border border-border rounded-lg">

          {builds.map((build) => (
            <div
              key={build.id}
              className="
                flex items-center justify-between gap-4
                px-4 py-5
                border-b border-border last:border-b-0
              "
            >
              <div className="flex items-center gap-4 min-w-0">

                <Layers
                  size={20}
                  strokeWidth={1.5}
                  className="text-muted shrink-0"
                />

                <div className="min-w-0">
                  <h3 className="text-sm font-medium truncate">
                    {build.href ? <Link href={build.href} className="hover:text-accent">{build.name}</Link> : build.name}
                  </h3>

                  {build.updatedAt && (
                    <p className="mt-1 text-xs text-muted">
                      Updated{" "}
                      {new Date(build.updatedAt)
                        .toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          timeZone: "Asia/Kolkata",
                        })}
                    </p>
                  )}
                </div>

              </div>

              <div className="flex items-center gap-4">
              <p className="font-mono text-sm shrink-0">
                {build.totalPrice !== null
                  ? priceFormatter.format(build.totalPrice)
                  : "—"}
              </p>
              {build.href && <Link href={build.href.replace("/builds/", "/builder?buildId=")} className="text-xs text-accent">Continue editing</Link>}
              </div>
            </div>
          ))}

        </div>
      )}

    </section>
  );
}
