import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicComponent } from "../../src/lib/hardware/catalogue-projection.mjs";
import { checkCompatibility } from "../../src/lib/hardware/compatibility.js";
import { resolveBenchmark } from "../../src/lib/hardware/analysis/ratings.js";
import {
    analyzeWorkloadBottleneck, bottleneckWorkload, compareCapacities
} from "../../src/lib/hardware/analysis/workload-bottleneck.js";
import model from "../../src/lib/hardware/analysis/bottleneck-model.json" with { type: "json" };

const read = (name) => JSON.parse(readFileSync(new URL(`../../data/hardware/final/${name}.json`, import.meta.url)));
const { gamingIndices } = read("research-provenance");
const records = new Map(["cpu", "gpu", "vgpu", "ram", "psu"].flatMap(read).map((item) => [item.id, item]));

function component(id) {
    const item = records.get(id);
    assert(item, id);
    const projected = publicComponent(item, null, { includeMeasurements: true });
    const scores = projected.benchmarks.normalized;
    if (scores.scoreVersion) {
        const gameMethod = gamingIndices[id]?.scoreVersion;
        scores.gamingScoreVersion = gameMethod ?? null;
    }
    return projected;
}

for (const reference of [model.cpuReference, model.gpuReference]) {
    const item = component(reference.id);
    assert.equal(item.benchmarks.normalized.gamingScore, reference.gamingScore);
    assert.equal(resolveBenchmark(item, "gaming").benchmarkVersion, reference.method);
}
const anchor = records.get(model.graphicsAnchor.id);
assert(anchor.benchmarks.measurements.some((m) =>
    m.testVersion === "2022-2024" && m.metric === "relativeGamingPerformance" && m.value === 100));
assert.equal(anchor.benchmarks.normalized.gamingScore, model.graphicsSuites["legacy-raster"].anchorScore);

const suites = Object.values(model.graphicsSuites);
const requiredMethods = [...records.values()].filter((r) => ["gpu", "vgpu"].includes(r.category));
for (const item of requiredMethods) {
    const method = resolveBenchmark(component(item.id), "gaming").benchmarkVersion;
    assert.equal(suites.filter((suite) => suite.methods.includes(method)).length, 1, item.id);
}
const rtx5090 = records.get("nvidia-rtx-5090");
const newRaster = rtx5090.benchmarks.measurements.find((m) => m.testVersion === "2026-hierarchy" && m.metric === "averageFPS");
assert.equal(newRaster.testConfiguration.reference, "RTX 4090");
assert.equal(newRaster.testConfiguration.referenceFPS, 183.6);
assert(Math.abs(newRaster.value / newRaster.testConfiguration.referenceFPS * model.graphicsSuites["2026-raster"].anchorScore
    - rtx5090.benchmarks.normalized.gamingScore) < 0.01);
for (const item of requiredMethods.filter((record) => record.category === "vgpu")) {
    const timeSpy = model.graphicsSuites["time-spy-graphics"].methods.includes(item.benchmarks.normalized.scoreVersion);
    const measurement = item.benchmarks.measurements.find((m) => m.testId === (timeSpy ? "3dmark-time-spy-graphics" : "passmark-g3d"));
    assert.equal(measurement.testConfiguration.referenceHardwareId, "nvidia-geforce-rtx-4090");
    assert.equal(measurement.testConfiguration.referenceValue, timeSpy ? 36924 : 38016);
    const factor = measurement.testConfiguration.estimateFactor ?? 1;
    assert(Math.abs(measurement.value * factor / measurement.testConfiguration.referenceValue * 1000
        - item.benchmarks.normalized.gamingScore) < 0.01, item.id);
}
assert.equal(model.renderingCost.fixedFraction + model.renderingCost.pixelFraction, 1);

assert.equal(compareCapacities(100, 100).limitingComponent, "Balanced");
for (const [cpu, gpu, score, limit] of [[100, 200, 50, "CPU"], [200, 100, 50, "GPU"]]) {
    assert.deepEqual(compareCapacities(cpu, gpu), {
        score, limitingComponent: limit, severity: "High", estimatedSystemCapacity: 100
    });
}
for (const [score, band] of [[0, "Balanced"], [10, "Balanced"], [10.1, "Minor"], [20, "Minor"],
    [20.1, "Moderate"], [35, "Moderate"], [35.1, "High"], [50, "High"], [50.1, "Severe"]]) {
    assert.equal(compareCapacities(100 - score, 100, true).severity, band);
}
for (const invalid of [null, undefined, 0, -1, Infinity, NaN, "100"]) {
    assert.equal(compareCapacities(invalid, 100), null);
    assert.equal(compareCapacities(100, invalid), null);
}
assert.equal(compareCapacities(Number.MIN_VALUE, Number.MAX_VALUE).score, 100);

