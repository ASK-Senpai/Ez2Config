import "server-only";

const errors = {
  invalid_analysis_input: [400, "The analysis inputs are invalid."],
  report_not_found: [404, "This report was not found."],
  report_unavailable: [403, "This report is not available for the current account or deployment."],
  invalid_report_title: [400, "Enter a title between 1 and 100 characters."],
  optimizer_incomplete_build: [422, "Select all required components before optimizing."],
  optimizer_incomplete_price: [422, "A complete recorded build price is required to set the optimization budget."],
  optimizer_invalid_budget: [422, "The adjusted budget must be greater than zero."],
  optimizer_timeout: [503, "The search ran out of time before confirming a complete build. Try again."],
  hardware_unavailable: [503, "Hardware catalogue data is temporarily unavailable."],
  context_too_large: [422, "The selected analysis context exceeds the size limit."],
  build_not_found: [404, "A saved build was not found."],
  request_rate_limited: [429, "Too many AI requests. Please try again shortly."],
  daily_quota_exhausted: [429, "Your daily generation limit has been reached."],
  global_capacity_exhausted: [503, "AI capacity is temporarily unavailable. Please try again shortly."],
  reservation_expired: [409, "This generation attempt expired. Please try again."],
  ai_disabled: [503, "AI generation is currently disabled."],
  ai_configuration_unavailable: [503, "AI generation is temporarily unavailable."],
  authentication_required: [401, "Sign in to use AI features."],
  premium_required: [403, "An active Premium membership is required."],
  unsupported_feature: [404, "This AI feature is not supported."],
  feature_not_implemented: [503, "This AI feature is not available yet."],
  access_unavailable: [503, "Unable to verify AI feature access. Please try again."],
  provider_rate_limited: [429, "AI generation is busy. Please try again shortly."],
  provider_unavailable: [503, "The AI service is temporarily unavailable. Please try again."],
  request_timeout: [504, "The AI request timed out. Please try again."],
  invalid_response: [502, "The AI service did not return a usable result."],
};

export class AiError extends Error {
  constructor(code, { retryAt, usage, providerTokens, issues } = {}) {
    const [status, message] = errors[code];
    super(message);
    this.name = "AiError";
    this.code = code;
    this.status = status;
    if (Number.isFinite(retryAt)) this.retryAt = retryAt;
    if (usage) this.usage = usage;
    if (issues) this.issues = issues;
    if (Number.isSafeInteger(providerTokens) && providerTokens > 0) this.providerTokens = providerTokens;
  }
}
