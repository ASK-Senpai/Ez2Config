import { readFile, mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHardwareTemplate } from '../../src/lib/hardware/schema.js';

const SOURCE = 'https://www.amd.com/en/products/specifications/processors.html';
const normalize = value => String(value ?? '').replace(/[™®©]/g, '').normalize('NFKC').replace(/\s+/g, ' ').trim();
const key = value => normalize(value).toLowerCase().replace(/[^a-z0-9]/g, '');
const slug = value => normalize(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function numberWithUnit(value, unit) {
    const match = normalize(value).match(new RegExp(`^(?:up to )?(\\d+(?:\\.\\d+)?)\\s*${unit}$`, 'i'));
    return match ? Number(match[1]) : null;
}

function integer(value) {
    const text = normalize(value);
    return /^\d+$/.test(text) ? Number(text) : null;
}

// CSV fields may contain commas, escaped quotes and line breaks.
export function parseAmdCsv(text) {
    const csv = text.replace(/^\uFEFF/, '');
    const field = /("(?:[^"]|"")*"|[^",\r\n]*)(,|\r\n|\n|\r|$)/y;
    const records = [];
    let record = [];
    let pendingField = false;

    while (field.lastIndex < csv.length || pendingField) {
        const match = field.exec(csv);
        if (!match) throw new Error('Malformed CSV at record ' + (records.length + 1) + '.');

        const [, value, delimiter] = match;
        record.push(value.startsWith('"') ? value.slice(1, -1).replace(/""/g, '"') : value);
        pendingField = delimiter === ',';
        if (!pendingField) {
            if (record.length !== 1 || record[0] !== '') records.push(record);
            record = [];
        }
    }

    const [headers, ...rows] = records;
    const headerKeys = headers?.map(key);
    if (!headerKeys || headerKeys.includes('') || new Set(headerKeys).size !== headers.length) {
        throw new Error('Missing or ambiguous CSV headers.');
    }

    return {
        headers,
        rows: rows.map((values, index) => {
            if (values.length !== headers.length) {
                throw new Error('CSV record ' + (index + 1) + ' has the wrong number of columns.');
            }
            return Object.fromEntries(headers.map((header, column) => [header, values[column]]));
        }),
    };
}

const RYZEN_GENERATIONS = new Set([3000, 4000, 5000, 7000, 8000, 9000]);

const REVIEWED_AT = '2026-12-10T15:37:16.000Z';
const DESKTOP_PRODUCTS = 'https://www.amd.com/en/products/processors/desktops/ryzen/';
const PHOENIX_PRODUCTS = DESKTOP_PRODUCTS + '8000-series/amd-ryzen-';
const XT_LAUNCH = 'https://ir.amd.com/news-events/press-releases/detail/955/amd-offers-enthusiasts-more-choice-than-ever-before-with-new-ryzen-3000xt-processors';
const AI_DESKTOP_LAUNCH = 'https://newsroom.amd.com/news/amd-gives-consumers-and-businesses-more-ai-pc-opti/';
const TRAY_POLICY = 'https://www.amd.com/en/resources/support-articles/warranty/OEM.html';

