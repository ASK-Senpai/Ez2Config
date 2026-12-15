import Link from "next/link";

import LegalPageLayout from "@/components/legal/LegalPageLayout";
import { business, pageMetadata } from "@/lib/config/business";

const path = "/terms-and-conditions";
const title = "Terms and Conditions";
const description = `Terms for using ${business.name}, planning PC builds and accessing any future paid digital services.`;
const link = "text-accent hover:underline";

export const metadata = pageMetadata(path, `${business.name} ${title}`, description);

export default function TermsAndConditions() {
  const sections = [
    ["acceptance", "Acceptance", <p key="acceptance">These terms apply when you use {business.name} and when you purchase any of its paid digital services.</p>],
    ["service", "What the service provides", <p key="service">{business.name} provides online PC building, hardware information, compatibility checks, modeled performance analysis, saved configurations and build comparisons. Displayed component prices are informational. Any physical hardware order is placed with and fulfilled by an independent retailer.</p>],
    ["account", "Account eligibility", <p key="account">To create an account or buy a paid subscription when available, you must be at least 18 and legally able to contract. Provide accurate account information, keep sign-in credentials secure and contact support if you suspect unauthorized use.</p>],
    ["acceptable-use", "Acceptable use", <p key="acceptable-use">Do not access accounts or systems without permission, bypass authentication or paid access controls, commit payment fraud, distribute malicious content, disrupt the service, exploit vulnerabilities without authorization, abuse infrastructure or use the service for unlawful activities.</p>],
    ["plans", "Free and Premium", <p key="plans">Free accounts can use the core tools listed on the <Link href="/pricing" className={link}>Pricing page</Link>. Premium and AI features are coming soon. When paid services launch, applicable prices, features and usage limits will be disclosed before purchase. The charge purchases digital access for the agreed subscription period.</p>],
    ["payments", "Payment, renewal and cancellation", <p key="payments">Live paid checkout is currently unavailable. When introduced, Razorpay will process payments, the total charge and applicable taxes will be disclosed before authorization, and recurring monthly payments will require customer authorization. Starting checkout alone does not grant access. Verified payment and subscription status will determine access. See the <Link href="/refund-policy" className={link}>Cancellation and Refund Policy</Link> for the planned cancellation process and refund conditions.</p>],
    ["specifications", "Specifications and retailer prices", <p key="specifications">Specifications may differ by revision or region. Prices, offers and stock can change independently of the site. Treat displayed prices as references and confirm the exact model, revision, price and availability with the manufacturer or retailer before buying.</p>],
    ["compatibility", "Compatibility checks", <p key="compatibility">Automated checks can help identify potential issues. Verify BIOS versions, CPU support, clearances, cooling, power supply connectors, electrical compatibility, memory configuration and component revisions against the manufacturers’ documentation. We cannot guarantee that a proposed build will operate correctly.</p>],
    ["performance", "Performance estimates", <p key="performance">Gaming ratings use estimates or benchmark-derived indicators. Productivity ratings show comparative suitability. FPS estimates depend on settings and calibration data. Bottleneck analysis models possible limits and power usage may differ from actual measurements. Drivers, software, hardware configuration, temperatures and other conditions can change results.</p>],
    ["ai", "Planned AI features", <p key="ai">AI features are coming soon. When available, generated recommendations may contain errors or omit important details. Verify any recommendation that affects component compatibility, safety or a purchase.</p>],
    ["retailers", "External retailer purchases", <p key="retailers">Retailer terms govern orders placed through their sites, including payments, delivery, warranties and returns. Send hardware order questions to the retailer that accepted the order.</p>],
    ["intellectual-property", "Intellectual property", <p key="intellectual-property">The operator or its licensors own the original {business.name} software and content. Hardware brands, manufacturer trademarks, retailer names and product information remain the property of their respective owners. Third-party benchmarks may be subject to separate licences.</p>],
    ["availability", "Service availability", <p key="availability">Maintenance, technical issues or interruptions at service providers may temporarily affect availability. We may update or replace features as the product develops, subject to any commitments made for a paid period and rights under applicable law.</p>],
    ["termination", "Suspension and termination", <p key="termination">We may restrict or suspend an account where reasonably needed to investigate fraud or abuse, prevent harm, address a material violation of these terms, or comply with law. You can stop using the service and contact support to request deletion. Where paid subscriptions are available, you can request cancellation. Suspension or termination does not remove any refund rights you have under applicable law.</p>],
    ["liability", "Limitations and consumer rights", <p key="liability">To the extent permitted by law, the operator is not responsible for losses arising from reliance on estimates, AI-generated suggestions, changes to third-party listings, independent hardware purchases or temporary service interruptions. These terms do not limit statutory rights or liability that cannot legally be limited.</p>],
    ["law", "Applicable law and changes", <p key="law">Indian law applies, including applicable consumer protections. You may use any forum or remedy available to you by law. We publish updates here and will provide notice of material changes where appropriate or required.</p>],
  ];

  return <LegalPageLayout title={title} description={description} sections={sections} currentPath={path} contents />;
}
