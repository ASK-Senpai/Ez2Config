"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Info, ShieldCheck, XCircle } from "lucide-react";

import { checkCompatibility } from "@/lib/hardware/compatibility";

const statusStyles = {
    compatible: {
        label: "Compatible — checked items only",
        color: "text-accent",
        Icon: ShieldCheck
    },
    warning: {
        label: "Compatibility warnings",
        color: "text-warning",
        Icon: AlertTriangle
    },
    incompatible: {
        label: "Compatibility issues",
        color: "text-error",
        Icon: XCircle
    },
    unverified: {
        label: "Verification required",
        color: "text-warning",
        Icon: Info
    },
    incomplete: {
        label: "Incomplete build",
        color: "text-secondary",
        Icon: Info
    }
};

function issueMessage(issue) {
    if (issue.code !== "BIOS_CHECK") return issue.message;

    const details = issue.message.match(/\((.*)\)/)?.[1];
    if (!details) return "Verify the motherboard revision and installed BIOS before installation.";

    const requirements = details.split(", ").map((item) => {
        const match = item.match(/^(.*?):\s*BIOS\s+(.+)$/);
        return match ? `${match[1]}: ${match[2]}` : item.replace(/^BIOS\s+/, "Any revision: ");
    });

    return `Minimum BIOS by revision: ${requirements.join("; ")}. Verify the motherboard revision and installed BIOS.`;
}

export default function CompatibilityPanel({ build, onResultChange }) {
    const [verification, setVerification] = useState(null);
    const cpuId = build.cpu?.id;
    const motherboardId = build.motherboard?.id;
    const pairKey = cpuId && motherboardId ? `${cpuId}:${motherboardId}` : null;

    useEffect(() => {
        if (!cpuId || !motherboardId) {
            return;
        }

        const controller = new AbortController();

        async function verifySupport() {
            const params = new URLSearchParams({ cpu: cpuId, motherboard: motherboardId });

            try {
                const response = await fetch(`/api/hardware/compatibility?${params}`, {
                    signal: controller.signal,
                    cache: "no-store"
                });

                if (!response.ok) {
                    throw new Error("Verification failed");
                }

                const data = await response.json();

                if (!controller.signal.aborted) {
                    setVerification({ key: pairKey, data });
                }
            } catch {
                if (!controller.signal.aborted) {
                    setVerification({ key: pairKey, data: { status: "unverified" } });
                }
            }
        }

        verifySupport();
        return () => controller.abort();
    }, [cpuId, motherboardId, pairKey]);

    const support = pairKey && verification?.key === pairKey
        ? verification.data
        : null;
    const result = useMemo(
        () => checkCompatibility(build, support),
        [build, support]
    );

    useEffect(() => {
        onResultChange?.(result);
    }, [onResultChange, result]);

    const style = statusStyles[result.status];
    const StatusIcon = style.Icon;
    const selectedCount = Object.values(build).filter(Boolean).length;
    const issueGroups = [
        { title: "Critical incompatibilities", severity: "error", color: "text-error", Icon: XCircle },
        { title: "Warnings", severity: "warning", color: "text-warning", Icon: AlertTriangle },
        { title: "Unverified", severity: "unverified", color: "text-secondary", Icon: Info }
    ].map((group) => ({
        ...group,
        issues: result.issues.filter((issue) => issue.severity === group.severity)
    })).filter((group) => group.issues.length > 0);

    return (
        <section className="rounded-lg border border-border bg-surface p-5">
            <h2 className="text-lg font-semibold">Compatibility</h2>

            {selectedCount === 0 ? (
                <p className="mt-3 text-sm text-muted">
                    Select components to check compatibility.
                </p>
            ) : (
                <>
                    <div className={`mt-3 flex items-center gap-2 text-sm font-medium ${style.color}`}>
                        <StatusIcon size={18} />
                        {style.label}
                    </div>

                    {pairKey && !support && (
                        <p className="mt-2 text-xs text-secondary">
                            Verifying motherboard CPU support...
                        </p>
                    )}

                    {!result.complete && (
                        <p className="mt-2 text-xs text-secondary">
                            Required components are still missing.
                        </p>
                    )}

                    <div className="mt-4 space-y-4">
                        {issueGroups.map((group) => (
                            <section key={group.severity}>
                                <h3 className={`mb-2 text-xs font-medium ${group.color}`}>{group.title}</h3>
                                <div className="space-y-2">
                                    {group.issues.map((issue) => (
                                        <div key={issue.code} className={`flex items-start gap-2 text-xs ${group.color}`}>
                                            <group.Icon size={14} className="mt-0.5 shrink-0" />
                                            <p>{issueMessage(issue)}</p>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        ))}
                    </div>

                    {result.passed.length > 0 && (
                        <details className="mt-4 border-t border-border pt-3">
                            <summary className="cursor-pointer text-xs text-secondary">
                                {result.passed.length} checks passed
                            </summary>
                            <div className="mt-3 space-y-2">
                                {result.passed.map((item) => (
                                    <div key={item.code} className="flex items-start gap-2 text-xs text-accent">
                                        <ShieldCheck size={14} className="shrink-0" />
                                        <p>{item.message}</p>
                                    </div>
                                ))}
                            </div>
                        </details>
                    )}

                    <p className="mt-4 text-xs text-muted">
                        Case clearance, cooling and complete electrical compatibility are outside the current checks.
                    </p>
                </>
            )}
        </section>
    );
}
