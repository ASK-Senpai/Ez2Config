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

## Set up Razorpay Test Mode

1. In the Razorpay Dashboard, switch to **Test Mode**. Open the API Keys settings and generate Test Mode credentials. The Key ID begins with `rzp_test_`. Store its matching secret securely.
2. Open **Subscriptions > Plans** in Test Mode and create **EZ2Config Premium**. Set INR, a monthly interval of 1, and an amount of INR 10 (1000 paise). Copy the generated `plan_...` ID. Use the same plan for all test accounts.
3. In **Account & Settings > Webhooks**, add a Test Mode webhook for `https://ez2config.vercel.app/api/billing/webhook`, or the equivalent path on the actual public deployment. Set a webhook signing secret. Subscribe to `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `subscription.updated`, `subscription.paused`, `subscription.resumed`, and `refund.processed`.
4. In Vercel, add the settings below to the environment that serves the reviewer. Match `APP_URL` to the exact public HTTPS origin, without a path. Keep `PAYMENTS_ENABLED=false`.

| Variable | Test deployment value |
| --- | --- |
| `APP_URL` | `https://ez2config.vercel.app` if this is the deployed origin |
| `NEXT_PUBLIC_PREMIUM_PRICE_INR` | `10` |
| `RAZORPAY_PLAN_NAME` | `EZ2Config Premium` |
| `RAZORPAY_PLAN_ID` | ID of the matching Test Mode plan |
| `RAZORPAY_BILLING_CYCLES` | `12` for twelve monthly billing cycles |
| `RAZORPAY_KEY_ID` | Test Mode Key ID |
| `RAZORPAY_KEY_SECRET` | Secret matching the Test Mode Key ID |
| `RAZORPAY_WEBHOOK_SECRET` | Test webhook signing secret |
| `RAZORPAY_TEST_CHECKOUT_ENABLED` | `true` to enable checkout after configuration |
| `PAYMENTS_ENABLED` | `false` |

The public price is build-time configuration. Keep the API Key Secret and webhook secret server-side in Vercel. The authenticated checkout receives the public Test Mode Key ID only when it opens a subscription.

5. Merge the repository's `firestore.rules` fragment into the Firebase project's active rules inside `match /databases/{database}/documents`. Preserve existing rules. Exclude `billing_test` from every overlapping permissive client rule and publish the merged rules. The Admin SDK handles all billing writes.
6. Deploy to Vercel and confirm the pricing and legal pages load without authentication. Confirm the Test Mode webhook endpoint is reachable without any Vercel preview password or authentication gate.
7. Use the site's normal registration flow to create a dedicated review account. Share its credentials only through the Razorpay review channel you authorize. A reviewer uses a standard Firebase account with access only to their own billing records.
8. Sign out, open Pricing, and select **Test Checkout**. Sign in and confirm the app returns to **Account Settings > Billing and subscription**. Start checkout and use Razorpay's documented test payment details. Confirm that verified Test Premium, the paid period, and the captured payment reference appear. Use **Cancel Subscription** and verify an eligible subscription shows scheduled cancellation and keeps its remaining verified paid period. Confirm the Dashboard received the corresponding events. Submit the public site and this review flow through your Razorpay merchant onboarding process.

[Official test subscription guide](https://razorpay.com/docs/payments/subscriptions/test/) | [Subscription integration](https://razorpay.com/docs/payments/subscriptions/integration-guide/) | [Subscription webhooks](https://razorpay.com/docs/payments/subscriptions/subscribe-to-webhooks/) | [Subscription cancellation](https://razorpay.com/docs/payments/subscriptions/cancel-subscription/)

## Recover interrupted checkout

A checkout authorization expires after 30 minutes. A creation request that lost its provider response leaves a durable reservation. Retrying resolves it if Razorpay lists a subscription with the matching `ez2config_attempt` note. A matching webhook can also recover it. If the request remains unresolved, wait for authorization expiry and check the Test Mode Dashboard for that note. Verify the subscription has been recovered or cancelled, or confirm with Razorpay that the request created no subscription, before clearing the matching `reservation` in `billing_test/accounts/records/{uid}`. A retry will otherwise keep the reservation and avoid creating a second subscription.

If checkout reports pending, allow time for capture and webhook delivery, then use **Refresh billing**. A mandate registration, a mismatched invoice, or a fully refunded charge cannot grant Test Premium. Refund requests go through support.

## Change pricing or prepare for live payments

Create a new matching Razorpay plan before changing `NEXT_PUBLIC_PREMIUM_PRICE_INR` and `RAZORPAY_PLAN_ID` together and redeploying. Existing subscriptions retain their agreed amount. Incomplete checkouts under an older plan can be cancelled before starting checkout under the new plan.

Live billing will require separate credentials, signing configuration, data, entitlements, provider verification, merchant approval, and a dedicated implementation. Existing Test Mode records carry no live entitlement.
