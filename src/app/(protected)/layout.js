import { Suspense } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import { BuilderWorkspace } from "@/components/builder/BuilderWorkspace";

import {
  getUserProfile,
} from "@/server/services/user.service";

async function ProtectedContent({ children }) {
  const user = await getUserProfile();

  const safeUser = {
    name: user.name || "User",
    email: user.email || "",
  };

  return (
    <DashboardShell user={safeUser}>
      <BuilderWorkspace>{children}</BuilderWorkspace>
    </DashboardShell>
  );
}

export default function ProtectedLayout({ children }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-background">
          <p className="text-sm text-secondary">
            Loading...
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
