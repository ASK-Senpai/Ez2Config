import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
    createBenchmarkTemplate, createMeasurementTemplate, GPU_REFERENCE_ID, GPU_REFERENCE_SCORE,
} from '../../src/lib/hardware/schema.js';

const STAGING = 'data/hardware/staging';
const CPU_REFERENCE = 'amd-ryzen-7800x3d';
const BLENDER_VERSION = '4.5.0';
const BLENDER_SCENES = ['classroom', 'junkshop', 'monster'];
const MAX_BLENDER_RUNS = 5;
const MIN_RUNS = 3;
const BLENDER_SOURCE = 'https://opendata.blender.org/snapshots/opendata-latest.zip';
const OPEN_GPU = 'https://opengpubenchmarks.com';
const OPEN_GPU_CODE = 'https://github.com/MattyStacks/open-gpu-benchmarks';
const INPUTS = {
    cpu: ['amd-cpu', 'intel-cpu'],
    gpu: ['amd-gpu', 'nvidia-gpu', 'intel-gpu'],
    vgpu: ['vgpu'],
};

const clean = value => String(value ?? '').replace(/[®™©]|\((?:r|tm|c)\)/gi, '')
    .normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const positive = value => Number.isFinite(value) && value > 0;
const date = value => Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const digest = value => createHash('sha256').update(value).digest('hex');
const increment = (map, key) => { map[key] = (map[key] ?? 0) + 1; };

export function cpuModel(value) {
    const label = clean(value).replace(/^\d+(?:th|st|nd|rd) gen /, '')
        .replace(/ @ .*$/, '').replace(/\s+with radeon.*$/, '')
        .replace(/ \d+[- ]core(?: processor)?$/, '').replace(/ (?:cpu|processor)$/, '');
    const amd = label.match(/^(?:amd )?ryzen [3579] (\d{4}[a-z0-9]*)$/);
    if (amd) return `amd|${amd[1]}`;
    const intel = label.match(/^(?:intel )?core (i[3579]-\d{5}[a-z]*)$/);
    if (intel) return `intel|${intel[1]}`;
    const ultra = label.match(/^(?:intel )?core ultra ([579])(?: processor)?[ -](\d{3}[a-z]*(?: plus)?)$/);
    return ultra ? `intel|${ultra[1]} ${ultra[2]}` : null;
}

function gpuLabel(value) {
    const label = clean(value).replace(/^(?:nvidia |amd |intel )/, '').replace(/^geforce |^radeon /, '')
        .replace(/\s+(?:graphics|founders edition)$/, '');
    const capacity = Number(label.match(/\b(\d+)\s*gb\b/)?.[1]) || null;
    const memory = label.match(/\bgddr[567]x?\b/)?.[0] ?? null;
    return { model: label.replace(/\b\d+\s*gb\b|\bgddr[567]x?\b/g, '').replace(/\s+/g, ' ').trim(), capacity, memory };
}

export function matchGpu(gpus, name, capacity = null) {
    const label = gpuLabel(name);
    if (capacity !== null && label.capacity !== null && capacity !== label.capacity) {
        return { reason: 'conflicting VRAM capacity' };
    }
    const requiredCapacity = capacity ?? label.capacity;
    const model = label.model;
    const matches = gpus.filter(record => {
        const candidate = gpuLabel(record.brand === 'Intel' ? `arc ${record.model}` : record.model);
        return (candidate.model === model || candidate.model.startsWith(`${model} 50th anniversary`) || candidate.model === `${model} lp`)
            && (requiredCapacity === null || record.specifications.vramGB === requiredCapacity)
            && (label.memory === null || clean(record.specifications.memoryType) === label.memory);
    });
    if (matches.length === 1 && gpuLabel(matches[0].brand === 'Intel' ? `arc ${matches[0].model}` : matches[0].model).model === model) {
        return { id: matches[0].id };
    }
    return { reason: matches.length ? 'ambiguous GPU variant' : 'GPU model outside staged desktop catalogue',
        possibleIds: matches.map(record => record.id) };
}

