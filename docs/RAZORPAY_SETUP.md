# EZ2Config website verification and future Razorpay setup

## Configure the website and support inbox

In Vercel, set these variables for the production environment and redeploy. Use `.env.example` as the template for local development.

| Variable | What to enter |
| --- | --- |
| `APP_URL` | The public HTTPS production origin. The site uses it for canonical URLs, the sitemap and same-origin requests. Use a local origin in local development. |
| `BUSINESS_NAME` | Public brand name. Defaults to EZ2Config. |
| `BUSINESS_LEGAL_NAME` | The legal merchant name on the Razorpay account. |
| `BUSINESS_ADDRESS` | The merchant address displayed on Contact Us and the legal pages. |
| `BUSINESS_GRIEVANCE_NAME` | Public name of the grievance contact. |
| `BUSINESS_GRIEVANCE_EMAIL`, `BUSINESS_GRIEVANCE_PHONE` | Independent grievance channels. Start with the exact support email and phone values. |
| `POLICY_EFFECTIVE_DATE`, `POLICY_LAST_UPDATED_DATE` | Fixed policy dates in `YYYY-MM-DD` format. Update them when the policy dates change, independently of deployments. |
| `BUSINESS_SUPPORT_EMAIL` | Primary inbox for customer support, billing, refunds, privacy requests and complaints. Defaults to asksenpai.dev@gmail.com. |
| `BUSINESS_SUPPORT_PHONE` | Optional secondary customer support number. |
| `SMTP_EMAIL`, `SMTP_PASSWORD` | Existing server-side Gmail SMTP sender and app password. The recipient comes from `BUSINESS_SUPPORT_EMAIL`. |

Confirm that the inbox is monitored and that production SMTP accepts and delivers a form submission. Keep SMTP and Firebase Admin credentials private. Keep local merchant details in the Git-ignored `.env.local` file and leave personal fields blank in `.env.example`.

## Confirm the refund and delivery policies

Review the policy texts before adopting them. Planned cancellation is at the end of the current billing cycle for eligible active subscriptions. When billing is implemented, verify that the provider behaviour matches the published wording and that support can handle cancellations, billing errors, activation issues and refunds. Confirm the proposed timelines before setting `POLICY_COMMITMENTS_CONFIRMED=true`.

- `REFUND_REQUEST_DAYS=7` sets the proposed calendar-day window for ordinary discretionary refund requests. Statutory rights and protected claims remain available.
- `REFUND_ACKNOWLEDGEMENT_BUSINESS_DAYS=2` and `REFUND_REVIEW_BUSINESS_DAYS=5` set the proposed support targets.
- After a refund is initiated, the payment provider and the customer’s bank determine when the credit appears. [Razorpay dispute and refund guidance](https://razorpay.com/dispute-guide/)
- `DIGITAL_ACTIVATION_SUPPORT_HOURS=24` sets the proposed support resolution target for exceptional activation delays.
- Review the account eligibility and privacy request process. The policies use an 18+ age requirement for account creation and future purchases and direct privacy requests to support. [Digital Personal Data Protection Act](https://www.meity.gov.in/static/uploads/2024/02/Digital-Personal-Data-Protection-Act-2023.pdf)

## Submit the public website for review

Publish the following pages on the configured HTTPS domain and check that they load without an account or Vercel deployment protection.

| Page | Path |
| --- | --- |
| Home | `/` |
| About Us | `/about` |
| Pricing | `/pricing` |
| Contact Us | `/contact` |
| Privacy Policy | `/privacy-policy` |
| Terms and Conditions | `/terms-and-conditions` |
| Cancellation and Refund Policy | `/refund-policy` |
| Shipping and Digital Delivery Policy | `/shipping-policy` |

In the Razorpay Dashboard, complete the required KYC, business identity and category, bank verification and website review. Confirm subscription product eligibility and supply any additional materials Razorpay requests. Publishing these pages is one part of merchant onboarding. [Razorpay merchant terms](https://razorpay.com/terms/) · [Razorpay subscription integration guide](https://razorpay.com/docs/payments/subscriptions/integration-guide/)

## Configure Premium for the later billing integration

The website displays the planned Premium subscription at ₹10/month. The amount is 1000 paise, with currency INR, period `monthly` and interval `1`. The site shows Premium and AI as Coming Soon, with checkout disabled regardless of environment values.

When the merchant account can use subscriptions and the billing integration is ready:

1. Create an **EZ2Config Premium** plan in the Razorpay Dashboard with the amount and interval above. Copy the generated plan ID from the Dashboard.
2. Add `RAZORPAY_PLAN_ID` and the agreed `RAZORPAY_BILLING_CYCLES` in Vercel. `RAZORPAY_PLAN_NAME` optionally controls the public plan label.
3. Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` for the future integration. Keep the key secret and webhook secret server-side. Keep `PAYMENTS_ENABLED=false` until the integration is implemented, verified and authorized for live use.
4. Validate plan amount, currency and interval on the server and confirm cancellation, payment verification, webhook reconciliation and Premium entitlements in test mode before enabling live checkout. Review the public legal and pricing copy against the completed flow. [Razorpay plan configuration](https://razorpay.com/docs/api/payments/subscriptions/create-plan/) · [Razorpay cancellation API](https://razorpay.com/docs/api/payments/subscriptions/cancel-subscription/) · [Razorpay subscription webhooks](https://razorpay.com/docs/payments/subscriptions/subscribe-to-webhooks/)

To change the advertised price, set the public variable `NEXT_PUBLIC_PREMIUM_PRICE_INR` to a positive rupee amount with at most two decimal places, such as `49`, and deploy again. Vercel environment changes require a new deployment for public build-time values. Once billing is implemented, create a matching Razorpay plan and deploy its new plan ID alongside the new price. Existing customers retain their agreed price unless migrated through a supported, authorized process.

