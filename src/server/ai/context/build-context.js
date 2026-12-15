import "server-only";

import { getSession } from "@/server/auth/session";
import { buildRepository } from "@/server/repositories/build.repository";
import { firestoreHardware, hardwareProvider } from "@/server/repositories/hardware.repository";
import { getSelectedHardwareById } from "@/server/services/hardware.service";
import { getCpuSupport } from "@/server/services/compatibility.service";
import { checkCompatibility } from "@/lib/hardware/compatibility";
import { HARDWARE_SCHEMA_VERSION } from "@/lib/hardware/schema";

import { AiError } from "../errors";
import { canonicalJson, fingerprint } from "../fingerprint";
import { normalizePreferences, normalizeSelections, validateContextRequest } from "./context-validation";
import { buildForAnalysis, compactValue, componentContext } from "./hardware-context";
import { analysisContext } from "./analysis-context";

const contextVersion = 3;
const byteLimits = { summary: 6500, detailed: 17_000 };

async function loadHardware(selections) {
  if (Object.keys(selections).length === 0) {
    return { resolved: [], records: {}, integratedGraphics: null, cpuSupport: null };
  }
  const catalogue = hardwareProvider() === "firestore" ? await firestoreHardware.getCatalogueMetadata() : null;
  const resolved = await Promise.all(Object.entries(selections).map(async ([category, { id }]) =>
    [category, await getSelectedHardwareById(category, id, catalogue)]
  ));
  const records = Object.fromEntries(resolved.filter(([, record]) => record));
  const cpu = records.cpu?.specifications;
  const integratedGraphics = !selections.gpu && cpu?.hasIntegratedGraphics === true && cpu.integratedGraphicsId
    ? await getSelectedHardwareById("vgpu", cpu.integratedGraphicsId, catalogue) : null;
  const cpuSupport = records.cpu && records.motherboard
    ? await getCpuSupport(records.cpu.id, records.motherboard.id, catalogue) : null;
  return { resolved, records, integratedGraphics, cpuSupport };
}

export async function buildHardwareAnalysisContext(request) {
  const session = await getSession();
  if (!session?.uid) throw new AiError("authentication_required");
  const projection = validateContextRequest(request);
  const detailed = projection === "detailed";

  const saved = request.savedBuildId ? await buildRepository.get(session.uid, request.savedBuildId) : null;
  if (request.savedBuildId && !saved) throw new AiError("build_not_found");

  const selections = normalizeSelections(saved ? saved.components : request.components);
  const preferences = normalizePreferences(request.preferences, saved?.analysisOptions);
  const hardware = await loadHardware(selections).catch(() => { throw new AiError("hardware_unavailable"); });
  const { resolved, records, integratedGraphics, cpuSupport } = hardware;
  const quantities = Object.fromEntries(Object.entries(selections).map(([category, item]) => [category, item.quantity]));
  const build = buildForAnalysis(records, quantities);
  const compatibility = checkCompatibility(build, cpuSupport, quantities);
  const graphics = records.gpu ? "dedicated" : selections.gpu ? "unavailable"
    : integratedGraphics ? "integrated" : records.cpu?.specifications?.hasIntegratedGraphics === true
      ? "integrated-profile-unavailable" : "unavailable";
  const complete = compatibility.complete && ["dedicated", "integrated"].includes(graphics);
  const missing = [...compatibility.missing];
  if (!["dedicated", "integrated"].includes(graphics)) missing.push("usableGraphics");

  const validation = {
    complete,
    compatibility: compatibility.status === "incompatible" ? "incompatible"
      : !complete ? "incomplete"
        : compatibility.issues.some(({ severity }) => severity === "unverified") ? "unverified" : compatibility.status,
    missing,
    issues: [
      ...resolved.filter(([, record]) => !record).map(([category]) => ({
        severity: "unverified", code: "HARDWARE_RECORD_UNAVAILABLE", category, id: selections[category].id,
      })),
      ...compatibility.issues.map(({ severity, code, message }) => ({
        severity, code, ...(detailed ? { message: compactValue(message) } : {}),
      })),
    ],
    cpuSupport: cpuSupport && {
      status: cpuSupport.status,
      ...(detailed ? {
        minimumBiosVersions: compactValue(cpuSupport.minimumBiosVersions),
        revisions: cpuSupport.revisionRequirements.slice(0, 8).map(({ boardRevision, minimumBios }) => ({
          boardRevision: compactValue(boardRevision), minimumBios: compactValue(minimumBios),
        })),
      } : {}),
    },
  };
  if (graphics === "integrated-profile-unavailable") {
    validation.issues.push({ severity: "unverified", code: "INTEGRATED_GRAPHICS_PROFILE_UNAVAILABLE" });
  }

  const allRecords = integratedGraphics ? { ...records, vgpu: integratedGraphics } : records;
  const components = Object.fromEntries(Object.entries(allRecords).map(([category, record]) =>
    [category, componentContext(record, quantities[category] ?? 1, detailed)]
  ));
  const { analysis, pricing, observations } = analysisContext({
    build, records, integratedGraphics, quantities, compatibility, preferences, complete, detailed, now: Date.now(),
  });

  const buildInputs = {
    selections,
    integratedGraphicsId: integratedGraphics?.id ?? null,
    specificationFingerprint: fingerprint(Object.fromEntries(Object.entries(allRecords).map(([category, record]) => [
      category, (detailed ? components[category] : componentContext(record, quantities[category] ?? 1, true)).specifications,
    ]))),
    benchmarkFingerprint: fingerprint(Object.fromEntries(Object.entries(allRecords)
      .filter(([category]) => ["cpu", "gpu", "vgpu"].includes(category))
      .map(([category, record]) => [
        category, (detailed ? components[category] : componentContext(record, 1, true)).benchmarks,
      ]))),
    cpuSupport: cpuSupport && {
      status: cpuSupport.status,
      bios: (cpuSupport.minimumBiosVersions ?? []).slice().sort(),
      revisions: (cpuSupport.revisionRequirements ?? []).map(({ boardRevision, minimumBios }) =>
        [boardRevision ?? null, minimumBios ?? null]).sort((left, right) =>
        canonicalJson(left).localeCompare(canonicalJson(right))),
    },
  };
  const hardwareContext = {
    contextVersion, schemaVersion: HARDWARE_SCHEMA_VERSION, projection, graphics, components, pricing,
  };
  if (analysis.power.status === "insufficient") {
    validation.issues.push({ severity: "warning", code: "PSU_BELOW_ESTIMATED_LOAD" });
  }
  const dataQuality = {
    missingBenchmarks: Object.entries(components).flatMap(([category, component]) =>
      Object.entries(component.benchmarks ?? {})
        .filter(([, benchmark]) => benchmark.rating === null)
        .map(([metric]) => category + "." + metric)),
    missingPrices: pricing.missingPriceCategories,
  };
  const analysisInputs = { preferences, validation, analysis, dataQuality };
  const freshness = { prices: observations };
  const context = { hardware: hardwareContext, analysis: analysisInputs };
  if (Buffer.byteLength(canonicalJson(context)) > byteLimits[projection]) throw new AiError("context_too_large");

  return {
    context,
    fingerprint: fingerprint({ buildInputs, hardwareContext, analysisInputs }),
    generationInputs: { buildInputs, hardwareContext, analysisInputs, freshness },
  };
}
