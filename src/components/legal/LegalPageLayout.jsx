import GrievanceContact from "@/components/contact/GrievanceContact";
import Link from "next/link";

import Container from "@/components/ui/Container";
import { business, policies } from "@/lib/config/business";
import { billingMode } from "@/server/billing/config";
import { policyLinks } from "@/lib/config/public-links";

export function PolicyLinks({ currentPath }) {
  return (
    <nav aria-label="Policies and support" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {policyLinks.filter(([, path]) => path !== currentPath).map(([label, path]) => (
        <Link key={path} href={path} className="text-accent hover:underline">{label}</Link>
      ))}
      <Link href="/contact" className="text-accent hover:underline">Contact Us</Link>
    </nav>
  );
}

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "long",
  timeZone: "UTC",
});

function PolicyDate({ label, date }) {
  if (!date) return null;
  return <p>{label} <time dateTime={date}>{dateFormatter.format(new Date(date))}</time></p>;
}

export default function LegalPageLayout({ title, description, sections, currentPath, contents = false }) {
  return (
    <Container className="py-12 md:py-16">
      <article className="mx-auto max-w-[860px]">
        <header className="space-y-4 border-b border-border pb-7">
          <h1 className="text-3xl font-medium tracking-tight md:text-4xl">{title}</h1>
          <p className="leading-relaxed text-secondary">{description}</p>
          {billingMode === "test" && (
            <p className="text-sm text-secondary">
              Razorpay Test Mode uses simulated subscription payments. No real money is charged, and AI features remain coming soon.
            </p>
          )}
          {(policies.effectiveDate || policies.lastUpdatedDate) && (
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-secondary">
              <PolicyDate label="Effective" date={policies.effectiveDate} />
              <PolicyDate label="Last updated" date={policies.lastUpdatedDate} />
            </div>
          )}
        </header>

        {contents && (
          <nav aria-label="On this page" className="mt-7">
            <h2 className="mb-3 font-medium">On this page</h2>
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {sections.map(([id, heading]) => (
                <li key={id}><a href={`#${id}`} className="text-accent hover:underline">{heading}</a></li>
              ))}
              <li><a href="#policy-contact" className="text-accent hover:underline">Customer support</a></li>
            </ul>
          </nav>
        )}

        {sections.map(([id, heading, body]) => (
          <section key={id} id={id} className="mt-8 scroll-mt-24">
            <h2 className="mb-3 text-xl font-medium">{heading}</h2>
            <div className="space-y-3 leading-relaxed text-secondary">{body}</div>
          </section>
        ))}

        <section id="policy-contact" className="mt-8 scroll-mt-24 space-y-2">
          <h2 className="text-xl font-medium">Customer support</h2>
          {business.legalName && <p className="text-secondary">{business.name} is operated by {business.legalName}.</p>}
          {business.address && <address className="whitespace-pre-line not-italic text-secondary">{business.address}</address>}
          {business.supportPhone && <p><a href={`tel:${business.supportPhone}`} className="text-accent hover:underline">{business.supportPhone}</a></p>}
          <p className="leading-relaxed text-secondary">
            For customer support, billing, refunds, privacy requests or complaints, email{" "}
            <a href={`mailto:${business.supportEmail}`} className="break-words text-accent hover:underline">{business.supportEmail}</a>
            {" "}or use the <Link href="/contact" className="text-accent hover:underline">contact form</Link>.
          </p>
        </section>

        <GrievanceContact className="mt-8" />

        <div className="mt-8 border-t border-border pt-6"><PolicyLinks currentPath={currentPath} /></div>
      </article>
    </Container>
  );
}