export function matchIntegrated(hardware, row) {
    const cpu = hardware.cpus.get(cpuModel(row.cpu));
    const id = hardware.graphicsLinks[cpu?.id];
    const config = hardware.graphicsConfigurations.get(id);
    const label = clean(row.gpu_name);
    const clock = Number(id?.match(/-(\d+)mhz$/)?.[1]);
    const reportedModel = config?.configuration.observedGraphicsModel;
    const linkedModel = hardware.byId.get(id)?.model;
    const matchesModel = [reportedModel, linkedModel].filter(Boolean).some(name =>
        label.replace(/^(?:amd|intel) /, '') === clean(name).replace(/\s+graphics (?=\d)/, ' '));
    if (id && matchesModel && row.gpu_clock_mhz === clock && positive(row.memory_gb) && positive(row.memory_channels)
        && /^(?:lp)?ddr[45].*\d{4}/i.test(row.memory_type ?? '')) return { id };
    return { reason: 'integrated graphics lacks exact CPU linkage, graphics identity, clock or memory configuration' };
}

const readJson = async file => JSON.parse(await readFile(file, 'utf8'));

async function loadHardware() {
    const byId = new Map();
    const cpus = new Map();
    const gpus = [];
    for (const [category, names] of Object.entries(INPUTS)) {
        for (const name of names) {
            for (const record of await readJson(path.join(STAGING, `${name}-candidates.json`))) {
                if (record.category !== category || byId.has(record.id)) throw new Error(`Invalid staging identity: ${record.id}`);
                byId.set(record.id, record);
                if (category === 'gpu') gpus.push(record);
                if (category === 'cpu') {
                    const key = `${clean(record.brand)}|${clean(record.model)}`;
                    if (cpus.has(key)) throw new Error(`Duplicate CPU model: ${key}`);
                    cpus.set(key, record);
                }
            }
        }
    }
    const { links: graphicsLinks } = await readJson(path.join(STAGING, 'cpu-igpu-links.json'));
    const { configurations } = await readJson(path.join(STAGING, 'vgpu-review.json'));
    for (const [cpu, gpu] of Object.entries(graphicsLinks)) {
        if (byId.get(cpu)?.specifications.hasIntegratedGraphics !== true || byId.get(gpu)?.category !== 'vgpu') {
            throw new Error(`Broken CPU-to-vGPU link: ${cpu}`);
        }
    }
    if (byId.get(CPU_REFERENCE)?.category !== 'cpu' || byId.get(GPU_REFERENCE_ID)?.category !== 'gpu') {
        throw new Error('Missing benchmark reference hardware');
    }
    return { byId, cpus, gpus, graphicsLinks, graphicsConfigurations: new Map(configurations.map(x => [x.id, x])) };
}

function addMeasurement(item, fields) {
    item.benchmarks.measurements.push({ ...createMeasurementTemplate(), ...fields });
}

export function acceptUniqueRecord(seen, key, value, stats) {
    const fingerprint = digest(JSON.stringify(value));
    if (!seen.has(key)) { seen.set(key, fingerprint); return true; }
    if (seen.get(key) !== fingerprint) throw new Error(`Conflicting duplicate source record: ${key}`);
    stats.duplicates++;
    return false;
}

function markUnmatched(stats, name, { reason, possibleIds }) {
    const key = `${reason}|${name}`;
    const entry = stats.unmatched.get(key) ?? { name, reason, observations: 0, ...(possibleIds?.length ? { possibleIds } : {}) };
    entry.observations++;
    stats.unmatched.set(key, entry);
}

