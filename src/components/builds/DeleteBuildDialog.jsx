"use client";

import Modal from "@/components/ui/Modal";

export default function DeleteBuildDialog({ build, onClose, onDeleted }) {
    async function remove() {
        const response = await fetch(`/api/builds/${encodeURIComponent(build.id)}`, { method: "DELETE" });
        const data = await response.json();
        if (!response.ok || data.success !== true) throw new Error(data.error ?? "Unable to delete build.");
        onDeleted(build.id);
    }

    return (
        <Modal title="Delete build" submitLabel="Delete Build" destructive onClose={onClose} onSubmit={remove}>
            <p className="break-words text-sm text-secondary">Delete <strong className="text-foreground">{build.name}</strong>? This action is permanent.</p>
        </Modal>
    );
}

