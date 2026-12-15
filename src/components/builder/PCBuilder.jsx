"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RotateCcw } from "lucide-react";

import ComponentSlot from "./ComponentSlot";
import ComponentSelector from "./ComponentSelector";
import BuildSummary from "./BuildSummary";
import CompatibilityPanel from "./CompatibilityPanel";
import AnalysisPanel from "./AnalysisPanel";
import AiBuildSummary from "./AiBuildSummary";
import FutureProofPanel from "./FutureProofPanel";
import AdvancedAiReport from "./AdvancedAiReport";
import BuildOptimizer from "./BuildOptimizer";
import BuildActions from "./BuildActions";
import BottleneckPanel from "./BottleneckPanel";
import Modal from "@/components/ui/Modal";
import { useBuilderWorkspace } from "./BuilderWorkspace";

import {
    componentSlots,
    createEmptyBuild,
    getGraphicsStatus
} from "@/lib/hardware/builder";

export default function PCBuilder({ initialPremiumAccess = "unavailable" }) {
    const params = useSearchParams();
    const buildId = params.get("buildId");
    return <BuilderEditor key={buildId ?? "new"} requestedBuildId={buildId}
        addCategory={params.get("addCategory")} addId={params.get("addId")}
        initialPremiumAccess={initialPremiumAccess} />;
}

