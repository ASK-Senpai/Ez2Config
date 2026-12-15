import { Suspense } from "react";
import { UserRound, Shield } from "lucide-react";

import ProfileForm from "@/components/account/ProfileForm";
import PasswordResetButton from "@/components/account/PasswordResetButton";
import BillingPanel from "@/components/account/BillingPanel";
import { getBillingStatus } from "@/server/billing/entitlements";
import { getCheckoutConfiguration } from "@/server/billing/config";
import { business } from "@/lib/config/business";

import {
  getUserProfile,
} from "@/server/services/user.service";

export const metadata = {
  title: "Settings | EZConfig",
  description: "Manage your EZConfig account.",
};

async function SettingsContent({ searchParams }) {
  const user = await getUserProfile();
  const [billing, configuration, query] = await Promise.all([
    getBillingStatus(user.uid).catch(() => null),
    getCheckoutConfiguration(),
    searchParams,
  ]);

  return (
    <div className="max-w-3xl">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold">
          Account settings
        </h1>

        <p className="mt-2 text-sm text-secondary">
          Manage your profile and account security.
        </p>
      </div>

      <div className="flex flex-col gap-6">
        <BillingPanel
          key={user.uid + ":" + configuration.mode}
          initialStatus={billing}
          startUpgrade={query?.upgrade === "1"}
          configuration={configuration}
          brandName={business.name}
        />

        <section className="rounded-lg border border-border bg-surface">

          <div className="flex items-center gap-3 border-b border-border p-5">
            <UserRound
              size={20}
              className="shrink-0 text-secondary"
            />

            <div>
              <h2 className="font-medium">
                Profile information
              </h2>

              <p className="mt-1 text-sm text-secondary">
                Update your personal information.
              </p>
            </div>
          </div>

          <div className="p-5 md:p-6">
            <ProfileForm
              user={{
                name: user.name,
                email: user.email,
              }}
            />
          </div>

        </section>

        <section className="rounded-lg border border-border bg-surface">

          <div className="flex items-center gap-3 border-b border-border p-5">
            <Shield
              size={20}
              className="shrink-0 text-secondary"
            />

            <div>
              <h2 className="font-medium">
                Account security
              </h2>

              <p className="mt-1 text-sm text-secondary">
                Manage your account password.
              </p>
            </div>
          </div>

          <div className="p-5 md:p-6">
            <PasswordResetButton email={user.email} />
          </div>

        </section>

      </div>
    </div>
  );
}

export default function SettingsPage({ searchParams }) {
  return (
    <Suspense
      fallback={
        <p className="text-sm text-secondary">
          Loading account settings...
        </p>
      }
    >
      <SettingsContent searchParams={searchParams} />
    </Suspense>
  );
}
