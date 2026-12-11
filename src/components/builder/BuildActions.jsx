"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import Modal, { modalButton } from "@/components/ui/Modal";

export default function BuildActions({ ids, buildId, name, status, analysisOptions, unavailable, onSaved }) {
    const [action, setAction] = useState(null);
    const [warnings, setWarnings] = useState([]);
    const [notice, setNotice] = useState("");
    const router = useRouter();

    function open(next) {
        setNotice("");
        setWarnings([]);
        setAction(next);
    }

    async function save(form) {
        const nextName = String(form.get("name")).trim();
        if (!nextName || nextName.length > 80) throw new Error("Enter a name between 1 and 80 characters.");
        const editing = buildId && !action.asNew;
        const response = await fetch(editing ? `/api/builds/${encodeURIComponent(buildId)}` : "/api/builds", {
            method: editing ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name: nextName,
                status: action.status,
                components: ids,
                analysisOptions,
                acknowledgeWarnings: form.get("acknowledge") === "on"
            })
        });
        const data = await response.json();
        if (response.status === 422 && data.requiresAcknowledgement) {
            setWarnings(data.warnings);
            return;
        }
        if (!response.ok) throw new Error(data.error ?? "Unable to save build.");
        setAction(null);
        setNotice("Build saved.");
        if (data.build.id !== buildId) router.replace(`/builder?buildId=${data.build.id}`);
        router.refresh();
        onSaved?.(data.build);
    }

    return (
        <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={modalButton} onClick={() => open({ status, label: buildId ? "Save Changes" : "Save Draft" })}>
                {buildId ? "Save Changes" : "Save Draft"}
            </button>
            {buildId && status === "completed" && <button type="button" className={modalButton} onClick={() => open({ status: "draft", label: "Save Draft" })}>Save Draft</button>}
            {buildId && <button type="button" className={modalButton} disabled={unavailable}
                onClick={() => open({ status: "draft", label: "Save as New Build", asNew: true })}>Save as New Build</button>}
            <button type="button" disabled={unavailable} className={`${modalButton} bg-accent font-medium text-black`}
                onClick={() => open({ status: "completed", label: "Complete Build" })}>Complete Build</button>
            {notice && <p role="status" className="text-sm text-accent">{notice}</p>}
            {action && (
                <Modal title={action.label} submitLabel={action.label} onClose={() => setAction(null)} onSubmit={save}>
                    <label className="block text-sm" htmlFor="save-build-name">Build name</label>
                    <input id="save-build-name" name="name" autoFocus required maxLength={80} defaultValue={name}
                        className="w-full rounded-md border border-border bg-background p-2 focus-visible:outline-2 focus-visible:outline-accent" />
                    {warnings.length > 0 && (
                        <div className="space-y-3 text-sm">
                            <ul className="list-disc space-y-1 pl-5 text-warning">{warnings.map(({ code, message }) => <li key={code}>{message}</li>)}</ul>
                            <label className="flex items-start gap-2"><input name="acknowledge" type="checkbox" required />I acknowledge these compatibility warnings.</label>
                        </div>
                    )}
                </Modal>
            )}
        </div>
    );
}

