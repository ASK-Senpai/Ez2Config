import Container from "@/components/ui/Container";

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
              EZConfig is a web application being developed
              to bring these tools together in one place,
              helping users plan a PC build based on their
              requirements and budget.
            </p>

            <p>
              Performance results will be estimated using
              benchmark data and predefined calculations,
              rather than actual hardware testing.
            </p>

            <p className="text-sm text-muted">
              Currently under development.
            </p>
          </div>

        </div>

      </Container>
    </section>
  );
}