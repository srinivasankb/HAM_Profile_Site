import popularNames from '../data/popular-satellites.json';
import noradAliases from '../data/satellite-norad-aliases.json';
/** CelesTrak GP amateur radio group (OMM JSON). */
export const CELESTRAK_AMATEUR_URL =
    'https://celestrak.org/NORAD/elements/gp.php?GROUP=amateur&FORMAT=json';

/** Same-origin snapshot from build-time sync (AMSAT / CelesTrak; avoids CORS). */
export const SAT_CATALOG_FALLBACK_URL = '/sat-catalog-fallback.json';

const CACHE_KEY = 'vu35kb-sat-catalog-v3';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function readCache() {
    try {
        const raw = sessionStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.satellites?.length || !parsed.fetchedAt) return null;
        if (Date.now() - parsed.fetchedAt > CACHE_TTL_MS) return null;
        return parsed;
    } catch {
        return null;
    }
}

function writeCache(satellites, lastUpdated, catalogSource) {
    try {
        sessionStorage.setItem(
            CACHE_KEY,
            JSON.stringify({
                satellites,
                lastUpdated,
                catalogSource,
                fetchedAt: Date.now(),
            }),
        );
    } catch {
        /* quota */
    }
}

function catalogLastUpdated(satellites) {
    let max = 0;
    for (const s of satellites) {
        const epoch = s.EPOCH ? new Date(s.EPOCH.endsWith('Z') ? s.EPOCH : `${s.EPOCH}Z`).getTime() : 0;
        if (epoch > max) max = epoch;
    }
    return max ? new Date(max).toISOString() : null;
}

function normalizeAmsatToken(token) {
    const trimmed = (token || '').trim();
    const match = /^([A-Za-z]{2,})-(\d+)$/.exec(trimmed);
    if (match) {
        return `${match[1].toUpperCase()}-${String(parseInt(match[2], 10)).padStart(2, '0')}`;
    }
    return trimmed.toUpperCase();
}

/** Display name for UI (AMSAT-style when known). */
export function deriveAmsatName(record) {
    const norad = String(record.NORAD_CAT_ID ?? '');
    if (noradAliases[norad]) {
        return noradAliases[norad];
    }
    const objectName = record.OBJECT_NAME || '';
    const parens = objectName.match(/\(([^)]+)\)\s*$/);
    if (parens) {
        return normalizeAmsatToken(parens[1]);
    }
    const first = objectName.split(/\s+/).filter(Boolean)[0];
    return first || `NORAD-${norad}`;
}

function enrichCatalog(records) {
    return records.map((record) => ({
        ...record,
        AMSAT_NAME: deriveAmsatName(record),
    }));
}

async function fetchCelesTrakAmateurRecords() {
    const response = await fetch(CELESTRAK_AMATEUR_URL);
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
        throw new Error('Unexpected non-JSON response');
    }
    const data = await response.json();
    if (!Array.isArray(data) || !data.length) {
        throw new Error('Empty catalog');
    }
    return data;
}

async function fetchBundledCatalogRecords() {
    const response = await fetch(SAT_CATALOG_FALLBACK_URL);
    if (!response.ok) {
        throw new Error(`bundled catalog HTTP ${response.status}`);
    }
    const payload = await response.json();
    const records = payload?.satellites;
    if (!Array.isArray(records) || !records.length) {
        throw new Error('bundled catalog empty');
    }
    return {
        records,
        catalogSource: payload.catalogSource === 'amsat' ? 'amsat' : 'bundled',
    };
}

async function fetchAmateurCatalogRecords() {
    try {
        const data = await fetchCelesTrakAmateurRecords();
        return { records: data, catalogSource: 'celestrak' };
    } catch (celestrakError) {
        try {
            return await fetchBundledCatalogRecords();
        } catch (bundledError) {
            throw new Error(
                `CelesTrak unavailable (${celestrakError.message}); bundled TLE fallback failed (${bundledError.message})`,
            );
        }
    }
}

function sortSatellites(satellites) {
    const popularIndex = new Map(popularNames.map((name, i) => [name.toUpperCase(), i]));
    return [...satellites].sort((a, b) => {
        const aKey = (a.AMSAT_NAME || '').toUpperCase();
        const bKey = (b.AMSAT_NAME || '').toUpperCase();
        const aPop = popularIndex.has(aKey) ? popularIndex.get(aKey) : 999;
        const bPop = popularIndex.has(bKey) ? popularIndex.get(bKey) : 999;
        if (aPop !== bPop) return aPop - bPop;
        return aKey.localeCompare(bKey);
    });
}

export async function fetchSatelliteCatalog({ force = false } = {}) {
    if (!force) {
        const cached = readCache();
        if (cached) {
            return {
                satellites: cached.satellites,
                lastUpdated: cached.lastUpdated,
                catalogSource: cached.catalogSource || 'celestrak',
                fromCache: true,
            };
        }
    }

    const { records, catalogSource } = await fetchAmateurCatalogRecords();

    const satellites = sortSatellites(enrichCatalog(records));
    const lastUpdated = catalogLastUpdated(satellites);
    writeCache(satellites, lastUpdated, catalogSource);
    return { satellites, lastUpdated, catalogSource, fromCache: false };
}

export function searchSatellites(satellites, query) {
    const q = (query || '').trim().toUpperCase();
    if (!q) return satellites;
    return satellites.filter((s) => {
        const name = (s.AMSAT_NAME || '').toUpperCase();
        const obj = (s.OBJECT_NAME || '').toUpperCase();
        const norad = String(s.NORAD_CAT_ID || '');
        return name.includes(q) || obj.includes(q) || norad.includes(q);
    });
}

export function findSatelliteByName(satellites, amsatName) {
    const key = (amsatName || '').trim().toUpperCase();
    return satellites.find((s) => {
        const amsat = (s.AMSAT_NAME || '').toUpperCase();
        const obj = (s.OBJECT_NAME || '').toUpperCase();
        return amsat === key || obj.includes(key);
    });
}

export function getPopularSatellites(satellites, limit = 8) {
    const popularIndex = new Map(popularNames.map((name, i) => [name.toUpperCase(), i]));
    return satellites
        .filter((s) => popularIndex.has((s.AMSAT_NAME || '').toUpperCase()))
        .sort(
            (a, b) =>
                popularIndex.get((a.AMSAT_NAME || '').toUpperCase()) -
                popularIndex.get((b.AMSAT_NAME || '').toUpperCase()),
        )
        .slice(0, limit);
}