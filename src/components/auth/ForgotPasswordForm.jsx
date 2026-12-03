"use client";

import { useState } from "react";
import Link from "next/link";

import Input from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import { resetPassword } from "@/lib/firebase/auth";

export default function ForgotPasswordForm() {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");
    setSuccess(false);

    const formData = new FormData(event.currentTarget);
    const email = formData.get("email").trim();

    try {
      await resetPassword(email);
      setSuccess(true);
    } catch (error) {
      if (error.code === "auth/too-many-requests") {
        setError("Too many attempts. Try again later.");
      } else {
        setError("Unable to process your request. Try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-sm">
      <h1 className="text-3xl font-medium tracking-tight">
        Reset your password
      </h1>

      <p className="mt-3 text-sm text-secondary leading-relaxed">
        Enter your email address to receive a password reset link.
      </p>

      {!success ? (
        <form
          onSubmit={handleSubmit}
          className="mt-8 flex flex-col gap-5"
        >
          <Input
            label="Email address"
            name="email"
            type="email"
            placeholder="name@example.com"
            autoComplete="email"
            required
            disabled={loading}
          />

          {error && (
            <p role="alert" className="text-sm text-error">
              {error}
            </p>
          )}

          <Button
            type="submit"
            className="w-full"
            disabled={loading}
          >
            {loading ? "Sending..." : "Send reset link"}
          </Button>
        </form>
      ) : (
        <p
          role="status"
          className="mt-8 text-sm text-success leading-relaxed"
        >
          If an account exists with this email address,
          a password reset link has been sent.
          Please check your inbox.
        </p>
      )}

      <Link
        href="/login"
        className="block mt-6 text-sm text-accent hover:underline"
      >
        Back to login
      </Link>
    </div>
  );
}