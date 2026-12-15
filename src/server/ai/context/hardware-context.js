import "server-only";

import { createSpecificationTemplate } from "@/lib/hardware/schema";
import { isPositive } from "@/lib/hardware/analysis/common";
import { resolveBenchmark } from "@/lib/hardware/analysis/ratings";

const summarySpecs = {
  cpu: ["cores", "threads", "socket", "hasIntegratedGraphics"],
  gpu: ["vramGB", "memoryType", "boardPowerWatts"],
  motherboard: ["chipset", "socket", "memoryType"],
  ram: ["memoryType", "speedMTs"],
  storage: ["storageType", "interface"],
  psu: ["wattage", "efficiencyRating"],
  vgpu: ["architecture", "sharedMemory"],
};

export function compactValue(value) {
  if (typeof value === "string") return value.trim().slice(0, 160) || null;
  if (typeof value === "boolean" || Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.length ? value.slice(0, 12).map(compactValue) : null;
  return null;
}

function slots(value) {
  return Array.isArray(value) && value.length ? value.slice(0, 12).map((slot) => ({
    interfaces: compactValue(slot?.interfaces),
    formFactors: compactValue(slot?.formFactors),
    pcieGeneration: compactValue(slot?.pcieGeneration),
    pcieLanes: compactValue(slot?.pcieLanes),
  })) : null;
}

export function componentContext(record, quantity, detailed) {
  const { category, specifications: raw } = record;
  const keys = detailed
    ? Object.keys(createSpecificationTemplate(category)).filter((key) => !["supportedCpuIds", "cpuSupportListUrl"].includes(key))
    : summarySpecs[category];
  const specifications = Object.fromEntries(keys.map((key) => {
    if (key === "m2Slots") return [key, slots(raw?.m2Slots)];
    if (key === "connectors") {
      const fields = Object.keys(createSpecificationTemplate(category).connectors);
      return [key, raw?.connectors ? Object.fromEntries(fields.map((field) => [field, compactValue(raw.connectors[field])])) : null];
    }
    return [key, compactValue(raw?.[key])];
  }));
  const component = { id: record.id, model: compactValue(record.model ?? record.name), quantity, specifications };
  if (detailed) {
    component.brand = compactValue(record.brand);
    component.launchYear = Number.isInteger(record.launchYear) ? record.launchYear : null;
    component.provenance = (Array.isArray(record.sources) ? record.sources : []).slice(0, 2)
      .map(({ publisher }) => compactValue(publisher)).filter(Boolean);
    if (category === "motherboard") {
      const supported = raw?.supportedCpuIds;
      component.documentedCpuCount = Array.isArray(supported) && (supported.length || raw.cpuSupportListComplete)
        ? supported.length : null;
    }
  }
  if (["cpu", "gpu", "vgpu"].includes(category)) {
    if (record.researchBenchmarks) component.researchBenchmarks = true;
    component.benchmarks = Object.fromEntries(["gaming", "productivity"].map((metric) => {
      const result = resolveBenchmark(record, metric);
      const measurement = result.measurement;
      return [metric, {
        score: result.benchmarkScore,
        rating: result.score,
        relativePercent: result.relativePercent,
        confidence: result.confidence,
        method: result.methodology,
        quality: result.available ? result.provisional ? "provisional" : "estimated" : result.reason,
        ...(measurement?.testConfiguration?.variantSpecific === false ? { variantSpecific: false } : {}),
        ...(detailed ? {
          storedMethod: result.benchmarkVersion,
          reference: result.reference,
          measurement,
        } : {}),
      }];
    }));
  }
  if (category === "ram" || category === "storage") {
    component.totalCapacityGB = isPositive(raw?.capacityGB) ? raw.capacityGB * quantity : null;
    if (category === "ram") component.totalModules = isPositive(raw?.moduleCount) ? raw.moduleCount * quantity : null;
  }
  if (detailed) {
    const known = Object.values(specifications).filter((value) => value !== null).length;
    component.specificationQuality = known === 0 ? "unknown" : known === keys.length ? "complete" : "partial";
  }
  return component;
}

export function buildForAnalysis(components, quantities) {
  if (!components.ram || !(quantities.ram > 1)) return components;
  const ram = components.ram;
  const specs = ram.specifications;
  return {
    ...components,
    ram: {
      ...ram,
      specifications: {
        ...specs,
        capacityGB: isPositive(specs?.capacityGB) ? specs.capacityGB * quantities.ram : null,
        moduleCount: isPositive(specs?.moduleCount) ? specs.moduleCount * quantities.ram : null,
      },
    },
  };
}
