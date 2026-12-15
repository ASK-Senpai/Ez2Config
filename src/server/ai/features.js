import "server-only";

function feature(requiresPremium, requiresGroq, quotaGroup, implemented = false) {
  return Object.freeze({
    requiresAuthentication: true,
    requiresPremium,
    requiresGroq,
    quotaGroup,
    implemented,
  });
}

export const AI_FEATURES = Object.freeze({
  basic_summary: feature(false, true, "basic", true),
  advanced_report: feature(true, true, "advanced", true),
  future_proof_rating: feature(true, false, null, true),
  upgrade_suggestions: feature(true, true, "advanced"),
  build_optimizer: feature(true, false, "optimizer", true),
  advanced_comparison: feature(true, true, "advanced", true),
});
