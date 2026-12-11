import Link from "next/link";

export default function ComponentNotFound() {
    return <section className="rounded-lg border border-border bg-surface p-5">
        <h1 className="text-xl font-semibold">Component not found</h1>
        <p className="mt-2 text-sm text-secondary">This component is unavailable in the current catalogue.</p>
        <Link className="mt-3 inline-block text-sm text-accent" href="/components">Browse Components</Link>
    </section>;
}
