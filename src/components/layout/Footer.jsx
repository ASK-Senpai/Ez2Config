import Link from "next/link";

import Logo from "@/components/layout/Logo";
import Container from "@/components/ui/Container";

const links = [
  { name: "Home", href: "/" },
  { name: "Features", href: "/#features" },
  { name: "About", href: "/#about" },
  { name: "Contact", href: "/contact" },
];

export default function Footer() {
  return (
    <footer className="border-t border-border bg-background">
      <Container className="py-10">

        <div className="flex flex-col sm:flex-row justify-between gap-10">

          <div className="flex flex-col items-start gap-3">
            <Logo />

            <p className="text-sm text-secondary">
              PC building made simpler.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-medium mb-4">
              Explore
            </h3>

            <nav className="flex flex-col gap-3">
              {links.map((link) => (
                <Link
                  key={link.name}
                  href={link.href}
                  className="text-sm text-secondary
                             hover:text-foreground transition-colors"
                >
                  {link.name}
                </Link>
              ))}
            </nav>
          </div>

        </div>

        <div className="mt-10 pt-6 border-t border-border
                        flex flex-col sm:flex-row justify-between gap-3
                        text-xs text-muted">

          <p>© 2026 EZConfig.</p>

          <p>
            PC Builder & Hardware Analysis
          </p>

        </div>

      </Container>
    </footer>
  );
}