import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHardwareTemplate } from '../../src/lib/hardware/schema.js';
import { parseAmdCsv } from './collect-amd.mjs';

const SOURCE = 'https://www.amd.com/en/products/specifications/graphics.html';
const TERMS = 'https://www.amd.com/en/legal/copyright.html';
const VERIFIED_AT = '2026-12-10T17:44:10.000Z';
const ARCHITECTURE_SOURCE = 'https://www.amd.com/en/blogs/2025/continued-support-for-every-radeon-gamer.html';
const ARCHITECTURES = new Map([[5000, 'RDNA'], [6000, 'RDNA 2'], [7000, 'RDNA 3'], [9000, 'RDNA 4']]);

const RX_5500_XT_LAUNCH = 'https://ir.amd.com/news-events/press-releases/detail/921/amd-unveils-the-amd-radeon-rx-5500-xt-graphics-card-incredible-1080p-performance-breath-taking-visuals-and-powerful-software-features';
const RX_6750_GRE = 'https://www.amd.com/en/resources/support-articles/release-notes/RN-RAD-WIN-23-20-17-01-RX6750GRE.html';
const REGIONAL_MODELS = [
    { model: 'RX 6750 GRE 10GB', url: RX_6750_GRE },
    { model: 'RX 6750 GRE 12GB', url: RX_6750_GRE },
    { model: 'RX 7650 GRE', url: 'https://www.amd.com/zh-cn/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7650-gre.html' },
];
const MIDNIGHT = 'RX 6800 XT Midnight Black';
const BASE_6800_XT = 'RX 6800 XT';
const RX_9060_LP = 'https://www.amd.com/en/products/graphics/desktops/radeon/9000-series/amd-radeon-rx-9060xt-lp.html';

const REVIEWED_CHANNELS = new Map([
    ['RX 5300', {
        status: 'unresolved',
        note: 'The AMD specification and documented Dell system establish this desktop model, but standalone retail was not verified.',
        urls: [
            'https://www.amd.com/en/support/downloads/drivers.html/graphics/radeon-rx/radeon-rx-5000-series/amd-radeon-rx-5300.html',
            'https://www.tomshardware.com/news/radeon-rx5300-spotted-in-new-dell-xps-desktop-pc',
        ],
    }],
    ['RX 5500', {
        status: 'unresolved',
        note: 'AMD lists OEM desktop systems for the non-XT model. Its separate retail launch applies to the RX 5500 XT.',
        urls: [
            'https://ir.amd.com/news-events/press-releases/detail/909/amd-introduces-radeon-rx-5500-series-graphics-superior-visual-fidelity-advanced-features-and-high-performance-gaming-experiences',
            RX_5500_XT_LAUNCH,
        ],
    }],
    ['RX 5600', {
        status: 'unresolved',
        note: 'AMD announced the non-XT model for OEM systems and the XT for standalone sales. No later standalone channel was verified for the non-XT.',
        urls: ['https://ir.amd.com/news-events/press-releases/detail/925/amd-unveils-four-new-desktop-and-mobile-gpus-including-amd-radeon-rx-5600-series-ultimate-1080p-gaming-breath-taking-visuals-and-powerful-software-features'],
    }],
    ['RX 7400', {
        status: 'unresolved',
        note: 'AMD and Dell identify this GPU in a desktop system. Standalone retail was not verified.',
        urls: [
            'https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7400.html',
            'https://www.dell.com/support/manuals/en-mp/dell-pro-qct1250-desktop/dell-pro-tower-qct1250-owners-manual/gpudiscrete?guid=guid-e2fe761c-386b-4115-8b4e-034eb55fbd37&lang=en-us',
        ],
    }],
    ['RX 7700', {
        status: 'standalone product identified',
        note: 'ASRock identifies an exact non-XT 16 GB component SKU and it has been listed as a standalone card. Primary retail availability and region are unverified.',
        urls: [
            'https://www.asrock.com/Graphics-Card/AMD/Radeon%20RX%207700%20Challenger%2016GB/',
            'https://paymore.com/shop/product/10255904440602/',
        ],
    }],
    ['RX 9050 4GB', {
        status: 'OEM-exclusive',
        note: 'AMD confirmed the 4 GB card was developed for a partner system and had no standalone sales plan.',
        urls: [
            'https://www.amd.com/en/products/graphics/desktops/radeon/9000-series/amd-radeon-rx-9050-4gb.html',
            'https://videocardz.com/newz/amd-confirms-radeon-rx-9050-4gb-exists-but-it-is-oem-only',
        ],
    }],
    ['RX 9050 8GB', {
        status: 'regional retail verified',
        note: 'The standalone 8 GB model was launched in selected regions, including APJ and Latin America.',
        urls: [
            'https://www.sapphiretech.com/en/news/pulse-rx-9050',
            'https://www.pcgamer.com/hardware/graphics-cards/amd-launches-the-rx-9050-and-its-even-more-entry-level-than-expected/',
        ],
    }],
    ['RX 9060', {
        status: 'OEM-exclusive',
        note: 'AMD confirmed a system-integrator-only channel and the board partner reported the same restriction. A later authorized standalone launch was not verified.',
        urls: [
            'https://wccftech.com/amd-confirms-radeon-rx-9060-oem-only-availability-but-might-introduce-the-gpu-through-retail-channels/',
            'https://www.pcguide.com/news/asrock-joins-rivals-by-launching-rx-9060-non-xt-graphics-card-but-you-cant-buy-one-on-its-own/',
        ],
    }],
    ['RX 9060 XT LP', {
        status: 'unresolved',
        note: 'AMD specifies up to 140 W for this distinct 16 GB LP configuration, compared with 160 W for the regular CSV model. Standalone retail was not verified.',
        urls: [RX_9060_LP, SOURCE],
    }],
    ['RX 9070 GRE', {
        status: 'regional retail verified',
        note: 'AMD lists the exact model and the regional launch expanded beyond China. Local stock is unverified.',
        urls: [
            'https://www.amd.com/en/products/graphics/desktops/radeon/9000-series/amd-radeon-rx-9070-gre.html',
            'https://www.tomshardware.com/pc-components/gpus/amds-formerly-china-exclusive-radeon-rx-9070-gre-goes-global-for-usd549-on-june-2-rdna-4-gpu-will-bridge-the-gap-between-rx-9060-xt-and-rx-9070',
        ],
    }],
]);

