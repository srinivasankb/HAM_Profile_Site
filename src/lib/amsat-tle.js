/** AMSAT daily keps bulletin (includes header text + 3-line TLE sets). */
export const AMSAT_DAILY_BULLETIN_URL =
    'https://www.amsat.org/tle/daily-bulletin.txt';

const HEADER_SKIP =
    /amsat|qst de|orbital elements|radio amateur|keplerian|dailytle|daily-bulletin|^\s*from |sci-tech|^\s*to all|\*{3,}|^--+$/i;

function noradFromLine1(line1) {
    const field = line1.substring(2, 7).trim();
    const n = Number(field);
    return Number.isFinite(n) ? n : Number.parseInt(field, 10);
}

/** Convert TLE line 1 epoch field to ISO UTC (approximates OMM EPOCH for age display). */
export function tleLine1ToEpochIso(line1) {
    const epochyr = Number(line1.substring(18, 20));
    const epochdays = Number(line1.substring(20, 32));
    if (!Number.isFinite(epochyr) || !Number.isFinite(epochdays)) return null;
    const year = epochyr < 57 ? epochyr + 2000 : epochyr + 1900;
    const dayOfYear = Math.floor(epochdays);
    const frac = epochdays - dayOfYear;
    const ms = Date.UTC(year, 0, 1) + (dayOfYear - 1) * 86_400_000 + frac * 86_400_000;
    return new Date(ms).toISOString();
}

function isTleLine1(line) {
    return /^1 \d{5}/.test(line);
}

function isTleLine2(line) {
    return /^2 \d{5}/.test(line);
}

function objectNameBefore(lines, line1Index) {
    for (let j = line1Index - 1; j >= 0; j--) {
        const candidate = (lines[j] || '').trim();
        if (!candidate) continue;
        if (isTleLine1(candidate) || isTleLine2(candidate)) break;
        if (HEADER_SKIP.test(candidate)) continue;
        if (/^www\./i.test(candidate) || /^https?:/i.test(candidate)) continue;
        return candidate;
    }
    return '';
}

/**
 * Parse AMSAT daily-bulletin.txt into catalog records compatible with satellite-catalog.
 * Each record includes TLE_LINE1/TLE_LINE2 for twoline2satrec propagation.
 */
export function parseAmsatDailyBulletin(text) {
    const lines = (text || '').split(/\r?\n/);
    const records = [];

    for (let i = 0; i < lines.length - 1; i++) {
        const line1 = lines[i].trim();
        const line2 = lines[i + 1].trim();
        if (!isTleLine1(line1) || !isTleLine2(line2)) continue;

        const norad = noradFromLine1(line1);
        if (!Number.isFinite(norad)) continue;

        const shortName = objectNameBefore(lines, i);
        const objectName = shortName || `NORAD-${norad}`;
        const epoch = tleLine1ToEpochIso(line1);

        records.push({
            OBJECT_NAME: objectName,
            NORAD_CAT_ID: norad,
            EPOCH: epoch,
            TLE_LINE1: line1,
            TLE_LINE2: line2,
        });
        i += 1;
    }

    return records;
}