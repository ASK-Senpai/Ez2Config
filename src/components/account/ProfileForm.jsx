"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import Input from "@/components/ui/Input";
import Button from "@/components/ui/Button";

export default function ProfileForm({ user }) {
  const router = useRouter();

  const [name, setName] = useState(user.name);
  const [savedName, setSavedName] = useState(user.name);

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const hasChanges = name.trim() !== savedName;

  async function handleSubmit(event) {
    event.preventDefault();

    if (loading || !hasChanges || !name.trim()) {
      return;
    }

    setLoading(true);
    setSuccess("");
    setError("");

    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          displayName: name.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to update profile."
        );
      }

      setName(data.profile.name);
      setSavedName(data.profile.name);

      setSuccess("Profile updated successfully.");

      router.refresh();
    } catch (error) {
      setError(
        error.message || "Unable to update profile."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-5"
      aria-busy={loading}
    >
      <Input
        label="Display name"
        name="displayName"
        value={name}
        autoComplete="name"
        onChange={(event) => {
          setName(event.target.value);
          setSuccess("");
          setError("");
        }}
        maxLength={80}
        required
        disabled={loading}
      />

      <Input
        id="account-email"
        label="Email address"
        type="email"
        value={user.email}
        readOnly
        disabled
      />

      <p className="text-xs text-muted">
        Your email address cannot be changed here.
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

      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={
            loading ||
            !hasChanges ||
            !name.trim()
          }
        >
          {loading && (
            <Loader2
              size={16}
              className="animate-spin"
            />
          )}

          {loading ? "Saving..." : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
