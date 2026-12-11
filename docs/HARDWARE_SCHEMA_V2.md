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
