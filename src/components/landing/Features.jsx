import Link from "next/link";
import Container from "@/components/ui/Container";

const features = [
  {
    title: "PC Builder",
    description:
      "Select processors, graphics cards, motherboards, memory, storage and power supplies in one place.",
  },
  {
    title: "Compatibility checking",
    description:
      "Check whether your selected components are compatible with each other before buying them.",
  },
  {
    title: "Bottleneck analysis",
    description:
      "Understand whether your processor or graphics card may limit the performance of your build.",
  },
  {
    title: "Performance estimation",
    description:
      "Estimate gaming performance and FPS using normalized hardware benchmark data.",
  },
  {
    title: "Price comparison",
    description:
      "Compare component prices and understand the total cost and value of your PC build.",
  },
  {
    title: "Save and compare builds",
    description:
      "Keep your configurations and compare alternatives before choosing a build.",
  },
];

export default function Features() {
  return (
    <section
      id="features"
      className="border-t border-border scroll-mt-24"
    >
      <Container className="py-20 md:py-24">

        <div className="mb-12 max-w-xl">
          <h2 className="
            text-3xl md:text-5xl
            font-medium tracking-tight
          ">
            Plan your next build.
          </h2>

          <p className="mt-4 text-secondary leading-relaxed">
            Use the Free tools to choose components, review compatibility and compare estimated performance for your build.
          </p>
        </div>

        <div className="border-t border-border">
          {features.map((feature, index) => (
            <article
              key={feature.title}
              className="
                grid grid-cols-[36px_1fr]
                md:grid-cols-[64px_1fr_1.4fr]
                gap-x-4 gap-y-3 md:gap-8
                py-7 md:py-9
                border-b border-border
                items-start
              "
            >
              <span className="
                font-mono text-sm text-accent pt-1
              ">
                {String(index + 1).padStart(2, "0")}
              </span>

              <h3 className="text-xl font-medium tracking-tight">
                {feature.title}
              </h3>

              <p className="
                col-start-2 md:col-start-3
                text-sm md:text-base
                text-secondary leading-relaxed
              ">
                {feature.description}
              </p>
            </article>
          ))}
        </div>

        <p className="mt-6 max-w-2xl leading-relaxed text-secondary">
          Basic AI Summary is available to Free and Premium accounts when AI generation is enabled. Premium adds Future-Proof Rating, advanced reports, build optimization and AI build comparison. <Link href="/pricing" className="text-accent hover:underline">Compare Free and Premium</Link>.
        </p>

      </Container>
    </section>
  );
}
