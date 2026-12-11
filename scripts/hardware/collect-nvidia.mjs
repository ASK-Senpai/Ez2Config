import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'parse5';
import { createHardwareTemplate, GPU_REFERENCE_ID } from '../../src/lib/hardware/schema.js';

const SOURCE = 'https://www.nvidia.com/en-in/geforce/graphics-cards/compare/';
const TERMS = 'https://www.nvidia.com/en-in/about-nvidia/terms-of-service/';
const VERIFIED_ON = '2026-12-10';
const RTX_4060 = 'https://www.nvidia.com/en-in/geforce/graphics-cards/40-series/rtx-4060-4060ti/';
const RTX_4060_16GB = 'https://www.pny.com/file%20library/company/support/product%20brochures/geforce%20graphics/english/xlr8-geforce-rtx-4060-ti-16gb-df-oc-.pdf';
const RTX_3060 = 'https://www.nvidia.com/en-us/geforce/graphics-cards/30-series/rtx-3060-3060ti/';
const RTX_3060_TI_LAUNCH = 'https://www.nvidia.com/en-us/geforce/news/geforce-rtx-3060-ti-out-december-2/';
const RTX_3060_TI_G6X_BOARD = 'https://my.msi.com/Graphics-Card/GeForce-RTX-3060-Ti-VENTUS-3X-8GD6X/Specification';

const ROW_LABELS = new Map([
    ['nvidia cuda cores', 'cudaCores'],
    ['nvidia architecture', 'architecture'],
    ['nvidia architecture name', 'architecture'],
    ['base clock', 'baseClockGHz'],
    ['boost clock', 'boostClockGHz'],
    ['standard memory config', 'memory'],
    ['memory interface width', 'memoryBusBits'],
    ['ray tracing', 'rayTracing'],
    ['ray tracing cores', 'rayTracingCores'],
    ['nvidia dlss', 'dlss'],
    ['total graphics power', 'boardPowerWatts'],
    ['graphics card power', 'boardPowerWatts'],
    ['required system power', 'recommendedPsuWatts'],
    ['minimum system power', 'recommendedPsuWatts'],
    ['required power connectors', 'powerConnectors'],
    ['supplementary power connectors', 'powerConnectors'],
]);

// Only these split rows are associated by order, and only with the observed capacity sequence.
const ORDERED_VARIANTS = new Map([
    ['RTX 2060', { capacities: [12, 6], fields: ['cudaCores', 'baseClockGHz', 'boostClockGHz', 'boardPowerWatts', 'recommendedPsuWatts'] }],
    ['RTX 3060', { capacities: [12, 8], fields: ['memoryBusBits'] }],
    ['RTX 3080', { capacities: [12, 10], fields: ['cudaCores', 'baseClockGHz', 'memoryBusBits', 'boardPowerWatts'] }],
]);

const MISSING_MODEL_CHECKS = [
    { model: 'RTX 4090 D', url: 'https://www.nvidia.cn/geforce/graphics-cards/40-series/rtx-4090-d/' },
    { model: 'RTX 5090 D', url: 'https://www.nvidia.cn/geforce/news/rtx-5090-5080-out-now/' },
    { model: 'RTX 5090 D V2', url: 'https://www.nvidia.cn/geforce/graphics-cards/50-series/rtx-5090-d-v2/' },
];

const IGNORED_TAGS = new Set(['script', 'style', 'template']);

