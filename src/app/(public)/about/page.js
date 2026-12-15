import Link from "next/link";
import { BarChart3, ListChecks, PcCase, Save } from "lucide-react";

import Container from "@/components/ui/Container";
import { business, pageMetadata } from "@/lib/config/business";
import { pricing } from "@/lib/config/pricing";

export const metadata = pageMetadata("/about", `About ${business.name}`, "Learn how our PC configuration and hardware analysis tools help you plan a custom build.");

const steps = [
  [PcCase, "Select your computer components."],
  [ListChecks, "Review compatibility and estimated performance."],
  [BarChart3, "Compare specifications, prices and alternative configurations."],
  [Save, "Save your preferred build."],
];

export default function AboutPage() {
  return (
    <Container className="py-12 md:py-16">
      <div className="mx-auto max-w-5xl space-y-9">
        <header className="max-w-3xl space-y-4">
          <h1 className="text-3xl font-medium tracking-tight md:text-4xl">About {business.name}</h1>
          <p className="leading-relaxed text-secondary">
            {business.name} is an online PC configuration and hardware analysis platform. It helps you check compatibility, compare performance and choose components for a custom computer.
          </p>
        </header>

        <section className="space-y-3 border-t border-border pt-7">
          <h2 className="text-xl font-medium">What we do</h2>
          <p className="max-w-3xl leading-relaxed text-secondary">
            Planning a build means balancing hardware specifications, compatibility, performance and cost. We bring those details together so you can compare your options before buying components.
          </p>
          <ul className="grid list-inside list-disc gap-2 text-secondary sm:grid-cols-2">
            {pricing.coreFeatures.map((feature) => <li key={feature}>{feature}</li>)}
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-medium">How it works</h2>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(([Icon, step]) => (
              <li key={step} className="space-y-2 rounded-lg border border-border bg-surface p-4">
                <Icon className="text-accent" size={20} aria-hidden="true" />
                <p>{step}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="max-w-3xl space-y-3">
          <h2 className="text-xl font-medium">Our business model</h2>
          {business.legalName && <p className="text-secondary">{business.name} is operated by {business.legalName}.</p>}
          <p className="leading-relaxed text-secondary">
            {business.name} provides digital software services. Premium and AI-assisted recommendations are coming soon. We do not sell, stock or ship physical components. Hardware prices shown on the site are for reference. Any hardware purchase you make with an independent retailer is separate from your {business.name} subscription.
          </p>
        </section>

        <div className="flex flex-wrap gap-3">
          <Link href="/pricing" className="rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-black hover:bg-accent-hover">Explore Pricing</Link>
          <Link href="/contact" className="rounded-md border border-border px-4 py-2.5 text-sm font-medium hover:bg-surface">Contact Us</Link>
        </div>
      </div>
    </Container>
  );
}
