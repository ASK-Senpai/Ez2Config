import "server-only";

import { analyzeBuild } from "@/lib/hardware/analysis";
import { ratingPolicy } from "@/lib/hardware/analysis/rating-policy";
import { isPositive } from "@/lib/hardware/analysis/common";
import { compactValue } from "./hardware-context";

const priceAgeMs = 30 * 86_400_000;

export function priceFreshness(observedAt, now) {
  const checkedTime = Date.parse(observedAt ?? "");
  return !Number.isFinite(checkedTime) || checkedTime > now ? "unknown"
    : now - checkedTime >= priceAgeMs ? "stale" : "recorded";
}

function priceObservation(component) {
  if (component.bestOffer) return component.bestOffer;
  if (component.minPrice !== null) return null;
  return component.recordedOffers.filter((offer) => isPositive(offer.price))
    .sort((a, b) => a.price - b.price || a.retailer.localeCompare(b.retailer))[0] ?? null;
}

function priceContext(pricing, records, quantities, now, complete, canRate, detailed) {
  const observations = {};
  const components = {};
  for (const row of pricing.components) {
    const record = records[row.category];
    const offer = priceObservation(row);
    const quantity = quantities[row.category];
    const observedAt = compactValue(offer?.checkedAt ?? (!offer ? record.pricing?.lastCheckedAt : null));
    observations[row.category] = {
      observedAt,
      // V2 provides observation dates. It has no separate retailer price-change timestamp.
      priceUpdatedAt: null,
      status: priceFreshness(observedAt, now),
    };
    components[row.category] = {
      quantity,
      unitPrice: row.minPrice,
      totalCost: row.minPrice === null ? null : Math.round(row.minPrice * quantity * 100) / 100,
      availability: row.bestOffer ? "in-stock"
        : offer?.availability ?? (row.minPrice !== null ? "in-stock" : row.availability),
      retailer: compactValue(offer?.retailer),
      ...(row.minPrice === null && offer ? { unavailableOfferPrice: offer.price } : {}),
      ...(detailed ? { scorePerThousand: row.value } : {}),
    };
  }
  return {
    pricing: {
      currency: "INR",
      components,
      knownSubtotal: pricing.knownMinimum,
      total: complete ? pricing.totalPrice : null,
      complete: complete && pricing.allPricesKnown,
      missingPriceCategories: pricing.missingPrices.map((row) => row.category),
      scorePerThousand: canRate ? pricing.assessment.fullCostEfficiency : { gaming: null, productivity: null },
      basis: "recorded-offers",
    },
    observations,
  };
}

function rating(result, detailed) {
  return {
    score: result.score,
    confidence: result.confidence,
    estimated: result.estimated,
    ...(detailed ? { comparisonKey: result.comparisonKey } : {}),
  };
}

function gameContext(game, canRate, detailed) {
  const fps = canRate ? game.fps : null;
  return {
    id: game.id,
    fps,
    method: fps === null ? null : game.method,
    fpsRange: fps === null ? null : game.fpsRange,
    ...(detailed ? {
      reason: canRate ? compactValue(game.reason) : "Complete hardware analysis unavailable.",
      protocol: fps === null ? null : game.comparisonProtocol,
      gameVersion: fps === null ? null : game.gameVersion,
      sourceUrl: fps === null ? null : game.sourceUrl,
      bottleneck: fps === null ? null : game.bottleneck,
      gpuReference: game.gpuReference && {
        fps: game.gpuReference.fps,
        method: game.gpuReference.method,
        limitation: game.gpuReference.limitation,
        sourceUrl: game.gpuReference.sourceUrl,
      },
    } : {}),
  };
}

export function analysisContext({ build, records, integratedGraphics, quantities, compatibility, preferences, complete, detailed, now }) {
  const result = analyzeBuild(build, integratedGraphics, { ...preferences, compatibility, quantities });
  const canRate = complete && compatibility.status !== "incompatible" &&
    result.power.status !== "insufficient";
  const { pricing, observations } = priceContext(result.pricing, records, quantities, now, complete, canRate, detailed);
  const games = result.games.filter((game) => detailed || (canRate && game.fps !== null))
    .map((game) => gameContext(game, canRate, detailed));
  const overall = result.performance.overall;
  const { balance, power } = result;
  return {
    analysis: {
      versions: {
        analysis: result.version,
        ratings: ratingPolicy.version,
        scales: result.performance.ratings.cpu.gaming.scaleVersion,
        workloadBalance: balance.methodology?.version ?? null,
      },
      performance: {
        gaming: canRate ? rating(overall.gaming, detailed) : null,
        productivity: canRate ? rating(overall.productivity, detailed) : null,
        status: !canRate || Object.values(overall).every((entry) => !entry.available) ? "unavailable"
          : compatibility.issues.some(({ severity }) => severity === "unverified")
            || Object.values(result.performance.ratings).some((group) =>
              Object.values(group).some((entry) => entry.provisional)) ? "provisional" : "estimated",
      },
      bottleneck: canRate && balance.available ? {
        limitingComponent: balance.limitingComponent,
        score: balance.methodology.assumedReferenceBalance ? null : balance.score,
        severity: balance.severity,
        confidence: balance.confidence,
        method: balance.methodology.mode,
        resolution: preferences.resolution,
        ...(balance.methodology.assumedReferenceBalance ? { assumedReferenceBalance: true } : {}),
      } : null,
      power: {
        basis: "estimate",
        knownWatts: power.knownWatts,
        estimatedWatts: power.estimatedWatts,
        recommendedPSU: power.recommendedPSU,
        provisional: power.recommendationProvisional || !complete,
        selectedPSU: power.selectedPSU,
        status: power.status,
        ...(detailed ? { missing: power.missing, assumptions: power.assumptions } : {}),
      },
      games,
      ...(detailed ? { applications: result.applications.map(({ id, score, ratingType }) => ({
        id, score: canRate ? score : null, method: ratingType,
      })) } : {}),
    },
    pricing,
    observations,
  };
}
