"use client";

import { useState } from "react";
import Link from "next/link";

import { enquiryCategories } from "@/lib/config/contact";

import {
  CheckCircle2,
  AlertCircle,
  Loader2,
} from "lucide-react";

import Input from "@/components/ui/Input";
import Textarea from "@/components/ui/Textarea";
import Button from "@/components/ui/Button";

export default function ContactForm() {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();

    if (loading) return;

    const form = event.currentTarget;
    const formData = new FormData(form);

    setLoading(true);
    setSuccess("");
    setError("");

    try {
      const response = await fetch("/api/contact", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          name: formData.get("name"),
          email: formData.get("email"),
          category: formData.get("category"),
          message: formData.get("message"),
          website: formData.get("website"),
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        setError(data?.message || "We could not send your message. Please try again or email customer support.");
        return;
      }

      setSuccess(data.message);

      form.reset();
    } catch {
      setError("We could not reach the contact service. Please try again or email customer support.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-6"
      aria-busy={loading}
    >
      <Input
        label="Name"
        name="name"
        type="text"
        placeholder="Your name"
        autoComplete="name"
        maxLength={100}
        required
        disabled={loading}
      />

      <Input
        label="Email address"
        name="email"
        type="email"
        placeholder="name@example.com"
        autoComplete="email"
        maxLength={254}
        required
        disabled={loading}
      />

      <label className="flex flex-col gap-2 text-sm font-medium">
        Enquiry category
        <select name="category" defaultValue="" required disabled={loading} className="min-h-11 rounded-md border border-border bg-surface px-3 text-foreground">
          <option value="" disabled>Choose a category</option>
          {enquiryCategories.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
      </label>

      <Textarea
        label="Message"
        name="message"
        placeholder="How can we help?"
        rows={6}
        maxLength={2000}
        required
        disabled={loading}
      />

      {/* Honeypot */}
      <div className="hidden" aria-hidden="true">
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      {/* Success message */}
      {success && (
        <div
          role="status"
          className="
            flex items-start gap-3
            border border-success/30
            bg-success/5 rounded-md
            p-3 text-sm text-success
          "
        >
          <CheckCircle2
            size={18}
            className="shrink-0"
          />

          <p>{success}</p>
        </div>
      )}

      {/* Error message */}
      {error && (
        <div
          role="alert"
          className="
            flex items-start gap-3
            border border-error/30
            bg-error/5 rounded-md
            p-3 text-sm text-error
          "
        >
          <AlertCircle
            size={18}
            className="shrink-0"
          />

          <p>{error}</p>
        </div>
      )}

      <Button
        type="submit"
        className="w-full"
        disabled={loading}
      >
        {loading && (
          <Loader2
            size={17}
            className="animate-spin"
          />
        )}

        {loading ? "Sending message..." : "Send message"}
      </Button>

      <p className="text-sm leading-relaxed text-secondary">
        We use these details to respond to your enquiry. See our <Link href="/privacy-policy" className="text-accent hover:underline">Privacy Policy</Link>. Keep passwords, OTPs and payment credentials out of your message.
      </p>
    </form>
  );
}