const CAPACITY_MODELS = new Set(['RX 5500 XT', 'RX 6500 XT', 'RX 6750 GRE', 'RX 9050', 'RX 9060 XT']);
const REVIEW_COLUMNS = [
    'Name', 'Family', 'Series', 'Board Type', 'Launch Date', 'Compute Units', 'Stream Processors',
    'Base Frequency', 'Boost Frequency', 'Game Frequency', 'Ray Accelerators', 'AI Accelerators',
    'ROPs', 'Texture Units', 'Typical Board Power (Desktop)', 'GPU Power', 'Minimum PSU Recommendation',
    'Additional Power Connector', 'AMD Infinity Cache Technology', 'Memory Speed', 'Max Memory Size',
    'Memory Type', 'Memory Interface', 'Memory Bandwidth', 'Effective Memory Bandwidth', 'Bus Type',
    'Supported Technologies', 'Peak Single Precision (FP32 Vector) Performance',
];

const RX_5500_XT_4GB = {
    Name: 'AMD Radeon RX 5500 XT (4GB)',
    Family: 'Radeon RX',
    Series: 'Radeon RX 5000 Series',
    'Board Type': 'Component',
    'Launch Date': '12/12/2019',
    'Compute Units': '22',
    'Stream Processors': '1408',
    'Boost Frequency': 'Up to 1845 MHz',
    'Game Frequency': '1717 MHz',
    'Max Memory Size': '4 GB',
    'Memory Type': 'GDDR6',
    'Memory Interface': '128-bit',
    'Bus Type': 'PCIe 4.0',
};

