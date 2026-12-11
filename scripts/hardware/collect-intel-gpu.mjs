import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHardwareTemplate } from '../../src/lib/hardware/schema.js';

const SOURCE = 'https://www.intel.com/content/www/us/en/products/compare.html';
const TERMS = 'https://www.intel.com/content/www/us/en/legal/terms-of-use.html';
const ARCHITECTURE_SOURCE = 'https://www.intel.com/content/www/us/en/docs/oneapi/optimization-guide-gpu/2025-2/intel-xe-gpu-architecture.html';
const VERIFIED_AT = '2026-12-10T18:14:52.000Z';

const DESKTOP_MODELS = new Map([
    ['A310', [4]], ['A380', [6]], ['A580', [8]], ['A750', [8]],
    ['A770', [8, 16]], ['B570', [10]], ['B580', [12]],
]);
const ARCHITECTURES = new Map([
    ['A:xehpg', 'Alchemist'],
    ['B:xe2', 'Battlemage'],
]);

const LABELS = {
    model: 'Model Number',
    microarchitecture: 'Microarchitecture',
    segment: 'Vertical Segment',
    launch: 'Launch Date',
    xeCores: 'Xe-cores',
    rtUnits: 'Ray Tracing Units',
    vectorEngines: 'Xe Vector Engines',
    xmxEngines: 'Intel Xe Matrix Extensions (Intel XMX) Engines',
    clock: 'Graphics Clock',
    lowProfileClock: 'Graphics Clock - LP',
    tbp: 'TBP',
    lowProfileTbp: 'TBP - LP',
    pcie: 'PCI Express Configurations',
    deviceId: 'Device ID',
    memorySize: 'Memory Size',
    memoryType: 'Memory Type',
    memory: 'Memory',
    memoryInterface: 'Graphics Memory Interface',
    bandwidth: 'Graphics Memory Bandwidth',
    memorySpeed: 'Graphics Memory Speed',
    rayTracing: 'Ray Tracing',
    xess: 'Intel Xe Super Sampling (XeSS) Support',
    psu: 'Minimum Power Supply Unit',
    connectors: 'Power Connectors',
    chassisSlots: 'Slots',
};

function clean(value) {
    return String(value ?? '').replace(/[™®©]/g, '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function key(value) {
    return clean(value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Use the AMD collector's quoted-field grammar, keeping Intel's ragged records
// and blank separators so the original logical row numbers remain available.
function readCsvRecords(text) {
    const csv = text.replace(/^\uFEFF/, '');
    const token = /("(?:[^"]|"")*"|[^",\r\n]*)(,|\r\n|\n|\r|$)/y;
    const rows = [];
    let row = [];
    let pendingCell = false;

    while (token.lastIndex < csv.length || pendingCell) {
        const match = token.exec(csv);
        if (!match) throw new Error('Malformed Intel CSV at record ' + (rows.length + 1) + '.');

        const [, value, separator] = match;
        row.push(value.startsWith('"') ? value.slice(1, -1).replace(/""/g, '"') : value);
        pendingCell = separator === ',';
        if (!pendingCell) {
            rows.push(row);
            row = [];
        }
    }

    return rows;
}

export function readIntelGpuExport(text) {
    const rows = readCsvRecords(text);
    const [title, exportedAt, headings, ...remaining] = rows;
    if (!/Intel.*Product Specification Comparison/i.test(clean(title?.[0])) ||
        !clean(exportedAt?.[0]) || !headings || headings.length < 2 ||
        headings.slice(1).some(heading => !clean(heading))) {
        throw new Error('Missing Intel comparison metadata or product heading row.');
    }

    const supportedLabels = new Set(Object.values(LABELS).map(key));
    const specifications = new Map();
    for (const [index, row] of remaining.entries()) {
        const label = key(row[0]);
        if (!supportedLabels.has(label)) continue;
        if (specifications.has(label)) throw new Error('Duplicate Intel specification row: ' + clean(row[0]));
        if (row.length > headings.length) {
            throw new Error('Intel specification row ' + (index + 4) + ' has more values than product columns.');
        }
        specifications.set(label, { label: row[0], row: index + 4, values: row.slice(1) });
    }

    for (const label of [LABELS.model, LABELS.segment]) {
        if (!specifications.has(key(label))) throw new Error('Missing Intel specification row: ' + label);
    }

    return {
        sourceRows: rows.length,
        metadata: { title: title[0], exportedAtText: exportedAt[0], timeZone: null, rawRows: [title, exportedAt] },
        columns: headings.slice(1).map((heading, index) => ({
            heading,
            csvColumn: index + 2,
            observations: Object.fromEntries([...specifications].map(([label, row]) => [
                label, { label: row.label, row: row.row, value: row.values[index] ?? null },
            ])),
        })),
    };
}

