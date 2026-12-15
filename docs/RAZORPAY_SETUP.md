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

## Configure each Razorpay environment

1. Open the Razorpay Dashboard in the intended mode and generate that mode's API credentials in **Account & Settings > API Keys**. A Key ID beginning with `rzp_test_` selects simulated payments. A Key ID beginning with `rzp_live_` selects real payments. Vercel's Production environment can run in either Razorpay mode. Missing or unsupported keys disable checkout. [Razorpay API key setup](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/)
2. In **Subscriptions > Plans**, create a separate plan in each mode you use. Name it **EZ2Config Premium**, set INR and a monthly interval of 1, and set the charge to INR 10 (1000 paise). Save the matching `plan_...` ID. Checkout verifies the plan through an authenticated server request to Razorpay before creating a subscription. An agreement uses quantity 1, no trial or setup fee, and twelve billing cycles by default. [Razorpay subscription integration](https://razorpay.com/docs/payments/subscriptions/integration-guide/)
3. In **Account & Settings > Webhooks**, create the webhook in the same Razorpay mode with a dedicated signing secret. Use `https://ez2config.vercel.app/api/billing/webhook/test` for Test Mode and `https://ez2config.vercel.app/api/billing/webhook/live` for Live Mode. Use the corresponding deployment's hostname if different. The older `/api/billing/webhook` URL is a Test Mode alias. A deployment serves only the mode selected by its credentials. Keep the webhook reachable without Vercel deployment protection or Firebase login. [Razorpay subscription webhooks](https://razorpay.com/docs/payments/subscriptions/subscribe-to-webhooks/)
4. Select these events for either webhook:
   - `subscription.authenticated`, `subscription.activated`, `subscription.charged`
   - `subscription.completed`, `subscription.updated`, `subscription.pending`
   - `subscription.halted`, `subscription.cancelled`, `subscription.paused`, `subscription.resumed`
   - `refund.processed`
5. Set the variables in Vercel for the deployment's environment and redeploy after any change. Use the exact HTTPS deployment origin for `APP_URL`. Use `http://localhost:3000` when developing locally with Test Mode keys. The API Key Secret and webhook secret are server-only. Only the authenticated checkout receives the public Key ID.
6. Merge `firestore.rules` into the complete rules at `match /databases/{database}/documents` in Firebase and publish that merged ruleset manually. The repository file is a fragment. Keep the existing owner and legacy rules. Add the explicit deny for `billing_live` and retain the deny for `billing_test`. Exclude both roots from every broader overlapping allowance. [Firestore rules matching](https://firebase.google.com/docs/firestore/security/rules-structure)

### Test Mode environment

Use a Test Mode deployment for reviewer checkout and development. The example starts with new checkout disabled. Set `PAYMENTS_ENABLED=true` after configuring the Test Mode plan, credentials and webhook.

```env
APP_URL=https://ez2config.vercel.app
NEXT_PUBLIC_PREMIUM_PRICE_INR=10
RAZORPAY_PLAN_NAME="EZ2Config Premium"
RAZORPAY_PLAN_ID=
RAZORPAY_BILLING_CYCLES=12
RAZORPAY_KEY_ID=rzp_test_REPLACE_ME
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
PAYMENTS_ENABLED=false
```

### Live Mode environment

Complete Razorpay merchant and website verification, confirm Subscriptions is enabled in Live Mode, and confirm customers can receive the paid service described at checkout. Configure the Live Mode credentials, plan and webhook first and deploy with new checkout disabled. Set `PAYMENTS_ENABLED=true` and redeploy only when explicitly ready to take real payments. Use the approved public HTTPS deployment.

```env
APP_URL=https://ez2config.vercel.app
NEXT_PUBLIC_PREMIUM_PRICE_INR=10
RAZORPAY_PLAN_NAME="EZ2Config Premium"
RAZORPAY_PLAN_ID=
RAZORPAY_BILLING_CYCLES=12
RAZORPAY_KEY_ID=rzp_live_REPLACE_ME
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
PAYMENTS_ENABLED=false
```

### Diagnosing the configured mode

- The deployed server reads the Razorpay key prefix. Local `.env.local` describes local development only. In Vercel, inspect the variables for the exact environment and deployment you are viewing. A Preview deployment can have a different mode from Production. Restart the local dev process after changing local variables and redeploy after changing Vercel variables. Refresh the page after deploying. Signed-in billing data is read per request and API responses use `no-store`.
- Billing logs report the mode and a configuration reason, such as missing credentials, rejected credentials, an unavailable or mismatched plan, or a provider lookup failure. Check that the plan, keys and webhook are configured for the same Razorpay mode. The UI shows a generic unavailable message. A disabled checkout switch is intentional and still allows reconciliation with existing credentials.

### Checkout and paid membership

- Both environments use **Upgrade to Premium** and **Continue to Payment**. A small simulation notice appears in Test Mode. Pricing and sign-in take the customer to the confirmation dialog in Account Settings. Only confirmation submits a creation request. The server compares the terms shown on the page with the current configured mode, price, plan name and cycle count before creating or reusing a subscription.

- Razorpay Standard Checkout requires the provider subscription ID before the payment dialog opens. The app creates or reuses a pending attempt with a 30-minute authorization window. The Free plan remains current while the customer opens, closes, or retries the modal. An unpaid attempt becomes replaceable only after Razorpay confirms it has ended. Contact support if authorization or verification stays pending.
- The app verifies the checkout callback signature and rechecks the subscription, captured payment and paid invoice through Razorpay. A signed callback, mandate authorization, or provider subscription status by itself cannot grant Premium. Webhooks use the same verification path. A confirmed charge establishes the paid period using the provider's invoice dates. Failed charges leave any existing paid period intact.
- Account Settings shows verified current membership separately from an incomplete attempt and billing history. A cancelled or completed agreement can still provide access for a verified paid period. After it expires, the agreement appears in Billing History if it has a verified payment. Unpaid, cancelled or expired authorization attempts are retained for reconciliation. Verified history can link to the provider's paid invoice when Razorpay supplies a supported link.
- Existing payment records are retained. Refresh Billing re-verifies older records that could still grant access and adds a verification timestamp only when Razorpay corroborates them. If an old charge remains unconfirmed, keep the Firestore records and check the subscription, payment and invoice in the matching Razorpay Dashboard. Resolve provider or configuration issues, then refresh again. No bulk migration is required.

### Reviewer and manual verification

- Create a dedicated Firebase reviewer account through ordinary registration. Share its credentials through Razorpay's official review flow. Give the reviewer the public website and Pricing URL. Confirm that the site requires login before opening checkout and returns to Billing after login.
- On the Test Mode deployment, use the provider's documented simulated payment details. Check that Billing shows **Premium (simulated)** after the payment and paid invoice are verified. Close the modal before the callback in a separate test and verify that webhook delivery or **Refresh billing** reconciles the charge. Inspect the webhook delivery result and payment history.
- Verify a renewal or provider-supported test billing event, cancellation, completion, and an owner-initiated Test Mode refund. Check that repeated events produce one payment record, an unsuccessful renewal does not extend access, and a fully refunded period no longer grants access. Check that a Test Premium account has Free status when evaluated on a Live Mode deployment. [Razorpay Test Subscriptions](https://razorpay.com/docs/payments/subscriptions/test/)

### Operation and recovery

- **Pausing sales**. Set `PAYMENTS_ENABLED=false` to stop new checkout. Keep the current mode's credentials and webhook secret configured. Existing authorizations can still renew through Razorpay, and signed-in users can still view or cancel their subscriptions.
- **Mode switching**. A new deployment selects its Razorpay mode from the key prefix. Keep production on Live Mode after taking real subscriptions, even while sales are paused. Use a separate Test Mode staging deployment for development and review. Replacing live credentials with test credentials would interrupt management and webhook reconciliation for existing live subscriptions.
- **Renewals and cancellation**. Razorpay schedules and charges authorized monthly renewals through the agreed final cycle. The app records captured charges for verified invoice periods and never extends access for an unpaid renewal. Account Settings requests end-of-cycle cancellation for eligible active subscriptions. An incomplete subscription can cancel immediately, and verified paid access continues to its applicable end date. [Razorpay cancellation](https://razorpay.com/docs/api/payments/subscriptions/cancel-subscription/)
- **Refunds**. Customers contact support. Issue approved refunds in the Dashboard in the original payment's mode. The webhook verifies the refund with Razorpay and records its reference and amount against the original transaction. Full refunds remove entitlement for the refunded period. Partial refunds leave that period and the subscription intact. [Razorpay refund webhook events](https://razorpay.com/docs/webhooks/refunds/)
- **Incomplete configuration**. If checkout is unavailable, confirm the mode, credentials, webhook secret, `APP_URL`, payment switch, and plan amount, currency and interval. Use **Refresh billing** for pending verification. Check signed webhook delivery and the provider's invoice if payment remains pending.
- **Interrupted subscription creation**. Authorization expires after 30 minutes. An uncertain request keeps a durable reservation. Refresh or retry checkout to match the provider's `ez2config_attempt` note. A matching webhook can also recover the association. If recovery remains unresolved, verify the subscription has been captured in the app or cancelled, or confirm with Razorpay that it was never created, before manually clearing the matching reservation. Use the account document in the applicable mode.
- **Price changes**. Create a matching new plan in each applicable mode. Update the plan ID and `NEXT_PUBLIC_PREMIUM_PRICE_INR` together, then redeploy. The public price is a build-time variable. Existing agreements retain their recorded amount and cycle count; their renewals are checked against those original terms.

### Firestore data

Test records stay under `billing_test/{kind}/records/{id}`. Live records are created when needed under `billing_live/{kind}/records/{id}`. Both use these record kinds:

| Kind | Contents |
| --- | --- |
| `accounts` | Firebase UID document, current subscription pointer, creation reservation and per-action rate-limit subdocuments |
| `subscriptions` | Provider ID and status, agreed terms, cycle counters, provider timing and confirmed cancellation |
| `payments` | Verified payment and invoice IDs, paid periods, refund references and amounts |
| `events` | Deduplication and processing state, including refunds awaiting association with a verified payment |

Account status is derived separately from the provider subscription status. A verified live invoice period can grant Premium. A verified test period grants Test Premium only.
