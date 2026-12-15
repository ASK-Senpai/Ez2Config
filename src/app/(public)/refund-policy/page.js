import Link from "next/link";

import LegalPageLayout from "@/components/legal/LegalPageLayout";
import { business, pageMetadata, policies } from "@/lib/config/business";

const path = "/refund-policy";
const title = "Cancellation and Refund Policy";
const description = `How cancellation and refund requests will work for paid digital services from ${business.name}. Paid subscriptions are coming soon.`;
const link = "text-accent hover:underline";

export const metadata = pageMetadata(path, `${business.name} ${title}`, description);

export default function RefundPolicy() {
  const sections = [
    ["scope", "What this policy covers", <p key="scope">This policy describes planned handling of {business.name} Premium and other paid digital services if offered. The retailer’s own policy governs physical hardware purchased from another website.</p>],
    ["cancellation", "Cancelling a subscription", <>
      <p>Once subscriptions launch, the billing terms shown before purchase will explain how to cancel. The standard planned option is cancellation at the end of the current billing cycle for eligible recurring subscriptions. When cancellation takes effect, future renewals stop. Where the subscription supports end-of-cycle cancellation, you keep access through the period you paid for at the price you agreed to.</p>
      <p>Use the subscription management process provided at launch or <Link href="/contact" className={link}>contact customer support</Link> for help. Cancellation stops future renewals. A refund returns an eligible amount from a previous payment and is reviewed separately.</p>
    </>],
    ["eligibility", "When a refund may be available", <>
      <ul className="list-disc space-y-1 pl-5">
        {policies.refundReasons.map((reason) => <li key={reason}>{reason}</li>)}
      </ul>
      <p>Discretionary refunds may be declined for a change of mind after you have received and used the service. Your statutory consumer rights still apply.</p>
    </>],
    ["requests", "How to request a refund", <>
      {policies.commitmentsConfirmed
        ? <p>For ordinary discretionary requests, contact support within {policies.refundRequestDays} calendar days of the relevant transaction. This window does not restrict statutory rights, unauthorized payment disputes or other protected claims.</p>
        : <p>Contact support promptly after noticing a problem. Statutory rights and deadlines for unauthorized payment disputes or other protected claims still apply.</p>}
      <p>Use the <Link href="/contact" className={link}>Contact Us form</Link> or email <a href={`mailto:${business.supportEmail}`} className={link}>{business.supportEmail}</a>. Include your registered email, payment date, payment ID or transaction reference if available, and the reason for your request. Keep card numbers, CVVs, passwords, OTPs and UPI PINs out of your message.</p>
    </>],
    ["processing", "Review and processing", <>
      <p>We review the relevant transaction and service records before deciding whether a refund is due. Approved refunds are initiated promptly and normally returned through the payment provider to the original payment method.</p>
      {policies.commitmentsConfirmed && <p>We aim to acknowledge your request within {policies.refundAcknowledgementDays} business days and review eligible requests within {policies.refundReviewDays} business days.</p>}
      <p>After a refund is initiated, the time it takes for the credit to appear depends on the payment provider and your bank. <a href="https://razorpay.com/dispute-guide/" className={link}>Razorpay refund and dispute guidance</a>.</p>
    </>],
    ["failed", "Failed or incomplete payments", <p key="failed">Failed or incomplete payments do not activate Premium. If your account shows a debit but the payment remains unconfirmed, contact support with the transaction reference. Reconciliation and reversal timing depend on the payment provider and your bank.</p>],
  ];

  return <LegalPageLayout title={title} description={description} sections={sections} currentPath={path} />;
}
