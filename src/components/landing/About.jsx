import Link from "next/link";
import Container from "@/components/ui/Container";
import { business } from "@/lib/config/business";

export default function About() {
  return (
    <section
      id="about"
      className="
        bg-surface border-t border-border
        scroll-mt-24
      "
    >
      <Container className="py-20 md:py-24">

        <div className="grid md:grid-cols-2 gap-8 md:gap-16">

          <div>
            <h2 className="
              text-3xl md:text-5xl
              font-medium tracking-tight
            ">
              PC building,
              <span className="block text-accent">
                made simpler.
              </span>
            </h2>
          </div>

          <div className="
            space-y-5 text-secondary leading-relaxed
          ">
            <p>
              Building a PC requires understanding hardware
              specifications, compatibility, performance
              and pricing.
            </p>

            <p>
              {business.name} brings these tools together so you can plan a build that fits your requirements and budget.
            </p>

            <p>
              Performance results use benchmark data and hardware models. Component prices come from independent retailers for reference. Any hardware purchases are made directly with those retailers.
            </p>

            <Link href="/about" className="text-accent hover:underline">About {business.name}</Link>
          </div>

        </div>

      </Container>
    </section>
  );
}