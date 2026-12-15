import "server-only";

function plannedFeature(requiresPremium, requiresGroq, quotaGroup) {
  return Object.freeze({
    requiresAuthentication: true,
    requiresPremium,
    requiresGroq,
    quotaGroup,
    implemented: false,
  });
}

export const AI_FEATURES = Object.freeze({
  basic_summary: plannedFeature(false, true, "basic"),
  advanced_report: plannedFeature(true, true, "advanced"),
  future_proof_rating: plannedFeature(true, false, null),
  upgrade_suggestions: plannedFeature(true, true, "advanced"),
  build_optimizer: plannedFeature(true, false, "optimizer"),
  advanced_comparison: plannedFeature(true, true, "advanced"),
});
