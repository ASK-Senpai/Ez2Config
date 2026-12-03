import { Suspense } from "react";
import { Cpu } from "lucide-react";

import { requireAuth } from "@/server/auth/requireAuth";

export const metadata = {
  title: "PC Builder | EZConfig",
};

async function BuilderContent() {
  await requireAuth();

  return (
    <div className="max-w-6xl mx-auto">

      <h2 className="text-3xl font-medium tracking-tight">
        PC Builder
      </h2>

      <p className="mt-3 text-sm text-secondary">
        Select hardware and configure your next PC.
      </p>

      <div className="
        mt-8 min-h-80
        flex flex-col items-center justify-center
        border border-border rounded-lg
      ">
        <Cpu
          size={36}
          strokeWidth={1.4}
          className="text-accent mb-5"
        />

        <h3 className="text-lg font-medium">
          PC configuration workspace
        </h3>

        <p className="mt-2 text-sm text-secondary">
          Component selection is under development.
        </p>
      </div>

    </div>
  );
}

export default function BuilderPage() {
  return (
    <Suspense
      fallback={
        <p className="text-sm text-secondary">
          Loading builder...
        </p>
      }
    >
      <BuilderContent />
    </Suspense>
  );
}