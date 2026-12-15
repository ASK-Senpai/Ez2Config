import { Suspense } from "react";
import Link from "next/link";
import { Check, Minus } from "lucide-react";

import Container from "@/components/ui/Container";
import { PolicyLinks } from "@/components/legal/LegalPageLayout";
import { business, pageMetadata } from "@/lib/config/business";
import { pricing } from "@/lib/config/pricing";
import { getSession } from "@/server/auth/session";
import { testCheckout } from "@/server/billing/config";
import { accounts } from "@/server/billing/store";

export const metadata = pageMetadata("/pricing", `${business.name} Pricing`, "Explore the Free PC building tools and see the price and planned features for the upcoming Premium digital subscription.");

const linkStyle = "text-accent hover:underline";

function FeatureRow({ feature, planned = false, premiumOnly = false }) {
  return (
    <tr className="border-t border-border">
      <th className="p-2 text-left font-normal" scope="row">
        {feature}
        {planned && <span className="mt-0.5 block text-sm text-secondary">Coming Soon</span>}
      </th>
      <td className="p-2">
        {premiumOnly
          ? <Minus className="mx-auto text-secondary" size={18} aria-label="Premium only" role="img" />
          : <Check className="mx-auto text-accent" size={18} aria-label={planned ? "Planned for Free" : "Available on Free"} role="img" />}
      </td>
      <td className="p-2">
        <Check className="mx-auto text-accent" size={18} aria-label="Included in the upcoming Premium plan" role="img" />
      </td>
    </tr>
  );
}


function CheckoutUnavailable() {
  return <p className="text-sm text-secondary"><strong className="text-foreground">Coming Soon</strong> - Checkout is unavailable.</p>;
}

async function CheckoutLink() {
  const session = await getSession();
  const account = session && await accounts.doc(session.uid).get().catch(() => null);
  const manage = session && (!account || account.exists);
  if (!testCheckout.enabled && !manage) return <CheckoutUnavailable />;

  return (
    <Link
      href={session ? "/settings#billing" : "/login?next=billing"}
      className="inline-flex rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-black hover:bg-accent-hover"
    >
      {manage ? "Manage Subscription" : "Test Checkout"}
    </Link>
  );
}

