/**
 * Sync active amateur-radio satellite transmitters from SatNOGS DB
 * filtered to CelesTrak's active amateur satellite catalog and ITU amateur bands.
 *
 * Output: public/sat-transmitters.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAmsatDailyBulletin } from '../src/lib/amsat-tle.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'public', 'sat-transmitters.json');
const catalogFallbackFile = path.join(rootDir, 'public', 'sat-catalog-fallback.json');

const args = new Set(process.argv.slice(2));
const catalogFromFallback = args.has('--catalog-fallback');
const strict = args.has('--strict');

const CELESTRAK_AMATEUR_URL =
    'https://celestrak.org/NORAD/elements/gp.php?GROUP=amateur&FORMAT=json';
const AMSAT_DAILY_BULLETIN_URL =
    'https://www.amsat.org/tle/daily-bulletin.txt';

const SATNOGS_TX_URL =
    'https://db.satnogs.org/api/transmitters/?status=active&format=json';

/** ITU Amateur Satellite Service bands (Hz). */
const AMATEUR_BANDS_HZ = [
    [28_000_000, 29_700_000],        // 10m
    [144_000_000, 148_000_000],      // 2m
    [430_000_000, 440_000_000],      // 70cm
    [1_260_000_000, 1_300_000_000],  // 23cm
    [2_390_000_000, 2_450_000_000],  // 13cm
    [5_650_000_000, 5_850_000_000],  // 5cm
    [10_450_000_000, 10_500_000_000], // 3cm
];

function inAmateurBand(hz) {
    if (!hz || typeof hz !== 'number') return false;
    return AMATEUR_BANDS_HZ.some(([lo, hi]) => hz >= lo && hz <= hi);
}

function classifyTransmitter(tx) {
    const desc = (tx.description || '').toLowerCase();
    const mode = (tx.mode || '').toUpperCase();

    if (mode === 'SSTV' || desc.includes('sstv') || desc.includes('imaging')) {
        return 'sstv';
    }
    if (desc.includes('aprs') || mode === 'AFSK' || desc.includes('digipeater') || desc.includes('packet')) {
        return 'aprs';
    }
    if (
        desc.includes('linear') ||
        desc.includes('transponder') && (mode === 'USB' || mode === 'LSB' || mode === 'SSB' || mode === 'CW' || !mode) ||
        mode === 'USB' ||
        mode === 'LSB' ||
        mode === 'SSB'
    ) {
        return 'linear';
    }
    if (
        (mode === 'FM' || mode === 'FMN') &&
        (desc.includes('voice') || desc.includes('repeater') || desc.includes('ctcss') || desc.includes('crew') || tx.uplink_low)
    ) {
        return 'voice';
    }
    if (mode === 'CW' || desc.includes('cw beacon') || desc.includes('morse')) {
        return 'cw';
    }
    return 'digital';
}

const CATEGORY_ORDER = {
    voice: 0,
    aprs: 1,
    sstv: 2,
    linear: 3,
    cw: 4,
    digital: 5,
};

function extractCtcss(description) {
    const m = /(?:ctcss|pl|tone)\s*[:=]?\s*(\d{2,3}(?:\.\d)?)\s*(?:hz)?/i.exec(description || '');
    return m ? `${m[1]} Hz` : null;
}

