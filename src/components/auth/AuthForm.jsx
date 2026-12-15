"use client";

import { useState } from "react";
import Link from "next/link";

import Input from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import PasswordInput from "@/components/ui/PasswordInput";

import {
  loginWithEmail,
  registerWithEmail,
  loginWithGoogle,
} from "@/lib/firebase/auth";

function getErrorMessage(error) {
  switch (error.code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";

    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "Incorrect email or password.";

    case "auth/email-already-in-use":
      return "Unable to register. Try logging in instead.";

    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "Your password does not meet the required criteria.";

    case "auth/too-many-requests":
      return "Too many attempts. Please try again later.";

    case "auth/popup-closed-by-user":
      return "Google sign-in was cancelled.";

    case "auth/popup-blocked":
      return "Please allow popups and try again.";

    case "auth/network-request-failed":
      return "Network error. Check your internet connection.";

    case "auth/account-exists-with-different-credential":
      return "Please sign in using your original sign-in method.";

    default:
      return "Authentication failed. Please try again.";
  }
}

export default function AuthForm({ mode = "login", next }) {
  const destination = next === "upgrade" ? "/settings?upgrade=1#billing"
    : next === "billing" ? "/settings#billing" : next === "compare" ? "/compare" : "/dashboard";
  const isRegister = mode === "register";

  const [loading, setLoading] = useState(null);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();

    if (loading) return;

    setError("");

    const formData = new FormData(event.currentTarget);

    const email = formData.get("email").trim();
    const password = formData.get("password");

    const name = isRegister
      ? formData.get("name").trim()
      : "";

    if (isRegister && !name) {
      setError("Please enter your name.");
      return;
    }

    if (
      isRegister &&
      password !== formData.get("confirmPassword")
    ) {
      setError("Passwords do not match.");
      return;
    }

    setLoading("email");

    try {
      if (isRegister) {
        await registerWithEmail(name, email, password);
      } else {
        await loginWithEmail(email, password);
      }

      window.location.replace(destination);
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
      setLoading(null);
    }
  }

  async function handleGoogleLogin() {
    if (loading) return;

    setError("");
    setLoading("google");

    try {
      await loginWithGoogle();

      window.location.replace(destination);
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="w-full max-w-sm">

      {/* Heading */}
      <div className="mb-8">
        <h1 className="text-3xl font-medium tracking-tight">
          {isRegister
            ? "Create your account"
            : "Log in to EZConfig"}
        </h1>

        <p className="mt-3 text-sm text-secondary leading-relaxed">
          {isRegister
            ? "Start planning your next PC build."
            : "Access your account and saved builds."}
        </p>
      </div>

      {/* Google authentication */}
      <Button
        variant="outline"
        className="w-full"
        onClick={handleGoogleLogin}
        disabled={Boolean(loading)}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 48 48"
          aria-hidden="true"
        >
          <path
            fill="#4285F4"
            d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.5 9.5 0 0 1-4.1 6.3v5.1h6.7c3.9-3.6 6-8.8 6-15.1z"
          />
          <path
            fill="#34A853"
            d="M24 44c5.5 0 10.1-1.8 13.5-4.4l-6.7-5.1c-1.8 1.2-4.1 1.9-6.8 1.9-5.3 0-9.8-3.6-11.4-8.4H5.7v5.3A20 20 0 0 0 24 44z"
          />
          <path
            fill="#FBBC05"
            d="M12.6 28a12 12 0 0 1 0-8V14.7H5.7a20 20 0 0 0 0 18.6z"
          />
          <path
            fill="#EA4335"
            d="M24 11.6c3 0 5.6 1 7.7 3l5.8-5.8A19.3 19.3 0 0 0 24 4 20 20 0 0 0 5.7 14.7l6.9 5.3c1.6-4.8 6.1-8.4 11.4-8.4z"
          />
        </svg>

        {loading === "google"
          ? "Connecting..."
          : "Continue with Google"}
      </Button>

      {/* Separator */}
      <div className="flex items-center gap-4 my-6">
        <div className="flex-1 h-px bg-border" />

        <span className="text-xs text-muted">
          or continue with email
        </span>

        <div className="flex-1 h-px bg-border" />
      </div>

      {/* Authentication form */}
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-5"
      >
        {isRegister && (
          <Input
            label="Full name"
            name="name"
            placeholder="Your name"
            autoComplete="name"
            maxLength={100}
            required
            disabled={Boolean(loading)}
          />
        )}

        <Input
          label="Email address"
          name="email"
          type="email"
          placeholder="name@example.com"
          autoComplete="email"
          required
          disabled={Boolean(loading)}
        />

        <PasswordInput
          label="Password"
          name="password"
          placeholder="Enter your password"
          autoComplete={
            isRegister
              ? "new-password"
              : "current-password"
          }
          minLength={isRegister ? 8 : undefined}
          required
          disabled={Boolean(loading)}
        />

        {/* Forgot password — login only */}
        {!isRegister && (
          <div className="flex justify-end -mt-2">
            <Link
              href="/forgot-password"
              className="text-xs text-accent hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        )}

        {/* Confirm password — registration only */}
        {isRegister && (
          <PasswordInput
            label="Confirm password"
            name="confirmPassword"
            placeholder="Confirm your password"
            autoComplete="new-password"
            minLength={8}
            required
            disabled={Boolean(loading)}
          />
        )}

        {/* Error message */}
        {error && (
          <p
            role="alert"
            className="
              text-sm text-error
              border border-error/30
              bg-error/5 rounded-md p-3
            "
          >
            {error}
          </p>
        )}

        {/* Submit button */}
        <Button
          type="submit"
          className="w-full"
          disabled={Boolean(loading)}
        >
          {loading === "email"
            ? isRegister
              ? "Creating account..."
              : "Logging in..."
            : isRegister
              ? "Create account"
              : "Log in"}
        </Button>
      </form>

      {/* Switch authentication mode */}
      <p className="mt-6 text-center text-sm text-secondary">
        {isRegister
          ? "Already have an account? "
          : "Don't have an account? "}

        <Link
          href={(isRegister ? "/login" : "/register") + (next === "upgrade" ? "?next=upgrade" : next === "billing" ? "?next=billing" : next === "compare" ? "?next=compare" : "")}
          className="text-accent hover:underline"
        >
          {isRegister ? "Log in" : "Sign up"}
        </Link>
      </p>

    </div>
  );
}
