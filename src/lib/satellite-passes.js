import {
    json2satrec,
    twoline2satrec,
    propagate,
    gstime,
    eciToEcf,
    ecfToLookAngles,
    degreesToRadians,
    radiansToDegrees,
    eciToGeodetic,
} from './satellite-vendor.js';

const MS_PER_DAY = 86400000;

export function satrecFromCatalogItem(item) {
    if (item?.TLE_LINE1 && item?.TLE_LINE2) {
        return twoline2satrec(item.TLE_LINE1, item.TLE_LINE2);
    }
    if (!item?.EPOCH || item.NORAD_CAT_ID == null) {
        throw new Error('Invalid catalog item');
    }
    return json2satrec(item);
}

export function getOrbitalPeriodMs(satrec) {
    return satrec.no > 0 ? ((2 * Math.PI) / satrec.no) * 60000 : 95 * 60 * 1000;
}

export function normalizeAzimuth(deg) {
    let a = deg % 360;
    if (a < 0) a += 360;
    return a;
}

export function getObserverGeodetic(latDeg, lonDeg, heightKm = 0) {
    return {
        longitude: degreesToRadians(lonDeg),
        latitude: degreesToRadians(latDeg),
        height: heightKm,
    };
}

export function getLookAngles(satrec, latDeg, lonDeg, heightKm, date) {
    const positionAndVelocity = propagate(satrec, date);
    if (!positionAndVelocity?.position) {
        return null;
    }
    const gmst = gstime(date);
    const positionEcf = eciToEcf(positionAndVelocity.position, gmst);
    const observerGeodetic = getObserverGeodetic(latDeg, lonDeg, heightKm);
    const look = ecfToLookAngles(observerGeodetic, positionEcf);
    if (!look) return null;
    return {
        azimuthDeg: normalizeAzimuth(radiansToDegrees(look.azimuth)),
        elevationDeg: radiansToDegrees(look.elevation),
        rangeKm: look.rangeSat,
    };
}

export function getSubsatellitePoint(satrec, date) {
    const positionAndVelocity = propagate(satrec, date);
    if (!positionAndVelocity?.position) return null;
    const gmst = gstime(date);
    const gd = eciToGeodetic(positionAndVelocity.position, gmst);
    return {
        lat: radiansToDegrees(gd.latitude),
        lon: radiansToDegrees(gd.longitude),
        heightKm: gd.height,
    };
}

function refineCrossing(satrec, lat, lon, heightKm, t0, t1, thresholdEl, findRise) {
    let low = t0.getTime();
    let high = t1.getTime();
    for (let i = 0; i < 28; i++) {
        const mid = (low + high) / 2;
        const el = getLookAngles(satrec, lat, lon, heightKm, new Date(mid))?.elevationDeg ?? -90;
        const above = el >= thresholdEl;
        if (findRise) {
            if (above) high = mid;
            else low = mid;
        } else if (above) {
            low = mid;
        } else {
            high = mid;
        }
    }
    return new Date((low + high) / 2);
}

function refineTca(satrec, lat, lon, heightKm, aos, los) {
    let left = aos.getTime();
    let right = los.getTime();
    while (right - left > 500) {
        const third = (right - left) / 3;
        const m1 = left + third;
        const m2 = right - third;
        const e1 = getLookAngles(satrec, lat, lon, heightKm, new Date(m1))?.elevationDeg ?? -90;
        const e2 = getLookAngles(satrec, lat, lon, heightKm, new Date(m2))?.elevationDeg ?? -90;
        if (e1 < e2) left = m1;
        else right = m2;
    }
    const tca = new Date((left + right) / 2);
    const maxElevationDeg = getLookAngles(satrec, lat, lon, heightKm, tca)?.elevationDeg ?? 0;
    return { tca, maxElevationDeg };
}

function azAt(satrec, lat, lon, heightKm, date) {
    return getLookAngles(satrec, lat, lon, heightKm, date)?.azimuthDeg ?? 0;
}

/**
 * @returns {import('./satellite-passes.js').Pass[]}
 */
export function findPasses({
    satrec,
    lat,
    lon,
    heightKm = 0,
    start = new Date(),
    end = new Date(start.getTime() + 7 * MS_PER_DAY),
    minElevationDeg = 10,
    maxElevationDeg = 90,
}) {
    const passes = [];
    const periodMs = getOrbitalPeriodMs(satrec);
    const coarseStepMs = Math.max(12000, Math.min(40000, periodMs / 30));
    const fineStepMs = 8000;

    let t = new Date(start);
    let wasAbove = false;
    let passStart = null;

    const elAt = (date) => getLookAngles(satrec, lat, lon, heightKm, date)?.elevationDeg ?? -90;

    while (t.getTime() < end.getTime()) {
        const el = elAt(t);
        const above = el >= minElevationDeg;

        if (!wasAbove && above) {
            passStart = refineCrossing(
                satrec,
                lat,
                lon,
                heightKm,
                new Date(t.getTime() - coarseStepMs),
                t,
                minElevationDeg,
                true,
            );
        }

        if (wasAbove && !above && passStart) {
            const los = refineCrossing(
                satrec,
                lat,
                lon,
                heightKm,
                new Date(t.getTime() - coarseStepMs),
                t,
                minElevationDeg,
                false,
            );
            const { tca, maxElevationDeg } = refineTca(satrec, lat, lon, heightKm, passStart, los);

            if (maxElevationDeg >= minElevationDeg && maxElevationDeg <= maxElevationDeg) {
                passes.push({
                    aos: passStart,
                    los,
                    tca,
                    maxElevationDeg,
                    durationSec: Math.round((los.getTime() - passStart.getTime()) / 1000),
                    azimuthAosDeg: azAt(satrec, lat, lon, heightKm, passStart),
                    azimuthTcaDeg: azAt(satrec, lat, lon, heightKm, tca),
                    azimuthLosDeg: azAt(satrec, lat, lon, heightKm, los),
                });
            }
            passStart = null;
        }

        wasAbove = above;
        t = new Date(t.getTime() + (above ? fineStepMs : coarseStepMs));
    }

    return passes;
}

