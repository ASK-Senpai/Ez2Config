import Link from "next/link";

import LegalPageLayout from "@/components/legal/LegalPageLayout";
import { business, pageMetadata, policies } from "@/lib/config/business";

const path = "/shipping-policy";
const title = "Shipping and Digital Delivery Policy";
const description = `How online access will be delivered when ${business.name} Premium launches.`;
const link = "text-accent hover:underline";

export const metadata = pageMetadata(path, `${business.name} ${title}`, description);

export default function ShippingPolicy() {
  const sections = [
    ["service", "Digital service", <p key="service">{business.name} provides online software tools. Premium is planned as a digital subscription that you access through your account using a web browser. No physical goods, downloads, courier services, shipping charges or tracking numbers are included.</p>],
    ["delivery", "Delivery and activation", <>
      <p>Paid subscriptions are coming soon. When checkout launches, Premium access will be delivered electronically to the account used to purchase it. Activation is expected after successful payment verification. Where confirmation is delayed, access will remain pending. Your account’s subscription status will show when access is active.</p>
      <p>To access paid features, you will need a valid {business.name} account, internet access, a supported browser and verified payment.</p>
    </>],
    ["support", "Activation problems", <>
      <p>If your payment succeeds and access is still unavailable, email <a href={`mailto:${business.supportEmail}`} className={link}>{business.supportEmail}</a> with your registered email and payment reference so support can investigate.</p>
      {policies.commitmentsConfirmed && <p>For exceptional activation delays, we aim to resolve the issue within {policies.activationSupportHours} hours of receiving the details needed to investigate.</p>}
      <p>See the <Link href="/refund-policy" className={link}>Cancellation and Refund Policy</Link> for unresolved activation issues.</p>
    </>],
    ["retailers", "Orders from independent retailers", <p key="retailers">If you buy computer components from an external retailer, that retailer is responsible for processing the order and delivering the goods. Contact the retailer for shipping charges, delivery times and tracking.</p>],
  ];

  return <LegalPageLayout title={title} description={description} sections={sections} currentPath={path} />;
}