const UNIFORM_ARCHITECTURES = new Map([
    ['picasso', ['Zen+', 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-3000-series/amd-ryzen-5-3400g.html']],
    ['matisse', ['Zen 2', 'https://www.amd.com/en/technologies/zen-core.html']],
    ['renoir', ['Zen 2', 'https://www.amd.com/es/support/downloads/drivers.html/processors/ryzen/ryzen-4000-series/amd-ryzen-5-4600g.html']],
    ['cezanne', ['Zen 3', 'https://www.amd.com/de/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-7-5700g.html']],
    ['vermeer', ['Zen 3', DESKTOP_PRODUCTS + '5000-series/amd-ryzen-7-5800x.html']],
    ['raphael', ['Zen 4', DESKTOP_PRODUCTS + '7000-series/amd-ryzen-9-7950x.html']],
    ['granite ridge', ['Zen 5', DESKTOP_PRODUCTS + '9000-series/amd-ryzen-9-9950x.html']],
]);

// AMD labels both uniform and mixed configurations "Phoenix" in the export.
const PHOENIX_ARCHITECTURES = new Map([
    ['8700G', ['7-8700g']], ['8700F', ['7-8700f']],
    ['8695G', ['7-8695g']], ['8695F', ['7-8695F']],
    ['8600G', ['5-8600g']], ['8595G', ['5-8595g']],
    ['8400F', ['5-8400f']], ['8395F', ['5-8395F']],
    ['8500G', ['5-8500g', [2, 4]]], ['8495GE', ['5-8495ge', [2, 4]]],
    ['8495G', ['5-8495g', [2, 4]]], ['8300G', ['3-8300g', [1, 3]]],
    ['8295GE', ['3-8295ge', [1, 3]]],
]);

const AI_OEM_LAUNCH_MODELS = new Set(['450G', '450GE', '440G', '440GE', '435G', '435GE']);
const PHOENIX_TRAY_PAGES = new Map([
    ['8705G', '7-8705g'], ['8605G', '5-8605g'], ['8505GE', '5-8505ge'], ['8505G', '5-8505g'],
    ['8500GE', '5-8500ge'], ['8305GE', '3-8305ge'], ['8305G', '3-8305g'], ['8300GE', '3-8300ge'],
]);
const CEZANNE_TRAY_MODELS = new Set(['5705GE', '5705G', '5605GE', '5605G', '5305GE', '5305G']);
const CEZANNE_CHANNEL_REPORT = 'https://www.computerbase.de/news/prozessoren/amd-am4-mysterioeser-apu-nachschub-zum-8-geburtstag-des-sockels.91538/';
const BOXED_CHANNEL_REVIEW = new Map([
    ['8300G', [
        'AMD lists this boxed OPN and a standalone retailer lists the same boxed product. Stock is unverified.',
        PHOENIX_PRODUCTS + '3-8300g.html',
        'https://nimbuscybertech.com/products/amd-ryzen-3-8300g',
    ]],
    ['5700GE', [
        'AMD lists separate boxed and tray OPNs. The matching boxed product remains a candidate; its local retail channel is unverified.',
        'https://www.amd.com/de/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-7-5700ge.html',
    ]],
    ['5600GE', [
        'A standalone retailer lists the exact AMD boxed OPN. Stock is unverified.',
        'https://www.idcmayoristas.com/producto/procesador-amd-ryzen-5-5600ge-6-core-am4-with-wraith-stealth-cooler-100-100000261box-100-100000261box/',
    ]],
]);
const RECENT_BOXED_MODELS = new Set(['8695G', '8695F', '8595G', '8495GE', '8495G', '8395F', '8295GE']);

function getArchitecture(codename, model) {
    const family = codename.toLowerCase().replace(/\s+am[45]$/, '');
    if (family === 'phoenix') {
        const variant = PHOENIX_ARCHITECTURES.get(model);
        if (!variant) return null;

        const [page, split] = variant;
        return {
            value: split ? 'Zen 4 + Zen 4c' : 'Zen 4',
            coresByArchitecture: split ? { 'Zen 4': split[0], 'Zen 4c': split[1] } : null,
            url: PHOENIX_PRODUCTS + page + '.html',
        };
    }

    const mapping = UNIFORM_ARCHITECTURES.get(family);
    return mapping ? { value: mapping[0], url: mapping[1] } : null;
}

function getRetailReview(model, aiMatch, hasBoxedId, restoredSocket) {
    if (restoredSocket) {
        return { status: 'verified retail launch', detail: 'AMD confirms AM4 and retail launch for the 3900XT.', urls: [XT_LAUNCH] };
    }
    if (aiMatch && AI_OEM_LAUNCH_MODELS.has(model) && !hasBoxedId) {
        return {
            status: 'OEM launch; standalone retail unverified',
            detail: 'AMD announced these exact AM5 models for OEM systems. No standalone retail channel was established.',
            urls: [AI_DESKTOP_LAUNCH],
        };
    }
    const phoenixTrayPage = PHOENIX_TRAY_PAGES.get(model);
    if (!hasBoxedId && (phoenixTrayPage || CEZANNE_TRAY_MODELS.has(model))) {
        return {
            status: 'standalone retail unverified',
            detail: phoenixTrayPage
                ? 'The exact AMD product page confirms the tray OPN. The tray channel does not establish standalone retail eligibility or model-wide exclusivity.'
                : 'The export identifies the exact tray OPN, and contemporary reporting corroborates the model. Standalone retail eligibility and OEM exclusivity remain unverified.',
            urls: [SOURCE, TRAY_POLICY, phoenixTrayPage
                ? PHOENIX_PRODUCTS + phoenixTrayPage + '.html'
                : CEZANNE_CHANNEL_REPORT],
        };
    }
    if (hasBoxedId && BOXED_CHANNEL_REVIEW.has(model)) {
        const [detail, ...urls] = BOXED_CHANNEL_REVIEW.get(model);
        return { status: 'boxed product evidence reviewed', detail, urls };
    }
    if (hasBoxedId && RECENT_BOXED_MODELS.has(model)) {
        return {
            status: 'AMD boxed OPN listed; retail availability unverified',
            detail: 'AMD lists a boxed OPN for this exact model. General availability was not established.',
            urls: [SOURCE],
        };
    }
    return { status: hasBoxedId ? 'AMD boxed OPN listed' : 'standalone retail unverified', urls: [SOURCE] };
}

function getGraphicsEvidence(rawCells) {
    const model = rawCells.graphicsmodel || rawCells.gpumodel || rawCells.integratedgraphics || null;
    const coreCount = rawCells.graphicscorecount || null;
    const frequency = rawCells.graphicsfrequency || null;
    const boostFrequency = rawCells.graphicsboostfrequency || null;

    return {
        model,
        coreCount: integer(coreCount),
        frequencyMHz: numberWithUnit(frequency, 'MHz'),
        boostFrequencyMHz: numberWithUnit(boostFrequency, 'MHz'),
        sourceValues: { model, coreCount, frequency, boostFrequency },
    };
}

export function normalizeRow(row, capturedAt, { csvInput = false } = {}) {
    const rawCells = Object.fromEntries(Object.entries(row).map(([label, value]) => [key(label), value]));
    const cells = Object.fromEntries(Object.entries(rawCells).map(([label, value]) => [label, normalize(value)]));
    const get = (...labels) => labels.map(label => cells[key(label)]).find(Boolean) || '';
    const name = get('Name', 'Product Name', 'Model', 'Processor');
    const family = get('Family');
    const formFactor = get('Form Factor');
    const platform = formFactor || get('Platform', 'Platforms');
    const csvSocket = get('CPU Socket', 'Socket').toUpperCase();
    const series = get('Series', 'Product Series');
    const boxed = get('Product ID Boxed');
    const tray = get('Product ID Tray');
    const mpk = get('Product ID MPK');
    const productIds = { boxed, tray, mpk };
    const codename = get('Former Codename');
    const restoredSocket = !csvSocket && /^AMD Ryzen 9 3900XT$/i.test(name) &&
        /^Matisse$/i.test(codename) && boxed === '100-100000277WOF';
    const socket = restoredSocket ? 'AM4' : csvSocket;
    const evidence = { name, family, series, platform, formFactor, socket, codename, productIds };
    const exclude = (reason, manualReview = false) => ({ ...evidence, reason, manualReview });
    const modelMatch = name.match(/^AMD Ryzen\s+[3579]\s+(\d{4,}[A-Z0-9]*)(?: Dual Edition| Processor| with Radeon .+ Graphics)?$/i);
    const aiMatch = name.match(/^AMD Ryzen AI\s+[3579]\s+(\d{3,}G(?:E)?)$/i);
    const seriesMatch = series.match(/^Ryzen (AI )?(\d+) Series$/i);
    const generation = seriesMatch
        ? (seriesMatch[1] ? 'Ryzen AI ' + seriesMatch[2] : seriesMatch[2])
        : modelMatch && String(Math.floor(parseInt(modelMatch[1], 10) / 1000) * 1000);
    const desktop = /\bdesktops?\b/i.test(platform);
    const socketed = ['AM4', 'AM5'].includes(socket);
    const desktopOnly = desktop && !/\b(?:laptops?|mobile|handhelds?|workstations?|servers?|embedded)\b/i.test(platform);
    const otherPlatform = get('Platform', 'Platforms');
    const channelEvidence = [name, series, boxed, tray, mpk].join(' ');
    const boxedParts = boxed.split(',').map(id => id.trim());
    // AMD's boxed column can contain a tray-style ID. Require a boxed OPN suffix.
    const hasBoxedId = boxedParts.some(id => /^(?:100-100\d+|[A-Z]{2}[A-Z0-9]+)(?:BOX|CBX|SBX|CSX|WOF|POF|WOZ)\*?$/i.test(id));

    if (/\b(?:Threadripper|EPYC|embedded|workstations?|servers?)\b/i.test([name, family, series, platform].join(' '))) {
        return exclude('server, Threadripper, embedded or workstation');
    }
    if (/\b(?:laptops?|mobile|handhelds?)\b/i.test(platform + ' ' + otherPlatform) || /^(?:FP|FL|FT)/.test(socket)) {
        return exclude('laptop, mobile, handheld or soldered mobile socket');
    }
    if (!/^AMD Ryzen\b/i.test(name)) return exclude('outside consumer Ryzen scope');
    if (/\bOEM[\s-]*(?:only|exclusive)\b/i.test(channelEvidence)) return exclude('explicitly OEM-only');
    if (/\bPRO\b/i.test(name + ' ' + series + ' ' + family)) return exclude('Ryzen PRO business processor');
    if (seriesMatch && !seriesMatch[1] && Number(seriesMatch[2]) < 3000) return exclude('generation outside scope');
    if (!desktopOnly || !socketed) return exclude('desktop form factor or socket requires verification', true);
    if (!modelMatch && !aiMatch) return exclude('unrecognized desktop Ryzen name or variant', true);
    if (csvInput && (!seriesMatch || !/^Ryzen$/i.test(family))) {
        return exclude('consumer Ryzen family or series could not be verified', true);
    }
    if (modelMatch && generation && !RYZEN_GENERATIONS.has(Number(generation)) && Number(generation) < 10000) {
        return exclude('generation outside scope');
    }
    if (seriesMatch && (Boolean(aiMatch) !== Boolean(seriesMatch[1]) ||
        Number(seriesMatch[2]) !== Math.floor(parseInt((aiMatch || modelMatch)[1], 10) / (aiMatch ? 100 : 1000)) * (aiMatch ? 100 : 1000))) {
        return exclude('model and series do not agree', true);
    }
    const model = (aiMatch || modelMatch)[1].toUpperCase();
    const id = slug((aiMatch ? 'AMD Ryzen AI ' : 'AMD Ryzen ') + model);
    const retail = getRetailReview(model, aiMatch, hasBoxedId, restoredSocket);
    const graphicsEvidence = getGraphicsEvidence(rawCells);
    const needsRetailScopeReview = !hasBoxedId || BOXED_CHANNEL_REVIEW.has(model) || RECENT_BOXED_MODELS.has(model);
    if ((csvInput || boxed || tray || mpk) && !hasBoxedId) {
        return {
            ...exclude(retail.status, true),
            id, model, generation, retail, graphicsEvidence,
        };
    }

    const record = createHardwareTemplate('cpu');
    Object.assign(record, {
        id, brand: 'AMD', name, model,
        nameLowercase: name.toLowerCase(),
        searchTokens: [...new Set(slug(name).split('-'))], updatedAt: capturedAt,
    });
    const spec = record.specifications;
    const fields = ['name', 'model', 'brand'];
    function set(field, value) {
        if (value !== null && value !== '') {
            spec[field] = value;
            fields.push(`specifications.${field}`);
        }
    }
    const architecture = getArchitecture(codename, model);
    if (restoredSocket) {
        spec.socket = socket;
    } else {
        set('socket', socket);
    }
    if (architecture) {
        spec.architecture = architecture.value;
    } else {
        set('architecture', get('Processor Architecture', 'Architecture'));
    }
    set('maxMemoryMTs', numberWithUnit(get('System Memory Specification', 'Maximum Memory Speed'), 'MT/s'));
    set('cores', integer(get('# of CPU Cores', 'CPU Cores', 'Cores')));
    set('threads', integer(get('# of Threads', 'Threads', 'CPU Threads')));
    set('baseClockGHz', numberWithUnit(get('Base Clock'), 'GHz'));
    set('boostClockGHz', numberWithUnit(get('Max. Boost Clock', 'Max Boost Clock', 'Boost Clock'), 'GHz'));
    set('l3CacheMB', numberWithUnit(get('L3 Cache'), 'MB'));
    // AMD default TDP is vendor-rated thermal design power, not measured consumption.
    set('basePowerWatts', numberWithUnit(get('Default TDP', 'TDP'), 'W'));
    set('memoryChannels', integer(get('Memory Channels', 'System Memory Channels', '# of Memory Channels')));
    const memory = get('System Memory Type', 'Memory Type');
    const types = [...new Set(memory.match(/\bDDR[45]\b/g) || [])];
    if (types.length) set('memoryTypes', types);
    const pcie = get('PCI Express Version', 'PCIe Version');
    const pcieGeneration = pcie.match(/^PCIe\s*(\d+)(?:\.0)?(?:\s+x\d+)?$/i);
    if (pcieGeneration) set('pcieGeneration', Number(pcieGeneration[1]));
    const date = get('Launch Date', 'Release Date');
    const year = date.match(/\b(20\d{2})\b/);
    if (year) { record.launchYear = Number(year[1]); fields.push('launchYear'); }
    if (record.launchYear !== null && (record.launchYear < 2019 || record.launchYear > new Date(capturedAt || Date.now()).getUTCFullYear())) return exclude('launch year outside scope', true);
    const graphics = get('Graphics Model', 'GPU Model', 'Integrated Graphics');
    if (/^(no|none|not available|discrete graphics card required)$/i.test(graphics)) set('hasIntegratedGraphics', false);
    else if (/Radeon/i.test(graphics)) set('hasIntegratedGraphics', true);
    record.sources = [{ publisher: 'AMD', url: SOURCE, fields, verifiedAt: null }];
    if (architecture) {
        record.sources.push({
            publisher: 'AMD', url: architecture.url, fields: ['specifications.architecture'], verifiedAt: REVIEWED_AT,
        });
    }
    if (restoredSocket) {
        record.sources.push({
            publisher: 'AMD', url: XT_LAUNCH, fields: ['specifications.socket'], verifiedAt: REVIEWED_AT,
        });
    }

    const notApplicable = [];
    const unclassified = [];
    if (spec.hasIntegratedGraphics === false) notApplicable.push('integratedGraphicsId');
    if (architecture?.coresByArchitecture) {
        // Zen 4c is AMD's compact core, not a V2 performance/efficiency classification.
        unclassified.push('performanceCores', 'efficiencyCores');
    } else if (architecture) {
        notApplicable.push('performanceCores', 'efficiencyCores');
    }

    const missing = Object.entries(spec).filter(([field, value]) =>
        field !== 'integratedGraphicsId' && !notApplicable.includes(field) && !unclassified.includes(field) &&
        (value === null || (Array.isArray(value) && !value.length))
    ).map(([field]) => field);
    return {
        record,
        review: {
            ...evidence,
            id,
            previousId: slug(name),
            model,
            generation,
            graphics,
            architecture: spec.architecture,
            coresByArchitecture: architecture?.coresByArchitecture || null,
            restoredSocket,
            retail,
            missing,
            notApplicable,
            unclassified,
            needsGraphicsLink: spec.hasIntegratedGraphics === true,
            needsLaunchYear: record.launchYear === null,
            needsRetailScopeReview,
        },
        graphicsEvidence,
    };
}

async function readCapture(input) {
    const text = await readFile(input, 'utf8');
    if (path.extname(input).toLowerCase() === '.csv') {
        const { headers, rows } = parseAmdCsv(text);
        const required = ['Name', 'Family', 'Series', 'Form Factor', 'CPU Socket', 'Product ID Boxed'];
        if (!rows.length || required.some(header => !headers.some(value => key(value) === key(header)))) {
            throw new Error('Missing AMD CSV rows or required columns: ' + input);
        }

        // Retain local file metadata separately from an actual capture or verification date.
        const fileModifiedAt = (await stat(input)).mtime.toISOString();
        return { rows, headers, capturedAt: null, fileModifiedAt, csvInput: true };
    }

    const capture = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (capture.source !== SOURCE || !Array.isArray(capture.rows) || !capture.rows.length || !Number.isFinite(Date.parse(capture.capturedAt))) {
        throw new Error('Invalid AMD capture: ' + input);
    }

    const headers = [...new Set(capture.rows.flatMap(row => Object.keys(row)))];
    return { ...capture, capturedAt: new Date(capture.capturedAt).toISOString(), headers, csvInput: false };
}

function comparableFields({ record, graphicsEvidence }) {
    const { launchYear, model, specifications } = record;
    const { model: graphicsModel, coreCount, frequencyMHz, boostFrequencyMHz } = graphicsEvidence;
    return {
        launchYear, model, specifications,
        graphics: { model: normalize(graphicsModel).toLowerCase(), coreCount, frequencyMHz, boostFrequencyMHz },
    };
}

function addGraphicsObservation(observations, evidence, graphics, location, cpuStatus) {
    if (!/Radeon/i.test(graphics?.model || '')) return;

    observations.push({
        cpuId: evidence.id,
        cpuModel: evidence.model,
        cpuName: evidence.name,
        cpuStatus,
        ...graphics,
        source: { publisher: 'AMD', url: SOURCE, ...location, verifiedAt: null },
    });
}

function increment(counts, key) {
    counts[key] = (counts[key] || 0) + 1;
}

async function main() {
    const inputs = process.argv.slice(2);
    if (!inputs.length) {
        throw new Error('Usage: node scripts/hardware/collect-amd.mjs <export.csv|export.json> [more exports]');
    }

    const groups = new Map();
    const excluded = [];
    const captures = [];
    const graphicsObservations = [];
    let rowCount = 0;

    for (const input of inputs) {
        const capture = await readCapture(input);
        captures.push({
            input,
            source: SOURCE,
            capturedAt: capture.capturedAt,
            fileModifiedAt: capture.fileModifiedAt || null,
            headers: capture.headers,
            rowCount: capture.rows.length,
        });

        for (const [index, row] of capture.rows.entries()) {
            rowCount++;
            const location = { input, row: index + 1 };
            const result = normalizeRow(row, capture.capturedAt, { csvInput: capture.csvInput });
            if (!result.record) {
                excluded.push({ ...location, ...result });
                addGraphicsObservation(graphicsObservations, result, result.graphicsEvidence, location, 'held for retail review');
                continue;
            }

            const group = groups.get(result.record.id) || [];
            group.push({ ...result, location });
            groups.set(result.record.id, group);
        }
    }

    const accepted = [];
    const review = [];
    const duplicates = [];
    const conflicts = [];
    const productIds = new Map();

    for (const [id, group] of groups) {
        for (const variant of group) {
            for (const ids of Object.values(variant.review.productIds)) {
                for (const value of ids.split(/[,/]/)) {
                    const productId = value.trim().match(/^[A-Z0-9]+(?:-[A-Z0-9]+)?/i)?.[0].toUpperCase();
                    if (!productId) continue;
                    const owners = productIds.get(productId) || new Set();
                    owners.add(id);
                    productIds.set(productId, owners);
                }
            }
        }
    }

    const conflictingIds = new Set();
    for (const [productId, owners] of productIds) {
        if (owners.size > 1) {
            conflicts.push({ productId, ids: [...owners], reason: 'AMD product ID assigned to different processor names' });
            for (const id of owners) conflictingIds.add(id);
        }
    }

    for (const [id, group] of groups) {
        const [first, ...repeats] = group;
        const expected = JSON.stringify(comparableFields(first));
        if (repeats.some(entry => JSON.stringify(comparableFields(entry)) !== expected)) {
            conflictingIds.add(id);
            conflicts.push({
                id,
                reason: 'rows for the same processor disagree on specifications or graphics evidence',
                variants: group.map(entry => ({ ...entry.location, ...comparableFields(entry) })),
            });
        }

        if (conflictingIds.has(id)) {
            excluded.push(...group.map(({ location, review }) => ({
                ...location, ...review, reason: 'conflicting duplicate or AMD product ID', manualReview: true,
            })));
            continue;
        }

        accepted.push(first.record);
        review.push({ ...first.location, ...first.review });
        addGraphicsObservation(graphicsObservations, first.review, first.graphicsEvidence, first.location, 'staged CPU candidate');
        if (repeats.length) duplicates.push({ id, rows: group.map(entry => entry.location) });
    }

    const countsByGeneration = {};
    const excludedByReason = {};
    const missingSpecifications = {};
    const notApplicableSpecifications = {};
    const unclassifiedSpecifications = {};
    const countsByArchitecture = {};
    for (const entry of review) {
        increment(countsByGeneration, entry.generation || 'unverified');
        increment(countsByArchitecture, entry.architecture || 'unverified');
        for (const field of entry.missing) increment(missingSpecifications, field);
        for (const field of entry.notApplicable) increment(notApplicableSpecifications, field);
        for (const field of entry.unclassified) increment(unclassifiedSpecifications, field);
    }
    for (const entry of excluded) increment(excludedByReason, entry.reason);

    const output = 'data/hardware/staging';
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, 'amd-cpu-candidates.json'), JSON.stringify(accepted.sort((a, b) => a.id.localeCompare(b.id)), null, 2) + '\n');
    await writeFile(path.join(output, 'amd-igpu-candidates.json'), JSON.stringify({
        seedReady: false,
        candidates: graphicsObservations.sort((a, b) => a.cpuId.localeCompare(b.cpuId) || a.source.row - b.source.row),
    }, null, 2) + '\n');
    await writeFile(path.join(output, 'amd-cpu-review.json'), JSON.stringify({
        rowCount,
        candidates: accepted.length,
        captures,
        countsByGeneration,
        countsByArchitecture,
        restoredSockets: review.filter(entry => entry.restoredSocket).map(({ id, socket, retail }) => ({ id, socket, urls: retail.urls })),
        correctedIds: review.filter(entry => !entry.restoredSocket && entry.previousId !== entry.id)
            .map(({ previousId, id }) => ({ previousId, id })),
        excludedByReason,
        missingSpecifications,
        notApplicableSpecifications,
        unclassifiedSpecifications,
        graphicsObservations: graphicsObservations.length,
        graphicsLinkGaps: review.filter(entry => entry.needsGraphicsLink).length,
        missingLaunchYears: review.filter(entry => entry.needsLaunchYear).length,
        manualVerification: {
            accepted: review.filter(entry => entry.needsRetailScopeReview || entry.needsLaunchYear || entry.needsGraphicsLink || entry.missing.length).length,
            excluded: excluded.filter(entry => entry.manualReview).length,
        },
        duplicates,
        conflicts,
        excluded,
        review,
        seedReady: false,
    }, null, 2) + '\n');

    console.log('Collected ' + accepted.length + ' AMD candidates from ' + rowCount + ' rows. Review required; no Firebase writes.');
    if (!accepted.length || conflicts.length) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
