import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSheet } from 'read-excel-file/node';
import { createHardwareTemplate } from '../../src/lib/hardware/schema.js';

const SOURCE = 'https://www.intel.com/content/www/us/en/support/articles/000005505/processors.html';
const SHEET = 'All Desktop Processors';
const HEADER_ROW = 6;
const SOCKETS = new Set(['LGA1200', 'LGA1700', 'LGA1851']);
const CORE_TIERS = new Set(['3', '5', '7', '9']);

const COLUMNS = {
    processor: ['Processor Number'],
    brand: ['Intel Product Brand'],
    generation: ['Generation'],
    tier: ['Performance Tier'],
    year: ['Year Launched'],
    cores: ['# of Cores', 'Number of Cores'],
    performanceCores: ['# of P-cores', 'Number of P-cores'],
    efficiencyCores: ['# of E-cores', 'Number of E-cores'],
    threads: ['# of Threads', 'Number of Threads'],
    turbo: ['Max Turbo Frequency (GHz)', 'Max Turbo Frequency'],
    performanceBase: ['Performance-core Base Frequency (GHz)', 'Performance-core Base Frequency'],
    efficiencyBase: ['Efficient-core Base Frequency (GHz)', 'Efficient-core Base Frequency'],
    processorBase: ['Processor Base Frequency (GHz)', 'Processor Base Frequency'],
    cache: ['Cache (MB)', 'Cache'],
    basePower: ['Processor Base Power (previously Thermal Design Power (TDP)) (W)', 'Processor Base Power (W)', 'Processor Base Power'],
    maxMemory: ['Max Memory Size (dependent on memory type) GB', 'Max Memory Size (GB)', 'Max Memory Size'],
    memory: ['Memory Types (MT/s)', 'Memory Types'],
    socket: ['Supported Socket'],
    graphics: ['Intel Processor Graphics'],
    graphicsFrequency: ['Graphics Max Dynamic Frequency (GHz)', 'Graphics Max Dynamic Frequency'],
};

const CACHE_SOURCES = [
    'https://www.intel.com/content/dam/www/public/us/en/documents/datasheets/10th-gen-core-families-datasheet-vol-1-datasheet.pdf',
    'https://www.intel.com/content/dam/www/central-libraries/us/en/documents/11th-gen-product-brief-3-2-21.pdf',
    'https://www.intel.com/content/www/us/en/products/sku/134587/intel-core-i512400f-processor-18m-cache-up-to-4-40-ghz/specifications.html',
    'https://download.intel.com/newsroom/2022/2022innovation/13th-gen-desktop-product-brief.pdf',
    'https://www.intel.com/content/www/us/en/products/docs/processors/core/core-14th-gen-desktop-brief.html',
    'https://www.intel.com/content/dam/www/central-libraries/us/en/documents/2024-09/core-ultra-desktop-processors-series-2-product-brief.pdf',
];

const PROCESSOR_300_REVIEW = new Map([
    ['300', {
        reason: 'Intel Processor 300 is a boxed desktop SKU outside the Intel Core scope.',
        ordering: 'Intel lists boxed and tray ordering options.',
        url: 'https://www.intel.com/content/www/us/en/products/sku/236846/intel-processor-300-6m-cache-up-to-3-90-ghz/ordering.html',
    }],
    ['300T', {
        reason: 'Intel Processor 300T is a desktop SKU outside the Intel Core scope.',
        ordering: 'Intel lists tray ordering for this model. A boxed option was not verified.',
        url: 'https://www.intel.com/content/www/us/en/products/sku/236852/intel-processor-300t-6m-cache-up-to-3-40-ghz/ordering.html',
    }],
]);

const REVIEWED_TRAY_ORDERING = new Map([
    ['intel-core-i3-10300t', 'https://www.intel.com/content/www/us/en/products/sku/199282/intel-core-i310300t-processor-8m-cache-up-to-3-90-ghz/ordering.html'],
    ['intel-core-i3-12300t', 'https://www.intel.com/content/www/us/en/products/sku/223096/intel-core-i312300t-processor-12m-cache-up-to-4-20-ghz/ordering.html'],
    ['intel-core-i5-14400t', 'https://www.intel.com/content/www/us/en/products/sku/236790/intel-core-i5-processor-14400t-20m-cache-up-to-4-50-ghz/ordering.html'],
    ['intel-core-ultra-9-285t', 'https://www.intel.com/content/www/us/en/products/sku/241059/intel-core-ultra-9-processor-285t-36m-cache-up-to-5-40-ghz/ordering.html'],
]);

