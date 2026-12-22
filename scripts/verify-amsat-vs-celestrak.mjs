/**
 * Compare AMSAT daily bulletin TLEs vs CelesTrak amateur GP (OMM JSON).
 *
 * CelesTrak often 403 from CI/build IPs; default mirror is Orbicentral (same GP API).
 * Override: CELESTRAK_AMATEUR_URL env var.
 *
 * Usage: node scripts/verify-amsat-vs-celestrak.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAmsatDailyBulletin, AMSAT_DAILY_BULLETIN_URL } from '../src/lib/amsat-tle.js';
import {
    satrecFromCatalogItem,
    getSubsatellitePoint,
    getLookAngles,
    findPasses,
} from '../src/lib/satellite-passes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const bulletinPath = path.join(root, 'data', 'sat-amsat-daily-bulletin.txt');

const CELESTRAK_URL =
    process.env.CELESTRAK_AMATEUR_URL ||
    'https://celestrak.org/NORAD/elements/gp.php?GROUP=amateur&FORMAT=json';
const CELESTRAK_MIRROR = 'https://www.orbicentral.net/gp.php?GROUP=amateur&FORMAT=json';

const OBS = { lat: 12.9716, lon: 77.5946, heightKm: 0.92, maskDeg: 10 };

async function fetchCelestrakCatalog() {
    for (const url of [CELESTRAK_URL, CELESTRAK_MIRROR]) {
        try {
            const res = await fetch(url, {
                headers: { 'User-Agent': 'VU35KB-verify/1.0' },
                signal: AbortSignal.timeout(30000),
            });
            if (!res.ok) continue;
            const ct = res.headers.get('content-type') || '';
            if (!ct.includes('json')) continue;
            const data = await res.json();
            if (Array.isArray(data) && data.length) {
                console.log(`CelesTrak GP from: ${url}`);
                return data;
            }
        } catch {
            /* try mirror */
        }
    }
    throw new Error('Could not fetch CelesTrak amateur catalog (direct or mirror)');
}

function loadAmsatRecords() {
    if (fs.existsSync(bulletinPath)) {
        return parseAmsatDailyBulletin(fs.readFileSync(bulletinPath, 'utf8'));
    }
    return null;
}

function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const p = Math.PI / 180;
    const dlat = (lat2 - lat1) * p;
    const dlon = (lon2 - lon1) * p;
    const x =
        Math.sin(dlat / 2) ** 2 +
        Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(dlon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
}

function satrecMaxFieldDiff(a, b) {
    const keys = ['inclo', 'nodeo', 'ecco', 'argpo', 'mo', 'no', 'bstar', 'epochdays'];
    let max = 0;
    for (const k of keys) {
        max = Math.max(max, Math.abs(a[k] - b[k]));
    }
    return max;
}

async function main() {
    let amsat = loadAmsatRecords();
    if (!amsat?.length) {
        const text = await (await fetch(AMSAT_DAILY_BULLETIN_URL)).text();
        amsat = parseAmsatDailyBulletin(text);
    }
    const celestrak = await fetchCelestrakCatalog();

    const amsatBy = new Map(amsat.map((s) => [String(s.NORAD_CAT_ID), s]));
    const ctBy = new Map(celestrak.map((s) => [String(s.NORAD_CAT_ID), s]));
    const common = [...amsatBy.keys()].filter((id) => ctBy.has(id));
    const onlyAmsat = [...amsatBy.keys()].filter((id) => !ctBy.has(id));
    const onlyCt = [...ctBy.keys()].filter((id) => !amsatBy.has(id));

    console.log('\n--- Coverage ---');
    console.log(`AMSAT bulletin: ${amsatBy.size} satellites`);
    console.log(`CelesTrak amateur: ${ctBy.size} satellites`);
    console.log(`Common NORAD IDs: ${common.length}`);
    console.log(`Only in AMSAT bulletin: ${onlyAmsat.length}`);
    console.log(`Only in CelesTrak amateur group: ${onlyCt.length}`);

    const now = new Date();
    let maxTrackKm = 0;
    let maxAosSec = 0;
    let identicalEl = 0;
    let closeEl = 0;

    for (const id of common) {
        const sa = satrecFromCatalogItem(amsatBy.get(id));
        const sc = satrecFromCatalogItem(ctBy.get(id));
        const elD = satrecMaxFieldDiff(sa, sc);
        if (elD < 1e-12) identicalEl++;
        else if (elD < 1e-6) closeEl++;

        for (const hours of [0, 1, 6, 24]) {
            const t = new Date(now.getTime() + hours * 3600000);
            const pa = getSubsatellitePoint(sa, t);
            const pc = getSubsatellitePoint(sc, t);
            if (pa && pc) {
                maxTrackKm = Math.max(
                    maxTrackKm,
                    haversineKm(pa.lat, pa.lon, pc.lat, pc.lon),
                );
            }
        }

        const end = new Date(now.getTime() + 48 * 3600000);
        const pA = findPasses({
            satrec: sa,
            lat: OBS.lat,
            lon: OBS.lon,
            heightKm: OBS.heightKm,
            start: now,
            end,
            minElevationDeg: OBS.maskDeg,
        });
        const pC = findPasses({
            satrec: sc,
            lat: OBS.lat,
            lon: OBS.lon,
            heightKm: OBS.heightKm,
            start: now,
            end,
            minElevationDeg: OBS.maskDeg,
        });
        const n = Math.min(pA.length, pC.length, 5);
        for (let i = 0; i < n; i++) {
            maxAosSec = Math.max(maxAosSec, Math.abs(pA[i].aos - pC[i].aos) / 1000);
        }
    }

    console.log('\n--- Tracks (common satellites only) ---');
    console.log(`Orbital elements identical: ${identicalEl}`);
    console.log(`Orbital elements very close (<1e-6): ${closeEl}`);
    console.log(`Max subsatellite ground separation (0–24h): ${maxTrackKm.toFixed(3)} km`);
    console.log(`Max |AOS| delta (Bangalore, 10°, 48h): ${maxAosSec.toFixed(2)} s`);

    const picks = ['25544', '27607', '22825', '43017', '24278'];
    console.log('\n--- Spot check ---');
    for (const id of picks) {
        if (!amsatBy.has(id)) {
            console.log(`NORAD ${id}: not in AMSAT bulletin`);
            continue;
        }
        if (!ctBy.has(id)) {
            console.log(`NORAD ${id}: not in CelesTrak amateur group`);
            continue;
        }
        const sa = satrecFromCatalogItem(amsatBy.get(id));
        const sc = satrecFromCatalogItem(ctBy.get(id));
        const pa = getSubsatellitePoint(sa, now);
        const pc = getSubsatellitePoint(sc, now);
        const km = haversineKm(pa.lat, pa.lon, pc.lat, pc.lon);
        const la = getLookAngles(sa, OBS.lat, OBS.lon, OBS.heightKm, now);
        const lc = getLookAngles(sc, OBS.lat, OBS.lon, OBS.heightKm, now);
        const lookD =
            la && lc
                ? Math.hypot(la.azimuthDeg - lc.azimuthDeg, la.elevationDeg - lc.elevationDeg)
                : NaN;
        console.log(
            `${amsatBy.get(id).OBJECT_NAME} (${id}): track ${km.toFixed(3)} km, look ~${lookD.toFixed(2)}°`,
        );
    }
}

main().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
});