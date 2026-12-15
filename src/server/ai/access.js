import "server-only";

import { getSession } from "@/server/auth/session";
import { billingMode } from "@/server/billing/config";
import { getPremiumEntitlement } from "@/server/billing/entitlements";

import { assertAiEnabled } from "./config";
import { AiError } from "./errors";
import { AI_FEATURES } from "./features";
import { limitAiRequests } from "./usage";

export async function authorizeAiFeature(featureId) {
  if (typeof featureId !== "string" || !Object.hasOwn(AI_FEATURES, featureId)) {
    throw new AiError("unsupported_feature");
  }

  const session = await getSession();
  if (!session?.uid) throw new AiError("authentication_required");
  const feature = AI_FEATURES[featureId];
  if (feature.requiresGroq && !feature.requiresPremium) assertAiEnabled();
  await limitAiRequests(session.uid);

  const { entitlement, paidAccessEnds } = await getPremiumEntitlement(session.uid)
    .catch(() => { throw new AiError("access_unavailable"); });

  const premium = Number.isSafeInteger(paidAccessEnds) && paidAccessEnds > Math.floor(Date.now() / 1000) &&
    ((billingMode === "live" && entitlement === "premium") ||
      (billingMode === "test" && entitlement === "test_premium"));

  if (feature.requiresPremium && !premium) throw new AiError("premium_required");
  if (feature.requiresGroq && feature.requiresPremium) assertAiEnabled();
  if (!feature.implemented) throw new AiError("feature_not_implemented");

  return { uid: session.uid, tier: premium ? "premium" : "free", billingEnvironment: premium ? billingMode : null, feature };
}
