import "server-only";

import { checkCompatibility } from "@/lib/hardware/compatibility";
import { analyzePower } from "@/lib/hardware/analysis/power";
import { resolveBenchmark } from "@/lib/hardware/analysis/ratings";
import { availableOffers, recordedPriceRange } from "@/lib/hardware/analysis/value";
import { AiError } from "../errors";
import { priceFreshness } from "../context/analysis-context";
import { buildForAnalysis } from "../context/hardware-context";
import { canonicalJson } from "../fingerprint";
import { limits } from "./config";

const normalized = (value) => typeof value === "string" ? value.trim().toLowerCase() : "";
const socket = (item) => normalized(item.specifications.socket);
const memory = (item) => normalized(item.specifications.memoryType);
const capacity = (row) => row?.item.specifications.capacityGB * row?.quantity;
const priceOrder = (a, b) => a.cost - b.cost || b.hint - a.hint || a.key.localeCompare(b.key);
const qualityOrder = (a, b) => b.hint - a.hint || priceOrder(a, b);
const retainedFirst = (a, b) => Number(b.retained) - Number(a.retained) || qualityOrder(a, b);
const minimumCost = (pool) => pool.reduce((min, row) => Math.min(min, row.cost), Infinity);

function benchmarkHint(item, workload) {
  const gaming = resolveBenchmark(item, "gaming").score ?? 0;
  const productivity = resolveBenchmark(item, "productivity").score ?? 0;
  const gamingWeight = workload === "gaming" ? 0.8 : workload === "productivity" ? 0.2 : 0.5;
  return gaming * gamingWeight + productivity * (1 - gamingWeight);
}

function hintFor(item, workload, quantity) {
  const specs = item.specifications;
  if (["cpu", "gpu", "vgpu"].includes(item.category)) {
    const vramHint = item.category === "gpu" ? Math.min(specs.vramGB ?? 0, 24) * 0.5 : 0;
    return benchmarkHint(item, workload) + vramHint;
  }
  if (item.category === "motherboard") return Math.min(100, (specs.supportedCpuIds?.length ?? 0) + (specs.m2Slots?.length ?? 0) * 10);
  if (item.category === "ram") return Math.min(100, (specs.capacityGB ?? 0) * quantity * 2);
  if (item.category === "storage") return Math.min(100, (specs.capacityGB ?? 0) * quantity / 30)
    + (normalized(specs.interface).includes("nvme") ? 12 : 0);
  return Math.min(100, (specs.wattage ?? 0) / 12);
}

function pickDiverse(rows, group, count, cap, search) {
  if (rows.length <= count) return rows.sort(qualityOrder);
  search.limitReached = true;
  const buckets = new Map();
  const selected = new Map();
  for (const row of rows.slice().sort(priceOrder)) {
    const key = group(row, Math.floor(row.cost / Math.max(1, cap / 8)));
    if (!buckets.has(key)) buckets.set(key, { cheapest: row, best: row });
    if (qualityOrder(row, buckets.get(key).best) < 0) buckets.get(key).best = row;
    if (row.retained) selected.set(row.key, row);
  }
  const representatives = [...buckets.values()];
  function take(list, limit) {
    for (const row of list) {
      if (selected.size >= limit) break;
      selected.set(row.key, row);
    }
  }
  take(representatives.map(({ cheapest }) => cheapest).sort(priceOrder), Math.ceil(count / 3));
  take(representatives.map(({ best }) => best).sort(qualityOrder), Math.ceil(count * 0.85));
  take(rows.slice().sort(qualityOrder), count);
  return [...selected.values()].sort(qualityOrder).slice(0, count);
}

function pruneEquivalent(rows, category) {
  if (!["ram", "storage", "psu"].includes(category)) return rows;
  const cheapest = new Map();
  const retained = rows.filter((row) => row.retained);
  // Identical known capability sets only. Never compare unlike sockets,
  // benchmark methods, power connectors or storage interfaces here.
  for (const row of rows) {
    const specs = row.item.specifications;
    const complete = category === "ram" ? specs.memoryType && specs.capacityGB && specs.moduleCount
      : category === "storage" ? specs.interface && specs.formFactor && specs.capacityGB
        : specs.wattage && specs.connectors && Object.values(specs.connectors).every(Number.isFinite);
    const key = complete ? canonicalJson([specs, row.item.launchYear, row.item.approvedForProduction, row.freshness]) : row.key;
    const previous = cheapest.get(key);
    if (!previous || row.cost < previous.cost) cheapest.set(key, row);
    else if (row.cost === previous.cost) cheapest.set(row.key, row);
  }
  return [...new Map([...retained, ...cheapest.values()].map((row) => [row.key, row])).values()];
}