async function fetchJson(url) {
    const res = await fetch(url, {
        headers: { 'User-Agent': 'VU35KB-HAM-Profile-Sync/1.0' },
        signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
    return res.json();
}

function loadCatalogFromFallbackFile() {
    if (!fs.existsSync(catalogFallbackFile)) {
        throw new Error(`missing ${path.relative(rootDir, catalogFallbackFile)}`);
    }
    const payload = JSON.parse(fs.readFileSync(catalogFallbackFile, 'utf8'));
    const satellites = payload?.satellites;
    if (!Array.isArray(satellites) || !satellites.length) {
        throw new Error('sat-catalog-fallback.json has no satellites');
    }
    console.log(
        `[sync-sat-transmitters] NORAD filter from bundled catalog (${satellites.length} sats, source=${payload.catalogSource || 'unknown'})`,
    );
    return satellites;
}

async function fetchAmateurCatalog() {
    if (catalogFromFallback) {
        return loadCatalogFromFallbackFile();
    }
    try {
        const data = await fetchJson(CELESTRAK_AMATEUR_URL);
        if (!Array.isArray(data) || !data.length) throw new Error('empty CelesTrak catalog');
        return data;
    } catch (celestrakErr) {
        const res = await fetch(AMSAT_DAILY_BULLETIN_URL, {
            headers: { 'User-Agent': 'VU35KB-HAM-Profile-Sync/1.0' },
            signal: AbortSignal.timeout(25000),
        });
        if (!res.ok) {
            throw new Error(
                `CelesTrak failed (${celestrakErr.message}); AMSAT HTTP ${res.status}`,
            );
        }
        const records = parseAmsatDailyBulletin(await res.text());
        if (!records.length) {
            throw new Error(
                `CelesTrak failed (${celestrakErr.message}); AMSAT bulletin had no TLEs`,
            );
        }
        console.warn('[sync-sat-transmitters] Using AMSAT daily bulletin for NORAD filter');
        return records;
    }
}

async function main() {
    try {
        const [catalog, transmitters] = await Promise.all([
            fetchAmateurCatalog(),
            fetchJson(SATNOGS_TX_URL),
        ]);

        const noradSet = new Set(catalog.map((s) => Number(s.NORAD_CAT_ID)));
        const byNorad = {};

        for (const tx of transmitters) {
            const norad = Number(tx.norad_cat_id);
            if (!noradSet.has(norad)) continue;
            if (tx.alive === false) continue;

            const downLow = tx.downlink_low || null;
            const downHigh = tx.downlink_high || null;
            const upLow = tx.uplink_low || null;
            const upHigh = tx.uplink_high || null;

            const isAmateurFreq =
                inAmateurBand(downLow) ||
                inAmateurBand(upLow) ||
                (tx.service === 'Amateur' && (downLow || upLow));
            if (!isAmateurFreq) continue;

            const category = classifyTransmitter(tx);
            const entry = {
                id: tx.uuid,
                description: (tx.description || '').trim() || tx.mode || 'Transmitter',
                category,
                mode: tx.mode || null,
                type: tx.type || null,
                downlinkLow: downLow,
                downlinkHigh: downHigh && downHigh !== downLow ? downHigh : null,
                uplinkLow: upLow,
                uplinkHigh: upHigh && upHigh !== upLow ? upHigh : null,
                invert: Boolean(tx.invert),
                baud: tx.baud || null,
                ctcss: extractCtcss(tx.description),
            };

            if (!byNorad[norad]) byNorad[norad] = [];
            byNorad[norad].push(entry);
        }

        let totalTx = 0;
        for (const norad of Object.keys(byNorad)) {
            byNorad[norad].sort((a, b) => {
                const ca = CATEGORY_ORDER[a.category] ?? 9;
                const cb = CATEGORY_ORDER[b.category] ?? 9;
                if (ca !== cb) return ca - cb;
                return (a.downlinkLow || a.uplinkLow || 0) - (b.downlinkLow || b.uplinkLow || 0);
            });
            totalTx += byNorad[norad].length;
        }

        const payload = {
            source: 'SatNOGS DB',
            sourceUrl: 'https://db.satnogs.org/',
            syncedAt: new Date().toISOString(),
            satelliteCount: Object.keys(byNorad).length,
            transmitterCount: totalTx,
            byNorad,
        };

        fs.mkdirSync(path.dirname(outFile), { recursive: true });
        fs.writeFileSync(outFile, JSON.stringify(payload));
        console.log(
            `Synced ${totalTx} amateur transmitters across ${payload.satelliteCount} satellites -> public/sat-transmitters.json`,
        );
    } catch (err) {
        if (!strict && fs.existsSync(outFile)) {
            console.warn(
                `[sync-sat-transmitters] Network sync skipped (${err.message}); keeping existing public/sat-transmitters.json`,
            );
            return;
        }
        throw err;
    }
}

main();
