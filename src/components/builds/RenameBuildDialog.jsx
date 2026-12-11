"use client";

import Modal from "@/components/ui/Modal";

export default function RenameBuildDialog({ build, onClose, onSaved }) {
    async function rename(form) {
        const name = String(form.get("name")).trim();
        if (!name || name.length > 80) throw new Error("Enter a name between 1 and 80 characters.");
        const response = await fetch(`/api/builds/${encodeURIComponent(build.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Unable to rename build.");
        onSaved(data.build);
    }

    return (
        <Modal title="Rename build" submitLabel="Save Changes" onClose={onClose} onSubmit={rename}>
            <label className="block text-sm" htmlFor="rename-build-name">Build name</label>
            <input id="rename-build-name" name="name" autoFocus required maxLength={80} defaultValue={build.name}
                className="w-full rounded-md border border-border bg-background p-2 focus-visible:outline-2 focus-visible:outline-accent" />
        </Modal>
    );
}