const configurations = [
    ["i5-12400 + RTX 5090", "intel-core-i5-12400", "nvidia-rtx-5090", "1080p", 60, "CPU", "Severe"],
    ["i5-12400 + RTX 5090", "intel-core-i5-12400", "nvidia-rtx-5090", "1440p", 40, "CPU", "High"],
    ["i5-12400 + RTX 5090", "intel-core-i5-12400", "nvidia-rtx-5090", "2160p", 5, "Balanced", "Balanced"],
    ["i5-12400F + RTX 3060 12GB", model.cpuReference.id, model.gpuReference.id, "1080p", 0, "Balanced", "Balanced"],
    ["Ryzen 7 9800X3D + GTX 1650", "amd-ryzen-9800x3d", "nvidia-gtx-1650-4gb-gddr5", "1080p", 80, "GPU", "Severe"],
    ["Ryzen 7 9800X3D + RTX 5090", "amd-ryzen-9800x3d", "nvidia-rtx-5090", "1080p", 25, "CPU", "Moderate"],
    ["Ryzen 7 8700G + Radeon 780M", "amd-ryzen-8700g", null, "1080p", 65, "GPU", "Severe"]
];
for (const [label, cpuId, gpuId, resolution, score, limit, severity] of configurations) {
    const cpu = component(cpuId);
    const gpu = gpuId ? component(gpuId) : null;
    const integrated = gpu ? null : component(cpu.specifications.integratedGraphicsId);
    const result = analyzeWorkloadBottleneck({ cpu, gpu }, integrated, resolution);
    assert.deepEqual([result.available, result.score, result.limitingComponent, result.severity, result.confidence],
        [true, score, limit, severity, "Low"]);
    if (!gpu) {
        assert.equal(integrated.id, "amd-radeon-780m-2900mhz");
        assert(result.methodology.assumptions.includes(model.assumptions.integratedGraphics));
    }
    console.log(label, resolution, `${result.score}%`, result.limitingComponent, result.severity, result.confidence,
        `(CPU ${result.cpuRelativeCapacity.toFixed(3)}×, GPU ${result.gpuRelativeCapacity.toFixed(3)}×)`);
}

const cpu = component("intel-core-i5-12400");
const gpu = component("nvidia-rtx-5090");
const psu = component("corsair-cp-9020278-in");
const build = { cpu, gpu, psu };
const compatibility = checkCompatibility(build);
const psuWarning = compatibility.issues.find((issue) => issue.code === "PSU_BELOW_RECOMMENDATION");
assert.match(psuWarning?.message ?? "", /1000W.*650W/);
assert.equal(analyzeWorkloadBottleneck(build, null, "1080p").score, 60);
assert.match(analyzeWorkloadBottleneck({ cpu: component(model.cpuReference.id) }, null, "1080p").explanation,
    /Select a dedicated graphics card/);
assert.match(analyzeWorkloadBottleneck({ cpu }, null, "1080p").explanation,
    /Select a processor and graphics solution/);
const invalidGpu = structuredClone(gpu);
invalidGpu.benchmarks.normalized.gamingScore = 0;
assert.match(analyzeWorkloadBottleneck({ cpu, gpu: invalidGpu }, null, "1080p").explanation,
    /5090.*No benchmark score/);
invalidGpu.benchmarks.normalized.gamingScore = 1000;
invalidGpu.benchmarks.normalized.gamingScoreVersion = "unmapped-method";
assert.match(analyzeWorkloadBottleneck({ cpu, gpu: invalidGpu }, null, "1080p").explanation,
    /5090.*methodology is unsupported/);

const rtx3060 = { ...component(model.gpuReference.id), gamingIndex: null, approvedForProduction: false };
const gaming = resolveBenchmark(rtx3060, "gaming");
const productivity = resolveBenchmark(rtx3060, "productivity");
assert.equal(gaming.relativePercent, 46.9);
assert.equal(gaming.score, 47);
assert(Math.abs(productivity.relativePercent - 17.247) < 0.001);
assert.equal(productivity.score, 17);
assert.equal(productivity.measurement.testConfiguration.variantSpecific, false);
assert.equal(productivity.provisional, true);
const i5 = component(model.cpuReference.id);
assert.equal(resolveBenchmark(i5, "gaming").score, 54);
assert.equal(resolveBenchmark(i5, "productivity").score, 25);
assert.equal(analyzeWorkloadBottleneck({ cpu: i5, gpu: rtx3060 }, null, "1080p")
    .methodology.assumedReferenceBalance, true);
const privateGpu = { ...rtx3060, researchRestricted: true, benchmarks: { normalized: {} } };
assert.equal(resolveBenchmark(privateGpu, "gaming").reason, "publication-restricted");

// Synthetic fixtures exercise the calibrated path without importing fictional measurements.
const workload = {
    approved: true, workload: bottleneckWorkload, resolution: "1080p", protocol: "fixture",
    workloadVersion: "fixture-v1", unit: "fps", sourceUrl: "https://example.org/test", confidence: "High"
};
const cpuFixture = { ...workload, id: cpu.id, capacity: 100, evidenceId: "cpu-run" };
const gpuFixture = { ...workload, id: gpu.id, capacity: 200, evidenceId: "gpu-run" };
const calibrated = (cpuProfile, gpuProfile) =>
    analyzeWorkloadBottleneck(build, null, "1080p", { cpu: [cpuProfile], gpu: [gpuProfile] });
const exact = calibrated(cpuFixture, gpuFixture);
assert.equal(exact.score, 50);
assert.equal(exact.confidence, "High");
assert.equal(exact.methodology.mode, "Calibrated workload");
assert.equal(calibrated(cpuFixture, { ...gpuFixture, evidenceId: cpuFixture.evidenceId }).confidence, "Low");
assert.equal(calibrated(cpuFixture, { ...gpuFixture, protocol: "unrelated" }).confidence, "Low");
const interpolated = calibrated({
    ...cpuFixture, id: model.cpuReference.id, gamingScoreVersion: model.cpuReference.method,
    referenceScore: model.cpuReference.gamingScore, minGamingScore: 500, maxGamingScore: 600
}, gpuFixture);
assert.equal(interpolated.confidence, "Medium");
assert.equal(interpolated.score, 50);
console.log(psuWarning.message);
console.log("Reference, integration and mathematical checks passed.");
