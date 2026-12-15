import "server-only";

import { FieldPath, FieldValue, Timestamp } from "firebase-admin/firestore";
import { buildRepository } from "@/server/repositories/build.repository";
import { buildHardwareAnalysisContext } from "./context/build-context";
import { getSession } from "@/server/auth/session";
import { billingMode } from "@/server/billing/config";
import { getPremiumEntitlement } from "@/server/billing/entitlements";
import { AiError } from "./errors";
import { AI_FEATURES } from "./features";
import { fingerprint } from "./fingerprint";
import { limitAiRequests } from "./usage";
import { aiReport, aiReports } from "./reports";

const supported = {
  basic_summary: "Basic AI Summary",
  future_proof_rating: "Future-Proof Rating",
  advanced_report: "Advanced AI Report",
  build_optimizer: "Build Optimization",
  advanced_comparison: "Advanced AI Comparison",
};
const idPattern = /^[a-f0-9]{64}$/;
const buildIdPattern = /^[a-z0-9-]{1,150}$/i;
const scanMultiplier = 5;

function featureInfo(featureId) {
  const feature = AI_FEATURES[featureId];
  const label = supported[featureId];
  return feature?.implemented && label ? { id: featureId, label, premium: feature.requiresPremium } : null;
}

function timestampParts(value) {
  if (Number.isSafeInteger(value?.seconds) && Number.isSafeInteger(value?.nanoseconds)) {
    return { seconds: value.seconds, nanoseconds: value.nanoseconds };
  }
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    const milliseconds = value.getTime();
    return { seconds: Math.floor(milliseconds / 1000), nanoseconds: (milliseconds % 1000) * 1_000_000 };
  }
  return null;
}

function isoDate(value) {
  const parts = timestampParts(value);
  return parts ? new Date(parts.seconds * 1000 + Math.floor(parts.nanoseconds / 1_000_000)).toISOString() : null;
}

function encodeCursor(snapshot) {
  const parts = timestampParts(snapshot.get("createdAt"));
  if (!parts) return null;
  return Buffer.from(JSON.stringify({ ...parts, id: snapshot.id }), "utf8").toString("base64url");
}

function decodeCursor(value) {
  if (typeof value !== "string" || value.length > 512 || !/^[a-zA-Z0-9_-]+$/.test(value)) {
    throw new AiError("invalid_analysis_input");
  }
  try {
    const json = Buffer.from(value, "base64url").toString("utf8");
    if (Buffer.from(json, "utf8").toString("base64url") !== value) throw new Error();
    const cursor = JSON.parse(json);
    if (!cursor || !Number.isSafeInteger(cursor.seconds) || cursor.seconds <= 0
        || !Number.isSafeInteger(cursor.nanoseconds) || cursor.nanoseconds < 0 || cursor.nanoseconds >= 1_000_000_000
        || typeof cursor.id !== "string" || !idPattern.test(cursor.id)) throw new Error();
    return cursor;
  } catch {
    throw new AiError("invalid_analysis_input");
  }
}

async function requireSession({ rateLimit = true } = {}) {
  const session = await getSession();
  if (!session?.uid) throw new AiError("authentication_required");
  if (rateLimit) await limitAiRequests(session.uid);
  return session;
}

async function accessScope(uid) {
  const current = await getPremiumEntitlement(uid).catch(() => { throw new AiError("access_unavailable"); });
  const premium = Number.isSafeInteger(current.paidAccessEnds) && current.paidAccessEnds > Math.floor(Date.now() / 1000)
    && ((billingMode === "live" && current.entitlement === "premium")
      || (billingMode === "test" && current.entitlement === "test_premium"));
  return { uid, billingMode, premium };
}

function researchDerived(report) {
  const stack = [report?.buildInputs, report?.hardwareContext, report?.analysisInputs];
  let inspected = 0;
  while (stack.length && inspected < 20_000) {
    const value = stack.pop();
    inspected++;
    if (!value || typeof value !== "object") continue;
    if (value.researchBenchmarks === true || value.research === true) return true;
    for (const child of Object.values(value)) if (child && typeof child === "object") stack.push(child);
  }
  return false;
}

function reportAccess(report, scope) {
  const feature = featureInfo(report.featureId);
  if (!feature) return { status: "unsupported", feature: null };
  if (report.billingEnvironment && report.billingEnvironment !== scope.billingMode) {
    return { status: "environment_unavailable", feature };
  }
  if (report.billingEnvironment && !scope.billingMode) return { status: "environment_unavailable", feature };
  if (feature.premium && (!scope.premium || report.billingEnvironment !== scope.billingMode)) {
    return { status: "premium_required", feature };
  }
  if (researchDerived(report) && process.env.HARDWARE_RESEARCH_MODE !== "true") {
    return { status: "research_restricted", feature };
  }
  return { status: "available", feature };
}

function buildIds(report) {
  return Array.isArray(report.buildIds) ? report.buildIds.filter((id) => typeof id === "string" && buildIdPattern.test(id)).slice(0, 12) : [];
}

