import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHardwareTemplate } from '../../src/lib/hardware/schema.js';

const STAGING = 'data/hardware/staging';
const VERIFIED_AT = '2026-12-10T18:39:11.000Z';
const AMD_HARDWARE_IP = 'https://www.kernel.org/doc/html/next/gpu/amdgpu/amd-hardware-list-info.html';
const AMD_ROCM = 'https://rocmdocs.amd.com/en/develop/reference/gpu-specs.html';
const AMD_VEGA = 'https://www.tomshardware.com/reviews/amd-ryzen-5-5600g-review';
const AMD_SAME_IOD = 'https://arstechnica.com/gadgets/2024/08/amd-ryzen-9000-review-impressive-efficiency-with-bugs-and-so-so-speed-boosts/';
const INTEL_COMET = 'https://cdrdv2-public.intel.com/684412/intel-gfx-bspec-osrc-cml-configurations.pdf';
const INTEL_XE_LP = 'https://www.intel.com/content/www/us/en/developer/articles/guide/lp-api-developer-optimization-guide.html';
const INTEL_RAPTOR = 'https://cdrdv2-public.intel.com/743844/743844-015.pdf';
const INTEL_ARROW = 'https://www.intel.com/content/www/us/en/products/docs/processors/core-ultra/core-ultra-desktop-processors-series-2-brief.html';

const AMD_GENERIC = new Map([
    ['4600G', ['radeon-renoir-vega-7', 'Radeon Vega 7 (Renoir)', 7, 1900]],
    ...['5500GT', '5600G', '5600GE', '5600GT'].map(model =>
        [model, ['radeon-cezanne-vega-7', 'Radeon Vega 7 (Cezanne)', 7, 1900]]),
    ...['5700G', '5700GE'].map(model =>
        [model, ['radeon-cezanne-vega-8', 'Radeon Vega 8 (Cezanne)', 8, 2000]]),
]);

const AMD_AM5_RDNA2 = new Set([
    '7400', '7500', '7500X3D', '7600', '7600X', '7600X3D', '7700', '7700X', '7700X3D',
    '7800X3D', '7900', '7900X', '7900X3D', '7950X', '7950X3D',
    '9600', '9600X', '9700X', '9800X3D', '9850X3D', '9900X', '9900X3D', '9950X', '9950X3D', '9950X3D2',
]);

const AMD_PHOENIX = new Map([
    ['radeon 740m', [4, new Map([['8295GE', 2500], ['8300G', 2600], ['8495G', 2700], ['8495GE', 2700], ['8500G', 2800]])]],
    ['radeon 760m', [8, new Map([['8595G', 2700], ['8600G', 2800]])]],
    ['radeon 780m', [12, new Map([['8695G', 2800], ['8700G', 2900]])]],
]);

// Exact ARK graphics configurations. These SKUs all report device ID 0x7D67
// and a separate 300 MHz base clock. Use only their published dynamic maximum.
const INTEL_ARROW_SKUS = new Map([
    ['intel-core-ultra-5-225', [2, 1800, '241070/intel-core-ultra-5-processor-225-20m-cache-up-to-4-90-ghz']],
    ['intel-core-ultra-5-235', [3, 2000, '241674/intel-core-ultra-5-processor-235-24m-cache-up-to-5-00-ghz']],
    ['intel-core-ultra-5-235t', [3, 2000, '241872/intel-core-ultra-5-processor-235t-24m-cache-up-to-5-00-ghz']],
    ['intel-core-ultra-5-245', [4, 1900, '241876/intel-core-ultra-5-processor-245-24m-cache-up-to-5-10-ghz']],
    ['intel-core-ultra-5-245t', [4, 1900, '241874/intel-core-ultra-5-processor-245t-24m-cache-up-to-5-10-ghz']],
    ['intel-core-ultra-5-245k', [4, 1900, '241067/intel-core-ultra-5-processor-245k-24m-cache-up-to-5-20-ghz']],
    ['intel-core-ultra-5-250k-plus', [4, 1900, '245694/intel-core-ultra-5-processor-250k-plus-30m-cache-up-to-5-30-ghz']],
    ['intel-core-ultra-7-265', [4, 1950, '241068/intel-core-ultra-7-processor-265-30m-cache-up-to-5-30-ghz']],
    ['intel-core-ultra-7-265k', [4, 2000, '241063/intel-core-ultra-7-processor-265k-30m-cache-up-to-5-50-ghz']],
    ['intel-core-ultra-7-265t', [4, 1950, '241065/intel-core-ultra-7-processor-265t-30m-cache-up-to-5-30-ghz']],
    ['intel-core-ultra-7-270k-plus', [4, 2000, '245692/intel-core-ultra-7-processor-270k-plus-36m-cache-up-to-5-50-ghz']],
    ['intel-core-ultra-9-285', [4, 2000, '241061/intel-core-ultra-9-processor-285-36m-cache-up-to-5-60-ghz']],
    ['intel-core-ultra-9-285k', [4, 2000, '241060/intel-core-ultra-9-processor-285k-36m-cache-up-to-5-70-ghz']],
    ['intel-core-ultra-9-285t', [4, 2000, '241059/intel-core-ultra-9-processor-285t-36m-cache-up-to-5-40-ghz']],
]);

