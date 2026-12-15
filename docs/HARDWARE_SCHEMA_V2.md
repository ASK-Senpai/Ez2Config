# EZConfig V2 — Hardware Data Contract

## Scope

New data only. No old component records, benchmark scores or prices will be imported. The existing Firebase project and users remain shared. Existing `components` and `builds` are untouched. New hardware lives in `components_v2/{category}/items/{id}`. New saved builds are intended for `builds_v2`; switching the existing build service is a later step. The current builder will support six categories, with `vgpu` used internally for integrated graphics. Case and cooler selection are outside the initial scope; physical clearance, cooler adequacy and complete thermal compatibility cannot be guaranteed.

## Identity and common fields

All records have `schemaVersion: 2`, a stable lowercase ASCII hyphen-separated `id` equal to the Firestore document ID, `category`, `brand`, `name`, `model`, `nameLowercase`, `searchTokens`, `launchYear`, `marketStatus`, `specifications`, `benchmarks`, `pricing`, `sources`, and `updatedAt`.

Use globally distinguishable IDs including manufacturer and model (and exact capacity/kit/variant where necessary), for example `nvidia-rtx-4090`. Do not generate IDs from mutable prices or scores. CPU suffix variants are separate documents. GPU records initially represent reference GPU models, not individual aftermarket cards; their board dimensions and connector configurations cannot be assumed to match every retail card. Motherboards, RAM, storage and PSUs represent identifiable retail models, not synthetic generic products. Integrated graphics records distinguish materially different configurations; CPU records reference them using `integratedGraphicsId`.

Identity fields are required nonempty strings; launchYear is an integer or null. `marketStatus` is one of `current`, `legacy`, `discontinued`, `unknown`; do not infer it solely from year. `nameLowercase` and `searchTokens` are derived from verified names/model aliases, not invented keywords. Source records require publisher, URL, covered field paths and verification date. Every populated specification must have traceable evidence; documented modeled power estimates must be clearly distinguishable from measured or manufacturer-rated power.

Use null for unknown or inapplicable scalar values, never zero as a missing sentinel. Zero means a verified zero. Empty arrays mean no verified entries; do not infer an unsupported capability from an empty array. Booleans may be null if unknown. `cpuSupportListComplete` defaults to false until a verified complete list is collected. Dates in local JSON are ISO 8601 UTC strings; seeding may convert them to Firestore timestamps under a single documented conversion policy. No undefined, NaN, Infinity or numeric strings for numeric fields.

## Category-specific specification rules

The exact allowed keys and initial defaults are defined in `src/lib/hardware/schema.js`.

| Category | Important fields and interpretation |
|---|---|
| CPU | Cores and threads are total counts. Hybrid core counts are optional. Clocks are GHz. Base and max power are vendor-defined limits, not interchangeable; record the source and meaning. Memory speed is MT/s. CPU iGPU references must resolve to a `vgpu` record. A CPU known to have no iGPU has `hasIntegratedGraphics: false` and a null reference. |
| GPU | VRAM is GB, bandwidth GB/s, board power W, PCIe generation and lanes numeric. Recommended PSU power is vendor guidance, not GPU consumption. Reference-model GPU specifications are not guarantees for every aftermarket SKU. |
| Motherboard | Socket and chipset are separate. Memory type and form factor are separate. CPU support list references exact CPU IDs; unknown or incomplete coverage cannot establish compatibility. BIOS requirements must be checked from vendor support documentation; socket equality alone is insufficient. M.2 slot entries use `createM2SlotTemplate()` and describe supported protocols, sizes and lane capability. |
| RAM | Capacity is total kit GB, not per-module capacity. Module count is an integer. Transfer rate is MT/s, not MHz. CAS latency is cycles. ECC and registered memory are independent properties. XMP/EXPO support does not guarantee rated speed on every board. |
| Storage | Capacity is advertised decimal GB. Distinguish SSD and HDD. Interface describes protocol (`NVMe` or `SATA`); form factor describes physical size (`M.2-2280`, `2.5-inch`, `3.5-inch`, etc.). Sequential throughput is MB/s; endurance is TBW where applicable. |
| PSU | Wattage is rated DC output W. Connector fields are counts of available connectors, not number of cables. Keep EPS and PCIe connectors distinct. Do not treat efficiency certification as a reliability or quality score. |
| vGPU | Integrated graphics has shared system memory rather than guaranteed dedicated VRAM. Compute units, execution units and graphics cores are architecture-specific and not directly comparable. No standalone pricing or separate power addition to CPU package power. |

Canonical strings: memory type `DDR4`/`DDR5` (extend explicitly for supported older types); RAM form factor `DIMM`/`SO-DIMM`; motherboard form factor `ATX`/`Micro-ATX`/`Mini-ITX` (extend explicitly); storage type `SSD`/`HDD`; PSU modularity `non-modular`/`semi-modular`/`fully-modular`. Socket names must use a single consistent spelling per platform. Numeric counts and capacities must be nonnegative and positive where meaningful. Unknown specifications result in an unknown compatibility outcome rather than a false pass/fail.