export function blenderRun(row, version, hardware) {
    const scenes = row.data;
    if (!Array.isArray(scenes) || !scenes.length || scenes[0].blender_version?.version !== version) return { skip: 'other version or legacy export' };
    const first = scenes[0];
    const system = first.system_info;
    const backend = first.device_info?.device_type;
    if (system?.system !== 'Windows' || system.bitness !== '64bit' || system.num_cpu_sockets !== 1) return { skip: 'outside single-socket Windows x64 cohort' };
    const devices = first.device_info.compute_devices;
    const name = devices?.[0]?.name;
    if (!name || devices.length !== 1) return { skip: 'missing device or multi-device run' };
    const host = backend === 'CPU' ? name : system.devices?.find(device => device.type === 'CPU')?.name;
    const hostRecord = hardware.cpus.get(cpuModel(host));
    if (backend !== 'CPU' && !hostRecord) return { unmatched: name, reason: 'desktop GPU form factor not established by its host or device evidence' };
    const configuration = {
        backend, os: system.system, bitness: system.bitness, build: first.blender_version.build_hash,
        scriptChecksum: first.benchmark_script?.checksum,
        scenes: scenes.map(scene => [scene.scene?.label, scene.scene?.checksum, scene.stats?.time_limit]).sort(([a], [b]) => String(a).localeCompare(String(b))),
    };
    const valid = typeof row.id === 'string' && date(first.timestamp) && configuration.build && configuration.scriptChecksum
        && JSON.stringify(configuration.scenes.map(([label]) => label)) === JSON.stringify(BLENDER_SCENES)
        && scenes.every(scene => scene.blender_version?.version === version && scene.blender_version.build_hash === configuration.build
            && scene.benchmark_script?.checksum === configuration.scriptChecksum && scene.device_info?.device_type === backend
            && scene.device_info.compute_devices?.length === 1 && scene.device_info.compute_devices[0].name === name
            && scene.system_info?.system === system.system && scene.system_info.num_cpu_sockets === 1
            && scene.scene?.checksum && positive(scene.stats?.samples_per_minute) && scene.stats?.time_limit === 30);
    if (!valid) return { skip: 'incomplete or inconsistent three-scene run' };

    if (backend === 'CPU' && (!hostRecord || system.num_cpu_threads !== hostRecord.specifications.threads)) {
        return { unmatched: name, reason: hostRecord ? 'enabled thread count differs from staged CPU' : 'CPU model outside staged desktop catalogue' };
    }
    const matched = backend === 'CPU' ? { id: hostRecord.id } : matchGpu(hardware.gpus, name);
    if (!matched.id) return { unmatched: name, ...matched };
    return {
        id: matched.id, sourceId: row.id, configuration, version, name, host,
        timestamp: date(first.timestamp), threads: system.num_cpu_threads,
        scores: Object.fromEntries(scenes.map(scene => [scene.scene.label, scene.stats.samples_per_minute])),
    };
}

async function fileHash(file) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
}

// Stream the one listed ZIP member. No paths are extracted to the filesystem.
async function readBlender(file, version, hardware, candidates, source) {
    const members = execFileSync('tar', ['-tf', file], { encoding: 'utf8' }).trim().split(/\r?\n/);
    const jsonl = members.filter(name => /^opendata-[\d+:-]+\.jsonl$/.test(name));
    if (jsonl.length !== 1 || !members.includes('LICENSE.txt')) throw new Error('Unexpected Blender snapshot layout');
    const license = execFileSync('tar', ['-xOf', file, 'LICENSE.txt'], { encoding: 'utf8' });
    if (!/CC0 1\.0 Universal|Creative Commons CC0/i.test(license)) throw new Error('Unrecognized Blender archive license');
    Object.assign(source, { snapshotMember: jsonl[0], sha256: await fileHash(file) });
    const child = spawn('tar', ['-xOf', file, jsonl[0]], { stdio: ['ignore', 'pipe', 'inherit'] });
    const completion = once(child, 'close');
    const seen = new Map();
    const groups = new Map();
    const stats = { inputRows: 0, selectedVersionRows: 0, duplicates: 0, skipped: {}, unmatched: new Map() };
    try {
        for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
            if (!line.trim()) continue;
            stats.inputRows++;
            if (!line.includes(`"${version}"`)) continue;
            const row = JSON.parse(line);
            const run = blenderRun(row, version, hardware);
            if (run.skip === 'other version or legacy export') continue;
            stats.selectedVersionRows++;
            if (run.skip) { increment(stats.skipped, run.skip); continue; }
            if (run.unmatched) { markUnmatched(stats, run.unmatched, run); continue; }
            if (!acceptUniqueRecord(seen, run.sourceId, run, stats)) continue;
            const key = JSON.stringify(run.configuration);
            const models = groups.get(key) ?? new Map();
            const data = models.get(run.id) ?? { count: 0, sample: [] };
            data.count++;
            data.sample.push(run);
            data.sample.sort((a, b) => b.timestamp.localeCompare(a.timestamp) || a.sourceId.localeCompare(b.sourceId));
            if (data.sample.length > MAX_BLENDER_RUNS) data.sample.pop();
            models.set(run.id, data);
            groups.set(key, models);
        }
        const [code] = await completion;
        if (code !== 0) throw new Error(`Blender archive stream failed: tar exited ${code}`);
    } catch (error) {
        child.kill();
        throw error;
    }
    for (const models of groups.values()) {
        for (const { sample } of models.values()) {
            for (const run of sample) {
                for (const [scene, value] of Object.entries(run.scores)) addMeasurement(candidates.get(run.id), {
                    testId: `blender-cycles-${scene}`, testVersion: run.version, metric: 'samples_per_minute',
                    unit: 'samples/min', value,
                    testConfiguration: { kind: 'measured-benchmark', sourceId: 'blender-open-data', submissionId: run.sourceId,
                        backend: run.configuration.backend, os: run.configuration.os, bitness: run.configuration.bitness,
                        build: run.configuration.build, scriptChecksum: run.configuration.scriptChecksum,
                        sceneChecksum: run.configuration.scenes.find(([name]) => name === scene)[1], timeLimitSeconds: 30,
                        deviceName: run.name, hostCpu: run.host, enabledThreads: run.threads },
                    sourceUrl: BLENDER_SOURCE, collectedAt: run.timestamp,
                });
            }
        }
    }
    return { groups, stats };
}