export default function PricingPage() {
  const { free, premium, coreFeatures, plannedSharedFeatures, plannedPremiumFeatures } = pricing;
  const faq = [
    [`What is ${premium.name}?`, "An upcoming monthly digital subscription for the advanced AI features shown above. All current PC building and analysis tools are available with Free."],
    ["How much will Premium cost?", premium.monthlyPrice ? `The planned price is ${premium.monthlyPrice} per month in Indian Rupees (INR). Live checkout is unavailable.` : "A monthly price is currently unavailable."],
    [`Does ${business.name} sell computer hardware?`, `No. ${business.name} provides PC configuration and analysis tools. Physical hardware purchases are made separately with independent retailers.`],
    ["When will Premium access become available?", "Premium is coming soon. Once checkout launches, paid access will be tied to your account and will require successful payment verification."],
    ["Will my subscription renew automatically?", "Monthly recurring billing is planned. Before authorizing payment, customers will be able to review the billing schedule and renewal terms."],
    ["Can I cancel my subscription?", <>Manage Test Mode cancellation in Account Settings when available. See the <Link href="/refund-policy" className={linkStyle}>Cancellation and Refund Policy</Link> for the planned process.</>],
    ["Can I request a refund?", <>Live subscription payments are currently unavailable. For future purchases, duplicate charges, billing errors and unresolved activation issues may qualify. See the <Link href="/refund-policy" className={linkStyle}>Cancellation and Refund Policy</Link>.</>],
    ["Which payment methods will be supported?", "When checkout launches, Razorpay will show the methods available for the customer and subscription."],
    ["How do I contact support?", <><a className={linkStyle} href={`mailto:${business.supportEmail}`}>{business.supportEmail}</a> or use the <Link href="/contact" className={linkStyle}>Contact Us form</Link>.</>],
  ];

  return (
    <Container className="py-12 md:py-16">
      <div className="mx-auto max-w-5xl space-y-10">
        <header className="space-y-3">
          <h1 className="text-3xl font-medium tracking-tight md:text-4xl">Simple and Transparent Pricing</h1>
          <p className="text-secondary">Use the core PC building tools for free and see what’s planned for Premium.</p>
        </header>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 md:p-6">
            <h2 className="text-xl font-medium">{free.name}</h2>
            <p className="text-3xl font-semibold">{free.monthlyPrice}<span className="text-base font-normal text-secondary">/month</span></p>
            <p className="text-secondary">{free.description}.</p>
            <p className="text-secondary">Basic AI Summary is coming soon.</p>
            <Link href="/register" className="mt-auto w-fit rounded-md border border-border px-4 py-2.5 text-sm font-medium hover:bg-surface-elevated">Get Started</Link>
          </section>
          <section className="flex flex-col gap-4 rounded-lg border border-accent/40 bg-surface p-5 md:p-6">
            <h2 className="text-xl font-medium">{premium.name}</h2>
            <p className="text-3xl font-semibold text-accent">{premium.monthlyPrice || "Price unavailable"}{premium.monthlyPrice && <span className="text-base font-normal text-secondary">/month</span>}</p>
            <p className="text-secondary">{premium.description} through a monthly digital subscription.</p>
            <p className="text-secondary">Includes all Free features plus the planned Premium-only AI features below.</p>
            <div className="mt-auto space-y-3 border-t border-border pt-4">
              {testCheckout.enabled && (
                <p className="text-sm text-secondary">
                  <strong className="text-foreground">Test Mode</strong>. No real money is charged. Authorize recurring monthly billing for {testCheckout.cycles} cycles. You can cancel future renewals in Account Settings.
                </p>
              )}
              <Suspense fallback={testCheckout.enabled ? <p className="text-sm text-secondary">Checking checkout availability...</p> : <CheckoutUnavailable />}>
                <CheckoutLink />
              </Suspense>
            </div>
          </section>
        </div>

        <section className="space-y-4 rounded-lg border border-border bg-surface p-4 sm:p-6">
          <h2 className="text-xl font-medium">Feature comparison</h2>
          <table className="w-full table-fixed border-collapse text-sm sm:text-base">
            <thead>
              <tr>
                <th className="w-1/2 p-2 text-left" scope="col">Feature</th>
                <th className="p-2" scope="col">Free</th>
                <th className="p-2" scope="col">Premium</th>
              </tr>
            </thead>
            <tbody>
              {coreFeatures.map((feature) => <FeatureRow key={feature} feature={feature} />)}
              {plannedSharedFeatures.map((feature) => <FeatureRow key={feature} feature={feature} planned />)}
              {plannedPremiumFeatures.map((feature) => <FeatureRow key={feature} feature={feature} planned premiumOnly />)}
            </tbody>
          </table>
          <p className="text-sm text-secondary">AI features and live paid subscriptions are coming soon. The core tools are available on Free today.</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-medium">Planned billing and cancellation</h2>
          <p className="max-w-3xl leading-relaxed text-secondary">
            Premium will be a digital software subscription billed monthly in INR. The planned Razorpay checkout will show the total, including any applicable taxes, before you authorize recurring payments. The subscription covers software access only. Retailers handle any separate hardware purchases. See the <Link href="/refund-policy" className={linkStyle}>Cancellation and Refund Policy</Link> for planned policy details.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-medium">Frequently asked questions</h2>
          <div className="divide-y divide-border border-y border-border">
            {faq.map(([question, answer]) => (
              <details key={question} className="py-3.5">
                <summary className="cursor-pointer font-medium">{question}</summary>
                <p className="mt-2 max-w-3xl leading-relaxed text-secondary">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <PolicyLinks />
      </div>
    </Container>
  );
}
