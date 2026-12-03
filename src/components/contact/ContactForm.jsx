"use client";

import { useState } from "react";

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
          message: formData.get("message"),
          website: formData.get("website"),
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to send message."
        );
      }

      setSuccess(
        "Your message has been sent successfully."
      );

      form.reset();
    } catch (error) {
      setError(
        error.message || "Something went wrong."
      );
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

    </form>
  );
}