const UHD_CONFIGURATIONS = [
    { model: 'uhd 630', generations: [10], platform: 'Comet Lake-S', architecture: 'Gen9.5', idSuffix: '',
        urls: [INTEL_COMET, 'https://chipswiki.org/Intel/microarchitectures/gen9.5'] },
    { model: 'uhd 750', generations: [11], platform: 'Rocket Lake-S', architecture: 'Xe-LP', idSuffix: '',
        urls: [INTEL_XE_LP] },
    { model: 'uhd 730', generations: [12], platform: 'Alder Lake-S', architecture: 'Xe-LP', idSuffix: '-alder-lake',
        urls: [INTEL_XE_LP] },
    { model: 'uhd 770', generations: [12], platform: 'Alder Lake-S', architecture: 'Xe-LP', idSuffix: '-alder-lake',
        urls: [INTEL_XE_LP] },
    { model: 'uhd 730', generations: [13, 14], platform: 'Raptor Lake-S', architecture: 'Xe-LP', idSuffix: '-raptor-lake',
        urls: [INTEL_XE_LP, INTEL_RAPTOR] },
    { model: 'uhd 770', generations: [13, 14], platform: 'Raptor Lake-S', architecture: 'Xe-LP', idSuffix: '-raptor-lake',
        urls: [INTEL_XE_LP, INTEL_RAPTOR] },
];