function clean(value) {
    return String(value ?? '').replace(/[™®©]/g, '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function key(value) {
    return clean(value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function quantity(value, unit = '') {
    const suffix = unit ? '\\s*-?\\s*(?:' + unit + ')' : '';
    const match = clean(value).match(new RegExp('^(?:up to )?(\\d+(?:,\\d{3})*(?:\\.\\d+)?)' + suffix + '$', 'i'));
    if (!match) return null;

    const number = Number(match[1].replaceAll(',', ''));
    return Number.isFinite(number) ? number : null;
}

function integer(value) {
    const number = quantity(value);
    return Number.isInteger(number) ? number : null;
}

function frequencyGHz(value) {
    const mhz = quantity(value, 'MHz');
    return mhz === null ? quantity(value, 'GHz') : mhz / 1000;
}

function busType(value) {
    const match = clean(value).match(/^PCI\s*(?:e|Express)\s*(?:Gen(?:eration)?\s*)?(\d+)(?:\.0)?(?:\s*x\s*(\d+))?$/i);
    return { pcieGeneration: match ? Number(match[1]) : null, pcieLanes: match?.[2] ? Number(match[2]) : null };
}

function slug(value) {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function parseModel(name) {
    const match = name.match(/^(?:AMD\s+)?Radeon\s+RX\s+(\d{4,5})(?:\s+(XTX|XT(?:\s+LP|\s+50th Anniversary|\s+Midnight Black)?|GRE))?(?:\s*\(\s*(\d+)\s*GB\s*\))?$/i);
    if (!match) return null;

    const suffix = (match[2] || '').toUpperCase()
        .replace('50TH ANNIVERSARY', '50th Anniversary').replace('MIDNIGHT BLACK', 'Midnight Black');
    return {
        model: ['RX', match[1], suffix].filter(Boolean).join(' '),
        generation: Math.floor(Number(match[1]) / 1000) * 1000,
        statedVramGB: match[3] ? Number(match[3]) : null,
    };
}

function getUpscaling(value) {
    const capabilities = value.split(',').map(tech => tech.trim());
    const names = [];
    for (const technology of capabilities) {
        const fsr = technology.match(/^AMD (?:FSR|FidelityFX Super Resolution)(?:\s+(.+))?$/i);
        if (fsr) names.push(fsr[1] ? 'AMD FSR ' + fsr[1].replace(/["“”]/g, '') : 'AMD FSR');
        else if (/^AMD Radeon Super Resolution$/i.test(technology)) names.push('AMD Radeon Super Resolution');
    }
    return [...new Set(names)].sort();
}

export function inspectAmdGpuRow(row) {
    const cells = Object.fromEntries(Object.entries(row).map(([header, value]) => [key(header), value]));
    const read = label => clean(cells[key(label)]);
    const name = read('Name');
    const family = read('Family');
    const series = read('Series');
    const boardType = read('Board Type');
    const evidence = { name, family, series, boardType };
    const mobile = /\b(?:notebook|mobile|laptop)\b/i.test(boardType + ' ' + name) || /\bRX\s+\d{4,5}(?:M|S)\b/i.test(name);
    const seriesNumber = Number(series.match(/^Radeon RX (\d+) Series$/i)?.[1]);
    const supportedSeries = ARCHITECTURES.has(seriesNumber) || (seriesNumber >= 10000 && seriesNumber % 1000 === 0);
    const desktopBoard = boardType.split(',').map(part => part.trim()).some(part => /^(?:desktop|component)$/i.test(part));

    if (/\b(?:Radeon PRO|workstation|Instinct|server|embedded|integrated)\b/i.test([name, family, boardType].join(' '))) {
        return { ...evidence, reason: 'workstation, server, embedded or integrated GPU' };
    }
    if (!supportedSeries) return { ...evidence, reason: 'outside selected Radeon RX generations' };
    if (mobile) return { ...evidence, reason: 'notebook or mobile GPU' };
    if (!desktopBoard) return { ...evidence, reason: 'desktop board type unverified', manualReview: true };

    const raw = Object.fromEntries(REVIEW_COLUMNS.map(label => [label, cells[key(label)] ?? null]));
    const parsed = parseModel(name);
    if (/\bOEM[\s-]*(?:only|exclusive)\b/i.test(name + ' ' + boardType)) {
        return { ...evidence, raw, generation: seriesNumber, preliminary: true, reason: 'confirmed OEM-exclusive' };
    }
    if (!parsed || parsed.generation !== seriesNumber || !/^Radeon RX$/i.test(family)) {
        return { ...evidence, raw, generation: seriesNumber, preliminary: true, reason: 'model, family or series needs verification', manualReview: true };
    }

    return { ...evidence, ...parsed, raw, preliminary: true };
}

export function normalizeAmdGpuRow(observed, { capacityModels = CAPACITY_MODELS, supplemental = false } = {}) {
    const { model, generation, raw, statedVramGB } = observed;
    const read = field => clean(raw[field]);
    const vramGB = quantity(read('Max Memory Size'), 'GB');
    if (statedVramGB !== null && statedVramGB !== vramGB) {
        return { reason: 'name and reported memory capacity disagree', manualReview: true };
    }
    if (capacityModels.has(model) && vramGB === null) {
        return { reason: 'memory variant cannot be identified', manualReview: true };
    }

    const modelWithVariant = capacityModels.has(model) || statedVramGB !== null ? model + ' ' + vramGB + 'GB' : model;
    const name = 'AMD Radeon ' + modelWithVariant;
    const id = slug('AMD ' + modelWithVariant);
    const record = createHardwareTemplate('gpu');
    Object.assign(record, {
        id, brand: 'AMD', name, model: modelWithVariant, nameLowercase: name.toLowerCase(),
        searchTokens: [...new Set(slug(name).split('-'))],
    });

    const sourceColumns = { name: 'Name', model: 'Name', brand: 'Name' };
    const spec = record.specifications;
    function set(field, value, label) {
        if (value === null || value === '') return;
        spec[field] = value;
        sourceColumns['specifications.' + field] = label;
    }

    const years = read('Launch Date').match(/\b20\d{2}\b/g);
    if (years?.length === 1 && Number(years[0]) <= new Date().getUTCFullYear()) {
        record.launchYear = Number(years[0]);
        sourceColumns.launchYear = 'Launch Date';
    }

    set('vramGB', vramGB, 'Max Memory Size');
    const memoryType = read('Memory Type').toUpperCase();
    if (/^(?:GDDR\d+[A-Z]*|HBM\d*[A-Z]*)$/.test(memoryType)) set('memoryType', memoryType, 'Memory Type');
    set('memoryBusBits', quantity(read('Memory Interface'), 'bit'), 'Memory Interface');
    set('memoryBandwidthGBps', quantity(read('Memory Bandwidth'), 'GB/s'), 'Memory Bandwidth');
    set('boardPowerWatts', quantity(read('Typical Board Power (Desktop)'), 'W'), 'Typical Board Power (Desktop)');
    set('recommendedPsuWatts', quantity(read('Minimum PSU Recommendation'), 'W'), 'Minimum PSU Recommendation');
    const bus = busType(read('Bus Type'));
    set('pcieGeneration', bus.pcieGeneration, 'Bus Type');
    set('pcieLanes', bus.pcieLanes, 'Bus Type');
    const rayAccelerators = integer(read('Ray Accelerators'));
    if (rayAccelerators !== null) set('rayTracingSupport', rayAccelerators > 0, 'Ray Accelerators');
    const upscaling = getUpscaling(read('Supported Technologies'));
    if (upscaling.length) set('upscalingTechnologies', upscaling, 'Supported Technologies');

    spec.architecture = ARCHITECTURES.get(generation) || null;
    const source = supplemental ? RX_5500_XT_LAUNCH : SOURCE;
    record.sources = [{
        publisher: 'AMD', url: source, fields: Object.keys(sourceColumns), verifiedAt: supplemental ? VERIFIED_AT : null,
    }];
    if (spec.architecture) record.sources.push({
        publisher: 'AMD', url: ARCHITECTURE_SOURCE, fields: ['specifications.architecture'], verifiedAt: VERIFIED_AT,
    });

    const speedText = read('Memory Speed');
    const speedOptions = speedText.split('/').map(value => quantity(value, 'Gbps')).filter(value => value !== null);
    const connectors = read('Additional Power Connector');
    const additional = {
        computeUnits: integer(read('Compute Units')),
        streamProcessors: integer(read('Stream Processors')),
        baseFrequencyGHz: frequencyGHz(read('Base Frequency')),
        boostFrequencyGHz: frequencyGHz(read('Boost Frequency')),
        gameFrequencyGHz: frequencyGHz(read('Game Frequency')),
        rayAccelerators,
        aiAccelerators: integer(read('AI Accelerators')),
        rops: integer(read('ROPs')),
        textureUnits: integer(read('Texture Units')),
        gpuPowerWatts: quantity(read('GPU Power'), 'W'),
        additionalPowerConnector: connectors || null,
        infinityCacheMB: quantity(read('AMD Infinity Cache Technology'), 'MB'),
        memorySpeedGbps: speedOptions.length === 1 && !speedText.includes('/') ? speedOptions[0] : null,
        memorySpeedOptionsGbps: [...new Set(speedOptions)],
        effectiveMemoryBandwidthGBps: quantity(read('Effective Memory Bandwidth'), 'GB/s'),
        theoreticalFp32TFLOPs: quantity(read('Peak Single Precision (FP32 Vector) Performance'), 'TFLOPs?'),
    };

    const missing = Object.entries(spec).filter(([, value]) =>
        value === null || (Array.isArray(value) && !value.length)
    ).map(([field]) => field);
    if (record.launchYear === null) missing.push('launchYear');
    const ambiguities = [];
    if (speedText.includes('/')) ambiguities.push({
        field: 'memorySpeedGbps', reason: 'Multiple memory speeds are listed without a verified variant association.', value: speedText,
    });
    if (bus.pcieGeneration === null && read('Bus Type')) ambiguities.push({
        field: 'pcieGeneration', reason: 'Bus format needs verification.', value: read('Bus Type'),
    });

    const retail = REVIEWED_CHANNELS.get(modelWithVariant) || REVIEWED_CHANNELS.get(model) || null;
    return {
        record,
        review: {
            id, baseModel: model, model: modelWithVariant, sourceName: observed.name, boardType: observed.boardType,
            generation: 'RX ' + generation, sourceUrl: source, sourceColumns, raw, additional, missing, ambiguities,
            architectureNeedsVerification: spec.architecture === null,
            retail: retail ? { ...retail, verifiedAt: VERIFIED_AT } : null,
        },
    };
}

function comparisonFields(entry) {
    const { specifications, launchYear } = entry.record;
    return { specifications, launchYear, additional: entry.review.additional };
}

function midnightHardware(entry) {
    const nonHardwareColumns = new Set(['Name', 'Family', 'Series', 'Board Type', 'Launch Date', 'Supported Technologies']);
    return JSON.stringify(REVIEW_COLUMNS.filter(label => !nonHardwareColumns.has(label))
        .map(label => clean(entry.review.raw[label])));
}

function tally(values) {
    const counts = {};
    for (const value of values) counts[value] = (counts[value] || 0) + 1;
    return counts;
}

export function collectAmdGpuRows(rows, { supplement = false } = {}) {
    const inspected = rows.map((row, index) => ({ ...inspectAmdGpuRow(row), row: index + 1 }));
    const preliminary = inspected.filter(observed => observed.preliminary);
    const capacities = new Map();
    for (const observed of preliminary) {
        if (!observed.model) continue;
        const capacity = quantity(observed.raw['Max Memory Size'], 'GB');
        if (capacity === null) continue;
        const values = capacities.get(observed.model) || new Set();
        values.add(capacity);
        capacities.set(observed.model, values);
    }

    const capacityModels = new Set([...CAPACITY_MODELS, ...[...capacities].filter(([, values]) => values.size > 1).map(([model]) => model)]);
    const supplements = [];
    if (supplement && !capacities.get('RX 5500 XT')?.has(4)) {
        inspected.push({ ...inspectAmdGpuRow(RX_5500_XT_4GB), row: null, supplemental: true });
        supplements.push({
            id: 'amd-rx-5500-xt-4gb', sourceUrl: RX_5500_XT_LAUNCH,
            publicationDate: '2019-12-12', verifiedAt: VERIFIED_AT,
            note: 'AMD confirms the retail 4 GB configuration and shared launch specifications. No values were copied from the 8 GB CSV row.',
        });
    }

    const excluded = [];
    const pending = [];
    const staged = [];
    for (const observed of inspected) {
        if (observed.reason) {
            excluded.push(observed);
            continue;
        }
        const { record, review, reason, manualReview } = normalizeAmdGpuRow(observed, {
            capacityModels, supplemental: observed.supplemental,
        });
        if (reason) {
            excluded.push({ ...observed, reason, manualReview });
            continue;
        }

        const entry = { record, review: { ...review, row: observed.row } };
        if (review.retail?.status === 'OEM-exclusive') {
            excluded.push({ ...entry.review, reason: 'confirmed OEM-exclusive' });
        } else if (review.retail?.status === 'unresolved') {
            pending.push({ ...entry.review, specifications: record.specifications, reason: 'standalone retail eligibility unresolved' });
        } else {
            staged.push(entry);
        }
    }

    const specialEditions = pending.filter(entry => entry.baseModel === 'RX 9060 XT LP')
        .map(({ id, row, retail }) => ({
            id, row, disposition: 'distinct board power; held for retail review',
            reason: retail.note, urls: retail.urls,
        }));
    const groups = new Map();
    const baseEditions = staged.filter(entry => entry.review.baseModel === BASE_6800_XT);
    for (const entry of staged) {
        if (entry.review.baseModel === MIDNIGHT) {
            const match = baseEditions.find(base => midnightHardware(base) === midnightHardware(entry));
            if (match) {
                specialEditions.push({
                    id: entry.record.id, row: entry.review.row, disposition: 'consolidated cosmetic edition',
                    canonicalId: match.record.id, edition: entry.review.sourceName,
                    comparedAgainstRow: match.review.row,
                    reason: 'CSV hardware fields match the reference card; the edition name, publication of supported technologies and launch date differ.',
                    urls: [SOURCE, 'https://www.techspot.com/news/89222-amd-releases-radeon-rx-6800-xt-midnight-black.html'],
                });
                excluded.push({ ...entry.review, reason: 'cosmetic-only edition consolidated', canonicalId: match.record.id });
            } else {
                pending.push({ ...entry.review, specifications: entry.record.specifications, reason: 'Midnight Black hardware equivalence unresolved' });
            }
            continue;
        }
        if (entry.review.baseModel === 'RX 5700 XT 50th Anniversary') {
            specialEditions.push({
                id: entry.record.id, row: entry.review.row, disposition: 'retained distinct hardware configuration',
                reason: 'AMD reports higher boost and game clocks and higher typical board power than the standard RX 5700 XT.',
                urls: [SOURCE, 'https://www.amd.com/en/support/downloads/drivers.html/graphics/radeon-rx/radeon-rx-5000-series/amd-radeon-rx-5700-xt-50th-anniversary.html'],
            });
        }
        const group = groups.get(entry.record.id) || [];
        group.push(entry);
        groups.set(entry.record.id, group);
    }

    const accepted = [];
    const duplicates = [];
    const conflicts = [];
    for (const [id, group] of groups) {
        const [first, ...repeats] = group;
        const expected = JSON.stringify(comparisonFields(first));
        if (repeats.some(entry => JSON.stringify(comparisonFields(entry)) !== expected)) {
            conflicts.push({ id, variants: group.map(entry => ({ ...entry.review, ...comparisonFields(entry) })) });
            excluded.push(...group.map(({ review }) => ({ ...review, reason: 'conflicting duplicate GPU ID' })));
            continue;
        }
        if (repeats.length) duplicates.push({ id, rows: group.map(entry => entry.review.row) });
        accepted.push(first);
    }
    return { accepted, excluded, pending, duplicates, conflicts, specialEditions, supplements, preliminary };
}

function inspectedModelPresent(rows, model) {
    return rows.some(row => {
        if (!row.model) return false;
        const capacity = quantity(row.raw['Max Memory Size'], 'GB');
        return row.model === model || row.model + ' ' + capacity + 'GB' === model;
    });
}

async function main() {
    const [input] = process.argv.slice(2);
    if (!input || process.argv.length !== 3 || path.extname(input).toLowerCase() !== '.csv') {
        throw new Error('Usage: node scripts/hardware/collect-amd-gpu.mjs <amd-graphics-export.csv>');
    }

    const [csv, file] = await Promise.all([readFile(input, 'utf8'), stat(input)]);
    const { headers, rows } = parseAmdCsv(csv);
    const headerKeys = new Set(headers.map(key));
    if (!rows.length || REVIEW_COLUMNS.some(header => !headerKeys.has(key(header)))) {
        throw new Error('AMD graphics CSV is empty or missing required specifications columns.');
    }
    const { accepted, excluded, pending, duplicates, conflicts, specialEditions, supplements, preliminary } =
        collectAmdGpuRows(rows, { supplement: true });
    const entries = accepted.sort((a, b) => a.record.id.localeCompare(b.record.id));
    const candidates = entries.map(entry => entry.record);
    const review = entries.map(entry => entry.review);
    const allReviewed = [...review, ...pending, ...excluded];
    const output = 'data/hardware/staging';
    await mkdir(output, { recursive: true });
    const files = {
        'amd-gpu-candidates.json': candidates,
        'amd-gpu-review.json': {
            seedReady: false,
            source: {
                publisher: 'AMD', url: SOURCE, input, headers, headerCount: headers.length, capturedAt: null,
                publicationDate: null, verifiedAt: null, fileModifiedAt: file.mtime.toISOString(),
                termsUrl: TERMS, reuseStatus: 'Local staging only; redistribution permission has not been verified.',
            },
            architectureEvidence: { url: ARCHITECTURE_SOURCE, verifiedAt: VERIFIED_AT, mappings: Object.fromEntries(ARCHITECTURES) },
            inputRows: rows.length,
            preliminaryRows: preliminary.length,
            preliminaryCountsByGeneration: tally(preliminary.map(entry => 'RX ' + entry.generation)),
            preliminaryCountsByBoardType: tally(preliminary.map(entry => entry.boardType)),
            candidates: candidates.length,
            candidatesFromCsv: review.filter(entry => entry.row !== null).length,
            countsByGeneration: tally(review.map(entry => entry.generation)),
            excludedByReason: tally(excluded.map(entry => entry.reason)),
            heldByReason: tally(pending.map(entry => entry.reason)),
            missingSpecifications: tally(review.flatMap(entry => entry.missing)),
            memoryVariants: Object.groupBy(entries.filter(({ record }) => /-\d+gb$/.test(record.id))
                .map(({ record, review }) => ({
                    id: record.id, baseModel: review.baseModel, row: review.row, vramGB: record.specifications.vramGB,
                })), entry => entry.baseModel),
            ambiguousSpecifications: review.flatMap(entry => entry.ambiguities.map(value => ({ id: entry.id, ...value }))),
            retailReviews: allReviewed.filter(entry => entry.retail).map(({ id, row, retail }) => ({ id, row, ...retail })),
            possibleMissingModels: REGIONAL_MODELS.filter(({ model }) => !inspectedModelPresent(preliminary, model))
                .map(entry => ({
                    ...entry,
                    note: 'AMD confirms the regional SKU. The export lacks a row; collect separate model-level specifications before staging.',
                })),
            specialEditions,
            supplements,
            duplicates,
            conflicts,
            excluded,
            pending,
            interpretation: {
                power: 'Only AMD Typical Board Power maps to boardPowerWatts. GPU Power stays in review; minimum PSU is a separate system recommendation.',
                bandwidth: 'The physical Memory Bandwidth maps to the GPU schema. Effective bandwidth remains a separate review value.',
                upscaling: 'Only explicit AMD FSR/FidelityFX Super Resolution and AMD Radeon Super Resolution entries are mapped. Missing entries imply no conclusion.',
                rayTracing: 'Use explicit ray-accelerator counts. An absent count is unknown, and support here refers to hardware acceleration.',
                performance: 'FP32 throughput is a theoretical hardware specification and does not populate benchmarks.',
            },
            review,
        },
    };

    for (const [name, result] of Object.entries(files)) {
        await writeFile(path.join(output, name), JSON.stringify(result, null, 2) + '\n');
    }
    console.log('Staged ' + candidates.length + ' AMD GPU candidates from ' + rows.length +
        ' CSV rows and ' + supplements.length + ' verified supplemental model.');
    if (!candidates.length || conflicts.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
