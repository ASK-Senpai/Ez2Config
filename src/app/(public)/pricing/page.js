import { Suspense } from "react";
import Link from "next/link";
import { Check, Minus } from "lucide-react";

import Container from "@/components/ui/Container";
import { PolicyLinks } from "@/components/legal/LegalPageLayout";
import { business, pageMetadata } from "@/lib/config/business";
import { pricing } from "@/lib/config/pricing";
import { getSession } from "@/server/auth/session";
import { getCheckoutConfiguration } from "@/server/billing/config";
import { getBillingStatus } from "@/server/billing/entitlements";

export const metadata = pageMetadata("/pricing", `${business.name} Pricing`, "Compare the Free PC building tools and Premium analysis features.");

const linkStyle = "text-accent hover:underline";

function FeatureRow({ feature, premiumOnly = false }) {
  return (
    <tr className="border-t border-border">
      <th className="p-2 text-left font-normal" scope="row">
        {feature}
      </th>
      <td className="p-2">
        {premiumOnly
          ? <Minus className="mx-auto text-secondary" size={18} aria-label="Premium only" role="img" />
          : <Check className="mx-auto text-accent" size={18} aria-label="Available on Free" role="img" />}
      </td>
      <td className="p-2">
        <Check className="mx-auto text-accent" size={18} aria-label="Included with Premium" role="img" />
      </td>
    </tr>
  );
}


async function CheckoutLink() {
  const session = await getSession();
  const [configuration, billing] = await Promise.all([
    getCheckoutConfiguration(),
    session ? getBillingStatus(session.uid).catch(() => null) : null,
  ]);

  let label = "Upgrade to Premium";
  let startUpgrade = true;
  if (billing?.membership || billing?.canCancel) {
    label = "Manage Subscription";
    startUpgrade = false;
  }
  else if (billing?.attempt) {
    startUpgrade = billing.attempt.canResume && configuration.enabled;
    label = startUpgrade ? "Complete Payment" : "View Billing Status";
  } else if (!configuration.enabled || (session && !billing?.canCheckout)) {
    return <p className="text-sm text-secondary">Payment service currently unavailable.</p>;
  }

  return (
    <>
      {configuration.enabled && (
        <p className="text-sm text-secondary">
          Up to {configuration.cycles} monthly payments with automatic renewal unless cancelled earlier. Cancel in Account Settings.
        </p>
      )}
      {configuration.enabled && configuration.mode === "test" && (
        <p className="text-sm text-secondary">Test environment — no real money will be charged.</p>
      )}
      <Link
        href={session ? startUpgrade ? "/settings?upgrade=1#billing" : "/settings#billing" : "/login?next=upgrade"}
        className="inline-flex rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-black hover:bg-accent-hover"
      >
        {label}
      </Link>
    </>
  );
}

export default function PricingPage() {
  const { free, premium, coreFeatures, sharedFeatures, premiumFeatures } = pricing;
  const faq = [
    [`What is ${premium.name}?`, "A monthly digital subscription that includes the Free tools plus Future-Proof Rating, Advanced AI Report, prioritized upgrade suggestions, Build Optimizer and Advanced AI Build Comparison. AI generation availability depends on service configuration."],
    ["How much will Premium cost?", premium.monthlyPrice ? `The current price is ${premium.monthlyPrice} per month in Indian Rupees (INR).` : "A monthly price is currently unavailable."],
    [`Does ${business.name} sell computer hardware?`, `No. ${business.name} provides PC configuration and analysis tools. Physical hardware purchases are made separately with independent retailers.`],
    ["How is Premium access confirmed?", "Subscription access is linked to your account after Razorpay confirms a captured payment for the billing period."],
    ["Will my subscription renew automatically?", "Razorpay processes authorised monthly renewals through the agreed billing term unless cancellation takes effect sooner. Review the schedule before authorizing payment."],
    ["Can I cancel my subscription?", <>Manage cancellation in Account Settings. See the <Link href="/refund-policy" className={linkStyle}>Cancellation and Refund Policy</Link> for the process.</>],
    ["Can I request a refund?", <>Contact support for refund requests. Duplicate charges, billing errors and unresolved activation issues may qualify. See the <Link href="/refund-policy" className={linkStyle}>Cancellation and Refund Policy</Link>.</>],
    ["Which payment methods will be supported?", "During checkout, Razorpay shows the methods available for the customer and subscription."],
    ["How do I contact support?", <><a className={linkStyle} href={`mailto:${business.supportEmail}`}>{business.supportEmail}</a> or use the <Link href="/contact" className={linkStyle}>Contact Us form</Link>.</>],
  ];

  return (
    <Container className="py-12 md:py-16">
      <div className="mx-auto max-w-5xl space-y-10">
        <header className="space-y-3">
          <h1 className="text-3xl font-medium tracking-tight md:text-4xl">Simple and Transparent Pricing</h1>
          <p className="text-secondary">Use the PC building and analysis tools for free, with additional analysis features on Premium.</p>
        </header>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 md:p-6">
            <h2 className="text-xl font-medium">{free.name}</h2>
            <p className="text-3xl font-semibold">{free.monthlyPrice}<span className="text-base font-normal text-secondary">/month</span></p>
            <p className="text-secondary">{free.description}.</p>
            <p className="text-secondary">Includes PC building, hardware analysis, ordinary build comparison and Basic AI Summary when AI generation is enabled.</p>
            <Link href="/register" className="mt-auto w-fit rounded-md border border-border px-4 py-2.5 text-sm font-medium hover:bg-surface-elevated">Get Started</Link>
          </section>
          <section className="flex flex-col gap-4 rounded-lg border border-accent/40 bg-surface p-5 md:p-6">
            <h2 className="text-xl font-medium">{premium.name}</h2>
            <p className="text-3xl font-semibold text-accent">{premium.monthlyPrice || "Price unavailable"}{premium.monthlyPrice && <span className="text-base font-normal text-secondary">/month</span>}</p>
            <p className="text-secondary">{premium.description} through a monthly digital subscription.</p>
            <p className="text-secondary">Includes everything on Free plus Future-Proof Rating and Build Optimizer, with advanced reports, prioritized upgrade suggestions and AI Build Comparison when AI generation is enabled.</p>
            <div className="mt-auto space-y-3 border-t border-border pt-4">
              <Suspense fallback={<p className="text-sm text-secondary">Checking checkout availability...</p>}>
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
              {sharedFeatures.map((feature) => <FeatureRow key={feature} feature={feature} />)}
              {premiumFeatures.map((feature) => <FeatureRow key={feature} feature={feature} premiumOnly />)}
            </tbody>
          </table>
          <p className="text-sm text-secondary">AI generation requires the service to be enabled. Basic AI Summary is available to Free and Premium users; Premium reports and optimizer access require verified Premium membership.</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-medium">Billing and cancellation</h2>
          <p className="max-w-3xl leading-relaxed text-secondary">
            Premium is a digital software subscription billed monthly in INR. Razorpay shows the total, including any applicable taxes, before you authorize recurring payments. The subscription covers software access only. Retailers handle any separate hardware purchases. See the <Link href="/refund-policy" className={linkStyle}>Cancellation and Refund Policy</Link> for cancellation terms and refund requests.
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