function createPools(catalogue, baseline, options, cap, now) {
  const original = baseline.selections;
  const pools = {};
  for (const [category, rows] of Object.entries(catalogue)) {
    if (category === "vgpu") continue;
    if (category === "gpu" && !original.gpu) continue;
    const selected = original[category];
    const locked = options.lockedCategories.includes(category);
    const quantity = selected?.quantity ?? 1;
    const originalCapacity = baseline.hardware.components.storage?.totalCapacityGB;
    const prepared = [];
    for (const item of rows) {
      const retained = item.id === selected?.id;
      if (locked && !retained) continue;
      const offers = availableOffers(item);
      const { minPrice } = recordedPriceRange(item, offers);
      if (retained && minPrice !== baseline.hardware.pricing.components[category]?.unitPrice) {
        throw new AiError("hardware_unavailable");
      }
      if (!(minPrice > 0)) continue;
      if (!retained && ["cpu", "gpu"].includes(category)) {
        const metrics = ["gaming", "productivity"].includes(options.priority)
          ? [options.priority] : ["gaming", "productivity"];
        if (!metrics.some((metric) => resolveBenchmark(item, metric).available)) continue;
      }
      const cost = Math.round(minPrice * 100) * quantity;
      if (cost > cap) continue;
      const row = { item, quantity, cost, retained, key: item.id,
        freshness: priceFreshness(offers[0]?.checkedAt ?? item.pricing?.lastCheckedAt, now),
        hint: hintFor(item, baseline.preferences.workload, quantity) };
      if (category === "storage" && !retained && (!Number.isFinite(originalCapacity) || !(capacity(row) >= originalCapacity))) continue;
      prepared.push(row);
    }
    pools[category] = pruneEquivalent(prepared, category);
  }
  const integrated = new Map(catalogue.vgpu.map((item) => [item.id, item]));
  return { pools, integrated };
}

export function materialize(parts) {
  const records = {};
  const selections = {};
  const quantities = {};
  for (const [category, row] of Object.entries(parts)) {
    records[category] = row.item;
    selections[category] = { id: row.item.id, quantity: row.quantity };
    quantities[category] = row.quantity;
  }
  return { records, selections, quantities, build: buildForAnalysis(records, quantities) };
}

function state(parts, hint, group, graphics = null) {
  const rows = Object.values(parts);
  return {
    parts, hint, group, graphics, cost: rows.reduce((sum, row) => sum + row.cost, 0),
    retained: rows.every((row) => row.retained), key: rows.map((row) => row.key).join(":"),
  };
}