/** Split [[lat,lon],...] so Leaflet does not draw world-wrap chords. */
export function splitLatLngAtDateline(points) {
    if (!points?.length) return [];
    const segments = [[]];
    for (let i = 0; i < points.length; i++) {
        segments[segments.length - 1].push(points[i]);
        if (i < points.length - 1) {
            const lon1 = points[i][1];
            const lon2 = points[i + 1][1];
            if (Math.abs(lon2 - lon1) > 180) {
                segments.push([]);
            }
        }
    }
    return segments.filter((s) => s.length >= 2);
}

export function sampleSkyPath(satrec, start, end, lat, lon, heightKm, stepSec = 5) {
    const path = [];
    for (let ms = start.getTime(); ms <= end.getTime(); ms += stepSec * 1000) {
        const date = new Date(ms);
        const look = getLookAngles(satrec, lat, lon, heightKm, date);
        if (!look || look.elevationDeg < -2) continue;
        path.push({
            time: date,
            azimuthDeg: look.azimuthDeg,
            elevationDeg: look.elevationDeg,
            rangeKm: look.rangeKm,
        });
    }
    return path;
}

/**
 * Ground track from before/after pass (fraction of orbital period each side).
 */
export function sampleExtendedGroundTrack(
    satrec,
    aos,
    los,
    lat,
    lon,
    heightKm,
    minElevationDeg,
    { paddingOrbits = 0.42, stepSec = 12 } = {},
) {
    const periodMs = getOrbitalPeriodMs(satrec);
    const padMs = periodMs * paddingOrbits;
    const start = new Date(aos.getTime() - padMs);
    const end = new Date(los.getTime() + padMs);

    const orbit = [];
    const aboveHorizon = [];
    const aboveMask = [];

    for (let ms = start.getTime(); ms <= end.getTime(); ms += stepSec * 1000) {
        const date = new Date(ms);
        const point = getSubsatellitePoint(satrec, date);
        if (!point) continue;
        const el = getLookAngles(satrec, lat, lon, heightKm, date)?.elevationDeg ?? -90;
        const latLng = [point.lat, point.lon];
        orbit.push(latLng);
        if (el >= 0) aboveHorizon.push(latLng);
        if (el >= minElevationDeg) aboveMask.push(latLng);
    }

    return {
        orbit,
        aboveHorizon,
        aboveMask,
        orbitSegments: splitLatLngAtDateline(orbit),
        aboveHorizonSegments: splitLatLngAtDateline(aboveHorizon),
        aboveMaskSegments: splitLatLngAtDateline(aboveMask),
        windowStart: start,
        windowEnd: end,
    };
}

/** @deprecated use sampleExtendedGroundTrack */
export function sampleGroundTrack(satrec, aos, los, lat, lon, heightKm, minElevationDeg, stepSec = 15) {
    const ext = sampleExtendedGroundTrack(satrec, aos, los, lat, lon, heightKm, minElevationDeg, {
        paddingOrbits: 0,
        stepSec,
    });
    return { track: ext.aboveHorizon, visible: ext.aboveMask };
}

export function getCurrentElevation(satrec, lat, lon, heightKm, now = new Date()) {
    return getLookAngles(satrec, lat, lon, heightKm, now)?.elevationDeg ?? null;
}

/**
 * Subsatellite ground track: recent trail + predicted path from device time.
 */
export function sampleLiveGroundTrack(
    satrec,
    now = new Date(),
    { trailMinutes = 18, aheadOrbits = 1, stepSec = 10 } = {},
) {
    const periodMs = getOrbitalPeriodMs(satrec);
    const nowMs = now.getTime();
    const trailMs = trailMinutes * 60 * 1000;
    const aheadMs = periodMs * aheadOrbits;

    const trail = [];
    const ahead = [];

    for (let ms = nowMs - trailMs; ms < nowMs; ms += stepSec * 1000) {
        const point = getSubsatellitePoint(satrec, new Date(ms));
        if (point) trail.push([point.lat, point.lon]);
    }
    for (let ms = nowMs; ms <= nowMs + aheadMs; ms += stepSec * 1000) {
        const point = getSubsatellitePoint(satrec, new Date(ms));
        if (point) ahead.push([point.lat, point.lon]);
    }

    return {
        trailSegments: splitLatLngAtDateline(trail),
        aheadSegments: splitLatLngAtDateline(ahead),
        windowEnd: new Date(nowMs + aheadMs),
    };
}

/**
 * @typedef {Object} Pass
 * @property {Date} aos
 * @property {Date} los
 * @property {Date} tca
 * @property {number} maxElevationDeg
 * @property {number} durationSec
 * @property {number} azimuthAosDeg
 * @property {number} azimuthTcaDeg
 * @property {number} azimuthLosDeg
 */