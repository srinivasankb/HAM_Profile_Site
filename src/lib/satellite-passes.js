import {
    json2satrec,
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
    if (!item?.EPOCH || item.NORAD_CAT_ID == null) {
        throw new Error('Invalid catalog item');
    }
    return json2satrec(item);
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
        azimuthDeg: radiansToDegrees(look.azimuth),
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

function refineCrossing(satrec, lat, lon, heightKm, t0, t1, minEl, findRise) {
    let low = t0.getTime();
    let high = t1.getTime();
    for (let i = 0; i < 24; i++) {
        const mid = (low + high) / 2;
        const el = getLookAngles(satrec, lat, lon, heightKm, new Date(mid))?.elevationDeg ?? -90;
        const above = el >= minEl;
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
    const periodMs = satrec.no > 0 ? ((2 * Math.PI) / satrec.no) * 60000 : 95 * 60 * 1000;
    const coarseStepMs = Math.max(15000, Math.min(45000, periodMs / 25));
    const fineStepMs = 20000;

    let t = new Date(start);
    let wasAbove = false;
  let passStart = null;
  let passMaxEl = -90;
  let passMaxTime = null;
  let azAos = null;
  let azTca = null;

    const elAt = (date) => getLookAngles(satrec, lat, lon, heightKm, date)?.elevationDeg ?? -90;

    while (t.getTime() < end.getTime()) {
        const el = elAt(t);
        const above = el >= minElevationDeg;

        if (!wasAbove && above) {
            const aos = refineCrossing(satrec, lat, lon, heightKm, new Date(t.getTime() - coarseStepMs), t, minElevationDeg, true);
            passStart = aos;
            passMaxEl = elAt(aos);
            passMaxTime = aos;
            azAos = getLookAngles(satrec, lat, lon, heightKm, aos)?.azimuthDeg ?? 0;
        }

        if (above && passStart) {
            if (el > passMaxEl) {
                passMaxEl = el;
                passMaxTime = new Date(t);
                azTca = getLookAngles(satrec, lat, lon, heightKm, t)?.azimuthDeg ?? azTca;
            }
        }

        if (wasAbove && !above && passStart) {
            const los = refineCrossing(satrec, lat, lon, heightKm, new Date(t.getTime() - coarseStepMs), t, minElevationDeg, false);
            const azLos = getLookAngles(satrec, lat, lon, heightKm, los)?.azimuthDeg ?? 0;

            if (passMaxEl >= minElevationDeg && passMaxEl <= maxElevationDeg) {
                passes.push({
                    aos: passStart,
                    los,
                    tca: passMaxTime,
                    maxElevationDeg: passMaxEl,
                    durationSec: Math.round((los.getTime() - passStart.getTime()) / 1000),
                    azimuthAosDeg: azAos ?? 0,
                    azimuthTcaDeg: azTca ?? 0,
                    azimuthLosDeg: azLos,
                });
            }
            passStart = null;
            passMaxEl = -90;
        }

        wasAbove = above;
        t = new Date(t.getTime() + (above ? fineStepMs : coarseStepMs));
    }

    return passes;
}

export function sampleGroundTrack(satrec, aos, los, lat, lon, heightKm, minElevationDeg, stepSec = 15) {
    const track = [];
    const visible = [];
    const start = aos.getTime();
    const end = los.getTime();
    for (let ms = start; ms <= end; ms += stepSec * 1000) {
        const date = new Date(ms);
        const point = getSubsatellitePoint(satrec, date);
        if (!point) continue;
        const el = getLookAngles(satrec, lat, lon, heightKm, date)?.elevationDeg ?? -90;
        const latLng = [point.lat, point.lon];
        track.push(latLng);
        if (el >= minElevationDeg) {
            visible.push(latLng);
        }
    }
    return { track, visible };
}

export function getCurrentElevation(satrec, lat, lon, heightKm, now = new Date()) {
    return getLookAngles(satrec, lat, lon, heightKm, now)?.elevationDeg ?? null;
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