function openGpuMatch(hardware, row) {
    if (clean(row.form_factor) !== 'desktop') return matchIntegrated(hardware, row);
    // These product IDs identify exact cards whose extra name tokens are board branding.
    const knownNames = {
        rtx_2080_ti_11gb_zotac_gaming_blower: 'RTX 2080 Ti 11GB',
        rtx_5080_16gb_fe: 'RTX 5080 16GB',
    };
    return matchGpu(hardware.gpus, knownNames[row.gpu_id] ?? row.gpu_name, row.vram_gb ?? null);
}

export function gamingProfile(row) {
    const native = /^(?:native|off|none|disabled)$/i.test(row.upscaling ?? '')
        || row.upscaling === '' && row.metrics?.preset_upscaling === false;
    const config = {
        game: row.game_id, version: row.game_version, resolution: row.resolution,
        preset: row.graphics_preset, api: row.graphics_api, captureMethod: row.capture_method,
        cpu: cpuModel(row.cpu), testbench: row.testbench_id, memoryType: row.memory_type,
        memoryGB: row.memory_gb, memoryChannels: row.memory_channels, os: row.os,
        osDetail: row.os_detail, osBuild: row.os_build, driver: row.driver,
        displayMode: row.display_mode, upscaling: 'native', frameGeneration: row.frame_generation,
    };
    if (row.synthetic !== false || row.game_type !== 'game' || !native || row.frame_generation !== false
        || row.overclocked !== false || !Object.values(config).every(value => value !== null && value !== undefined && value !== '')) {
        return null;
    }
    return JSON.stringify(config);
}