function clean(value) {
    return String(value ?? '').replace(/[™®©]/g, '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

export function normalizeGraphicsName(value) {
    const name = clean(value).toLowerCase();
    const uhd = name.match(/^(?:intel )?uhd(?: graphics)?\s*(\d{3})$/);
    if (uhd) return 'uhd ' + uhd[1];
    const vega = name.match(/^(?:amd )?radeon (?:rx )?vega\s*(\d+)(?: graphics)?$/);
    if (vega) return 'radeon vega ' + vega[1];
    return name.replace(/^amd (?=radeon\b)/, '').replace(/^(radeon \d+m) graphics$/, '$1');
}

function positiveInteger(value) {
    return Number.isSafeInteger(value) && value > 0;
}

function sourceReference(publisher, url, fields, verifiedAt = VERIFIED_AT) {
    return { publisher, url, fields, verifiedAt };
}

function makeEntry(brand, identity, observation, configuration) {
    const record = createHardwareTemplate('vgpu');
    record.id = brand.toLowerCase() + '-' + identity.idStem + '-' + identity.clockMHz + 'mhz';
    record.brand = brand;
    record.model = identity.model;
    record.name = brand + ' ' + identity.model + ' (' + identity.clockMHz + ' MHz)';
    record.nameLowercase = record.name.toLowerCase();
    record.searchTokens = [...new Set(record.id.split('-'))];

    Object.assign(record.specifications, {
        architecture: identity.architecture,
        computeUnits: identity.computeUnits ?? null,
        graphicsCores: identity.graphicsCores ?? null,
        maxClockMHz: identity.maxClockMHz ?? null,
    });

    const fields = ['brand', 'model', 'name', 'specifications.sharedMemory'];
    if (identity.computeUnits) fields.push('specifications.computeUnits');
    if (identity.clockFromObservationIsMax) fields.push('specifications.maxClockMHz');
    record.sources = [
        sourceReference(brand, observation.source.url, fields, observation.source.verifiedAt ?? null),
        ...identity.sources,
    ];
    return { record, configuration, observation };
}

function amdIdentity(cpu, observation) {
    const name = normalizeGraphicsName(observation.model);
    const model = clean(cpu.model).toUpperCase();
    const coreCount = observation.coreCount;
    const reportedClock = observation.frequencyMHz;
    const boostClock = observation.boostFrequencyMHz ?? null;
    if (!positiveInteger(coreCount) || !positiveInteger(reportedClock)) {
        return { reason: 'AMD graphics core count or reported frequency is missing or invalid' };
    }
    if (boostClock !== null && (!positiveInteger(boostClock) || boostClock < reportedClock)) {
        return { reason: 'AMD graphics frequency and boost frequency disagree' };
    }

    let expected;
    let platform;
    let architecture;
    let architectureSources;
    if (name === 'radeon graphics' && AMD_GENERIC.has(model)) {
        expected = AMD_GENERIC.get(model);
        platform = model === '4600G' ? 'Renoir' : 'Cezanne';
        architecture = 'Vega (GCN)';
        architectureSources = [
            sourceReference('Linux kernel documentation', AMD_HARDWARE_IP, ['specifications.architecture']),
            sourceReference("Tom's Hardware", AMD_VEGA, ['specifications.architecture']),
        ];
    } else if (name === 'radeon graphics' && AMD_AM5_RDNA2.has(model)) {
        expected = ['radeon-rdna2-2cu', 'Radeon Graphics (RDNA 2, 2 CU)', 2, 2200];
        platform = 'Raphael / Granite Ridge GPU IP 10.3.6';
        architecture = 'RDNA 2';
        architectureSources = [
            sourceReference('Linux kernel documentation', AMD_HARDWARE_IP, ['specifications.architecture']),
            sourceReference('Ars Technica', AMD_SAME_IOD, ['specifications.architecture']),
        ];
    } else if (AMD_PHOENIX.get(name)?.[1].has(model)) {
        const [units, clocks] = AMD_PHOENIX.get(name);
        expected = [name.replaceAll(' ', '-'), 'Radeon ' + name.slice('radeon '.length).toUpperCase(), units, clocks.get(model)];
        platform = 'Phoenix Radeon graphics';
        architecture = 'RDNA 3';
        architectureSources = [sourceReference('AMD', AMD_ROCM, ['specifications.architecture', 'specifications.computeUnits'])];
    } else if ((name === 'radeon vega 8' && model === '3200G') || (name === 'radeon vega 11' && model === '3400G')) {
        const eight = model === '3200G';
        expected = eight ? ['radeon-vega-8', 'Radeon Vega 8', 8, 1250] : ['radeon-vega-11', 'Radeon Vega 11', 11, 1400];
        platform = 'Picasso';
        architecture = 'Vega (GCN)';
        architectureSources = [sourceReference('Linux kernel documentation', AMD_HARDWARE_IP, ['specifications.architecture'])];
    } else {
        return { reason: 'AMD graphics identity has no verified model and platform match' };
    }

    if (coreCount !== expected[2] || reportedClock !== expected[3]) {
        return { reason: 'AMD graphics core count or frequency disagrees with the verified configuration',
            evidence: { expectedCoreCount: expected[2], expectedFrequencyMHz: expected[3] } };
    }

    const idStem = boostClock && boostClock !== reportedClock
        ? expected[0] + '-' + reportedClock + 'mhz-reported' : expected[0];
    return makeEntry('AMD', {
        idStem, model: expected[1], architecture, computeUnits: coreCount,
        clockMHz: boostClock ?? reportedClock, maxClockMHz: boostClock,
        clockFromObservationIsMax: boostClock !== null,
        sources: architectureSources,
    }, observation, {
        platform, observedGraphicsModel: name, reportedFrequencyMHz: reportedClock,
        boostFrequencyMHz: boostClock,
        frequencyBasis: boostClock === null ? 'AMD Graphics Frequency; maximum not independently established' : 'AMD Graphics Boost Frequency',
    });
}

function intelIdentity(cpu, observation) {
    const name = normalizeGraphicsName(observation.graphicsModel);
    const mhz = observation.maxDynamicFrequencyMHz;
    const ghz = observation.maxDynamicFrequencyGHz;
    if (!positiveInteger(mhz) || typeof ghz !== 'number' || !Number.isFinite(ghz) || Math.abs(ghz * 1000 - mhz) > 0.000001) {
        return { reason: 'Intel maximum dynamic frequency is missing or its MHz and GHz values disagree' };
    }

    if (name === 'intel graphics') {
        const config = INTEL_ARROW_SKUS.get(cpu.id);
        if (!config) return { reason: 'generic Intel Graphics has no exact ARK configuration match' };
        const [cores, verifiedClock, path] = config;
        const url = 'https://www.intel.com/content/www/us/en/products/sku/' + path + '/specifications.html';
        if (mhz !== verifiedClock) {
            return { reason: 'staged maximum dynamic frequency disagrees with Intel ARK',
                evidence: { observedMaxDynamicFrequencyMHz: mhz, verifiedMaxDynamicFrequencyMHz: verifiedClock, url } };
        }
        return makeEntry('Intel', {
            idStem: 'graphics-xe-lpg-' + cores + 'xe', model: 'Graphics Xe-LPG (' + cores + ' Xe-cores)',
            architecture: 'Xe-LPG', graphicsCores: cores, clockMHz: mhz, maxClockMHz: mhz,
            clockFromObservationIsMax: true,
            sources: [
                sourceReference('Intel', INTEL_ARROW, ['specifications.architecture']),
                sourceReference('Intel', url, ['specifications.graphicsCores', 'specifications.maxClockMHz']),
            ],
        }, observation, {
            platform: 'Arrow Lake-S', observedGraphicsModel: name, graphicsDeviceId: '0x7D67',
            verifiedBaseFrequencyMHz: 300, maxDynamicFrequencyMHz: mhz, frequencyBasis: 'Intel Graphics Max Dynamic Frequency',
        });
    }

    const generation = Number(clean(cpu.model).match(/^i[3579]-(\d{2})\d{3}[a-z]*$/i)?.[1]);
    const family = UHD_CONFIGURATIONS.find(entry => entry.model === name && entry.generations.includes(generation));
    if (!family) return { reason: 'Intel UHD graphics model and processor graphics platform are unverified' };
    return makeEntry('Intel', {
        idStem: name.replace(' ', '-') + family.idSuffix,
        model: name.toUpperCase() + (family.idSuffix ? ' (' + family.platform + ')' : ''),
        architecture: family.architecture, clockMHz: mhz, maxClockMHz: mhz, clockFromObservationIsMax: true,
        sources: family.urls.map(url => sourceReference(url.includes('chipswiki') ? 'WikiChip' : 'Intel', url,
            ['specifications.architecture'])),
    }, observation, {
        platform: family.platform, observedGraphicsModel: name,
        maxDynamicFrequencyMHz: mhz, frequencyBasis: 'Intel Graphics Max Dynamic Frequency',
    });
}

export function normalizeVgpuObservation(cpu, observation, vendor) {
    if (vendor === 'AMD' && observation.cpuStatus === 'held for retail review') return { reason: 'CPU is held for retail review' };
    if (cpu?.id !== observation.cpuId || cpu?.brand !== vendor) return { reason: 'no exact CPU ID and manufacturer match' };
    if (cpu.specifications.hasIntegratedGraphics !== true) return { reason: 'CPU is not marked as having integrated graphics' };
    if (observation.cpuModel && clean(cpu.model).toLowerCase() !== clean(observation.cpuModel).toLowerCase()) {
        return { reason: 'observed CPU model disagrees with CPU candidate' };
    }
    if (observation.source?.publisher !== vendor || !/^https:\/\//.test(observation.source?.url || '')) {
        return { reason: 'manufacturer observation source is missing or invalid' };
    }
    return vendor === 'AMD' ? amdIdentity(cpu, observation) : intelIdentity(cpu, observation);
}

export function consolidateVgpus(entries) {
    const groups = new Map();
    for (const entry of entries) {
        const id = entry.record.id;
        const group = groups.get(id) || [];
        group.push(entry);
        groups.set(id, group);
    }

    const candidates = [];
    const configs = [];
    const links = new Map();
    const conflicts = [];
    const merges = [];
    for (const [id, group] of groups) {
        const [first, ...repeats] = group;
        const fingerprint = entry => JSON.stringify({
            brand: entry.record.brand, model: entry.record.model,
            specs: entry.record.specifications, configuration: entry.configuration,
        });
        const expected = fingerprint(first);
        if (repeats.some(entry => fingerprint(entry) !== expected)) {
            conflicts.push({ id, reason: 'one vGPU ID has conflicting specification or configuration evidence',
                variants: group.map(({ record, configuration, observation }) => ({
                    specifications: record.specifications, configuration, observation,
                })) });
            continue;
        }

        const cpuIds = group.map(entry => entry.observation.cpuId).sort();
        if (cpuIds.length !== new Set(cpuIds).size || cpuIds.some(cpuId => links.has(cpuId))) {
            throw new Error('Duplicate CPU mapping reached vGPU consolidation: ' + id);
        }
        for (const cpuId of cpuIds) links.set(cpuId, id);
        const sources = new Map();
        for (const { record } of group) {
            for (const source of record.sources) sources.set(JSON.stringify(source), source);
        }
        const record = { ...first.record, sources: [...sources].sort(([a], [b]) => a.localeCompare(b)).map(([, source]) => source) };
        candidates.push(record);
        configs.push({
            id, brand: record.brand, configuration: first.configuration, cpuIds,
            observations: group.map(entry => entry.observation).sort((a, b) => a.cpuId.localeCompare(b.cpuId)),
        });
        if (repeats.length) merges.push({ id, cpuIds, observationsMerged: repeats.length });
    }

    return { candidates, configs, links, conflicts, merges };
}

export function collectVgpus(inputs) {
    const cpus = new Map();
    const eligible = new Set();
    const withoutGraphics = [];
    const unknownGraphics = [];
    for (const { vendor, candidates } of inputs) {
        for (const cpu of candidates) {
            if (cpus.has(cpu.id)) throw new Error('Duplicate CPU candidate ID: ' + cpu.id);
            if (cpu.brand !== vendor) throw new Error('CPU candidate is in the wrong manufacturer file: ' + cpu.id);
            cpus.set(cpu.id, cpu);
            if (cpu.specifications.hasIntegratedGraphics === true) eligible.add(cpu.id);
            else if (cpu.specifications.hasIntegratedGraphics === false) withoutGraphics.push(cpu.id);
            else unknownGraphics.push(cpu.id);
        }
    }

    const observationsByCpu = new Map();
    const held = [];
    const rejected = [];
    let totalObservations = 0;
    for (const { vendor, observations } of inputs) {
        for (const observation of observations) {
            totalObservations++;
            const { cpuId } = observation;
            if (vendor === 'AMD' && observation.cpuStatus === 'held for retail review') {
                held.push(observation);
                continue;
            }
            const cpu = cpus.get(cpuId);
            if (!cpu || cpu.brand !== vendor || !eligible.has(cpuId)) {
                rejected.push({ observation, reason: !cpu || cpu.brand !== vendor ? 'no exact CPU ID and manufacturer match' :
                    'CPU is not marked as having integrated graphics' });
                continue;
            }
            const rows = observationsByCpu.get(cpuId) || [];
            rows.push({ vendor, observation });
            observationsByCpu.set(cpuId, rows);
        }
    }

    const entries = [];
    const unresolved = [];
    const duplicateObservations = [];
    for (const cpuId of [...eligible].sort()) {
        const rows = observationsByCpu.get(cpuId) || [];
        if (!rows.length) {
            unresolved.push({ cpuId, reason: 'no eligible graphics observation' });
            continue;
        }
        if (rows.length > 1) {
            const issue = { cpuId, reason: 'multiple eligible observations for the same exact CPU ID',
                observations: rows.map(row => row.observation) };
            duplicateObservations.push(issue);
            unresolved.push(issue);
            continue;
        }

        const [{ vendor, observation }] = rows;
        const result = normalizeVgpuObservation(cpus.get(cpuId), observation, vendor);
        if (result.reason) unresolved.push({ cpuId, observation, ...result });
        else entries.push(result);
    }

    const grouped = consolidateVgpus(entries);
    for (const conflict of grouped.conflicts) {
        for (const { observation } of conflict.variants) unresolved.push({
            cpuId: observation.cpuId, vgpuId: conflict.id, observation, reason: conflict.reason,
        });
    }

    const vgpuIds = new Set(grouped.candidates.map(record => record.id));
    for (const [cpuId, vgpuId] of grouped.links) {
        if (!eligible.has(cpuId) || !vgpuIds.has(vgpuId)) throw new Error('Invalid CPU-to-vGPU link: ' + cpuId);
    }
    return {
        ...grouped, totalObservations, eligibleCpuCount: eligible.size, matchedEligibleCpuCount: observationsByCpu.size,
        held, rejected, unresolved, duplicateObservations, withoutGraphics, unknownGraphics,
    };
}

function tally(values) {
    const counts = {};
    for (const value of values) counts[value] = (counts[value] || 0) + 1;
    return counts;
}

async function loadVendor(vendor) {
    const cpuFile = STAGING + '/' + vendor.toLowerCase() + '-cpu-candidates.json';
    const observationFile = STAGING + '/' + vendor.toLowerCase() + '-igpu-candidates.json';
    const [cpuText, observationText] = await Promise.all([readFile(cpuFile, 'utf8'), readFile(observationFile, 'utf8')]);
    const candidates = JSON.parse(cpuText);
    const observations = JSON.parse(observationText).candidates;
    if (!Array.isArray(candidates) || !Array.isArray(observations)) throw new Error('Invalid staging input for ' + vendor);
    return { vendor, candidates, observations, cpuFile, observationFile };
}

async function main() {
    const inputs = await Promise.all(['AMD', 'Intel'].map(loadVendor));
    const result = collectVgpus(inputs);
    const candidates = result.candidates.sort((a, b) => a.id.localeCompare(b.id));
    const links = Object.fromEntries([...result.links].sort(([left], [right]) => left.localeCompare(right)));
    const missingSpecifications = tally(candidates.flatMap(record => Object.entries(record.specifications)
        .filter(([, value]) => value === null).map(([field]) => field)));
    const review = {
        seedReady: false,
        inputs: inputs.map(({ vendor, cpuFile, observationFile, candidates, observations }) => ({
            vendor, cpuFile, observationFile, cpuCount: candidates.length, observationCount: observations.length,
        })),
        observedCounts: {
            totalObservations: result.totalObservations, eligibleCpus: result.eligibleCpuCount,
            eligibleCpusWithObservations: result.matchedEligibleCpuCount,
            withoutGraphics: result.withoutGraphics.length, heldObservations: result.held.length,
            missingEligibleObservations: result.eligibleCpuCount - result.matchedEligibleCpuCount,
        },
        candidates: candidates.length,
        candidatesByManufacturer: tally(candidates.map(record => record.brand)),
        verifiedLinks: result.links.size,
        unresolvedLinks: result.unresolved.sort((a, b) => a.cpuId.localeCompare(b.cpuId)),
        heldObservations: result.held,
        rejectedObservations: result.rejected,
        cpusWithoutGraphics: result.withoutGraphics.sort(),
        cpusWithUnknownGraphicsSupport: result.unknownGraphics.sort(),
        missingSpecifications,
        duplicateEligibleObservations: result.duplicateObservations,
        equivalentConfigurationsMerged: result.merges,
        conflictingVgpuIds: result.conflicts,
        duplicateCandidateIds: candidates.length - new Set(candidates.map(record => record.id)).size,
        configurations: result.configs.sort((a, b) => a.id.localeCompare(b.id)),
        interpretation: {
            clocks: 'Intel maximum dynamic clocks are maxima. AMD unqualified Graphics Frequency is used in identity and retained as an observation; maxClockMHz remains null unless explicit AMD boost evidence is supplied.',
            coreCounts: 'AMD GPU core counts for supported identities are compute units. Verified Arrow Lake-S Xe-core counts are graphicsCores. Intel UHD execution-unit counts are left null without SKU-level confirmation.',
            grouping: 'Matching graphics identity, verified graphics platform and configuration, and clock are required. UHD 730 and UHD 770 retain separate Alder Lake-S and Raptor Lake-S configurations.',
        },
        sourceReuse: {
            status: 'Local staging only; redistribution permissions have not been verified.',
            terms: ['https://www.amd.com/en/legal/copyright.html', 'https://www.intel.com/content/www/us/en/legal/terms-of-use.html'],
        },
    };

    const files = {
        'vgpu-candidates.json': candidates,
        'vgpu-review.json': review,
        'cpu-igpu-links.json': { seedReady: false, links },
    };
    for (const [name, value] of Object.entries(files)) {
        await writeFile(path.join(STAGING, name), JSON.stringify(value, null, 2) + '\n');
    }
    console.log('Staged ' + candidates.length + ' vGPUs and ' + result.links.size + ' links from ' +
        result.totalObservations + ' observations; ' + result.unresolved.length + ' eligible CPU links remain unresolved.');
    if (result.conflicts.length || result.duplicateObservations.length || review.duplicateCandidateIds) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
