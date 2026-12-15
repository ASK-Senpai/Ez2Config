import Hero from "@/components/landing/Hero";
import Features from "@/components/landing/Features";
import About from "@/components/landing/About";
import { business, pageMetadata } from "@/lib/config/business";

export const metadata = pageMetadata("/", business.name, "Plan and compare custom PC builds with compatibility, pricing and performance tools.");

export default function Home() {
  return (
    <>
      <Hero />
      <Features />
      <About />
    </>
  );
}