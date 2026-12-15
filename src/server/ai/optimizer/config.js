export const optimizerVersion = "optimizer-v1";
export const limits = {
  beamWidth: 64, perGroup: 32, maxExpansions: 20_000, finalEvaluations: 128,
  maxResults: 3, deadlineMs: 2_000, cacheMs: 300_000,
};

export const weights = {
  gaming:       { gaming: 0.65, productivity: 0.10, futureProof: 0.10, value: 0.15 },
  productivity: { gaming: 0.10, productivity: 0.65, futureProof: 0.10, value: 0.15 },
  balanced:     { gaming: 0.35, productivity: 0.35, futureProof: 0.15, value: 0.15 },
  future_proof: { gaming: 0.20, productivity: 0.20, futureProof: 0.45, value: 0.15 },
  value:        { gaming: 0.20, productivity: 0.20, futureProof: 0.10, value: 0.50 },
};
