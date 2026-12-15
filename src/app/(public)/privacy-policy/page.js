import Link from "next/link";

import LegalPageLayout from "@/components/legal/LegalPageLayout";
import { business, pageMetadata } from "@/lib/config/business";

const path = "/privacy-policy";
const title = "Privacy Policy";
const description = `How ${business.name} handles account, build and support information.`;
const link = "text-accent hover:underline";

export const metadata = pageMetadata(path, `${business.name} ${title}`, description);

export default function PrivacyPolicy() {
  const sections = [
    ["scope", "Who we are", <p key="scope">{business.name} provides online PC configuration and hardware analysis tools. This policy covers your use of the website, your account and communications with support. You can reach us using the contact details below.</p>],
    ["information", "Information we collect", <>
      <p>When you create an account, we receive your name, email address and authentication identifier. If you sign in with Google, Firebase may also provide the profile image associated with your account. When you save a build, we store your selected components and build details so you can access them later.</p>
      <p>When you contact us, we receive the name, email, enquiry category and message you submit. Hosting and authentication providers may process request, session and security data, such as IP addresses and sign-in events, to operate and protect the service.</p>
    </>],
    ["use", "How we use information", <p key="use">We use information to authenticate users, manage accounts, save configurations, answer support requests, troubleshoot and improve the service, protect against abuse or fraud, and fulfil applicable legal obligations. If paid subscriptions launch, we will also use relevant transactions to manage billing, verify payments and handle refund requests.</p>],
    ["firebase", "Authentication and database", <p key="firebase">Firebase Authentication verifies sign-ins and supports password resets and Google sign-in. Cloud Firestore stores account records and saved builds. Read <a className={link} href="https://firebase.google.com/support/privacy">Firebase privacy information</a> for details about its processing.</p>],
    ["hosting", "Hosting and support", <p key="hosting">Vercel hosts the website and processes requests to serve pages and operate and secure the site. Support messages submitted through the form are sent to our support inbox through Gmail. See the <a className={link} href="https://vercel.com/legal/privacy-notice">Vercel Privacy Notice</a> and <a className={link} href="https://policies.google.com/privacy">Google Privacy Policy</a>.</p>],
    ["payments", "Payments and planned AI features", <>
      <p>Paid subscriptions and AI features are coming soon. When payments launch, Razorpay is intended to handle checkout through its payment interface. We expect to use transaction references, subscription status and refund information for payment verification, account access, billing support and records. Do not send us full card details, banking passwords, OTPs or UPI PINs. See the <a className={link} href="https://razorpay.com/privacy-policy/">Razorpay Privacy Policy</a>.</p>
      <p>EZ2Config currently sends no build information to an AI provider. We will update this policy to explain what is processed and by whom when AI features become available.</p>
    </>],
    ["sessions", "Cookies and session information", <p key="sessions">We use a necessary session cookie to recognise you after sign-in and protect account pages. The cookie is restricted from access by browser scripts and is sent over HTTPS in production. Signing out clears the website session cookie.</p>],
    ["sharing", "Information sharing and external links", <p key="sharing">Service providers receive information needed to perform the functions described above. We may also disclose information where required by law. External retailers and manufacturers operate their own websites under their own privacy policies. Review their policies before sharing information with them.</p>],
    ["retention", "Data retention", <p key="retention">We keep account information and saved builds as needed to provide the service. We retain support communications as needed to respond and resolve issues. After paid services launch, transaction and refund records may need to be kept for accounting, dispute resolution or legal purposes.</p>],
    ["rights", "Privacy requests and account deletion", <p key="rights">Use <Link href="/contact#support" className={link}>customer support</Link> to request access to eligible data, correction, account deletion, deletion of eligible information, withdrawal of consent where applicable, or help with a privacy concern. Contact us using your registered email where possible. We may verify that you control the account before taking action and may retain information where required by law.</p>],
    ["security", "Data security", <p key="security">We use authenticated access, server-side checks for account records and builds, HTTPS in production, and restricted server credentials to protect information. All online services carry some security risk. Contact us if you suspect that someone has accessed your account.</p>],
    ["children", "Children’s privacy", <p key="children">Account creation and paid subscriptions are intended for people aged 18 or older who are legally able to enter into an agreement. Contact support if you believe a child’s information has been submitted so we can review and respond in line with applicable law.</p>],
    ["changes", "Policy changes", <p key="changes">We publish policy updates on this page. If a change materially affects your privacy, we will provide a prominent notice on the website or notify affected users directly where required. We handle privacy requests and complaints under applicable Indian data protection law.</p>],
  ];

  return <LegalPageLayout title={title} description={description} sections={sections} currentPath={path} contents />;
}
