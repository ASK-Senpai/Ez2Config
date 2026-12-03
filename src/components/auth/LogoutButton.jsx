"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import { logout } from "@/lib/firebase/auth";

export default function LogoutButton({
  className = "",
  variant = "outline",
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    if (loading) return;

    setLoading(true);
    setError("");

    try {
      await logout();

      window.location.replace("/login");
    } catch {
      setError("Unable to log out. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div>
      <Button
        variant={variant}
        className={className}
        onClick={handleLogout}
        disabled={loading}
      >
        {loading ? "Logging out..." : "Log out"}
      </Button>

      {error && (
        <p role="alert" className="mt-2 text-xs text-error">
          {error}
        </p>
      )}
    </div>
  );
}