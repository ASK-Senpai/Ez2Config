import { getRating } from "./common.js";

export const ratingPolicy = Object.freeze({
    version: "build-ratings-v1",
    tie: 2,
    estimatedTie: 5,
    gaming: [0.35, 0.65],
    productivity: [0.5, 0.5],
    value: [0.5, 0.5],
    recommendation: [0.40, 0.35, 0.25]
});

export function weightedRating(ratings, weights, version = ratingPolicy.version) {
    const available = ratings.length > 0 && ratings.length === weights.length
        && ratings.every((rating) => Number.isFinite(rating?.score));
    const score = available
        ? Math.round(ratings.reduce((total, rating, index) => total + rating.score * weights[index], 0))
        : null;
    return {
        score, category: getRating(score), available, estimated: true,
        confidence: available ? "Low" : "Unavailable",
        comparisonKey: available && ratings.every((rating) => rating.comparisonKey)
            ? JSON.stringify([version, ...ratings.map((rating) => rating.comparisonKey)]) : null
    };
}

export const ratingColor = {
    Excellent: "text-accent", "Very Good": "text-accent", Good: "text-accent",
    Moderate: "text-warning", Limited: "text-orange-400", Poor: "text-error", Unavailable: "text-muted"
};
