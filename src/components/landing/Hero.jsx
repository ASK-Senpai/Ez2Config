import Link from "next/link";
import Container from "@/components/ui/Container";
import { pricing } from "@/lib/config/pricing";

export default function Hero() {
  return (
    <section className="min-h-[calc(100svh-72px)] flex items-center">
      <Container className="py-20">
        <div className="mx-auto max-w-5xl text-center">

          <h1 className="
            text-[clamp(3rem,7vw,6rem)]
            font-medium tracking-[-0.065em]
            leading-[1.05]
          ">
            <span className="block text-secondary">
              Build your PC.
            </span>

            <span className="block text-foreground">
              Know its
            </span>

            <span className="block text-accent">
              performance.
            </span>
          </h1>

          <p className="
            mx-auto mt-8 max-w-xl
            text-base md:text-lg
            text-secondary leading-relaxed
          ">
            Choose the right components, check compatibility
            and understand how your PC will perform before
            you buy.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-5">
            <Link
              href="/register"
              className="
                inline-flex items-center justify-center gap-3
                min-h-12 px-6
                rounded-md border border-accent/60
                text-sm font-medium
                hover:bg-accent hover:text-black
                transition-colors duration-200
              "
            >
              Start building

              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </Link>
            <Link href="/pricing" className="text-sm text-accent hover:underline">
              {pricing.premium.monthlyPrice ? `Premium coming soon · ${pricing.premium.monthlyPrice}/month` : "See pricing"}
            </Link>
          </div>

        </div>
      </Container>
    </section>
  );
}