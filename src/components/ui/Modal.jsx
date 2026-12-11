"use client";

import { useEffect, useId, useRef, useState } from "react";

export const modalButton = "rounded-md border border-border px-4 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50";

export default function Modal({ title, children, onClose, onSubmit, submitLabel, destructive = false }) {
    const ref = useRef(null);
    const pending = useRef(false);
    const titleId = useId();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const dialog = ref.current;
        dialog.showModal();
        return () => dialog.close();
    }, []);

    async function submit(event) {
        event.preventDefault();
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        setError("");
        try {
            await onSubmit(new FormData(event.currentTarget));
        } catch (reason) {
            setError(reason.message);
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }

    return (
        <dialog ref={ref} aria-labelledby={titleId} onCancel={(event) => {
            event.preventDefault();
            if (!pending.current) onClose();
        }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-5 text-foreground backdrop:bg-black/70">
            <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
            <form onSubmit={submit} aria-busy={busy} className="mt-4 space-y-4">
                <fieldset disabled={busy} className="space-y-3">{children}</fieldset>
                {error && <p role="alert" className="text-sm text-error">{error}</p>}
                <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" disabled={busy} onClick={onClose} className={modalButton}>Cancel</button>
                    <button type="submit" disabled={busy} className={`${modalButton} ${destructive ? "bg-error text-black" : "bg-accent text-black"}`}>
                        {busy ? "Working..." : submitLabel}
                    </button>
                </div>
            </form>
        </dialog>
    );
}

