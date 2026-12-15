import GrievanceContact from "@/components/contact/GrievanceContact";
import Container from "@/components/ui/Container";
import ContactForm from "@/components/contact/ContactForm";
import { business, pageMetadata } from "@/lib/config/business";

export const metadata = pageMetadata("/contact", `Contact ${business.name}`, "Contact customer support for technical questions, billing, refunds, privacy requests or complaints.");

const link = "break-words text-accent hover:underline";

export default function ContactPage() {
  return (
    <Container className="py-12 md:py-16">
      <div className="mx-auto grid max-w-5xl items-start gap-9 md:grid-cols-2 md:gap-14">
        <div className="space-y-6">
          <header className="space-y-4">
            <h1 className="text-3xl font-medium tracking-tight md:text-4xl">Contact Us</h1>
            <p className="leading-relaxed text-secondary">
              Get help with {business.name}, ask about billing or refunds, make a privacy request, or raise a complaint.
            </p>
          </header>

          {(business.legalName || business.address) && (
            <section className="space-y-2 border-t border-border pt-5">
              <h2 className="text-xl font-medium">Merchant information</h2>
              {business.legalName && <p className="text-secondary">{business.name} is operated by {business.legalName}.</p>}
              {business.address && <address className="whitespace-pre-line not-italic text-secondary">{business.address}</address>}
            </section>
          )}

          <section id="support" className="scroll-mt-24 space-y-2 border-t border-border pt-5">
            <h2 className="text-xl font-medium">Customer support</h2>
            <p><a href={`mailto:${business.supportEmail}`} className={link}>{business.supportEmail}</a></p>
            {business.supportPhone && <p><a href={`tel:${business.supportPhone}`} className={link}>{business.supportPhone}</a></p>}
          </section>

          <GrievanceContact />
        </div>

        <section className="rounded-lg border border-border bg-surface p-5 md:p-6">
          <h2 className="mb-5 text-xl font-medium">Send a message</h2>
          <ContactForm />
        </section>
      </div>
    </Container>
  );
}
