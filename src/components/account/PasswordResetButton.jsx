"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

import Button from "@/components/ui/Button";

import {
  resetPassword,
} from "@/lib/firebase/auth";

export default function PasswordResetButton({ email }) {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  async function handleReset() {
    if (loading || success || !email) {
      return;
    }

    setLoading(true);
    setSuccess("");
    setError("");

    try {
      await resetPassword(email);

      setSuccess(
        "If your account supports password reset, a link will be sent to your email."
      );
    } catch {
      setError(
        "Unable to request a reset link. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-secondary">
        Request a password reset link for your registered
        email address.
      </p>

      {success && (
        <p role="status" className="text-sm text-success">
          {success}
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}

      <div>
        <Button
          type="button"
          variant="secondary"
          onClick={handleReset}
          disabled={loading || !!success || !email}
        >
          {loading && (
            <Loader2
              size={16}
              className="animate-spin"
            />
          )}

          {loading ? "Sending..." : "Send reset link"}
        </Button>
      </div>
    </div>
  );
}
