"use client";

import { useRef, useState } from "react";
import Link from "next/link";

import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";

const checkoutSource = "https://checkout.razorpay.com/v1/checkout.js";
const numberFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

const statusLabels = {
  free: "Free",
  checkout_pending: "Checkout pending",
  authentication_pending: "Payment authorization pending",
  verification_pending: "Payment verification pending",
  premium: "Premium active",
  test_premium: "Test Premium active",
  cancellation_scheduled: "Cancellation scheduled",
  payment_pending: "Payment confirmation pending",
  payment_failed: "Renewal payment needs attention",
  halted: "Subscription halted",
  paused: "Subscription paused",
  completed: "Subscription completed",
  expired: "Subscription ended",
  cancelled: "Subscription cancelled",
};

let checkoutScript;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  checkoutScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = checkoutSource;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error("Razorpay could not load. Please try again."));
    };
    document.head.append(script);
  }).catch((error) => {
    checkoutScript = null;
    throw error;
  });
  return checkoutScript;
}

async function billingRequest(action, body) {
  const response = await fetch(`/api/billing/subscription/${action}`, {
    method: action === "status" ? "GET" : "POST",
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null);
  if (response.status === 401) {
    window.location.assign("/login?next=billing");
    throw new Error("Sign in again to manage billing.");
  }
  if (!response.ok || !data) throw new Error(data?.message || "Billing is temporarily unavailable.");
  return data;
}

function money(paise) {
  return numberFormat.format(paise / 100);
}

function day(seconds) {
  return dateFormat.format(new Date(seconds * 1000));
}

export default function BillingPanel({ initialStatus, mode, checkoutEnabled, cycles, price, planName, brandName }) {
  const [billing, setBilling] = useState(initialStatus);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const pending = useRef(false);
  const subscription = billing?.subscription;
  const testMode = mode === "test";
  const hasAccess = billing?.hasPremium || billing?.hasTestPremium;
  const checkoutLabel = testMode ? "Test Checkout" : "Upgrade to Premium";

  function release() {
    pending.current = false;
    setBusy("");
  }

  async function openCheckout() {
    if (pending.current) return;
    pending.current = true;
    setConfirming(false);
    setMessage("");
    setBusy("Loading Razorpay...");
    try {
      await loadCheckout();
      setBusy("Preparing checkout...");
      const checkout = await billingRequest("create");
      if (checkout.mode !== mode) throw new Error("Billing changed. Reload this page before continuing.");
      setBusy("Checkout open");
      let verifying = false;
      let failed = false;
      const modal = new window.Razorpay({
        key: checkout.keyId,
        subscription_id: checkout.subscriptionId,
        name: brandName,
        description: `${planName} monthly digital subscription${testMode ? " (Test Mode)" : ""}`,
        image: new URL("/logo.ico", window.location.origin).href,
        prefill: checkout.prefill,
        theme: { color: "#22c55e" },
        retry: { enabled: false },
        modal: { ondismiss() {
          if (verifying) return;
          release();
          setMessage(failed ? "The payment failed. You can retry checkout." : "Checkout closed. Refresh billing to check for a payment in progress.");
        } },
        handler: async (result) => {
          if (verifying) return;
          verifying = true;
          setBusy("Verifying payment...");
          try {
            const status = await billingRequest("verify", {
              razorpay_payment_id: result.razorpay_payment_id,
              razorpay_subscription_id: result.razorpay_subscription_id,
              razorpay_signature: result.razorpay_signature,
            });
            setBilling(status);
            setMessage(status.paymentVerified && (status.hasPremium || status.hasTestPremium)
              ? `Payment verified. ${testMode ? "Test Premium" : "Premium"} is active.`
              : status.paymentVerified ? "Payment verified. Access follows the billing period shown below."
                : "Payment confirmation is pending. Refresh billing in a moment.");
          } catch (error) {
            setMessage(error.message + " Refresh billing before retrying checkout.");
          } finally {
            release();
          }
        },
      });
      modal.on("payment.failed", () => {
        failed = true;
        setMessage("The payment failed. Close checkout to try again.");
      });
      modal.open();
    } catch (error) {
      setMessage(error.message);
      release();
    }
  }

  async function refresh() {
    if (pending.current) return;
    pending.current = true;
    setBusy("Refreshing billing...");
    setMessage("");
    try {
      setBilling(await billingRequest("status"));
    } catch (error) {
      setMessage(error.message);
    } finally {
      release();
    }
  }

  async function cancel() {
    const status = await billingRequest("cancel");
    setBilling(status);
    setConfirmingCancel(false);
    setMessage(status.subscription?.cancellationAt
      ? "Cancellation is scheduled. Any remaining verified paid access continues until its end date."
      : status.providerStatus === "cancelled" ? "Razorpay confirmed cancellation."
        : "This subscription has ended.");
  }

  return (
    <section id="billing" className="scroll-mt-24 rounded-lg border border-border bg-surface p-5 md:p-6">
      <h2 className="font-medium">Billing and subscription</h2>
      <p className="mt-2 text-sm text-secondary">{testMode && "Test Mode. No real money is charged. "}AI features are coming soon.</p>

      {billing ? (
        <dl className="my-4 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-secondary">Current plan</dt><dd>{hasAccess ? subscription.name : "Free"}</dd></div>
          <div><dt className="text-secondary">Current price</dt><dd>{hasAccess ? `${money(subscription.amountPaise)}/month` : money(0)}</dd></div>
          <div><dt className="text-secondary">Billing status</dt><dd>{statusLabels[billing.status]}</dd></div>
          {subscription && <>
            <div><dt className="text-secondary">Agreement price</dt><dd>{money(subscription.amountPaise)}/month</dd></div>
            {subscription.periodStart && subscription.periodEnd && <div><dt className="text-secondary">Billing period</dt><dd>{day(subscription.periodStart)} to {day(subscription.periodEnd)}</dd></div>}
            {subscription.paidAccessEnds && <div><dt className="text-secondary">Access through</dt><dd>{day(subscription.paidAccessEnds)}</dd></div>}
            {subscription.nextBillingAt && <div><dt className="text-secondary">Next billing date</dt><dd>{day(subscription.nextBillingAt)}</dd></div>}
            {subscription.remainingCycles !== null && <div><dt className="text-secondary">Remaining cycles</dt><dd>{subscription.remainingCycles} of {subscription.totalCycles}</dd></div>}
            {subscription.cancellationAt && <div><dt className="text-secondary">Renewals stop on</dt><dd>{day(subscription.cancellationAt)}</dd></div>}
          </>}
        </dl>
      ) : <p className="my-4 text-sm text-secondary">Could not load billing. Refresh billing to try again.</p>}

      <div className="flex flex-wrap items-center gap-3">
        {checkoutEnabled && billing && (billing.canCheckout || billing.checkoutPending) && (
          <Button disabled={Boolean(busy)} onClick={() => setConfirming(true)}>
            {billing.checkoutPending || billing.status === "authentication_pending" ? "Resume checkout" : checkoutLabel}
          </Button>
        )}
        {billing?.canCancel && <Button variant="outline" disabled={Boolean(busy)} onClick={() => setConfirmingCancel(true)}>Cancel Subscription</Button>}
        <Button variant="outline" disabled={Boolean(busy)} onClick={refresh}>Refresh billing</Button>
        <Link href="/pricing" className="text-sm text-accent hover:underline">View pricing</Link>
        <Link href="/contact#support" className="text-sm text-accent hover:underline">Billing support</Link>
      </div>
      {(busy || message) && <p role="status" className="mt-3 text-sm text-secondary">{busy || message}</p>}

      {billing?.payments.length > 0 && <section className="mt-5 border-t border-border pt-4">
        <h3 className="font-medium">{testMode ? "Test payment history" : "Payment history"}</h3>
        <ul className="mt-2 divide-y divide-border text-sm">
          {billing.payments.map((payment) => (
            <li key={payment.id} className="flex flex-wrap justify-between gap-x-3 py-2">
              <div className="space-y-1 break-all">
                <p>{payment.id}</p>
                {payment.invoiceId && <p className="text-secondary">Invoice {payment.invoiceId}</p>}
                {payment.refunds.map((refund) => (
                  <p key={refund.id} className="text-secondary">Refund {refund.id} · {money(refund.amountPaise)}</p>
                ))}
              </div>
              <span className="text-secondary">{day(payment.date)} · {money(payment.amountPaise)} · {payment.status}{payment.amountRefunded > 0 && ` (${money(payment.amountRefunded)} returned)`}</span>
            </li>
          ))}
        </ul>
      </section>}

      {confirming && (
        <Modal title={checkoutLabel} submitLabel="Continue to Razorpay" onClose={() => setConfirming(false)} onSubmit={openCheckout}>
          <p className="text-sm text-secondary">
            {planName} is {price} per month in INR for {cycles} billing cycles. Review the total in Razorpay before authorizing recurring charges for this digital subscription. {testMode && "This is a simulation. No real money is charged."}
          </p>
          <p className="text-sm text-secondary">You can cancel future renewals from Account Settings. AI features are coming soon.</p>
          <p className="flex flex-wrap gap-3 text-sm text-accent">
            <Link href="/terms-and-conditions" className="hover:underline">Terms</Link>
            <Link href="/privacy-policy" className="hover:underline">Privacy</Link>
            <Link href="/refund-policy" className="hover:underline">Cancellation and refunds</Link>
            <Link href="/shipping-policy" className="hover:underline">Digital delivery</Link>
          </p>
        </Modal>
      )}
      {confirmingCancel && (
        <Modal title="Cancel subscription" submitLabel="Confirm cancellation" destructive onClose={() => setConfirmingCancel(false)} onSubmit={cancel}>
          <p className="text-sm text-secondary">
            Future renewals stop when cancellation takes effect. Eligible active subscriptions cancel at the end of the billing cycle. An incomplete checkout may cancel immediately. Any remaining verified paid access continues until its end date. Cancellation does not automatically issue a refund.
          </p>
        </Modal>
      )}
    </section>
  );
}