function historyReferences(report, currentBuilds = new Map()) {
  const ids = buildIds(report);
  const saved = new Map((Array.isArray(report.history?.sourceBuilds) ? report.history.sourceBuilds : [])
    .filter((item) => item && typeof item.id === "string").map((item) => [item.id, item]));
  return ids.map((id, index) => {
    const snapshot = saved.get(id);
    const current = currentBuilds.get(id);
    const reference = { id, name: current?.name ?? snapshot?.name ?? null };
    if (report.featureId === "advanced_comparison") reference.buildKey = String.fromCharCode(65 + index);
    return reference;
  });
}

function revisionOf(build) {
  return fingerprint({ components: build.components ?? {}, analysisOptions: build.analysisOptions ?? {} });
}

async function loadOwnedBuilds(uid, ids) {
  const pairs = await Promise.all(ids.map(async (id) => [id, await buildRepository.get(uid, id)]));
  return new Map(pairs);
}

function freshnessFromRevisions(report, ids, currentBuilds) {
  if (!ids.length) return "historical";
  if (ids.some((id) => !currentBuilds.get(id))) return "historical";
  const stored = new Map((report.history?.sourceBuilds ?? []).map((item) => [item.id, item.revision]));
  if (ids.some((id) => stored.has(id) && stored.get(id) !== revisionOf(currentBuilds.get(id)))) return "outdated";
  return "unknown";
}

async function futureProofFreshness(report, uid, ids, currentBuilds) {
  if (report.featureId !== "future_proof_rating" || ids.length !== 1 || !report.analysisInputs?.preferences
      || !Number.isInteger(report.analysisInputs?.year) || !currentBuilds.get(ids[0])) return null;
  try {
    const resolved = await buildHardwareAnalysisContext({ savedBuildId: ids[0],
      preferences: report.analysisInputs.preferences, projection: "detailed" },
    { ownedBuild: currentBuilds.get(ids[0]) });
    const inputs = resolved.generationInputs;
    const currentAnalysis = { ...inputs.analysisInputs, year: report.analysisInputs.year };
    return fingerprint(inputs.buildInputs) === report.buildFingerprint
      && fingerprint(inputs.hardwareContext) === report.hardwareContextFingerprint
      && fingerprint(currentAnalysis) === report.analysisFingerprint ? "current" : "outdated";
  } catch {
    return null;
  }
}

function featureTitle(report, references, feature) {
  const custom = report.history?.title;
  if (typeof custom === "string" && custom.trim()) return custom.trim().slice(0, 100);
  return references.length === 1 && references[0].name ? references[0].name : feature.label;
}

function metadata(report, scope, currentBuilds = new Map()) {
  const { status, feature } = reportAccess(report, scope);
  const references = historyReferences(report, currentBuilds);
  return {
    id: report.id,
    feature: report.featureId,
    featureLabel: feature?.label ?? "AI Report",
    title: feature ? featureTitle(report, references, feature) : "AI Report",
    createdAt: isoDate(report.createdAt),
    premium: Boolean(feature?.premium),
    access: status,
    buildReferences: references,
    outdatedStatus: freshnessFromRevisions(report, buildIds(report), currentBuilds),
  };
}

export async function listAiReports({ feature, limit, cursor }) {
  const session = await requireSession();
  const scope = await accessScope(session.uid);
  const pageLimit = limit === undefined ? 20 : Number(limit);
  if (!Number.isSafeInteger(pageLimit) || pageLimit < 1 || pageLimit > 50
      || (feature !== undefined && feature !== "all" && !featureInfo(feature))) throw new AiError("invalid_analysis_input");
  const start = cursor === undefined || cursor === null || cursor === "" ? null : decodeCursor(cursor);
  const scanLimit = pageLimit * scanMultiplier;
  const reports = [];
  let lastScanned = null;
  let scanCursor = start;
  let scanned = 0;
  let exhausted = false;
  let hasMore = false;

  while (scanned < scanLimit && reports.length < pageLimit) {
    const batchSize = Math.min(50, scanLimit - scanned);
    let query = aiReports().where("ownerUid", "==", session.uid)
      .orderBy("createdAt", "desc").orderBy(FieldPath.documentId(), "desc");
    if (scanCursor) query = query.startAfter(new Timestamp(scanCursor.seconds, scanCursor.nanoseconds), scanCursor.id);
    const snapshot = await query.limit(batchSize).get();
    if (!snapshot.size) { exhausted = true; break; }
    for (const doc of snapshot.docs) {
      scanned++;
      lastScanned = doc;
      scanCursor = { ...timestampParts(doc.get("createdAt")), id: doc.id };
      const report = doc.data();
      if (report.history?.hidden === true || !featureInfo(report.featureId)
          || (feature && feature !== "all" && report.featureId !== feature)) continue;
      reports.push({ ...report, id: report.id ?? doc.id });
      if (reports.length === pageLimit) {
        const position = snapshot.docs.indexOf(doc);
        hasMore = position < snapshot.docs.length - 1 || snapshot.size === batchSize;
        break;
      }
    }
    if (reports.length >= pageLimit) break;
    if (snapshot.size < batchSize) { exhausted = true; break; }
  }
  if (!exhausted && reports.length < pageLimit && scanned >= scanLimit) hasMore = true;
  if (exhausted) hasMore = false;

  const ids = [...new Set(reports.flatMap((report) => buildIds(report)))];
  const references = await loadOwnedBuilds(session.uid, ids).catch(() => new Map());
  return {
    reports: reports.map((report) => metadata(report, scope, references)),
    pagination: { nextCursor: hasMore && lastScanned ? encodeCursor(lastScanned) : null, hasMore },
  };
}