## Benchmark contract

Only CPU, GPU and vGPU documents carry benchmark objects. Other categories use null. Measurements preserve raw values, test identity, test version, metric, unit, test configuration, source URL and collection date. `testId` identifies a stable workload; `testConfiguration` describes relevant hardware, resolution, preset, rendering mode, API and other settings, or records known limitations. Do not combine measurements from incompatible test versions or configurations as if directly comparable. vGPU performance depends strongly on memory and CPU configuration.

Normalized gaming and productivity scores start null. The RTX 4090 reference ID and target GPU score 1000 are constants, not collected measurements. Do not populate the RTX 4090 score or other normalized scores until the benchmark pipeline and reference measurements are established. CPU gaming, CPU productivity, GPU gaming and GPU productivity normalization scales must be explicitly defined later; separate normalized scales are not inherently comparable. Never infer a bottleneck simply by dividing unrelated CPU and GPU scores. Scores must have a reproducible version and calculation date. A later FPS engine must use workload/resolution-specific evidence and disclose uncertainty. No fabricated FPS or benchmark values.

### Runtime benchmark interpretation

`src/lib/hardware/analysis/ratings.js` resolves
`benchmarks.normalized.gamingScore`, `productivityScore` and `scoreVersion`
against the relevant evidence in `benchmarks.measurements`. A verified
separate CPU gaming method may come from the CPU provenance record. A
null legacy `gamingIndex` on a GPU has no effect. The resolver keeps the
stored index, measurement, runtime method, comparison group, uncapped
relative percentage and rounded 0–100 display rating separate.

| Group | Reference and calculation |
| --- | --- |
| CPU | The existing FPSHQ gaming reference is 1,000. The main Blender 4.5.0 CPU display reference is 2,500.56. Separate provisional CPU cohorts keep their own references in `performance-scales.json`. |
| Dedicated GPU gaming | The explicitly registered 2022–24 Tom's Hardware 1080p Ultra raster methods use their recorded relative percent against an RTX 4090. The 2026 suite uses its 183.6 FPS RTX 4090 result and stays in a separate comparison group. Stored index 1,000 represents 100%. |
| Dedicated GPU productivity | The registered Blender Cycles methods use rendering throughput divided by their recorded RTX 4090 reference, times 100. The supported references are 12,495.07 and 11,062.11 samples/min for Blender 4.5.0 and 11,571 for the provisional cross-version Blender 3.4.0 cohort. Backend and source cohort are retained. This is a rendering indicator. |
| Integrated graphics | The existing PassMark G3D or Time Spy Graphics gaming and Geekbench 6 OpenCL productivity cohorts retain their own display scales. Their estimates do not use the dedicated GPU display method. |

For example, the RTX 3060 12GB has a gaming index of 469, backed by a
46.9% raster measurement, and a productivity index of 172.47, backed
by 2,155.05 / 12,495.07 samples/min, or about 17.247%. The resulting
display ratings are 47 and 17. The Blender median is shared across device
variants. Imported variant-adjusted raster scores remain provisional and
are grouped separately from direct measurements. Above-reference
percentages remain available for like-for-like comparison even when the
display reaches 100. Unknown methods, missing evidence, inconsistent
values and publication restrictions have separate unavailable reasons.

System Analysis, catalogue, Compare Builds, FPS, value, gaming balance and
AI context use this resolver. Overall build suitability is a weighted
heuristic of separate component display ratings (35% CPU / 65% graphics
for gaming, 50% / 50% for productivity). It requires a complete build,
both ratings and no confirmed compatibility or power issue. In-stock
recorded prices and method-specific comparisons govern value calculations.

The existing `native-raster-balance-v1` heuristic models CPU capacity
against the i5-12400F and GPU capacity against the RTX 3060 through the
matching suite's RTX 4090 anchor. Equal capacity for that reference pair
at 1080p is an assumption. The model uses its existing fixed and pixel
cost terms for 1440p and 4K. Those results have low confidence and do
not describe measured utilization, FPS or FPS loss. The paired workload
calibration table currently contains no measured profiles. Game FPS
still requires separate game-specific evidence.

The 1080p reference pair appears as **Reference baseline** in the Builder.
AI context flags the assumed balance and omits the numerical imbalance
for that reference pair.

The local audit covered all 76 dedicated GPUs and 21 integrated GPUs.
All 97 records resolved both metrics from the local evidence. The
dedicated gaming entries include six variant estimates. Method or
measurement metadata marked 18 dedicated gaming and 55 dedicated
productivity results provisional, independent of the catalogue's research
publication status. All 21 integrated results are provisional for both
metrics. The private-research production projection excludes those
graphics benchmarks regardless of local resolution success. See
[Firestore V2](FIRESTORE_V2.md) for the publication requirements.

