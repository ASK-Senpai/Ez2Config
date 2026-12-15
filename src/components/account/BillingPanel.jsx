"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";

const checkoutSource = "https://checkout.razorpay.com/v1/checkout.js";
const numberFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

const statusLabels = {
  free: "Free plan",
  checkout_pending: "Checkout incomplete",
  checkout_incomplete: "Checkout incomplete",
  expiry_pending: "Waiting for checkout to expire",
  verification_pending: "Payment verification pending",
  payment_pending: "Awaiting payment",
  payment_failed: "Payment failed",
  active: "Active",
  cancellation_scheduled: "Cancellation scheduled",
  renewal_pending: "Renewal payment pending",
  halted: "Renewal halted",
  paused: "Subscription paused",
  completed: "Subscription completed",
  expired: "Subscription expired",
  cancelled: "Subscription cancelled",
  created: "Checkout incomplete",
  authenticated: "Authorization received",
  pending: "Payment pending",
};
const pollDelays = [4000, 9000, 9000];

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

async function billingRequest(action, body, signal) {
  const response = await fetch(`/api/billing/subscription/${action}`, {
    method: action === "status" ? "GET" : "POST",
    cache: "no-store",
    signal,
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

function BillingHistory({ history }) {
  if (!history.length) return null;
  return (
    <section className="mt-5 space-y-3 border-t border-border pt-4">
      <h3 className="font-medium">Billing history</h3>
      {history.map((agreement) => (
        <details key={agreement.id} className="rounded-md border border-border p-3 text-sm">
          <summary className="cursor-pointer">
            {agreement.name} · {money(agreement.amountPaise)}/month · Razorpay {statusLabels[agreement.status]?.toLowerCase() ?? agreement.status}
          </summary>
          <p className="mt-2 text-secondary">Verified billing cycles {agreement.paidCycles}</p>
          <ul className="mt-2 space-y-2">
            {agreement.payments.map((payment) => (
              <li key={payment.id} className="break-all border-t border-border pt-2 text-secondary">
                <p>{day(payment.date)} · {money(payment.amountPaise)} · {payment.amountRefunded >= payment.amountPaise
                  ? "Fully refunded" : payment.amountRefunded ? "Partially refunded" : "Captured"}</p>
                <p>Payment {payment.id} · Invoice {payment.invoiceId}</p>
                {payment.refunds.map((refund) => (
                  <p key={refund.id}>Refund {refund.id} · {money(refund.amountPaise)}</p>
                ))}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

export default function BillingPanel({ initialStatus, configuration, brandName }) {
  const [billing, setBilling] = useState(initialStatus);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [confirmationPending, setConfirmationPending] = useState(false);
  const pending = useRef(false);
  const { mode, available, enabled, cycles, monthlyPrice, currency, planName } = configuration;
  const testMode = mode === "test" && available;
  const membership = billing?.membership;
  const attempt = billing?.attempt;
  const checkoutLabel = testMode ? "Test Checkout" : "Upgrade to Premium";
  const awaitingVerification = confirmationPending || billing?.status === "verification_pending";

  useEffect(() => {
    if (!awaitingVerification) return;
    const controller = new AbortController();
    let timer;

    function schedule(index) {
      if (index >= pollDelays.length) return;
      timer = setTimeout(async () => {
        if (pending.current) {
          schedule(index + 1);
          return;
        }
        try {
          const status = await billingRequest("status", undefined, controller.signal);
          if (controller.signal.aborted || pending.current) return;
          if (status.mode !== mode) {
            setMessage("Billing configuration changed. Reload this page.");
            return;
          }
          setBilling(status);
          if (status.membership) {
            setConfirmationPending(false);
            setMessage("Billing updated. Your verified membership is shown above.");
            return;
          }
        } catch {
          if (controller.signal.aborted) return;
        }
        schedule(index + 1);
      }, pollDelays[index]);
    }

    schedule(0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [awaitingVerification, mode]);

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
      const session = await billingRequest("create");
      if (session.mode !== mode) throw new Error("Billing configuration changed. Reload this page.");
      setBilling(session.billing);
      setBusy("Checkout open");

      let verifying = false;
      let failed = false;
      const modal = new window.Razorpay({
        key: session.keyId,
        subscription_id: session.subscriptionId,
        name: brandName,
        description: `${planName} monthly digital subscription${testMode ? " (Test Mode)" : ""}`,
        image: new URL("/logo.ico", window.location.origin).href,
        prefill: session.prefill,
        theme: { color: "#22c55e" },
        retry: { enabled: false },
        modal: {
          ondismiss() {
            if (verifying) return;
            release();
            setMessage(failed ? "Payment failed. You can retry checkout." : "Checkout closed.");
          },
        },
        handler: async (result) => {
          if (verifying) return;
          verifying = true;
          pending.current = true;
          setBusy("Verifying payment...");
          try {
            const status = await billingRequest("verify", {
              razorpay_payment_id: result.razorpay_payment_id,
              razorpay_subscription_id: result.razorpay_subscription_id,
              razorpay_signature: result.razorpay_signature,
            });
            if (status.mode !== mode) throw new Error("Billing configuration changed. Reload this page.");
            setBilling(status);
            setConfirmationPending(!status.paymentVerified && !status.membership);
            setMessage(status.paymentVerified
              ? status.membership ? "Payment verified. Your membership is active." : "Payment verified. Access follows the confirmed paid period."
              : "Payment verification is pending.");
          } catch (error) {
            setConfirmationPending(true);
            setMessage(error.message + " Use Refresh Billing to check your payment.");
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
      const status = await billingRequest("status");
      if (status.mode !== mode) throw new Error("Billing configuration changed. Reload this page.");
      setBilling(status);
      setConfirmationPending(status.status === "verification_pending");
    } catch (error) {
      setMessage(error.message);
    } finally {
      release();
    }
  }

  async function cancel() {
    const status = await billingRequest("cancel");
    if (status.mode !== mode) throw new Error("Billing configuration changed. Reload this page.");
    setBilling(status);
    setConfirmingCancel(false);
    setMessage(status.cancellationAt
      ? "Cancellation scheduled. Your verified paid access continues until the end of the paid period."
      : status.providerStatus === "cancelled" ? "Razorpay confirmed cancellation." : "This subscription has ended.");
  }

  return (
    <section id="billing" className="scroll-mt-24 rounded-lg border border-border bg-surface p-5 md:p-6">
      <h2 className="font-medium">Billing and subscription</h2>
      {testMode && <p className="mt-2 text-sm text-secondary">Test Mode. No real money is charged.</p>}

      {billing ? (
        <dl className="my-4 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-secondary">Current plan</dt><dd>{membership?.name ?? "Free"}</dd></div>
          <div><dt className="text-secondary">Current price</dt><dd>{money(membership?.amountPaise ?? 0)}/month</dd></div>
          <div><dt className="text-secondary">Status</dt><dd>{statusLabels[membership?.status ?? "free"]}</dd></div>
          {membership && <>
            <div><dt className="text-secondary">Verified paid period</dt><dd>{day(membership.paidPeriodStart)} to {day(membership.paidAccessEnds)}</dd></div>
            {membership.nextBillingAt && <div><dt className="text-secondary">Next payment date</dt><dd>{day(membership.nextBillingAt)}</dd></div>}
            {membership.remainingCycles != null && <div><dt className="text-secondary">Remaining billing cycles</dt><dd>{membership.remainingCycles}</dd></div>}
            {membership.cancellationAt && <div><dt className="text-secondary">Renewals stop on</dt><dd>{day(membership.cancellationAt)}</dd></div>}
            {["cancelled", "completed", "expired"].includes(membership.status) && (
              <div><dt className="text-secondary">Renewal</dt><dd>Stopped. Access continues through the verified paid period.</dd></div>
            )}
          </>}
        </dl>
      ) : <p className="my-4 text-sm text-secondary">Could not load billing. Refresh billing to try again.</p>}

      {awaitingVerification ? (
        <p className="my-4 text-sm text-secondary">Payment verification pending. Your current plan stays in place while Razorpay confirms the charge and invoice.</p>
      ) : attempt && (
        <p className="my-4 text-sm text-secondary">
          {statusLabels[attempt.status]}. Premium access starts after payment verification.
        </p>
      )}

      {!enabled && <p className="my-4 text-sm text-secondary">Payment service currently unavailable for new purchases.</p>}
      <div className="flex flex-wrap items-center gap-3">
        {enabled && !awaitingVerification && (billing?.canCheckout || attempt?.canResume) && (
          <Button disabled={Boolean(busy)} onClick={() => setConfirming(true)}>{attempt ? "Continue Checkout" : checkoutLabel}</Button>
        )}
        {billing?.canCancel && <Button variant="outline" disabled={Boolean(busy)} onClick={() => setConfirmingCancel(true)}>
          {membership ? "Cancel Subscription" : "Stop Future Renewals"}
        </Button>}
        <Button variant="outline" disabled={Boolean(busy)} onClick={refresh}>Refresh Billing</Button>
        <Link href="/pricing" className="text-sm text-accent hover:underline">View Pricing</Link>
        <Link href="/contact#support" className="text-sm text-accent hover:underline">Billing Support</Link>
      </div>
      {(busy || message) && <p role="status" className="mt-3 text-sm text-secondary">{busy || message}</p>}
      <BillingHistory history={billing?.history ?? []} />

      {confirming && (
        <Modal title={checkoutLabel} submitLabel="Continue to Razorpay" onClose={() => setConfirming(false)} onSubmit={openCheckout}>
          <p className="text-sm text-secondary">
            {planName} is {monthlyPrice} per month in {currency} for {cycles} billing cycles. Review the recurring charges in Razorpay before authorizing payment. {testMode && "This is a simulation. No real money is charged."}
          </p>
          <p className="text-sm text-secondary">You can cancel eligible renewals from Account Settings. AI features are coming soon.</p>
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
            Future renewals stop when cancellation takes effect. Eligible active subscriptions cancel at the end of the billing cycle. Verified paid access continues through the paid period. Cancellation does not automatically issue a refund.
          </p>
        </Modal>
      )}
    </section>
  );
}