function detailReport(report) {
  const content = report.content;
  if (report.featureId === "advanced_report") {
    const upgrades = report.analysisInputs?.upgrades ?? {};
    const reportContent = { ...content, upgrades: (content.upgradeOrder ?? []).map((id) => upgrades[id]).filter(Boolean) };
    delete reportContent.upgradeOrder;
    const componentLabels = { cpu: "Processor", gpu: "Graphics card", vgpu: "Integrated graphics",
      motherboard: "Motherboard", ram: "Memory", storage: "Storage", psu: "Power supply" };
    return { report: reportContent, evidence: {
      components: Object.fromEntries(Object.keys(report.hardwareContext ?? {}).map((key) => [key, componentLabels[key] ?? key])),
      gaming: report.analysisInputs?.gaming ?? null,
      productivity: report.analysisInputs?.productivity ?? null,
      balance: report.analysisInputs?.balance ?? null,
      compatibility: report.analysisInputs?.compatibility ?? "unknown",
      warnings: [],
      power: { status: report.analysisInputs?.power ?? "unknown", watts: null, recommended: null, selected: null },
      pricing: { complete: false, total: null, currency: "INR", value: report.analysisInputs?.value ?? null },
      futureProof: report.analysisInputs?.futureProof ?? { score: null, confidence: "Unavailable" },
    } };
  }
  if (report.featureId === "advanced_comparison") {
    return { report: content, deterministic: {
      winners: report.analysisInputs?.winners ?? null,
      pairwiseDifferences: report.analysisInputs?.pairwiseDifferences ?? [],
    } };
  }
  return { report: content };
}

export async function getAiReport(reportId) {
  const session = await requireSession();
  if (typeof reportId !== "string" || !idPattern.test(reportId)) throw new AiError("report_not_found");
  const snapshot = await aiReport(reportId).get();
  const stored = snapshot.data();
  const report = stored ? { ...stored, id: stored.id ?? snapshot.id } : null;
  if (!report || report.ownerUid !== session.uid || report.history?.hidden === true || !featureInfo(report.featureId)) {
    throw new AiError("report_not_found");
  }
  const scope = await accessScope(session.uid);
  const access = reportAccess(report, scope);
  if (access.status === "premium_required") throw new AiError("premium_required");
  if (access.status !== "available") throw new AiError("report_unavailable");
  const ids = buildIds(report);
  const currentBuilds = await loadOwnedBuilds(session.uid, ids).catch(() => new Map());
  let freshness = freshnessFromRevisions(report, ids, currentBuilds);
  if (freshness === "unknown") freshness = await futureProofFreshness(report, session.uid, ids, currentBuilds) ?? "unknown";
  return {
    ...metadata(report, scope, currentBuilds),
    buildReferences: historyReferences(report, currentBuilds),
    freshness: { status: freshness },
    ...detailReport(report),
  };
}

async function ownedReportRef(uid, id) {
  if (typeof id !== "string" || !idPattern.test(id)) throw new AiError("report_not_found");
  const ref = aiReport(id);
  const snapshot = await ref.get();
  if (!snapshot.exists || snapshot.data()?.ownerUid !== uid) throw new AiError("report_not_found");
  return { ref, report: snapshot.data() };
}

async function authorizeHistoryMutation(report, uid) {
  if (!featureInfo(report.featureId)) throw new AiError("report_not_found");
  const access = reportAccess(report, await accessScope(uid));
  if (["environment_unavailable", "research_restricted", "unsupported"].includes(access.status)) {
    throw new AiError("report_not_found");
  }
}

export async function renameAiReport(reportId, value) {
  const session = await requireSession();
  if (typeof value !== "string" || value.trim().length < 1 || value.trim().length > 100) throw new AiError("invalid_report_title");
  const { ref, report } = await ownedReportRef(session.uid, reportId);
  await authorizeHistoryMutation(report, session.uid);
  await ref.update({ "history.title": value.trim(), "history.updatedAt": FieldValue.serverTimestamp() });
  return { success: true, title: value.trim() };
}

export async function hideAiReport(reportId) {
  const session = await requireSession();
  const { ref, report } = await ownedReportRef(session.uid, reportId);
  await authorizeHistoryMutation(report, session.uid);
  await ref.update({ "history.hidden": true, "history.updatedAt": FieldValue.serverTimestamp() });
  return { success: true };
}
