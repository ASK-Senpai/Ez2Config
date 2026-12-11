"use client";

import { createContext, useContext, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";

const BuilderContext = createContext(null);

export function BuilderWorkspace({ children }) {
    const current = useRef(null);
    const workspace = useMemo(() => ({
        read: () => current.current,
        remember: (draft) => { current.current = draft; }
    }), []);
    return <BuilderContext.Provider value={workspace}>{children}</BuilderContext.Provider>;
}

export function useBuilderWorkspace() {
    return useContext(BuilderContext);
}

export function AddToBuild({ category, id }) {
    const router = useRouter();
    const workspace = useBuilderWorkspace();
    function add() {
        const query = new URLSearchParams({ addCategory: category, addId: id });
        const draft = workspace?.read();
        if (draft?.requestedBuildId) query.set("buildId", draft.requestedBuildId);
        router.push("/builder?" + query);
    }

    return <button type="button" onClick={add}
        className="rounded-md border border-accent px-3 py-2 text-sm text-accent hover:bg-surface-elevated">
        Add to Build
    </button>;
}