async function readOpenGpu(file, section, hardware, candidates, source) {
    const data = await readJson(file);
    const url = `${OPEN_GPU}/api/v1/${section}.json`;
    const license = 'https://creativecommons.org/licenses/by/4.0/';
    if (data._source?.url !== url || data._license?.name !== 'CC-BY-4.0' || data._license?.url !== license
        || data._license?.attribution !== 'Open GPU Benchmarks' || data.metadata?.license?.id !== 'CC-BY-4.0'
        || !data.metadata?.release_version || !/^[a-f0-9]{7,40}$/i.test(data.metadata?.commit)
        || !Array.isArray(data.records) || data.records.length !== data.count) {
        throw new Error(`Invalid Open GPU Benchmarks ${section} export or license`);
    }
    Object.assign(source, {
        sha256: await fileHash(file), release: data.metadata.release_version,
        generatedAt: date(data._source.generated_at), revision: data.metadata.commit,
    });
    const stats = { inputRows: data.records.length, verifiedRows: 0, duplicates: 0, skipped: {}, unmatched: new Map() };
    const seen = new Map();
    const gaming = new Map();
    for (const row of data.records) {
        const rawDate = date(row.date);
        if (section !== 'official' || row.source !== section || row.synthetic !== false || data.metadata.synthetic_data === true
            || row.proof_level !== 'maintainer-verified' || !row.id || !rawDate || !row.game_id || !positive(row.avg_fps)
            || !/^data\/official\/[a-z0-9_-]+\/result_[a-z0-9_-]+\.ya?ml$/i.test(row.source_file ?? '')) {
            const reason = section === 'community' ? 'published community summary without original verified runs'
                : 'synthetic placeholder or insufficient verified run evidence';
            increment(stats.skipped, reason);
            continue;
        }
        if (!acceptUniqueRecord(seen, row.id, row, stats)) continue;
        const match = openGpuMatch(hardware, row);
        if (!match.id) { markUnmatched(stats, row.gpu_name ?? row.gpu_id, match); continue; }
        stats.verifiedRows++;
        const item = candidates.get(match.id);
        const config = {
            kind: 'measured-fps', sourceId: 'open-gpu-official', release: source.release, sourceRecordId: row.id,
            gameType: row.game_type, gpuName: row.gpu_name, boardId: row.gpu_id, vramGB: row.vram_gb,
            formFactor: row.form_factor, boardPowerWatts: row.gpu_power_w, gpuClockMHz: row.gpu_clock_mhz ?? null,
            cpu: row.cpu, memoryGB: row.memory_gb, memoryType: row.memory_type, memoryChannels: row.memory_channels,
            resolution: row.resolution, preset: row.graphics_preset, graphicsApi: row.graphics_api,
            captureMethod: row.capture_method, upscaling: row.upscaling, frameGeneration: row.frame_generation,
            driver: row.driver, os: row.os, osDetail: row.os_detail, osBuild: row.os_build,
            testbench: row.testbench_id, displayMode: row.display_mode, powerMode: row.power_mode,
            overclocked: row.overclocked, runTime: row.time, creditName: row.credit_name || null,
            creditUrl: row.credit_source_url || row.credit_url || null,
        };
        for (const [metric, value] of [['avg_fps', row.avg_fps], ['p1_low', row.p1_low]]) {
            if (positive(value)) addMeasurement(item, {
                testId: `open-gpu-${row.game_id}`, testVersion: row.game_version || null, metric, unit: 'fps', value,
                testConfiguration: config, sourceUrl: `${OPEN_GPU_CODE}/blob/${source.revision}/${row.source_file}`,
                collectedAt: rawDate,
            });
        }
        const profile = gamingProfile(row);
        if (!profile || item.category !== 'gpu') continue;
        const models = gaming.get(profile) ?? new Map();
        const runs = models.get(match.id) ?? [];
        runs.push(row.avg_fps);
        models.set(match.id, runs);
        gaming.set(profile, models);
    }
    stats.anchorRowsInExport = data.records.filter(row => openGpuMatch(hardware, row).id === GPU_REFERENCE_ID).length;
    return { gaming, stats };
}

export function normalizedScore(values, referenceValues, target = GPU_REFERENCE_SCORE) {
    function median(numbers) {
        const sorted = [...numbers].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }
    if (!positive(target) || values.length < MIN_RUNS || referenceValues.length < MIN_RUNS
        || !values.every(positive) || !referenceValues.every(positive)) return null;
    return Math.round(100 * target * median(values) / median(referenceValues)) / 100;
}

function chooseProfile(groups, anchor) {
    const compatible = [...groups].filter(([, models]) => (models.get(anchor)?.length ?? 0) >= MIN_RUNS);
    const coverage = models => [...models.values()].filter(values => values.length >= MIN_RUNS).length;
    compatible.sort(([a, left], [b, right]) => coverage(right) - coverage(left) || a.localeCompare(b));
    return compatible[0];
}

function assignScores(groups, anchor, scoreField, version, candidates, calculatedAt) {
    const selected = chooseProfile(groups, anchor);
    if (!selected) return { referenceId: anchor, referenceTarget: GPU_REFERENCE_SCORE, comparableModels: 0, profile: null };
    const [key, models] = selected;
    const reference = models.get(anchor);
    const scoreVersion = `${version}-${digest(key).slice(0, 10)}-${anchor}`;
    let comparableModels = 0;
    for (const [id, values] of models) {
        const score = normalizedScore(values, reference);
        if (score === null) continue;
        const normalized = candidates.get(id).benchmarks.normalized;
        normalized[scoreField] = score;
        normalized.scoreVersion = [normalized.scoreVersion, scoreVersion].filter(Boolean).join(';');
        normalized.calculatedAt = calculatedAt;
        comparableModels++;
    }
    return { referenceId: anchor, referenceTarget: GPU_REFERENCE_SCORE, referenceRunCount: reference.length,
        referenceValues: reference, profile: JSON.parse(key), comparableModels, scoreVersion };
}

