import Link from "next/link";

import Logo from "@/components/layout/Logo";
import Container from "@/components/ui/Container";
import { business } from "@/lib/config/business";
import { policyLinks, publicLinks } from "@/lib/config/public-links";

const productLinks = [
  ...publicLinks.slice(0, 2),
  ["PC Builder", "/builder"],
  ["Components", "/components"],
  publicLinks[2],
];

const companyLinks = publicLinks.slice(3);

export default function Footer() {
  return (
    <footer className="border-t border-border bg-surface">
      <Container className="py-9">
        <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Logo name={business.name} />
            <p className="max-w-xs text-sm leading-relaxed text-secondary">
              Configure, analyze and compare PC builds with hardware insights.
            </p>
          </div>

          {[
            ["Product", productLinks],
            ["Company", companyLinks],
            ["Legal", policyLinks],
          ].map(([title, links]) => (
            <nav key={title} aria-label={title} className="space-y-3">
              <h2 className="text-sm font-medium">{title}</h2>
              <ul className="space-y-2 text-sm text-secondary">
                {links.map(([label, href]) => (
                  <li key={href}><Link className="hover:text-accent" href={href}>{label}</Link></li>
                ))}
                {title === "Company" && (
                  <>
                    <li><a className="break-words hover:text-accent" href={`mailto:${business.supportEmail}`}>{business.supportEmail}</a></li>
                    {business.supportPhone && <li><a className="hover:text-accent" href={`tel:${business.supportPhone}`}>{business.supportPhone}</a></li>}
                  </>
                )}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-7 border-t border-border pt-5 text-sm text-secondary">
          <p>© 2026 {business.name}. All rights reserved.</p>
        </div>
      </Container>
    </footer>
  );
}
