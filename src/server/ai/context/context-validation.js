import "server-only";

import { BUILDER_CATEGORIES } from "@/lib/hardware/schema";
import { presets, resolutions } from "@/lib/hardware/analysis/fps";
import { AiError } from "../errors";

const idPattern = /^[a-z0-9-]{1,150}$/;
const workloads = ["gaming", "productivity", "balanced"];
const multiUnitLimits = { ram: 8, storage: 16 };

function plainObject(value) {
  return value !== null && typeof value === "object" &&
    [null, Object.prototype].includes(Object.getPrototypeOf(value));
}

function onlyKeys(value, keys) {
  return plainObject(value) && Object.keys(value).every((key) => keys.includes(key));
}

function invalid(code, category = null) {
  throw new AiError("invalid_analysis_input", { issues: [{ code, category }] });
}

export function validateContextRequest(request) {
  if (!onlyKeys(request, ["components", "savedBuildId", "preferences", "projection"])) invalid("INVALID_REQUEST");
  if (Object.hasOwn(request, "components") === Object.hasOwn(request, "savedBuildId")) invalid("CHOOSE_ONE_BUILD_SOURCE");
  if (Object.hasOwn(request, "savedBuildId") &&
      (typeof request.savedBuildId !== "string" || !/^[a-z0-9-]{1,150}$/i.test(request.savedBuildId))) {
    invalid("INVALID_BUILD_ID");
  }

  const projection = request.projection ?? "summary";
  if (!["summary", "detailed"].includes(projection)) invalid("UNSUPPORTED_PROJECTION");
  return projection;
}

export function normalizeSelections(components) {
  if (!onlyKeys(components, BUILDER_CATEGORIES)) invalid("INVALID_COMPONENT_CATEGORY");
  return Object.fromEntries(BUILDER_CATEGORIES.flatMap((category) => {
    const value = components[category];
    if (value == null) return [];
    if (typeof value !== "string" && !onlyKeys(value, ["id", "quantity"])) {
      invalid("INVALID_COMPONENT_SELECTION", category);
    }
    const id = typeof value === "string" ? value : value.id;
    const quantity = typeof value === "string" || !Object.hasOwn(value, "quantity") ? 1 : value.quantity;
    if (typeof id !== "string" || !idPattern.test(id)) invalid("INVALID_COMPONENT_ID", category);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > (multiUnitLimits[category] ?? 1)) {
      invalid("INVALID_COMPONENT_QUANTITY", category);
    }
    return [[category, { id, quantity }]];
  }));
}

export function normalizePreferences(preferences = {}, savedOptions = {}) {
  if (!onlyKeys(preferences, ["workload", "resolution", "preset"])) invalid("INVALID_PREFERENCES");

  const { workload = "balanced", resolution = savedOptions?.resolution ?? "1080p",
    preset = savedOptions?.preset ?? "high" } = preferences;
  if (!workloads.includes(workload)) invalid("UNSUPPORTED_WORKLOAD");
  if (!resolutions.includes(resolution)) invalid("UNSUPPORTED_RESOLUTION");
  if (!presets.includes(preset)) invalid("UNSUPPORTED_PRESET");
  return { workload, resolution, preset };
}