function productivityGroups(blender, backend) {
    return new Map([...blender].filter(([key]) => JSON.parse(key).backend === backend).map(([key, models]) => [
        key, new Map([...models].map(([id, { sample }]) => [id, sample.map(run => Object.values(run.scores).reduce((a, b) => a + b, 0))])),
    ]));
}

function summarizeSource(stats) {
    if (!stats) return null;
    return { ...stats, unmatched: [...stats.unmatched.values()].sort((a, b) => b.observations - a.observations || a.name.localeCompare(b.name)) };
}

async function main() {
    const { values } = parseArgs({ options: {
        blender: { type: 'string' }, 'blender-version': { type: 'string', default: BLENDER_VERSION },
        'open-gpu-official': { type: 'string' }, 'open-gpu-community': { type: 'string' },
        'as-of': { type: 'string' },
    } });
    if (!values.blender && !values['open-gpu-official'] && !values['open-gpu-community']) {
        throw new Error('Usage: node scripts/hardware/collect-benchmarks.mjs --blender <official ZIP> --open-gpu-official <official.json> [--open-gpu-community <community.json>]');
    }
    if (!/^\d+\.\d+\.\d+$/.test(values['blender-version'])) throw new Error('Expected an exact Blender release version');
    const calculatedAt = values['as-of'] === undefined ? new Date().toISOString() : date(values['as-of']);
    if (!calculatedAt) throw new Error('Invalid --as-of timestamp');
    const hardware = await loadHardware();
    const candidates = new Map([...hardware.byId].map(([id, { category }]) => [id, {
        hardwareId: id, category, benchmarks: createBenchmarkTemplate(category),
    }]));
    const sources = {
        'blender-open-data': { publisher: 'Blender Foundation / Blender Open Data contributors', url: BLENDER_SOURCE,
            license: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
            methodologyUrl: 'https://opendata.blender.org/about/', licenseEvidenceUrl: 'https://opendata.blender.org/download/',
            methodology: 'Opt-in Blender Cycles community submissions. The launcher records scene samples per minute and run metadata.' },
        'open-gpu-official': { publisher: 'Open GPU Benchmarks', url: `${OPEN_GPU}/api/v1/official.json`,
            attributionUrl: OPEN_GPU, license: 'CC-BY-4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
            methodologyUrl: OPEN_GPU_CODE, methodology: 'Maintainer-verified run export. Each imported result links to its versioned source YAML.' },
        'open-gpu-community': { publisher: 'Open GPU Benchmarks', url: `${OPEN_GPU}/api/v1/community.json`,
            attributionUrl: OPEN_GPU, license: 'CC-BY-4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
            methodologyUrl: OPEN_GPU_CODE, methodology: 'Community summaries may aggregate runs and lack original capture evidence. The current export is review-only.' },
        fpshq: { publisher: 'FPSHQ', url: 'https://fpshq.com/en/data/', license: 'CC-BY-4.0 (publisher documentation)',
            licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', methodologyUrl: 'https://fpshq.com/methodology/',
            status: 'not imported', limitation: 'The live data page and both structured rating endpoints redirected to an inactive-host page. Dataset contents and upstream provenance could not be verified.' },
    };
    const emptyBlender = { groups: new Map(), stats: null };
    const emptyOpenGpu = { gaming: new Map(), stats: null };
    const blender = values.blender ? await readBlender(values.blender, values['blender-version'], hardware, candidates, sources['blender-open-data']) : emptyBlender;
    const official = values['open-gpu-official'] ? await readOpenGpu(values['open-gpu-official'], 'official', hardware, candidates, sources['open-gpu-official']) : emptyOpenGpu;
    const community = values['open-gpu-community'] ? await readOpenGpu(values['open-gpu-community'], 'community', hardware, candidates, sources['open-gpu-community']) : emptyOpenGpu;
    for (const [id, item] of Object.entries(sources)) if (id !== 'fpshq') {
        item.status = item.sha256 ? 'verified input' : 'not supplied';
        if (item.sha256) item.verifiedAt = new Date().toISOString();
    }
    const version = values['blender-version'];
    const snapshot = sources['blender-open-data'].sha256?.slice(0, 12);
    const passes = {
        cpuProductivity: assignScores(productivityGroups(blender.groups, 'CPU'), CPU_REFERENCE, 'productivityScore', `blender-cycles-${version}-cpu-v1-${snapshot}`, candidates, calculatedAt),
        gpuProductivity: assignScores(productivityGroups(blender.groups, 'OPTIX'), GPU_REFERENCE_ID, 'productivityScore', `blender-cycles-${version}-optix-v1-${snapshot}`, candidates, calculatedAt),
        gpuGaming: assignScores(official.gaming, GPU_REFERENCE_ID, 'gamingScore', `open-gpu-fps-${sources['open-gpu-official'].release ?? 'unavailable'}-v1`, candidates, calculatedAt),
    };
    for (const id of ['cpuProductivity', 'gpuProductivity']) {
        const pass = passes[id];
        if (pass.profile) pass.referenceAvailableRuns = blender.groups.get(JSON.stringify(pass.profile)).get(pass.referenceId).count;
    }
    const coverage = {};
    const unmatchedHardware = {};
    const measurementsByKind = {};
    for (const item of candidates.values()) {
        const { category, hardwareId, benchmarks } = item;
        const counts = coverage[category] ??= { staged: 0, withMeasurements: 0, measurements: 0, productivityScores: 0, gamingScores: 0 };
        counts.staged++;
        counts.measurements += benchmarks.measurements.length;
        if (benchmarks.measurements.length) counts.withMeasurements++;
        else (unmatchedHardware[category] ??= []).push(hardwareId);
        if (benchmarks.normalized.productivityScore !== null) counts.productivityScores++;
        if (benchmarks.normalized.gamingScore !== null) counts.gamingScores++;
        for (const measurement of benchmarks.measurements) increment(measurementsByKind, measurement.testConfiguration.kind);
    }
    const review = {
        seedReady: false, calculatedAt, coverage, measurementsByKind, normalization: passes, sources,
        datasets: { blender: summarizeSource(blender.stats), openGpuOfficial: summarizeSource(official.stats), openGpuCommunity: summarizeSource(community.stats) },
        unmatchedHardware,
        limitations: [
            `Blender productivity uses the median of complete three-scene totals from at most the ${MAX_BLENDER_RUNS} most recent matching runs per device and cohort. Both the candidate and the anchor need at least ${MIN_RUNS} submissions.`,
            'Blender grouping requires the same Windows x64 class, release, build, render backend, benchmark script checksum, scene checksums and run time limit. Driver, RAM, power settings and Windows build are unavailable in the archive and may affect community results.',
            'A dedicated Blender GPU needs a recognized desktop host and an unambiguous exact GPU name. Blender does not provide variant VRAM or memory type in these records; ambiguous variants are held.',
            'The Ryzen 7 7800X3D is the separate CPU anchor because it is a well-covered desktop SKU and can be identified exactly. The report retains its sampled reference observations.',
            'GPU productivity is comparable to the RTX 4090 only within the OptiX cohort. Other render backends retain measured values with null normalized scores.',
            'Gaming compares only measured native FPS from exact version, graphics settings, driver and host profiles shared with the RTX 4090. Raw game benchmark measurements do not establish a cross-game score.',
            'Open GPU Benchmarks supplies a run date and local clock time without a timezone. The original clock time is preserved and collectedAt carries the date only, represented at midnight UTC.',
            'Published performance indices, model FPS estimates, synthetic placeholder records and unverified community summaries are excluded. A verified measurement of a synthetic workload cannot enter gaming normalization.',
            'Integrated graphics requires an exact CPU-to-vGPU match, identified graphics configuration, explicit clock and suitable system memory metadata. Missing values do not qualify for matching.',
        ],
    };
    for (const [file, data] of Object.entries({
        'benchmark-candidates.json': { seedReady: false, sources, candidates: [...candidates.values()].sort((a, b) => a.hardwareId.localeCompare(b.hardwareId)) },
        'benchmark-review.json': review,
    })) await writeFile(path.join(STAGING, file), `${JSON.stringify(data, null, 2)}\n`);
    console.log(JSON.stringify(coverage, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
