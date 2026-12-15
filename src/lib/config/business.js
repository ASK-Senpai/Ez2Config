import "server-only";

function value(name) {
  return process.env[name]?.trim() || "";
}

function websiteUrl() {
  try {
    const url = new URL(value("APP_URL"));
    return url.protocol === "https:" ? url.origin : "";
  } catch {
    return "";
  }
}

function policyDate(name) {
  const date = value(name);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : "";
}

function days(name, fallback) {
  const number = Number(value(name));
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

export const business = {
  name: value("BUSINESS_NAME") || "EZ2Config",
  website: websiteUrl(),
  legalName: value("BUSINESS_LEGAL_NAME"),
  address: value("BUSINESS_ADDRESS"),
  grievanceName: value("BUSINESS_GRIEVANCE_NAME"),
  grievanceEmail: value("BUSINESS_GRIEVANCE_EMAIL"),
  grievancePhone: value("BUSINESS_GRIEVANCE_PHONE"),
  supportEmail: value("BUSINESS_SUPPORT_EMAIL") || "asksenpai.dev@gmail.com",
  supportPhone: value("BUSINESS_SUPPORT_PHONE"),
};

export const policies = {
  effectiveDate: policyDate("POLICY_EFFECTIVE_DATE"),
  lastUpdatedDate: policyDate("POLICY_LAST_UPDATED_DATE"),
  commitmentsConfirmed: value("POLICY_COMMITMENTS_CONFIRMED") === "true",
  refundRequestDays: days("REFUND_REQUEST_DAYS", 7),
  refundAcknowledgementDays: days("REFUND_ACKNOWLEDGEMENT_BUSINESS_DAYS", 2),
  refundReviewDays: days("REFUND_REVIEW_BUSINESS_DAYS", 5),
  activationSupportHours: days("DIGITAL_ACTIVATION_SUPPORT_HOURS", 24),
  refundReasons: [
    "An accidental duplicate charge",
    "A confirmed incorrect charge or other billing error",
    "A verified payment where Premium access could not be activated after support review",
    "A paid service that could not be provided as described",
    "Any other circumstance where applicable law requires a refund",
  ],
};

export function pageMetadata(path, title, description) {
  return {
    title,
    description,
    ...(business.website && { alternates: { canonical: new URL(path, business.website).href } }),
  };
}