function clean(value) {
    return String(value ?? '').replace(/[™®©]/g, '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function sourceText(node, { omitFootnotes = false } = {}) {
    if (node.nodeName === '#text') return node.value;
    if (IGNORED_TAGS.has(node.tagName) || (omitFootnotes && node.tagName === 'sup')) return '';
    if (node.tagName === 'br') return ' ';
    const value = (node.childNodes || []).map(child => sourceText(child, { omitFootnotes })).join('');
    return ['p', 'div', 'li'].includes(node.tagName) ? ' ' + value + ' ' : value;
}

function* elements(node, stopAtNestedTable = false) {
    for (const child of node.childNodes || []) {
        if (IGNORED_TAGS.has(child.tagName)) continue;
        yield child;
        if (!stopAtNestedTable || child.tagName !== 'table') yield* elements(child, stopAtNestedTable);
    }
}

function attribute(node, name) {
    return node.attrs?.find(attr => attr.name === name)?.value || null;
}

function rowCells(row) {
    return row.childNodes.filter(cell => cell.tagName === 'th' || cell.tagName === 'td').flatMap(cell => {
        const value = clean(sourceText(cell, { omitFootnotes: true }));
        const footnotes = [...elements(cell)].filter(child => child.tagName === 'sup')
            .map(child => clean(sourceText(child))).filter(Boolean);
        const colspan = Number(attribute(cell, 'colspan') || 1);
        return Array.from({ length: colspan }, () => ({ value, footnotes }));
    });
}

function normalizeHeading(label) {
    return clean(label).replace(/\bg\s*e\s*force\b/gi, 'GeForce');
}

function looksLikeGpuHeading(label) {
    return /^(?:NVIDIA\s+)?(?:GeForce\s+)?(?:RTX|GTX)\s+A?\d{4}(?:\s+(?:Ti|SUPER|D|V2|Laptop|GPU|OEM|Workstation|Ada|Server))*(?:\s*\((?:G5|G6|\d+\s*GB|OEM)\))?$/i
        .test(normalizeHeading(label));
}

function rowKey(label) {
    const normalized = label.toLowerCase().replace(/\s+\((?:ghz|mhz|w)\)$/, '');
    return ROW_LABELS.get(normalized) || (/^pci express gen \d+$/.test(normalized) ? 'pcie' : null);
}

export function readNvidiaTables(html) {
    // parse5 builds a tree from local text. It has no script execution or resource-loading step.
    const document = parse(html);
    const nodes = [...elements(document)];
    const tables = nodes.filter(node => node.tagName === 'table');
    const processed = [];
    const ignoredTables = [];

    for (const [tableIndex, table] of tables.entries()) {
        const rows = [...elements(table, true)].filter(node => node.tagName === 'tr').map(rowCells);
        const headingIndex = rows.findIndex(row =>
            (!row[0]?.value || /^(?:GPU(?: model)?|model)$/i.test(row[0].value)) &&
            row.slice(1).some(cell => looksLikeGpuHeading(cell.value))
        );
        if (headingIndex === -1) {
            ignoredTables.push({ tableIndex, reason: 'no individual GPU model headings' });
            continue;
        }

        const headings = rows[headingIndex].slice(1);
        const columns = headings.map((heading, column) => ({
            tableIndex, column: column + 1, heading: heading.value,
            observations: [],
        }));
        for (const [index, row] of rows.slice(headingIndex + 1).entries()) {
            const label = row[0]?.value || '';
            const key = rowKey(label);
            if (!key) continue;
            if (row.length !== headings.length + 1) {
                throw new Error('Unexpected cell count in table ' + tableIndex + ', row ' + (headingIndex + index + 2) + ': ' + label);
            }
            columns.forEach((column, index) => {
                const cell = row[index + 1];
                column.observations.push({ label, key, value: cell.value, footnotes: [...row[0].footnotes, ...cell.footnotes] });
            });
        }
        processed.push({ tableIndex, columns });
    }

    const oemNote = nodes.filter(node => node.nodeName === '#text').map(node => clean(node.value))
        .find(value => /GeForce RTX 3050 \(OEM\) has\b/i.test(value)) || null;
    const datePublished = nodes.find(node => node.tagName === 'meta' &&
        ['article:published_time', 'datepublished'].includes((attribute(node, 'property') || attribute(node, 'itemprop') || '').toLowerCase()));
    return {
        tables: processed,
        ignoredTables,
        oemNote,
        publicationDate: datePublished ? attribute(datePublished, 'content') : null,
    };
}

function parseHeading(rawHeading) {
    const heading = normalizeHeading(rawHeading);
    if (/\b(?:laptop|mobile|notebook|workstation|quadro|tesla|server|oem)\b/i.test(heading)) {
        return { reason: 'laptop, workstation, server or OEM model' };
    }
    const match = heading.match(/^(?:NVIDIA\s+)?(?:GeForce\s+)?(RTX|GTX)\s+(\d{4})(?:\s+(Ti(?:\s+Super)?|Super|D(?:\s+V2)?))?(?:\s*\((G5|G6|\d+\s*GB)\))?$/i);
    if (!match) return { reason: 'unrecognized consumer desktop model heading' };

    const [, prefix, number, suffix, qualifier] = match;
    const family = prefix.toUpperCase();
    const generation = Number(number.slice(0, 2));
    if (!/^(?:30|50|60|70|80|90)$/.test(number.slice(2))) {
        return { reason: 'model number does not identify an eligible GeForce desktop tier' };
    }
    if (family === 'GTX' ? generation !== 16 : generation < 20) {
        return { reason: 'outside selected GeForce generations' };
    }
    const suffixText = (suffix || '').toUpperCase().replace(/\bTI\b/g, 'Ti');
    const model = [family, number, suffixText].filter(Boolean).join(' ');
    return { model, qualifier: qualifier?.toUpperCase() || null, generation: family + ' ' + generation };
}

function memoryConfigurations(value) {
    const parts = clean(value).split(/\/|\bor\b/gi).map(part => part.trim()).filter(Boolean);
    const matches = parts.map(part => part.match(/^(\d+)\s*GB(?:\s*(GDDR\d+[A-Z]*|HBM\d*))?$/i));
    if (!matches.length || matches.some(match => !match)) return [];
    const explicitTypes = [...new Set(matches.map(match => match[2]?.toUpperCase()).filter(Boolean))];
    const commonType = explicitTypes.length === 1 ? explicitTypes[0] : null;
    return matches.map(match => ({ vramGB: Number(match[1]), memoryType: match[2]?.toUpperCase() || commonType }));
}

function numberValues(text, unit) {
    const values = text.split(/\/|\bor\b/gi).map(value =>
        value.trim().match(new RegExp('^(\\d[\\d,]*(?:\\.\\d+)?)(?:\\s*-?\\s*' + unit + ')?$', 'i'))
    );
    if (values.some(value => !value)) return [];
    return values.map(value => Number(value[1].replaceAll(',', '')));
}

function slug(text) {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function no(value) {
    return /^(?:no|none|n\/a|[-–—])$/i.test(value);
}

function parseConnectorOptions(raw) {
    if (!raw || no(raw)) return { options: [], boardPartnerNote: null };

    const [listed, ...notes] = raw.split(/\s*(?=Certain manufacturer)/i);
    return {
        options: listed.split(/\bOR\b/i).map(option => option.trim().replace(/\.$/, '')).filter(Boolean),
        boardPartnerNote: notes.join(' ').trim() || null,
    };
}

export function normalizeNvidiaColumn(column) {
    const heading = parseHeading(column.heading);
    if (heading.reason) return { excluded: { ...column, reason: heading.reason } };

    const read = key => column.observations.find(row => row.key === key);
    const memoryRow = read('memory');
    const variants = memoryConfigurations(memoryRow?.value);
    if (!variants.length) return { excluded: { ...column, reason: 'memory configuration could not be identified' } };

    const { model, qualifier, generation } = heading;
    const typeVaries = new Set(variants.map(variant => variant.memoryType)).size > 1;
    const explicitVram = qualifier?.match(/^(\d+)\s*GB$/)?.[1];
    const explicitType = { G5: 'GDDR5', G6: 'GDDR6' }[qualifier];
    if ((explicitVram && variants.some(variant => variant.vramGB !== Number(explicitVram))) ||
        (explicitType && variants.some(variant => variant.memoryType !== explicitType))) {
        return { excluded: { ...column, reason: 'heading and memory specification disagree' } };
    }

    const order = ORDERED_VARIANTS.get(model);
    const orderMatches = order && variants.length === order.capacities.length &&
        variants.every((variant, index) => variant.vramGB === order.capacities[index]);
    const entries = variants.map((variant, index) => {
        const { vramGB, memoryType } = variant;
        const capacitySuffix = variants.length > 1 || explicitVram || explicitType ? vramGB + 'GB' : null;
        const typeSuffix = typeVaries || explicitType ? memoryType : null;
        const variantModel = [model, capacitySuffix, typeSuffix].filter(Boolean).join(' ');
        const record = createHardwareTemplate('gpu');
        const name = 'NVIDIA GeForce ' + variantModel;
        Object.assign(record, {
            id: slug('NVIDIA ' + variantModel), name, brand: 'NVIDIA', model: variantModel,
            nameLowercase: name.toLowerCase(), searchTokens: [...new Set(slug(name).split('-'))],
        });

        const usedRows = { 'specifications.vramGB': memoryRow.label };
        const verifications = [];
        const ambiguous = [];
        const spec = record.specifications;

        function numeric(key, unit) {
            const row = read(key);
            if (!row?.value || no(row.value)) return null;
            const values = numberValues(row.value, unit);
            if (model === 'RTX 3060 Ti' && variants.length > 1 && memoryType === 'GDDR6X' &&
                values.length === 1 && ['boardPowerWatts', 'recommendedPsuWatts'].includes(key)) {
                ambiguous.push({ field: key, reason: 'NVIDIA gives a single group value without a GDDR6X-specific power specification.', row });
                return null;
            }
            if (values.length === 1) return values[0];
            if (key === 'boardPowerWatts' && model === 'RTX 4060 Ti' &&
                variants.length === 2 && variants.some(entry => entry.vramGB === 8) && variants.some(entry => entry.vramGB === 16) &&
                values.length === 2 && values.includes(160) && values.includes(165)) {
                verifications.push({
                    fields: ['specifications.boardPowerWatts'],
                    verifiedOn: VERIFIED_ON,
                    urls: [RTX_4060, RTX_4060_16GB],
                    note: 'NVIDIA lists 16GB before 8GB and 165W before 160W; PNY independently identifies the 16GB board at 165W.',
                });
                return vramGB === 16 ? 165 : 160;
            }
            if (orderMatches && order.fields.includes(key) && values.length === variants.length) return values[index];

            ambiguous.push({ field: key, reason: 'Values could not be assigned to this variant without guessing.', row });
            return null;
        }

        function set(key, value, row) {
            if (value === null || value === '') return;
            spec[key] = value;
            if (row) usedRows['specifications.' + key] = row.label;
        }

        set('vramGB', vramGB, memoryRow);
        set('memoryType', memoryType, memoryRow);
        set('architecture', read('architecture')?.value || null, read('architecture'));
        set('memoryBusBits', numeric('memoryBusBits', 'bit'), read('memoryBusBits'));
        set('boardPowerWatts', numeric('boardPowerWatts', 'W'), read('boardPowerWatts'));
        set('recommendedPsuWatts', numeric('recommendedPsuWatts', 'W'), read('recommendedPsuWatts'));

        const pcie = column.observations.filter(row => row.key === 'pcie' && /^yes$/i.test(row.value))
            .sort((a, b) => Number(b.label.match(/\d+$/)?.[0]) - Number(a.label.match(/\d+$/)?.[0]))[0];
        if (pcie) set('pcieGeneration', Number(pcie.label.match(/\d+$/)[0]), pcie);
        const explicitRay = read('rayTracing');
        const rtCores = read('rayTracingCores');
        if (/^yes$/i.test(explicitRay?.value || '')) set('rayTracingSupport', true, explicitRay);
        else if (/^no$/i.test(explicitRay?.value || '')) set('rayTracingSupport', false, explicitRay);
        else if (rtCores?.value) set('rayTracingSupport', !no(rtCores.value), rtCores);

        const dlss = read('dlss');
        if (/^yes$/i.test(dlss?.value || '')) set('upscalingTechnologies', ['NVIDIA DLSS'], dlss);
        else if (/^DLSS\b/i.test(dlss?.value || '')) set('upscalingTechnologies', ['NVIDIA ' + dlss.value], dlss);
        const notApplicable = dlss?.value && no(dlss.value) ? ['upscalingTechnologies'] : [];

        function clock(key) {
            const row = read(key);
            const value = numeric(key, '(?:GHz|MHz)');
            if (value === null) return null;
            if (/\bMHz\b/i.test(row.label)) return value / 1000;
            if (/\bGHz\b/i.test(row.label)) return value;
            ambiguous.push({ field: key, reason: 'Clock unit not reported in row label.', row });
            return null;
        }

        const cudaCores = numeric('cudaCores', 'cores?');
        const baseClockGHz = clock('baseClockGHz');
        const boostClockGHz = clock('boostClockGHz');
        const connectorRow = read('powerConnectors');
        const connectors = parseConnectorOptions(connectorRow?.value);
        if (model === 'RTX 3060 Ti' && variants.length > 1 && memoryType === 'GDDR6X' && connectorRow?.value) {
            ambiguous.push({ field: 'powerConnectors', reason: 'NVIDIA does not associate the listed adapter with the GDDR6X variant.', row: connectorRow });
            connectors.options = [];
        }

        if (model === 'RTX 3060 Ti') {
            verifications.push({
                fields: ['specifications.boardPowerWatts', 'specifications.recommendedPsuWatts', 'powerConnectors'],
                verifiedOn: VERIFIED_ON,
                urls: [RTX_3060_TI_LAUNCH, RTX_3060, RTX_3060_TI_G6X_BOARD],
                note: 'Keep NVIDIA reference values for the original GDDR6 board. A partner GDDR6X board gives a different power rating, so its specifications are not used as NVIDIA reference values.',
            });
        }
        if (model === 'RTX 4070') {
            verifications.push({
                fields: ['specifications.memoryType'],
                verifiedOn: VERIFIED_ON,
                urls: ['https://www.nvidia.com/en-us/geforce/news/black-myth-wukong-star-wars-outlaws-geforce-game-ready-driver/'],
                note: 'NVIDIA confirms that the GDDR6 release retains the other published specifications.',
            });
        }

        record.sources = [{
            publisher: 'NVIDIA', url: SOURCE, fields: ['brand', 'name', 'model', ...Object.keys(usedRows)], verifiedAt: null,
        }];
        const missing = Object.entries(spec).filter(([key, value]) => !notApplicable.includes(key) &&
            (value === null || (Array.isArray(value) && !value.length))).map(([key]) => key);

        return {
            record,
            review: {
                id: record.id, model, generation, heading: column.heading, tableIndex: column.tableIndex, column: column.column,
                memoryVariant: variant, sourceRows: usedRows, observations: column.observations,
                supplemental: { cudaCores, baseClockGHz, boostClockGHz, rayTracingCores: rtCores?.value || null, connectors },
                missing, notApplicable, ambiguous, verifications,
            },
        };
    });
    return { entries };
}

function compareEntry(entry) {
    return JSON.stringify({ record: entry.record, supplemental: entry.review.supplemental });
}

export function collectNvidiaTables(capture) {
    const groups = new Map();
    const excluded = [];
    let modelColumns = 0;
    let preliminaryVariants = 0;

    for (const table of capture.tables) {
        for (const column of table.columns) {
            modelColumns++;
            const normalized = normalizeNvidiaColumn(column);
            if (normalized.excluded) {
                excluded.push(normalized.excluded);
                continue;
            }

            preliminaryVariants += normalized.entries.length;
            for (const entry of normalized.entries) {
                const id = entry.record.id;
                const group = groups.get(id) || [];
                group.push(entry);
                groups.set(id, group);
            }
        }
    }

    if (capture.oemNote && capture.tables.some(table => table.columns.some(column => /RTX 3050/i.test(column.heading)))) {
        preliminaryVariants++;
        excluded.push({
            model: 'RTX 3050 OEM', reason: 'NVIDIA documents this separate OEM-only configuration in a footnote',
            observation: capture.oemNote, sourceUrl: SOURCE,
        });
    }

    const accepted = [];
    const duplicates = [];
    const conflicts = [];
    for (const [id, group] of groups) {
        const [first, ...repeats] = group;
        if (repeats.some(entry => compareEntry(entry) !== compareEntry(first))) {
            conflicts.push({ id, variants: group.map(({ record, review }) => ({ specifications: record.specifications, ...review })) });
            excluded.push(...group.map(({ review }) => ({ ...review, reason: 'conflicting duplicate GPU ID' })));
            continue;
        }
        if (repeats.length) {
            duplicates.push({ id, locations: group.map(({ review }) => ({ tableIndex: review.tableIndex, column: review.column })) });
        }
        accepted.push(first);
    }
    return { accepted, excluded, duplicates, conflicts, modelColumns, preliminaryVariants };
}

function tally(values) {
    const counts = {};
    for (const value of values) counts[value] = (counts[value] || 0) + 1;
    return counts;
}

async function main() {
    const [input] = process.argv.slice(2);
    if (!input || process.argv.length !== 3 || !/\.html?$/i.test(input)) {
        throw new Error('Usage: node scripts/hardware/collect-nvidia.mjs <saved-comparison.html>');
    }

    const [html, file] = await Promise.all([readFile(input, 'utf8'), stat(input)]);
    const capture = readNvidiaTables(html);
    if (!capture.tables.length) throw new Error('No NVIDIA GPU specification tables were found.');
    const { accepted, excluded, duplicates, conflicts, modelColumns, preliminaryVariants } = collectNvidiaTables(capture);
    const entries = accepted.sort((a, b) => a.record.id.localeCompare(b.record.id));
    const candidates = entries.map(entry => entry.record);
    const review = entries.map(entry => entry.review);
    const candidateModels = new Set(review.map(entry => entry.model));
    const output = 'data/hardware/staging';
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, 'nvidia-gpu-candidates.json'), JSON.stringify(candidates, null, 2) + '\n');
    await writeFile(path.join(output, 'nvidia-gpu-review.json'), JSON.stringify({
        seedReady: false,
        source: {
            publisher: 'NVIDIA', url: SOURCE, input, publicationDate: capture.publicationDate,
            fileModifiedAt: file.mtime.toISOString(), verifiedAt: null, termsUrl: TERMS,
            reuseStatus: 'Local staging only; redistribution permission has not been verified.',
        },
        specificationTables: capture.tables.map(table => ({
            tableIndex: table.tableIndex,
            modelColumns: table.columns.length,
            generations: [...new Set(table.columns.map(column => parseHeading(column.heading).generation).filter(Boolean))],
        })),
        ignoredTables: capture.ignoredTables,
        modelColumns,
        preliminaryVariants,
        candidates: candidates.length,
        countsByGeneration: tally(review.map(entry => entry.generation)),
        memoryVariants: Object.groupBy(review.filter(entry => /\d+GB/.test(entry.id.toUpperCase())).map(entry => ({
            id: entry.id, model: entry.model, ...entry.memoryVariant,
        })), entry => entry.model),
        missingSpecifications: tally(review.flatMap(entry => entry.missing)),
        ambiguousVariantValues: review.flatMap(entry => entry.ambiguous.map(ambiguity => ({ id: entry.id, ...ambiguity }))),
        possibleMissingModels: MISSING_MODEL_CHECKS.filter(entry => !candidateModels.has(entry.model))
            .map(entry => ({ ...entry, reason: 'Regional desktop SKU absent from this snapshot; verify scope separately.' })),
        benchmarkReference: {
            schemaReferenceId: GPU_REFERENCE_ID,
            stagedReferenceId: candidates.some(candidate => candidate.id === 'nvidia-rtx-4090') ? 'nvidia-rtx-4090' : null,
            note: 'The Step 9B.3 ID format differs from the existing benchmark anchor. Resolve before normalization or seeding.',
        },
        interpretation: {
            rayTracing: 'Uses an explicit Ray Tracing row, or dedicated RT-core presence if that row is absent.',
            clocks: 'Base and boost are saved in the review as GHz; the GPU schema has no clock fields.',
            power: 'NVIDIA graphics or board power and NVIDIA recommended total system power are separate.',
            connectors: 'Each connector option is an alternative. Board-partner notes do not set reference requirements.',
        },
        duplicates,
        conflicts,
        excluded,
        review,
    }, null, 2) + '\n');
    console.log('Staged ' + candidates.length + ' NVIDIA GPU candidates from ' + modelColumns +
        ' model columns in ' + capture.tables.length + ' specification tables.');
    if (!candidates.length || conflicts.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