export function startSearch(catalogue, baseline, options, now) {
  const cap = Math.round(baseline.targetBudget * 100);
  const started = performance.now();
  const deadline = started + limits.deadlineMs;
  const search = { bounded: true, limitReached: false, deadlineReached: false, expansions: 0, evaluated: 0 };
  function stage(max, fraction) {
    const endsAt = started + limits.deadlineMs * fraction;
    let count = 0;
    return () => {
      const current = performance.now();
      if (count >= max || search.expansions >= limits.maxExpansions || current >= endsAt) {
        search.limitReached = true;
        if (current >= deadline) search.deadlineReached = true;
        return false;
      }
      count++;
      search.expansions++;
      return true;
    };
  }
  const { pools, integrated } = createPools(catalogue, baseline, options, cap, now);
  const gpuMinimum = baseline.selections.gpu ? minimumCost(pools.gpu) : 0;
  const storageMinimum = minimumCost(pools.storage);
  const psuMinimum = minimumCost(pools.psu);
  const platforms = [];
  const checkPlatform = stage(6500, 0.28);
  const cpusBySocket = new Map();
  const ramByType = new Map();
  for (const [rows, groups, keyFor] of [[pools.cpu, cpusBySocket, socket], [pools.ram, ramByType, memory]]) {
    for (const row of rows) {
      const key = keyFor(row.item);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
  }

  platformLoop:
  for (const board of pools.motherboard.sort((a, b) => Number(b.retained) - Number(a.retained) || priceOrder(a, b))) {
    const supported = new Set(board.item.specifications.supportedCpuIds ?? []);
    const platformSocket = socket(board.item);
    const memoryTypes = [board.item.specifications.memoryType].flat().map(normalized).filter(Boolean);
    const group = `${platformSocket}:${memoryTypes.join("/")}`;
    const cpus = (cpusBySocket.get(platformSocket) ?? []).filter(({ item }) => supported.has(item.id));
    const ram = [...new Set(memoryTypes)].flatMap((type) => ramByType.get(type) ?? []);
    for (const cpu of pickDiverse(cpus, (_, bucket) => bucket, limits.perGroup, cap, search).sort(retainedFirst)) {
      const graphics = baseline.selections.gpu ? null : integrated.get(cpu.item.specifications.integratedGraphicsId);
      if (!baseline.selections.gpu && (!cpu.item.specifications.hasIntegratedGraphics || !graphics)) continue;
      for (const kit of pickDiverse(ram, (row, bucket) => `${capacity(row)}:${bucket}`, limits.perGroup, cap, search).sort(retainedFirst)) {
        if (!checkPlatform()) break platformLoop;
        if (cpu.cost + board.cost + kit.cost + gpuMinimum + storageMinimum + psuMinimum > cap) continue;
        const parts = { cpu, motherboard: board, ram: kit };
        const { build, quantities } = materialize(parts);
        const compatibility = checkCompatibility(build, { status: "verified" }, quantities);
        if (compatibility.issues.some(({ severity, code }) => severity === "error"
            || (severity === "unverified" && code !== "DISPLAY_OUTPUT_UNKNOWN"))) continue;
        platforms.push(state(parts, cpu.hint + board.hint * 0.25 + kit.hint * 0.25
          + (graphics ? benchmarkHint(graphics, baseline.preferences.workload) : 0), group, graphics));
      }
    }
  }

  const select = (rows, count = limits.beamWidth) =>
    pickDiverse(rows, (row, bucket) => `${bucket}:${row.group}`, count, cap, search);
  let beam = select(platforms);
  function expand(rows, optionsFor, category, remaining, allowed, multiplier, count) {
    const extended = [];
    outer:
    for (const row of rows.slice().sort(retainedFirst)) {
      for (const option of optionsFor(row)) {
        if (!allowed()) break outer;
        if (row.cost + option.cost + remaining > cap) continue;
        if (category === "gpu" && !(row.parts.motherboard.item.specifications.pcieX16Lanes > 0)) continue;
        const parts = { ...row.parts, [category]: option };
        if (category === "storage") {
          const { build, quantities } = materialize(parts);
          const check = checkCompatibility(build, { status: "verified" }, quantities);
          if (check.issues.some(({ code, severity }) => /^(M2_|SATA_|STORAGE_)/.test(code) && severity !== "warning")) continue;
        }
        extended.push(state(parts, row.hint + option.hint * multiplier,
          category === "gpu" ? `${row.group}:${option.item.id}` : row.group, row.graphics));
      }
    }
    return select(extended, count);
  }
  if (baseline.selections.gpu) {
    const gpuOptions = pickDiverse(pools.gpu, ({ item }, bucket) =>
      `${item.brand}:${item.specifications.vramGB ?? "unknown"}:${bucket}`, limits.perGroup, cap, search);
    beam = expand(beam, () => gpuOptions, "gpu", storageMinimum + psuMinimum, stage(5000, 0.48), 1.4);
  }
  beam = expand(beam, () => pools.storage.sort(priceOrder), "storage", psuMinimum, stage(4000, 0.68), 0.12);
  beam = expand(beam, (row) => {
    const { build, quantities } = materialize(row.parts);
    const power = analyzePower(build, quantities);
    if (!(power.recommendedPSU > 0)) return [];
    const suitable = pools.psu.filter(({ item }) => item.specifications.wattage >= power.recommendedPSU).sort(priceOrder);
    return pickDiverse(suitable, (option, bucket) => `${option.item.specifications.wattage}:${bucket}`,
      8, cap, search);
  }, "psu", 0, stage(4500, 0.82), 0.06, limits.finalEvaluations);

  return {
    finalists: beam, search,
    canEvaluate() {
      const current = performance.now();
      if (search.evaluated >= limits.finalEvaluations || current >= deadline) {
        search.limitReached = true;
        if (current >= deadline) search.deadlineReached = true;
        return false;
      }
      search.evaluated++;
      return true;
    },
  };
}
