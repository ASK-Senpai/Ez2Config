import "server-only";

import { adminDb } from "@/server/firebase/admin";
import { AiError } from "./errors";
import { canonicalJson, fingerprint } from "./fingerprint";

export const aiReports = () => adminDb.collection("ai_reports");
export const aiReport = (id) => aiReports().doc(id);

export function reportIdentity(access, featureId, input) {
  const reportFingerprint = fingerprint({ featureId, ...input });
  const jobId = fingerprint([access.uid, featureId, reportFingerprint]);
  const id = fingerprint([jobId, access.tier, access.billingEnvironment]);
  return { reportFingerprint, jobId, id, featureId, ref: aiReport(id) };
}

export async function restoreReportHistory(ref) {
  const snapshot = await ref.get();
  if (snapshot.data()?.history?.hidden === true) await ref.update({ "history.hidden": false });
}

export function cachedReport(snapshot, identity, access, validate, now = Date.now()) {
  const report = snapshot.data();
  if (!report || report.id !== identity.id || report.ownerUid !== access.uid ||
      report.fingerprint !== identity.reportFingerprint || report.tier !== access.tier ||
      report.billingEnvironment !== access.billingEnvironment ||
      (report.cacheUntil !== null && !(report.cacheUntil > now))) return null;
  try {
    if (validate(report.content) !== true) return null;
  } catch {
    return null;
  }
  return report;
}

export function reportContent(content, validate) {
  try {
    if (!content || Array.isArray(content) || typeof content !== "object") throw new Error();
    const json = canonicalJson(content);
    const result = JSON.parse(json);
    if (Buffer.byteLength(json) <= 64_000 && validate(result) === true) return result;
  } catch {
    // Invalid output is never written to the report store.
  }
  throw new AiError("invalid_response");
}