function BuilderEditor({ requestedBuildId, addCategory, addId, initialPremiumAccess }) {
    const workspace = useBuilderWorkspace();
    const router = useRouter();
    const [initialDraft] = useState(() => {
        const draft = addId && workspace?.read();
        return draft?.requestedBuildId === requestedBuildId ? draft : null;
    });
    const [build, setBuild] = useState(() => initialDraft?.build ?? createEmptyBuild());
    const [buildName, setBuildName] = useState(initialDraft?.buildName ?? "Untitled build");
    const [restored, setRestored] = useState(!requestedBuildId || Boolean(initialDraft));
    const [loadError, setLoadError] = useState("");
    const [unavailable, setUnavailable] = useState(initialDraft?.unavailable ?? {});
    const [buildStatus, setBuildStatus] = useState(initialDraft?.buildStatus ?? "draft");
    const [analysisOptions, setAnalysisOptions] = useState(initialDraft?.analysisOptions ?? { resolution: "1080p", preset: "high" });
    const [activeSlot, setActiveSlot] = useState(null);
    const [integratedGraphics, setIntegratedGraphics] = useState(initialDraft?.integratedGraphics ?? null);
    const [catalogueCandidate, setCatalogueCandidate] = useState(null);
    const [catalogueError, setCatalogueError] = useState("");
    const [compatibilitySnapshot, setCompatibilitySnapshot] = useState(null);
    const graphics = getGraphicsStatus(build);
    const graphicsId = graphics.type === "integrated" ? graphics.id : null;
    const buildKey = componentSlots
        .map((slot) => build[slot.key] ? `${build[slot.key].id}x${build[slot.key].quantity ?? 1}` : "-")
        .join(":");
    const handleCompatibilityResult = useCallback((result) => {
        setCompatibilitySnapshot({ key: buildKey, result });
    }, [buildKey]);
    const compatibility = compatibilitySnapshot?.key === buildKey
        ? compatibilitySnapshot.result
        : null;
    const analysisComponents = Object.fromEntries(componentSlots.flatMap(({ key }) => {
        const component = build[key];
        const id = component?.id ?? unavailable[key];
        return id ? [[key, component?.quantity > 1 ? { id, quantity: component.quantity } : id]] : [];
    }));
    const analysisContextKey = JSON.stringify([build, integratedGraphics?.id === graphicsId ? integratedGraphics : null, compatibility]);

    useEffect(() => {
        if (!requestedBuildId || initialDraft) return;
        const controller = new AbortController();
        async function loadSavedBuild() {
            try {
                const response = await fetch(`/api/builds/${encodeURIComponent(requestedBuildId)}`, { signal: controller.signal, cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load build.");
                if (!controller.signal.aborted) {
                    setBuild({ ...createEmptyBuild(), ...data.components });
                    setUnavailable(data.unavailable ?? {});
                    setIntegratedGraphics(data.integratedGraphics ?? null);
                    setBuildName(data.saved.name);
                    setBuildStatus(data.saved.status);
                    setAnalysisOptions(data.saved.analysisOptions);
                    setRestored(true);
                }
            } catch (loadError) {
                if (!controller.signal.aborted) setLoadError(loadError.message);
            }
        }
        loadSavedBuild();
        return () => controller.abort();
    }, [requestedBuildId, initialDraft]);

    useEffect(() => {
        if (restored) workspace?.remember({ requestedBuildId, build, buildName, unavailable, buildStatus, analysisOptions, integratedGraphics });
    }, [workspace, restored, requestedBuildId, build, buildName, unavailable, buildStatus, analysisOptions, integratedGraphics]);

    const clearCatalogueSelection = useCallback(() => {
        const query = requestedBuildId ? "?" + new URLSearchParams({ buildId: requestedBuildId }) : "";
        router.replace("/builder" + query, { scroll: false });
    }, [router, requestedBuildId]);

    const catalogueSlot = componentSlots.find((slot) => slot.key === addCategory)?.key;
    useEffect(() => {
        if (!restored || !catalogueSlot || !addId || !/^[a-z0-9-]{1,150}$/.test(addId)) return;
        const controller = new AbortController();
        async function loadComponent() {
            try {
                const query = new URLSearchParams({ category: catalogueSlot, id: addId });
                const response = await fetch(`/api/hardware?${query}`, { signal: controller.signal, cache: "no-store" });
                const { item } = await response.json();
                if (!response.ok || item?.category !== catalogueSlot || item.id !== addId) throw new Error("This component is no longer available to add.");
                if (!controller.signal.aborted) {
                    setCatalogueError("");
                    setCatalogueCandidate(item);
                }
            } catch (failure) {
                if (!controller.signal.aborted) {
                    setCatalogueError(failure.message);
                    clearCatalogueSelection();
                }
            }
        }
        loadComponent();
        return () => controller.abort();
    }, [restored, catalogueSlot, addId, clearCatalogueSelection]);

    const replaceFromCatalogue = useCallback((item) => {
        setBuild((previous) => ({ ...previous, [item.category]: item }));
        setUnavailable((previous) => {
            const remaining = { ...previous };
            delete remaining[item.category];
            return remaining;
        });
        setCatalogueCandidate(null);
        clearCatalogueSelection();
    }, [clearCatalogueSelection]);

    const selectedCandidate = catalogueCandidate && catalogueCandidate.id === addId && catalogueCandidate.category === catalogueSlot
        ? catalogueCandidate : null;
    const occupied = selectedCandidate && (build[catalogueSlot] || unavailable[catalogueSlot]);
    useEffect(() => {
        if (!selectedCandidate || occupied) return;
        // Apply an empty-slot selection after the fetched candidate has been committed.
        const timer = setTimeout(() => replaceFromCatalogue(selectedCandidate), 0);
        return () => clearTimeout(timer);
    }, [selectedCandidate, occupied, replaceFromCatalogue]);

    useEffect(() => {
        const controller = new AbortController();

        if (!graphicsId || integratedGraphics?.id === graphicsId) {
            return () => controller.abort();
        }

        async function loadGraphics() {
            try {
                const params = new URLSearchParams({ category: "vgpu", id: graphicsId });
                const response = await fetch(`/api/hardware?${params}`, {
                    signal: controller.signal,
                    cache: "no-store"
                });

                if (!response.ok) {
                    return;
                }

                const data = await response.json();

                if (!controller.signal.aborted) {
                    setIntegratedGraphics(data.item);
                }
            } catch {
                // Missing graphics details must not stop the builder.
            }
        }

        loadGraphics();

        return () => controller.abort();
    }, [graphicsId, integratedGraphics?.id]);

    function selectComponent(component) {
        if (!activeSlot || component.category !== activeSlot.key) {
            return;
        }

        setBuild((previous) => ({
            ...previous,
            [activeSlot.key]: component
        }));
        clearUnavailable(activeSlot.key);
        setActiveSlot(null);
    }

    function removeComponent(category) {
        setBuild((previous) => ({ ...previous, [category]: null }));
        clearUnavailable(category);
    }

    function clearUnavailable(category) {
        setUnavailable(({ [category]: _removed, ...rest }) => rest);
    }

    function resetBuild() {
        setBuild(createEmptyBuild());
        setIntegratedGraphics(null);
        setActiveSlot(null);
    }

    function applyOptimizedBuild(components) {
        setBuild({ ...createEmptyBuild(), ...components });
        setUnavailable({});
        setCompatibilitySnapshot(null);
        setActiveSlot(null);
    }

    if (!restored) {
        return loadError
            ? <p role="alert" className="text-error">{loadError}</p>
            : <p role="status" className="text-secondary">Restoring saved build...</p>;
    }

    const ids = Object.fromEntries(componentSlots.map(({ key }) => [key, build[key]?.id ?? unavailable[key] ?? null]));

    return (
        <main className="mx-auto w-full max-w-[1440px]">
            {catalogueError && <p role="alert" className="mb-3 text-sm text-error">{catalogueError}</p>}
            {selectedCandidate && occupied && <Modal title="Replace selected component?"
                submitLabel="Replace component" onClose={() => { setCatalogueCandidate(null); clearCatalogueSelection(); }}
                onSubmit={() => replaceFromCatalogue(selectedCandidate)}>
                <p className="text-sm text-secondary">Use {selectedCandidate.name} in this slot? Other selections will be preserved.</p>
            </Modal>}
            <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold">PC Builder</h1>
                    <p className="mt-1 text-sm text-secondary">
                        {requestedBuildId ? `Editing ${buildName}` : "Select components to configure your PC."}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <BuildActions ids={ids} buildId={requestedBuildId} name={buildName} status={buildStatus}
                        analysisOptions={analysisOptions} unavailable={Object.keys(unavailable).length > 0}
                        onSaved={(saved) => { setBuildName(saved.name); setBuildStatus(saved.status); }} />
                    <button type="button" onClick={resetBuild} className="flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-sm hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-accent">
                        <RotateCcw size={15} /> Reset
                    </button>
                </div>
            </header>

            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
                <div className="min-w-0 space-y-5">
                    <div className="grid items-stretch gap-4 sm:grid-cols-2">
                    {componentSlots.map((slot) => (
                        <div key={slot.key}>
                        <ComponentSlot
                            key={slot.key}
                            label={slot.label}
                            component={build[slot.key]}
                            onSelect={() => setActiveSlot(slot)}
                            onRemove={() => removeComponent(slot.key)}
                        />
                        {unavailable[slot.key] && (
                            <p className="mt-2 text-sm text-warning">
                                Saved {slot.label.toLowerCase()} is unavailable ({unavailable[slot.key]}). Its ID is retained in drafts.
                                {" "}<button type="button" className="underline" onClick={() => clearUnavailable(slot.key)}>Remove saved selection</button>
                            </p>
                        )}
                        </div>
                    ))}
                    </div>
                    <BottleneckPanel build={build}
                        integratedGraphics={integratedGraphics?.id === graphicsId ? integratedGraphics : null}
                        compatibility={compatibility} />
                </div>

                <aside className="min-w-0 space-y-5">
                    <BuildSummary
                        build={build}
                        integratedGraphics={integratedGraphics?.id === graphicsId ? integratedGraphics : null}
                    />
                    <CompatibilityPanel
                        build={build}
                        onResultChange={handleCompatibilityResult}
                    />
                </aside>
            </div>

            <div className="mt-5">
                <AnalysisPanel
                    build={build}
                    integratedGraphics={integratedGraphics?.id === graphicsId ? integratedGraphics : null}
                    compatibility={compatibility}
                        resolution={analysisOptions.resolution}
                        preset={analysisOptions.preset}
                        quantities={Object.fromEntries(Object.entries(build).map(([category, item]) => [category, item?.quantity ?? 1]))}
                        onResolutionChange={(resolution) => setAnalysisOptions((current) => ({ ...current, resolution }))}
                        onPresetChange={(preset) => setAnalysisOptions((current) => ({ ...current, preset }))}
                />
            </div>

            <AiBuildSummary
                components={analysisComponents}
                preferences={analysisOptions}
                contextKey={analysisContextKey}
            />
            <FutureProofPanel
                components={analysisComponents}
                preferences={analysisOptions}
                contextKey={analysisContextKey}
                initialAccess={initialPremiumAccess}
            />
            <AdvancedAiReport
                components={analysisComponents}
                preferences={analysisOptions}
                contextKey={analysisContextKey}
                initialAccess={initialPremiumAccess}
            />
            <BuildOptimizer
                initialAccess={initialPremiumAccess}
                components={build}
                build={build}
                preferences={analysisOptions}
                contextKey={analysisContextKey}
                onApply={applyOptimizedBuild}
            />

            {activeSlot && (
                <ComponentSelector
                    key={activeSlot.key}
                    category={activeSlot.key}
                    label={activeSlot.label}
                    onSelect={selectComponent}
                    onClose={() => setActiveSlot(null)}
                />
            )}
        </main>
    );
}
