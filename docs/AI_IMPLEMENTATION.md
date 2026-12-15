# EZ2Config AI implementation

Steps 1 through 3 provide the server-side Groq adapter, feature access rules, report storage, durable usage limits and authoritative hardware analysis context. All six features are planned. There are no AI generation endpoints.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `AI_ENABLED` | `false` | Explicit opt-in for AI generation. Keep disabled until the feature and usage controls are ready. |
| `GROQ_API_KEY` | Empty | Secret Groq API credential. Use the Git-ignored `.env.local` for local development and server-side Vercel settings for deployments. |
| `GROQ_FREE_MODEL` | `openai/gpt-oss-20b` | Model selected for an authorized Free user. |
| `GROQ_PREMIUM_MODEL` | `openai/gpt-oss-120b` | Model selected for an authorized Premium or Test Premium user. |

Both defaults support strict JSON Schema outputs. Use a model that supports strict Structured Outputs and the reasoning exclusion parameter when overriding them. Disabled generation and missing or invalid configuration produce a safe error when the AI helper is called. The SDK client is initialized only for a generation request. [Groq models](https://console.groq.com/docs/models) · [Structured Outputs](https://console.groq.com/docs/structured-outputs) · [Reasoning options](https://console.groq.com/docs/reasoning)

## Feature allocation

| Feature ID | Authentication | Access | Groq request | Status |
| --- | --- | --- | --- | --- |
| `basic_summary` | Required | Free and Premium | Yes | Planned |
| `advanced_report` | Required | Premium | Yes | Planned |
| `future_proof_rating` | Required | Premium | No | Planned deterministic calculation |
| `upgrade_suggestions` | Required | Premium | Yes | Planned |
| `build_optimizer` | Required | Premium | No | Planned deterministic calculation |
| `advanced_comparison` | Required | Premium | Yes | Planned |

Priority AI Depth is a policy for model selection, reasoning effort, and response limits within an existing feature. Its reasoning and response tuning belongs to a later step.

## Access and request handling

1. A future feature-specific endpoint selects a fixed feature ID on the server and calls `authorizeAiFeature`. The helper verifies the Firebase session and obtains the UID from that session. It checks the configured Razorpay mode and the existing `getPremiumEntitlement` result, including the end of the verified paid period.
2. A verified live period grants Premium in Live Mode. A verified test period allows Premium features on deployments intentionally configured for Razorpay Test Mode. Test subscriptions confer no live Premium privileges.
3. Before invoking Groq, the feature endpoint must validate request input, verify ownership wherever a saved build is involved, and reserve the applicable durable quota. Use the existing `isValidOrigin` helper for browser requests that change state. An Origin check is supplementary to authentication and access checks.
4. Pass the server-selected tier, a trusted system prompt, a strict object schema, and a validator to `generateStructuredJson`. The validator must check all fields that the feature will accept and enforce domain-specific constraints. Send only allowlisted hardware facts and computed analysis. Keep account identifiers, billing data, credentials, and arbitrary Firestore records out of the model context.
5. Return only validated report data through the future endpoint. Map `AiError` to its safe message and HTTP status and handle unexpected errors with a generic response. Keep raw provider responses and errors out of HTTP responses and logs.

The adapter allows one non-streaming request with a 15-second timeout, a 24,000-byte budget for the system prompt, serialized context and schema together, and a cap of 2,048 completion tokens. Automatic retries and SDK logging are disabled. The request excludes reasoning and does not register any tools. Groq rate-limit responses map to a safe 429. Per-account quotas and report storage are described below. [Groq rate limits](https://console.groq.com/docs/rate-limits) · [Official JavaScript SDK](https://github.com/groq/groq-typescript)

## Modules and exports

| File | Export | Responsibility |
| --- | --- | --- |
| `src/server/ai/config.js` | `assertAiEnabled()` | Rejects requests when generation is disabled. |
| `src/server/ai/config.js` | `getGroqConfig(tier)` | Resolves the secret credential and the selected server-side model. Keep its result on the server. |
| `src/server/ai/features.js` | `AI_FEATURES` | Defines stable IDs, access requirements, Groq usage and implementation status. |
| `src/server/ai/access.js` | `authorizeAiFeature(featureId)` | Validates the ID and session, verifies applicable entitlement, rejects planned features and supplies trusted access context for implemented features. |
| `src/server/ai/groq.js` | `generateStructuredJson(options)` | Generates and validates structured JSON for a trusted feature service. Returns only the validated object. |
| `src/server/ai/errors.js` | `AiError` | Defines stable codes, HTTP statuses and safe messages for disabled or unavailable AI, authentication, Premium, unsupported or planned features, rate limits, timeouts, provider failures, and invalid responses. |
| `.env.example` | AI variable template | Lists the four settings without a secret. |

## Step 2 report storage and usage

### Limits

Set these server-side values in `.env.local` or in the relevant deployment environment. Invalid, missing, or out-of-range values fall back to the defaults.

| Variable | Default |
| --- | ---: |
| `AI_FREE_BASIC_DAILY_LIMIT` | 3 |
| `AI_PREMIUM_BASIC_DAILY_LIMIT` | 10 |
| `AI_PREMIUM_ADVANCED_DAILY_LIMIT` | 5 |
| `AI_PREMIUM_OPTIMIZER_DAILY_LIMIT` | 10 |
| `AI_GLOBAL_MODEL_RPM` | 8 |
| `AI_GLOBAL_MODEL_RPD` | 80 |
| `AI_GLOBAL_MODEL_TPM` | 6500 |
| `AI_GLOBAL_MODEL_TPD` | 160000 |
| `AI_PREMIUM_CAPACITY_PERCENT` | 25 |

- **Basic** covers `basic_summary` and can cover future basic comparison summaries. A Premium account uses the Premium allowance for the same daily counter used while it was Free. The allowances do not stack.
- **Advanced** covers `advanced_report`, `advanced_comparison`, standalone `upgrade_suggestions`, and a separate optimizer explanation. Suggestions already delivered as part of a paid report reuse that report.
- **Optimizer** covers deterministic `build_optimizer` executions. Deterministic `future_proof_rating` uses neither a Groq allocation nor one of the three daily generation groups.
- Daily windows reset at **midnight IST**. Counters key by UID, day, and group. Device, session, build name and membership changes do not reset usage. Successful persisted reports count toward the daily allowance. In-flight holds reduce remaining allowance, and attempts are separately capped at twice the allowance.
- A separate 20-per-minute per-UID request limit applies before report retrieval or generation, including cache hits and deterministic requests. Cached reports do not spend generation quota.
- Groq admission checks fixed minute and IST day windows for the **resolved model ID** and the **shared organization bucket**. The four configured limits cap both. Deployments that use the same Groq organization and Firestore database share the organization counter. If deployments use separate Firestore projects with one Groq organization, apportion these limits across them.
- Free traffic may use only the nonreserved share of request and token capacity in both scopes. The reserve protects application admission capacity for Premium. Groq still enforces its own organization limits. [Groq rate limits](https://console.groq.com/docs/rate-limits)

### Coordinator and cache

`getOrGenerateAiReport(options)` is the internal feature-service entry point. It authorizes the fixed feature ID, rate-limits the verified UID, loads any saved build IDs through the owner-scoped build repository, and calls `loadContext({ uid, builds })`. A future route must validate the request and enforce same-origin or CSRF protection before calling it. The route supplies only the feature's trusted schema, prompt and validator. Use `operation: "explanation"` only for a genuinely separate Groq explanation of an optimized build.

The context loader supplies `buildInputs`, `hardwareContext` and `analysisInputs` as canonical JSON data selected by the feature. Put calculation versions, workload, resolution, relevant specifications, prices and optimization settings in those inputs where relevant. Keep names, UI state, retrieval timestamps and saved build IDs out of the inputs so they do not invalidate equivalent builds. An optional bounded `freshness` object is stored as metadata only. `cacheUntil` optionally expires a report at an epoch-millisecond timestamp. Otherwise, changed meaningful inputs or versions select a new fingerprint.

The SHA-256 fingerprint includes feature, report type, operation, resolved model, explicit prompt/schema/methodology versions and hashes of the three inputs. Canonical JSON sorts object keys and preserves array order, quantities and selectors. Normalize equivalent units or unordered component collections in the future context loader only where the order has no meaning. A report key additionally scopes by owner, access tier and applicable billing environment. Access is checked before every lookup, so an expired Premium user cannot retrieve a Premium report and Live Premium cannot retrieve Test Premium reports.

A hit returns `{ state: "cached", report }`. A concurrent job returns `{ state: "in_progress", retryAt }`. A newly saved result returns `{ state: "generated", report }`. The report is an internal server record. A future route should whitelist the fields it sends to the browser.

### Reservations and recovery

The deterministic job ID is shared by requests for the same owner, feature and fingerprint. A transaction rechecks the cache and reserves a one-minute job lease, user allowance and applicable provider budgets. Every lease has a random reservation ID. Beginning generation commits the provider attempt before making the external request outside the transaction. Successful finalization writes the validated report and marks the job complete atomically. An expired or superseded worker cannot publish a report.

The provider estimate uses serialized input bytes, framing headroom, and the maximum completion tokens, which also cover reasoning tokens. Reported total usage replaces that estimate when available. If a request never dispatched, its holds and any committed counters are released. Timeouts and uncertain provider outcomes retain the conservative provider charge. A provider 429 applies an organization cooldown using Retry-After, or one minute if the header is unavailable. User leases expire if a worker disappears. The next request can reclaim an expired job, with the earlier provider attempt still counted if it may have dispatched. This does not guarantee exactly-once provider execution.

### Firestore and rules

| Collection | Responsibility |
| --- | --- |
| `ai_reports/{reportId}` | Owner-scoped successful report, feature and model details, compatible versions, fingerprints, bounded freshness metadata and optional source build IDs. |
| `ai_usage/{usageId}` | Per-UID daily group counters, user reservations, attempts, and separate per-UID request rate state. |
| `ai_global_usage/{usageId}` | Model and shared organization windows, provider reservations, charged requests and tokens, and organization cooldown. |
| `ai_generation_jobs/{jobId}` | Current lease and owner, plus pending, generating, completed or failed state. |

The repository's `firestore.rules` remains a fragment. Merge its four explicit AI deny matches and the four AI roots in `isServerOnlyV2` into the active full rules under `match /databases/{database}/documents`. Exclude all four roots from any broader matching allow rule, since an overlapping allow can grant access despite an explicit deny. Preserve the existing rules for hardware, builds, billing and users. Publish manually before exposing AI endpoints. [Firestore security rules structure](https://firebase.google.com/docs/firestore/security/rules-structure)

### Step 2 modules

- `generation.js` exports `getOrGenerateAiReport()` for the authorized cache and generation workflow.
- `fingerprint.js` exports `canonicalJson()` and `fingerprint()` for stable normalization and hashing.
- `reports.js` exports `reportIdentity()`, `cachedReport()`, and `reportContent()` for scoped lookups and validated storage.
- `usage.js` exports `getAiUsage(access, group)` for safe UI data from a server-authorized access context. It returns `used`, `allowed`, `remaining`, and `resetAt`. The other exports manage quota windows, request limits and provider counters.
- `reservations.js` exports `reserveGeneration()`, `beginGeneration()` and `finishGeneration()` for transactional job management and accounting.
- `groq.js` adds `prepareGroqRequest()` for pre-dispatch sizing and internal token usage. `generateStructuredJson()` retains the Step 1 return format. Feature generation should use the coordinator so all requests have a reservation.
- `limits.js` validates environment-based quota configuration. `config.js` adds `getAiModel()`, which resolves the cache model without a Groq API key.

## Step 3 authoritative hardware context

`buildHardwareAnalysisContext(request)` in `src/server/ai/context/build-context.js` accepts one build source:

- `{ components, preferences?, projection? }` for an unsaved build. Use the builder's slot IDs or a slot value of `{ id, quantity }`. A missing or null slot is empty. CPU, GPU, motherboard and PSU are single units. A RAM slot supports up to eight identical kits and storage supports up to sixteen identical drives. The existing saved-build format uses one ID per slot.
- `{ savedBuildId, preferences?, projection? }` for a saved build. The service resolves the owner from the verified Firebase session and loads the record with `buildRepository.get(uid, savedBuildId)`. Saved analysis choices are defaults for that build. Preferences can override the workload, resolution and preset.

Valid workloads are `gaming`, `productivity` and `balanced`, which is the default. The shared FPS engine defines the supported resolutions and presets. The default for an unsaved build is 1080p and high. A workload preference describes the user's intended use. It does not change the existing gaming balance model or create a productivity bottleneck estimate.

### Data and calculations

- The service uses `getSelectedHardwareById` with the existing local development catalogue or direct Firestore component reads. The Firestore path checks the published catalogue version and motherboard eligibility. It reads selected records, the linked integrated graphics record when needed, and the relevant CPU support document. Saved price snapshots and browser-supplied scores play no part in the calculation. Local development reads the selected category JSON files because that is the local repository format.
- The service uses the shared compatibility checker, `getCpuSupport`, and `analyzeBuild` for gaming and productivity ratings, resolution-specific balance, calibrated FPS, per-game bottleneck, estimated power and PSU suitability, and price-to-performance. Detailed context also carries application suitability estimates. Two-build comparison remains in the existing comparison engine. Its outputs depend on matched methodology and configuration, so a single build context supplies the source fields without inventing a comparison.
- The V2 RAM capacity is for the whole kit. Totals multiply kit capacity and module count once. Shared compatibility, power and price calculations account for selected quantities. Multiple RAM kits cannot match a single-kit FPS calibration. Separate storage models, cabinets and coolers have no selectable slot in the current schema.
- The price context uses the same in-stock offer and recorded INR summary selection as the builder. Unavailable listings may appear as separate observations and are excluded from totals. Missing prices yield a partial known subtotal and a null complete total. Price observations are marked stale after 30 days. The schema records observation dates but has no separate merchant price-change timestamp. The freshness metadata keeps that field null.
- Missing essential parts and unavailable selected IDs produce structured validation codes. An unresolved iGPU lookup does not imply benchmark performance. Known incompatibilities remain distinct from missing evidence, with BIOS and physical compatibility caveats preserved as applicable. Incomplete or incompatible configurations withhold build-level performance and FPS figures. Dedicated GPU reference FPS in detailed context is labeled separately from build FPS. Power and suitability use the same estimated allowances and benchmark methods as the builder. The direct selected-record path exposes price-efficiency figures and omits catalogue-wide peer value percentiles.

### Context and fingerprint

The return value contains `context`, `fingerprint` and `generationInputs`. The context groups V2 component specifications and pricing under `hardware`, and preferences, compatibility, performance, power, FPS and missing-data indicators under `analysis`. The summary projection uses compact component fields and available FPS rows. Detailed projection adds the available V2 specifications, provenance labels, BIOS requirements, game reference details and application figures. Context serialization is capped at 6,500 bytes for summary and 17,000 bytes for detailed.

`generationInputs` matches the Step 2 coordinator's `loadContext` return shape. It includes normalized selections, a selected-specification fingerprint, a projected hardware context, analysis inputs and separate price freshness metadata. The shared SHA-256 helper preserves meaningful values and array ordering and canonicalizes object keys. Build names, saved IDs, device state and price observation dates are absent from the fingerprint. Relevant specification, BIOS requirement, price, availability, workload, resolution and analysis method changes affect report identity. Use a feature-specific subset of the stable fields to fit its prompt and configured Groq token reservation. Treat component and source text as data.

Internal helpers in `context-validation.js`, `hardware-context.js` and `analysis-context.js` normalize requests and project trusted records and calculated results. The service uses Admin-backed repositories and performs reads only. No public context endpoint is registered.

### Step 3A benchmark and build fixes

Context version 2 uses `analysis-v4` and the shared
`benchmark-relative-v2` resolver. Summary fields keep the stored index,
rounded rating, method and quality separate. Detailed context also includes
the reference, uncapped relative performance, measurement, variant
limitations and confidence where available. The benchmark evidence
fingerprint covers both projections. Existing 6,500-byte and 17,000-byte
limits remain in force. The resolver preserves the same production
publication restrictions as the Builder and distinguishes missing,
unsupported and withheld scores. See the [hardware benchmark methodology](HARDWARE_SCHEMA_V2.md#runtime-benchmark-interpretation).

Saved-build context lookup continues to verify ownership through
`buildRepository.get(session.uid, savedBuildId)`. It reads by document ID
and does not depend on the [ordered saved-build list index](FIRESTORE_V2.md#saved-build-index).

### Step 3C research context

Context version 3 uses the same server-configured hardware projection as
the Builder. With `HARDWARE_RESEARCH_MODE=true`, the existing direct
hardware reads can include research benchmarks. AI context still requires
a verified session and enforces saved build ownership. Research inputs are
marked `researchBenchmarks` and the marker and benchmark data contribute
to the fingerprint. Context includes the unrounded benchmark-relative
percentage, methodology and confidence. Overall suitability weights
unrounded bounded ratings before rounding the result. The existing
6,500-byte and 17,000-byte projection caps still apply.

Future AI features must construct context from the verified request on the
server. Preserve the research marker when projecting inputs for a report.
Enable AI separately only where source permissions cover the intended
provider processing. [College project research mode](FIRESTORE_V2.md#college-project-research-mode)

