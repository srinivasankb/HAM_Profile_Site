import popularNames from '../data/popular-satellites.json';

export const SAT_TRACK_URL = 'https://n8n.srinikb.in/webhook/sat-track';
const CACHE_KEY = 'vu35kb-sat-catalog';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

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

function writeCache(satellites, lastUpdated) {
    try {
        sessionStorage.setItem(
            CACHE_KEY,
            JSON.stringify({ satellites, lastUpdated, fetchedAt: Date.now() }),
        );
    } catch {
        /* quota */
    }
}

function catalogLastUpdated(satellites) {
    let max = 0;
    for (const s of satellites) {
        const t = s.updatedAt ? new Date(s.updatedAt).getTime() : 0;
        if (t > max) max = t;
    }
    return max ? new Date(max).toISOString() : null;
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
                fromCache: true,
            };
        }
    }

    const response = await fetch(SAT_TRACK_URL);
    if (!response.ok) {
        throw new Error(`TLE catalog failed (${response.status})`);
    }
    const data = await response.json();
    if (!Array.isArray(data)) {
        throw new Error('Invalid TLE catalog response');
    }
    const satellites = sortSatellites(data);
    const lastUpdated = catalogLastUpdated(satellites);
    writeCache(satellites, lastUpdated);
    return { satellites, lastUpdated, fromCache: false };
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
    return satellites.find((s) => (s.AMSAT_NAME || '').toUpperCase() === key);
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