### Graphics source review

`HARDWARE_RESEARCH_MODE=true` exposes the existing research-based ratings
through the college project's Free tools. Methodology, attribution,
reference values and variant uncertainty remain part of the results.
Commercial publication remains a separate approval process.
[Server configuration](FIRESTORE_V2.md#college-project-research-mode)

- Dedicated gaming relies on Tom's Hardware raster testing and some
  TechSpot variant comparisons. The repository has no commercial reuse
  sign-off for those data. Preserve the 2022–24 and 2026 suite distinction
  and treat adjusted variants as estimates. Obtain the applicable
  permission or use commissioned or directly measured results with
  documented redistribution rights. [Future terms](https://futureplc.com/terms-conditions/) · [TechSpot terms](https://www.techspot.com/terms.html)
- Dedicated rendering primarily uses LessWork Lab aggregates. Some
  records use RenderJuice or CPU-Compare. The checkout does not document
  reuse rights for those derived data or trace each value to an official
  snapshot. The official Blender Open Data archive offers CC0 data.
  Recompute a separate release candidate directly from that archive with
  matching Blender version, backend, reference and sample selection.
  Shared device medians remain provisional. [Blender Open Data license](https://opendata.blender.org/download/)
- Integrated graphics relies on Geekbench Browser OpenCL plus PassMark
  G3D or third-party Time Spy results. The repository has no signed-off
  redistribution rights for these inputs. Obtain a license covering the
  data and its intended display or replace the methodology with reproducible
  tests whose results can be published. Review UL and the originating
  publisher for Time Spy. [PassMark data licensing](https://www.passmark.com/services/market-analysis.php) · [Geekbench 6 terms](https://www.primatelabs.com/legal/eula-v6.html)

## Pricing contract

Purchasable components have INR pricing; vGPU pricing is null. Retail offers must identify the actual matching product, retailer, amount, product URL, availability and check date. For a reference GPU, offers may represent verified cards using that GPU, clearly identified by productName. Do not use prices from another GPU, RAM kit size, CPU suffix or different product. Use positive numeric INR prices for verified offers and null if unknown. Availability values: `in-stock`, `out-of-stock`, `limited`, `unknown`. Min and max prices are derived from eligible verified in-stock/limited offers, not fabricated estimates or MSRP converted from USD. Empty eligible offers produce null min/max prices. Price freshness and matching policies will be defined during scraper implementation. Avoid unbounded price history in component documents; current offers only.

## Compatibility and limitations

The later compatibility engine will use CPU socket, vendor CPU support, memory type and form factor, RAM capacity and module count, storage interfaces and slots, PCIe capabilities and power information. PCIe generation differences and supported memory downclocking are not automatically incompatibilities. Some results require BIOS version, physical clearance, thermal design, power connectors, lane sharing or exact GPU board data that may be unavailable. Report unknowns instead of promising full compatibility. Component power must distinguish measured, rated and estimated values. Do not add the integrated GPU's power separately to CPU package power. PSU efficiency must not be subtracted from its rated DC output when sizing it.

CPU graphics availability and link resolution are tracked separately. A CPU with `hasIntegratedGraphics` set to false has no iGPU. A CPU with true and a verified link has verified iGPU data. A CPU with true and no verified link has integrated graphics with unresolved data. A null value means graphics availability is unknown.

A configuration with a CPU confirmed to have no integrated graphics and no dedicated GPU must issue a critical compatibility warning. GPU-dependent performance results must be unavailable for that configuration. A missing or unresolved graphics record must also leave GPU-dependent results unavailable unless a verified dedicated GPU has been selected.

The separate CPU-to-vGPU map is applied during dataset assembly and source observations remain intact. For motherboard selection, require an exact verified CPU-to-motherboard link and check its BIOS and revision conditions. A board marked not ready for selection remains outside the selectable set.

## Data collection and storage

Fresh datasets will be created in later steps from manufacturer specifications and verified benchmark/retailer sources, subject to applicable access and reuse permissions. Proposed source files: `data/hardware/cpu.json`, `gpu.json`, `motherboard.json`, `ram.json`, `storage.json`, `psu.json`, `vgpu.json`. Each contains an array of complete records. Do not create these datasets with fake records now. Validation will enforce category-specific fields, types, source coverage, ID uniqueness, cross-references and pricing/benchmark consistency before seeding. Missing data must be reported. Keep arrays bounded to fit Firestore document and index limits; full historical measurements, large support lists or extensive offers may require separate storage later. Do not create indexes or modify rules in this step. New collections will be accessed through authorized server-side services; Admin SDK bypasses rules, so those services must enforce access checks. No old hardware reads or writes.

## End of data contract