function quantity(value, unit = '') {
    const suffix = unit ? '\\s*' + unit : '';
    const match = clean(value).match(new RegExp('^(?:up to )?(\\d+(?:,\\d{3})*(?:\\.\\d+)?)' + suffix + '$', 'i'));
    if (!match) return null;

    const number = Number(match[1].replaceAll(',', ''));
    return Number.isFinite(number) ? number : null;
}

function integer(value) {
    const number = quantity(value);
    return Number.isInteger(number) ? number : null;
}

export function parseIntelLaunchDate(value) {
    const match = clean(value).match(/^Q([1-4])\s*['’]?\s*(\d{2}|\d{4})$/i);
    if (!match) return { year: null, quarter: null };

    return { year: (match[2].length === 2 ? 2000 : 0) + Number(match[2]), quarter: Number(match[1]) };
}

function parsePcie(value) {
    const match = clean(value).match(/^(?:up to )?PCI(?:\s+Express|e)\s*(?:Gen\s*)?(\d+)(?:\.0)?\s*x\s*(\d+)(?:\s*\(x\s*(\d+)\s+slot required\))?$/i);
    return {
        generation: match ? Number(match[1]) : null,
        electricalLanes: match ? Number(match[2]) : null,
        requiredPhysicalSlotLanes: match?.[3] ? Number(match[3]) : null,
    };
}

function parseMemory(size, type, combined) {
    const splitSize = quantity(size, 'GB');
    const splitType = /^GDDR\d+[A-Z]*$/i.test(clean(type)) ? clean(type).toUpperCase() : null;
    const match = clean(combined).match(/^(\d+)\s*GB\s+(GDDR\d+[A-Z]*)$/i);
    const combinedSize = match ? Number(match[1]) : null;
    const combinedType = match ? match[2].toUpperCase() : null;
    const inconsistent = (splitSize !== null && combinedSize !== null && splitSize !== combinedSize) ||
        (splitType !== null && combinedType !== null && splitType !== combinedType);

    return {
        size: splitSize ?? combinedSize,
        type: splitType ?? combinedType,
        sizeLabel: splitSize !== null ? LABELS.memorySize : LABELS.memory,
        typeLabel: splitType !== null ? LABELS.memoryType : LABELS.memory,
        inconsistent,
    };
}

function yesNo(value) {
    if (/^yes$/i.test(value)) return true;
    if (/^no$/i.test(value)) return false;
    return null;
}

function frequencyMHz(value) {
    const ghz = quantity(value, 'GHz');
    return ghz === null ? quantity(value, 'MHz') : ghz * 1000;
}

function powerRange(value) {
    const match = clean(value).match(/^(\d+)\s*W?\s*[-–—]\s*(\d+)\s*W$/i);
    if (!match || Number(match[1]) > Number(match[2])) return null;
    return { min: Number(match[1]), max: Number(match[2]) };
}

export function normalizeIntelGpu(column) {
    const read = label => clean(column.observations[key(label)]?.value);
    const model = read(LABELS.model).toUpperCase();
    const segment = read(LABELS.segment);
    const heading = clean(column.heading);
    const evidence = { csvColumn: column.csvColumn, productHeading: column.heading, model, verticalSegment: segment };
    const exclude = (reason, manualReview = false) => ({ excluded: { ...evidence, reason, manualReview } });

    if (/^Mobile$/i.test(segment)) return exclude('mobile');
    if (/^Embedded$/i.test(segment)) return exclude('embedded');
    if (!/^Desktop$/i.test(segment)) return exclude('desktop segment unverified', true);
    if (/\b(?:Pro|workstation|server)\b/i.test(heading)) return exclude('workstation or server');
    if (!DESKTOP_MODELS.has(model)) return exclude('desktop model outside verified configurations', true);

    const named = heading.match(/^Intel Arc\s+([AB]\d+)(?:\s+Graphics)?(?:\s*\((\d+)\s*GB\))?$/i);
    if (!named || named[1].toUpperCase() !== model) {
        return exclude('product heading and Model Number disagree', true);
    }

    const memory = parseMemory(read(LABELS.memorySize), read(LABELS.memoryType), read(LABELS.memory));
    if (memory.inconsistent || (named[2] && Number(named[2]) !== memory.size) ||
        (memory.size !== null && !DESKTOP_MODELS.get(model).includes(memory.size))) {
        return exclude('memory configuration conflicts with product identity', true);
    }
    if (model === 'A770' && memory.size === null) return exclude('A770 memory variant unverified', true);

    const record = createHardwareTemplate('gpu');
    const isA770 = model === 'A770';
    const modelName = isA770 ? model + ' ' + memory.size + 'GB' : model;
    const name = 'Intel Arc ' + modelName;
    const id = 'intel-arc-' + model.toLowerCase() + (isA770 ? '-' + memory.size + 'gb' : '');
    const launch = parseIntelLaunchDate(read(LABELS.launch));
    Object.assign(record, {
        id, brand: 'Intel', name, model: modelName, nameLowercase: name.toLowerCase(),
        searchTokens: id.split('-'), launchYear: launch.year,
    });

    const sourceRows = { brand: { label: 'Product heading', row: 3 }, name: { label: 'Product heading', row: 3 } };
    function cite(field, label) {
        const observation = column.observations[key(label)];
        if (observation) sourceRows[field] = { label: observation.label, row: observation.row };
    }

    function set(field, value, label) {
        if (value === null || value === '') return;
        record.specifications[field] = value;
        cite('specifications.' + field, label);
    }

    const microarchitecture = read(LABELS.microarchitecture) || null;
    const architecture = ARCHITECTURES.get(model[0] + ':' + key(microarchitecture)) || null;
    const pcie = parsePcie(read(LABELS.pcie));
    const rayTracing = yesNo(read(LABELS.rayTracing));
    const xessSupport = yesNo(read(LABELS.xess));
    cite('model', LABELS.model);
    if (launch.year !== null) cite('launchYear', LABELS.launch);
    set('vramGB', memory.size, memory.sizeLabel);
    set('memoryType', memory.type, memory.typeLabel);
    set('memoryBusBits', quantity(read(LABELS.memoryInterface), 'bits?'), LABELS.memoryInterface);
    set('memoryBandwidthGBps', quantity(read(LABELS.bandwidth), 'GB/s'), LABELS.bandwidth);
    set('boardPowerWatts', quantity(read(LABELS.tbp), 'W'), LABELS.tbp);
    set('recommendedPsuWatts', quantity(read(LABELS.psu), 'W'), LABELS.psu);
    set('pcieGeneration', pcie.generation, LABELS.pcie);
    set('pcieLanes', pcie.electricalLanes, LABELS.pcie);
    set('rayTracingSupport', rayTracing, LABELS.rayTracing);
    if (xessSupport === true) set('upscalingTechnologies', ['Intel XeSS'], LABELS.xess);

    record.specifications.architecture = architecture;
    record.sources = [{ publisher: 'Intel', url: SOURCE, fields: Object.keys(sourceRows), verifiedAt: null }];
    if (architecture) record.sources.push({
        publisher: 'Intel', url: ARCHITECTURE_SOURCE, fields: ['specifications.architecture'], verifiedAt: VERIFIED_AT,
    });

    const notApplicable = xessSupport === false ? ['upscalingTechnologies'] : [];
    const missing = Object.entries(record.specifications).filter(([field, value]) =>
        !notApplicable.includes(field) && (value === null || (Array.isArray(value) && value.length === 0))
    ).map(([field]) => field);
    if (launch.year === null) missing.push('launchYear');

    return {
        record,
        review: {
            ...evidence, id, family: model[0] + '-series', microarchitecture, architecture,
            sourceRows, observations: Object.values(column.observations), missing, notApplicable,
            launch: { raw: read(LABELS.launch) || null, ...launch },
            additional: {
                deviceId: read(LABELS.deviceId) || null,
                xeCores: integer(read(LABELS.xeCores)),
                rayTracingUnits: integer(read(LABELS.rtUnits)),
                xeVectorEngines: integer(read(LABELS.vectorEngines)),
                xmxEngines: integer(read(LABELS.xmxEngines)),
                graphicsClockMHz: frequencyMHz(read(LABELS.clock)),
                lowProfileGraphicsClockMHz: frequencyMHz(read(LABELS.lowProfileClock)),
                lowProfileBoardPowerWatts: powerRange(read(LABELS.lowProfileTbp)),
                physicalPcieSlotLanes: pcie.requiredPhysicalSlotLanes,
                chassisSlots: integer(read(LABELS.chassisSlots)),
                graphicsMemorySpeedGbps: quantity(read(LABELS.memorySpeed), 'Gbps'),
                xessSupport,
                powerConnectors: read(LABELS.connectors) || null,
            },
        },
    };
}

function fingerprint({ record, review }) {
    return JSON.stringify({
        record,
        additional: review.additional,
        microarchitecture: review.microarchitecture,
        launchQuarter: review.launch.quarter,
    });
}

export function collectIntelGpus(columns) {
    const groups = new Map();
    const excluded = [];

    for (const column of columns) {
        const result = normalizeIntelGpu(column);
        if (result.excluded) {
            excluded.push(result.excluded);
            continue;
        }
        const id = result.record.id;
        const group = groups.get(id) || [];
        group.push(result);
        groups.set(id, group);
    }

    const accepted = [];
    const duplicates = [];
    const conflicts = [];
    for (const [id, group] of groups) {
        const [first, ...repeats] = group;
        const sourceColumns = group.map(entry => entry.review.csvColumn);
        if (repeats.some(entry => fingerprint(entry) !== fingerprint(first))) {
            conflicts.push({ id, sourceColumns, variants: group.map(entry => ({
                csvColumn: entry.review.csvColumn, specifications: entry.record.specifications,
                additional: entry.review.additional, launch: entry.review.launch,
            })) });
            excluded.push(...group.map(entry => ({
                csvColumn: entry.review.csvColumn, productHeading: entry.review.productHeading,
                model: entry.review.model, reason: 'conflicting duplicate GPU ID', manualReview: true,
            })));
            continue;
        }
        if (repeats.length) duplicates.push({ id, sourceColumns });
        accepted.push(first);
    }
    return { accepted, excluded, duplicates, conflicts };
}

function tally(values) {
    const counts = {};
    for (const value of values) counts[value] = (counts[value] || 0) + 1;
    return counts;
}

async function main() {
    const [input] = process.argv.slice(2);
    if (!input || process.argv.length !== 3 || path.extname(input).toLowerCase() !== '.csv') {
        throw new Error('Usage: node scripts/hardware/collect-intel-gpu.mjs <comparison.csv>');
    }

    const [csv, file] = await Promise.all([readFile(input, 'utf8'), stat(input)]);
    const capture = readIntelGpuExport(csv);
    const { accepted, excluded, duplicates, conflicts } = collectIntelGpus(capture.columns);
    const ordered = accepted.sort((a, b) => a.record.id.localeCompare(b.record.id));
    const candidates = ordered.map(entry => entry.record);
    const review = ordered.map(entry => entry.review);

    const output = 'data/hardware/staging';
    await mkdir(output, { recursive: true });
    const files = {
        'intel-gpu-candidates.json': candidates,
        'intel-gpu-review.json': {
            seedReady: false,
            source: {
                publisher: 'Intel', url: SOURCE, input, metadata: capture.metadata,
                publicationDate: null, fileModifiedAt: file.mtime.toISOString(), verifiedAt: null,
                termsUrl: TERMS, reuseStatus: 'Local staging only; redistribution permission has not been verified.',
            },
            architectureEvidence: { url: ARCHITECTURE_SOURCE, verifiedAt: VERIFIED_AT },
            sourceRows: capture.sourceRows,
            sourceProductColumns: capture.columns.length,
            candidates: candidates.length,
            countsByFamily: tally(review.map(entry => entry.family)),
            excludedByReason: tally(excluded.map(entry => entry.reason)),
            missingSpecifications: tally(review.flatMap(entry => entry.missing)),
            coverage: {
                checkedAt: VERIFIED_AT,
                status: 'No additional newer consumer desktop Arc SKU verified in the Intel catalog checked.',
                sources: [
                    'https://www.intel.com/content/www/us/en/products/details/discrete-gpus/arc/desktop/a-series.html',
                    'https://www.intel.com/content/www/us/en/ark/products/series/240391/intel-arc-b-series-graphics.html',
                    'https://www.intel.com/content/www/us/en/products/details/discrete-gpus/arc/workstations/b-series.html',
                ],
                outOfScope: 'Arc Pro B-series workstation products are outside the consumer desktop scope.',
            },
            interpretation: {
                launch: 'Intel reports launch quarters. The V2 record stores the year, and the review retains the quarter.',
                clock: 'Graphics Clock and Graphics Clock - LP are retained as Intel names them, without treating either as a base or boost clock.',
                power: 'TBP is board power. Minimum Power Supply Unit is the system PSU recommendation. A310 low-profile TBP stays a separate range.',
                pcie: 'Electrical lanes are normalized separately from the physical PCIe slot and the chassis slot width.',
                xess: 'A blank XeSS entry remains unknown.',
            },
            duplicates,
            conflicts,
            excluded,
            review,
        },
    };
    for (const [name, result] of Object.entries(files)) {
        await writeFile(path.join(output, name), JSON.stringify(result, null, 2) + '\n');
    }
    console.log('Staged ' + candidates.length + ' Intel desktop GPU candidates from ' +
        capture.columns.length + ' product columns across ' + capture.sourceRows + ' CSV rows.');
    if (!candidates.length || conflicts.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
