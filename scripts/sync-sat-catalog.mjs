/**
 * Snapshot amateur satellite catalog for same-origin client fallback
 * (CelesTrak may 403; AMSAT bulletin has no CORS for browser fetch).
 *
 * Output: public/sat-catalog-fallback.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AMSAT_DAILY_BULLETIN_URL, parseAmsatDailyBulletin } from '../src/lib/amsat-tle.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'public', 'sat-catalog-fallback.json');

const CELESTRAK_AMATEUR_URL =
    'https://celestrak.org/NORAD/elements/gp.php?GROUP=amateur&FORMAT=json';
const AMSAT_BULLETIN_ARCHIVE = path.join(rootDir, 'data', 'sat-amsat-daily-bulletin.txt');

const args = new Set(process.argv.slice(2));
const amsatOnly = args.has('--amsat-only');
const saveBulletin = args.has('--save-bulletin') || amsatOnly;
const strict = args.has('--strict') || amsatOnly;

async function fetchJson(url) {
    const res = await fetch(url, {
        headers: { 'User-Agent': 'VU35KB-HAM-Profile-Sync/1.0' },
        signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) throw new Error('non-JSON response');
    return res.json();
}

async function fetchText(url) {
    const res = await fetch(url, {
        headers: { 'User-Agent': 'VU35KB-HAM-Profile-Sync/1.0' },
        signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
}

async function fetchAmsatCatalog() {
    const text = await fetchText(AMSAT_DAILY_BULLETIN_URL);
    const satellites = parseAmsatDailyBulletin(text);
    if (!satellites.length) {
        throw new Error('AMSAT bulletin contained no TLE sets');
    }
    return { catalogSource: 'amsat', satellites, bulletinText: text };
}

async function resolveCatalog() {
    if (amsatOnly) {
        return fetchAmsatCatalog();
    }
    try {
        const data = await fetchJson(CELESTRAK_AMATEUR_URL);
        if (!Array.isArray(data) || !data.length) throw new Error('empty CelesTrak catalog');
        return { catalogSource: 'celestrak', satellites: data, bulletinText: null };
    } catch (celestrakErr) {
        const { catalogSource, satellites, bulletinText } = await fetchAmsatCatalog();
        console.warn(`[sync-sat-catalog] CelesTrak unavailable (${celestrakErr.message}); using AMSAT`);
        return { catalogSource, satellites, bulletinText };
    }
}

function writePayload({ catalogSource, satellites, bulletinText }) {
    if (saveBulletin && bulletinText) {
        fs.mkdirSync(path.dirname(AMSAT_BULLETIN_ARCHIVE), { recursive: true });
        fs.writeFileSync(AMSAT_BULLETIN_ARCHIVE, bulletinText);
        console.log(`Archived bulletin -> data/sat-amsat-daily-bulletin.txt`);
    }
    const payload = {
        catalogSource,
        sourceUrl:
            catalogSource === 'amsat'
                ? AMSAT_DAILY_BULLETIN_URL
                : CELESTRAK_AMATEUR_URL,
        syncedAt: new Date().toISOString(),
        satelliteCount: satellites.length,
        satellites,
    };
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(payload));
    console.log(
        `Synced ${satellites.length} satellites (${catalogSource}) -> public/sat-catalog-fallback.json`,
    );
}

async function main() {
    try {
        const result = await resolveCatalog();
        writePayload(result);
    } catch (err) {
        if (!strict && fs.existsSync(outFile)) {
            console.warn(
                `[sync-sat-catalog] Sync skipped (${err.message}); keeping existing public/sat-catalog-fallback.json`,
            );
            return;
        }
        throw err;
    }
}

main();