import { Suspense } from "react";

import { requireAuth } from "@/server/auth/requireAuth";
import DashboardShell from "@/components/dashboard/DashboardShell";

async function ProtectedContent({ children }) {
  const user = await requireAuth();

  const safeUser = {
    name: user.name || "User",
    email: user.email || "",
  };

  return (
    <DashboardShell user={safeUser}>
      {children}
    </DashboardShell>
  );
}

export default function ProtectedLayout({ children }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <p className="text-sm text-secondary">
            Loading workspace...
          </p>
        </div>
      }
    >
      <ProtectedContent>
        {children}
      </ProtectedContent>
    </Suspense>
  );
}