function clean(value) {
    return String(value ?? '').replace(/[™®©]/g, '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function text(value) {
    const result = clean(value);
    return /^(?:n\/?a|not applicable|not available|[-–—])$/i.test(result) ? '' : result;
}

function key(value) {
    return clean(value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function quantity(value, unit = '') {
    const match = text(value).match(new RegExp('^(\\d+(?:\\.\\d+)?)(?:\\s*' + (unit || '(?!)') + ')?$', 'i'));
    if (!match) return null;

    const number = Number(match[1]);
    return Number.isFinite(number) ? Number(number.toPrecision(13)) : null;
}

function count(value) {
    const number = quantity(value);
    return Number.isInteger(number) ? number : null;
}

function getMemorySpeeds(value) {
    const speeds = {};
    for (const match of text(value).matchAll(/\b(DDR[345])\b(?:[\s-]*(\d+))?/gi)) {
        const type = match[1].toUpperCase();
        const speed = count(match[2]);
        speeds[type] = speed === null ? (speeds[type] ?? null) : Math.max(speeds[type] ?? 0, speed);
    }
    return speeds;
}

export function readIntelTable(rows) {
    const headers = rows[HEADER_ROW - 1] || [];
    const columns = new Map();
    for (const [index, header] of headers.entries()) {
        const name = key(header);
        if (!name) continue;
        if (columns.has(name)) throw new Error('Ambiguous Intel workbook header: ' + clean(header));
        columns.set(name, index);
    }

    const indexes = Object.entries(COLUMNS).map(([field, aliases]) => {
        const matches = aliases.map(key).filter(name => columns.has(name));
        if (matches.length !== 1) throw new Error('Expected one Intel workbook column for ' + aliases[0] + '.');
        return [field, columns.get(matches[0])];
    });

    const records = [];
    for (const [index, row] of rows.slice(HEADER_ROW).entries()) {
        const values = Object.fromEntries(indexes.map(([field, column]) => [field, row[column] ?? null]));
        if (Object.values(values).every(value => !text(value))) continue;
        records.push({ row: HEADER_ROW + index + 1, values });
    }

    return { headers: headers.map(clean).filter(Boolean), records };
}

export function normalizeIntelRow(values) {
    const processor = text(values.processor);
    const brand = text(values.brand);
    const generation = text(values.generation);
    const tier = text(values.tier);
    const rawSocket = text(values.socket);
    const socket = rawSocket.toUpperCase().replace(/^FC(?=LGA)/, '').replace(/\s+/g, '');
    const evidence = { processor, brand, generation: generation || null, tier: tier || null, socket: socket || null };
    const exclude = (reason, manualReview = false, details = {}) => ({
        ...evidence, reason, manualReview, ...details,
    });

    if (/^Intel Processor$/i.test(brand) && PROCESSOR_300_REVIEW.has(processor.toUpperCase())) {
        const scope = PROCESSOR_300_REVIEW.get(processor.toUpperCase());
        return exclude(scope.reason, false, { ordering: scope.ordering, sourceUrl: scope.url });
    }
    if (/\b(?:Xeon|server)\b/i.test(brand + ' ' + processor)) return exclude('Xeon or server processor');
    if (/\bOEM[\s-]*(?:only|exclusive)\b/i.test(brand + ' ' + processor + ' ' + generation)) return exclude('confirmed OEM-exclusive');
    const ultra = /^Intel Core Ultra$/i.test(brand);
    if (!ultra && !/^Intel Core$/i.test(brand)) return exclude('outside Intel Core or Core Ultra scope', !processor);
    const coreGeneration = generation.match(/^(10|11|12|13|14)(?:th)?$/i);
    if (!ultra && !coreGeneration) return exclude('outside selected Core generations', !generation);
    if (socket === 'LGA2066' || /(?:XE|X)$/i.test(processor)) return exclude('LGA2066 or high-end desktop X-series');
    if (/BGA/i.test(socket) || /\d(?:HX|HK|H|U|P|Y|V)(?:\s+PLUS)?$/i.test(processor)) return exclude('mobile or soldered processor');
    if (!SOCKETS.has(socket)) return exclude('unsupported or unverified desktop socket', true);

    let model;
    if (ultra) {
        if (!/^Series\s+\d+$/i.test(generation) || !CORE_TIERS.has(tier) ||
            !/^\d{3,4}(?:KF|KS|K|F|T)?(?:\s+Plus)?$/i.test(processor) || socket !== 'LGA1851') {
            return exclude('Core Ultra desktop model, tier, series or socket needs verification', true);
        }
        model = tier + ' ' + processor.toUpperCase().replace(/\bPLUS$/, 'Plus');
    } else {
        const match = processor.match(/^(?:i([3579])\s*-\s*)?(\d{5})(KF|KS|K|F|T)?$/i);
        const modelTier = match?.[1] || tier.toLowerCase().replace(/^i/, '');
        const expectedSocket = Number(coreGeneration[1]) <= 11 ? 'LGA1200' : 'LGA1700';
        if (!match || !CORE_TIERS.has(modelTier) || !match[2].startsWith(coreGeneration[1]) ||
            (tier && tier.toLowerCase().replace(/^i/, '') !== modelTier) || socket !== expectedSocket) {
            return exclude('Core model, generation, tier or socket needs verification', true);
        }
        model = 'i' + modelTier + '-' + match[2] + (match[3] || '').toUpperCase();
    }

    const name = 'Intel Core ' + (ultra ? 'Ultra ' : '') + model;
    const id = name.toLowerCase().replace(/\s+/g, '-');
    const record = createHardwareTemplate('cpu');
    const year = count(values.year);
    const launchYear = year !== null && year >= 2019 && year <= new Date().getUTCFullYear() ? year : null;
    Object.assign(record, {
        id, brand: 'Intel', name, model,
        nameLowercase: name.toLowerCase(),
        searchTokens: [...new Set(id.split('-'))],
        launchYear,
    });

    const fields = ['brand', 'name', 'model'];
    if (launchYear !== null) fields.push('launchYear');
    const spec = record.specifications;
    function set(field, value) {
        if (value === null) return;
        spec[field] = value;
        fields.push('specifications.' + field);
    }

    const performanceBaseGHz = quantity(values.performanceBase, 'GHz');
    const efficiencyBaseGHz = quantity(values.efficiencyBase, 'GHz');
    const processorBaseGHz = quantity(values.processorBase, 'GHz');
    const efficiencyCores = count(values.efficiencyCores);
    const hybrid = (efficiencyCores ?? 0) > 0 || efficiencyBaseGHz !== null;
    const baseClockField = performanceBaseGHz !== null
        ? 'Performance-core Base Frequency'
        : (!hybrid && processorBaseGHz !== null ? 'Processor Base Frequency' : null);
    const memorySpeedsMTs = getMemorySpeeds(values.memory);
    const memoryTypes = Object.keys(memorySpeedsMTs).sort();
    const memorySpeeds = Object.values(memorySpeedsMTs).filter(speed => speed !== null);
    const graphics = text(values.graphics);
    const hasGraphics = /^(?:no|none|no integrated graphics|discrete graphics required)$/i.test(graphics) ? false : graphics ? true : null;

    set('socket', socket);
    set('cores', count(values.cores));
    set('threads', count(values.threads));
    set('performanceCores', count(values.performanceCores));
    set('efficiencyCores', efficiencyCores);
    set('baseClockGHz', performanceBaseGHz ?? (hybrid ? null : processorBaseGHz));
    set('boostClockGHz', quantity(values.turbo, 'GHz'));
    set('l3CacheMB', quantity(values.cache, 'MB'));
    set('basePowerWatts', quantity(values.basePower, 'W'));
    set('maxMemoryGB', quantity(values.maxMemory, 'GB'));
    if (memoryTypes.length) set('memoryTypes', memoryTypes);
    if (memorySpeeds.length) set('maxMemoryMTs', Math.max(...memorySpeeds));
    set('hasIntegratedGraphics', hasGraphics);
    record.sources = [{ publisher: 'Intel', url: SOURCE, fields, verifiedAt: null }];

    const notApplicable = [];
    if (coreGeneration && Number(coreGeneration[1]) <= 11) {
        if (spec.performanceCores === null) notApplicable.push('performanceCores');
        if (spec.efficiencyCores === null) notApplicable.push('efficiencyCores');
    }
    if (hasGraphics === false) notApplicable.push('integratedGraphicsId');
    const missing = Object.entries(spec).filter(([field, value]) =>
        field !== 'integratedGraphicsId' && !notApplicable.includes(field) &&
        (value === null || (Array.isArray(value) && value.length === 0))
    ).map(([field]) => field);

    const reviewReasons = [];
    const trayOrderingUrl = REVIEWED_TRAY_ORDERING.get(id) || null;
    if (trayOrderingUrl) reviewReasons.push('Intel ordering page lists tray options; model-wide retail eligibility is unverified.');
    else if (/T$/i.test(processor)) reviewReasons.push('Verify standalone retail channel for this T model.');
    if (spec.performanceCores !== null && spec.efficiencyCores !== null &&
        spec.cores !== spec.performanceCores + spec.efficiencyCores) {
        reviewReasons.push('Reported total cores do not match P-core plus E-core counts.');
    }
    if (launchYear === null) reviewReasons.push('Verify launch year.');
    if (hasGraphics === null) reviewReasons.push('Verify whether integrated graphics are present.');
    const graphicsFrequencyGHz = quantity(values.graphicsFrequency, 'GHz');
    if (hasGraphics && graphicsFrequencyGHz === null) reviewReasons.push('Verify graphics maximum dynamic frequency.');

    const graphicsObservation = hasGraphics
        ? {
            cpuId: id,
            cpuModel: model,
            graphicsModel: graphics,
            maxDynamicFrequencyGHz: graphicsFrequencyGHz,
            maxDynamicFrequencyMHz: graphicsFrequencyGHz === null ? null : Number((graphicsFrequencyGHz * 1000).toPrecision(13)),
            sourceValues: { graphics: values.graphics, maxDynamicFrequency: values.graphicsFrequency },
        }
        : null;
    const review = {
        ...evidence, id, model, baseClockField, performanceBaseGHz, efficiencyBaseGHz, processorBaseGHz,
        memorySpeedsMTs, graphics: graphics || null, missing, notApplicable, needsGraphicsLink: hasGraphics === true,
        graphicsFrequencyStatus: hasGraphics === false ? 'not applicable' : graphicsFrequencyGHz === null ? 'missing' : 'reported',
        trayOrderingUrl, reviewReasons,
    };

    return { record, review, graphicsObservation };
}

function comparable({ record, review, graphicsObservation }) {
    const graphics = graphicsObservation ? {
        model: graphicsObservation.graphicsModel.toLowerCase(),
        frequencyGHz: graphicsObservation.maxDynamicFrequencyGHz,
    } : null;
    // Workbook formatting and source row locations are not substantive differences.
    const memorySpeedsMTs = Object.fromEntries(Object.entries(review.memorySpeedsMTs).sort());
    return JSON.stringify({
        record, memorySpeedsMTs, performanceBaseGHz: review.performanceBaseGHz,
        efficiencyBaseGHz: review.efficiencyBaseGHz, processorBaseGHz: review.processorBaseGHz, graphics,
    });
}

export function collectIntelRows(records) {
    const groups = new Map();
    const excluded = [];
    for (const { row, values } of records) {
        const result = normalizeIntelRow(values);
        if (!result.record) {
            excluded.push({ row, ...result });
            continue;
        }
        const group = groups.get(result.record.id) || [];
        group.push({ row, ...result });
        groups.set(result.record.id, group);
    }

    const accepted = [];
    const duplicates = [];
    const conflicts = [];
    for (const [id, group] of groups) {
        const [first, ...repeats] = group;
        if (repeats.length) {
            const expected = comparable(first);
            const rows = group.map(entry => entry.row);
            if (repeats.some(entry => comparable(entry) !== expected)) {
                conflicts.push({ id, rows, variants: group.map(({ row, record, review, graphicsObservation }) => ({
                    row, specifications: record.specifications, launchYear: record.launchYear,
                    memorySpeedsMTs: review.memorySpeedsMTs, graphicsObservation,
                })) });
                excluded.push(...group.map(({ row, review }) => ({
                    row, ...review, reason: 'conflicting duplicate processor ID', manualReview: true,
                })));
                continue;
            }
            duplicates.push({ id, rows });
        }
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
    if (!input || process.argv.length !== 3 || path.extname(input).toLowerCase() !== '.xlsx') {
        throw new Error('Usage: node scripts/hardware/collect-intel.mjs <workbook.xlsx>');
    }

    const worksheet = await readSheet(input, SHEET, { trim: false });
    const { headers, records } = readIntelTable(worksheet);
    if (!records.length) throw new Error('No processor rows found in the Intel workbook.');
    const { accepted, excluded, duplicates, conflicts } = collectIntelRows(records);
    const candidates = accepted.map(entry => entry.record).sort((a, b) => a.id.localeCompare(b.id));
    const graphics = accepted.filter(entry => entry.graphicsObservation)
        .map(({ row, graphicsObservation }) => ({
            ...graphicsObservation,
            source: { publisher: 'Intel', url: SOURCE, input, worksheet: SHEET, row, verifiedAt: null },
        })).sort((a, b) => a.cpuId.localeCompare(b.cpuId));
    const review = accepted.map(({ row, review }) => ({ row, ...review }));
    const manual = review.filter(entry => entry.missing.length || entry.reviewReasons.length || entry.needsGraphicsLink);
    const output = 'data/hardware/staging';
    await mkdir(output, { recursive: true });
    const files = {
        'intel-cpu-candidates.json': candidates,
        'intel-igpu-candidates.json': { seedReady: false, candidates: graphics },
        'intel-cpu-review.json': {
            seedReady: false,
            source: { publisher: 'Intel', url: SOURCE, input, worksheet: SHEET, headerRow: HEADER_ROW, headers, verifiedAt: null },
            interpretation: {
                cache: { meaning: 'The comparison Cache column reports Intel Smart Cache (shared last-level/L3 cache), separate from total L2.', references: CACHE_SOURCES },
                baseClockGHz: 'P-core base frequency where reported; processor base frequency is used when no hybrid layout is indicated and P-core base is unavailable.',
                maxMemoryMTs: 'Highest documented speed across supported memory types. Use the per-type speeds in each review row for compatibility.',
                architecture: 'Workbook has no microarchitecture or stepping field. Verify each SKU; generation is not used as an architecture mapping.',
                power: 'Processor Base Power (or legacy TDP) is recorded as basePowerWatts. Maximum turbo power is unreported.',
                pcie: 'Workbook reports lane count, which is not a PCIe generation.',
                retail: 'Staging excludes confirmed OEM-exclusive labels. A T suffix or published tray ordering alone does not establish model-wide exclusivity.',
            },
            inputRows: records.length,
            candidates: candidates.length,
            countsByGeneration: tally(review.map(entry => entry.generation)),
            countsBySocket: tally(review.map(entry => entry.socket)),
            excludedByReason: tally(excluded.map(entry => entry.reason)),
            missingSpecifications: tally(review.flatMap(entry => entry.missing)),
            notApplicableSpecifications: tally(review.flatMap(entry => entry.notApplicable)),
            graphicsObservations: graphics.length,
            missingGraphicsFrequencies: graphics.filter(entry => entry.maxDynamicFrequencyGHz === null).length,
            modelsRequiringVerification: manual.map(({ row, id }) => ({ row, id })),
            duplicates,
            conflicts,
            excluded,
            review,
        },
    };

    for (const [name, result] of Object.entries(files)) {
        await writeFile(path.join(output, name), JSON.stringify(result, null, 2) + '\n');
    }
    console.log('Staged ' + candidates.length + ' Intel CPU candidates and ' + graphics.length +
        ' graphics observations from ' + records.length + ' rows.');
    if (!candidates.length || conflicts.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
