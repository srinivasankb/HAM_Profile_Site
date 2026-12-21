import { sunPos, gstime, jday, radiansToDegrees } from './satellite-vendor.js';

const RAD = Math.PI / 180;

function dateToJday(date) {
    return jday(
        date.getUTCFullYear(),
        date.getUTCMonth() + 1,
        date.getUTCDate(),
        date.getUTCHours(),
        date.getUTCMinutes(),
        date.getUTCSeconds(),
    );
}

function normalizeLon(lon) {
    let x = lon;
    while (x > 180) x -= 360;
    while (x < -180) x += 360;
    return x;
}

/** Subsolar latitude/longitude in degrees (date UTC). */
export function getSubsolarPoint(date = new Date()) {
    const jd = dateToJday(date);
    const { rtasc, decl } = sunPos(jd);
    const gmst = gstime(date);
    let lon = radiansToDegrees(rtasc - gmst);
    lon = normalizeLon(lon);
    return {
        lat: radiansToDegrees(decl),
        lon,
    };
}

/**
 * Leaflet lat/lng ring approximating the night hemisphere (dark side of Earth).
 * @returns {[number, number][]}
 */
export function nightPolygonCoords(date = new Date(), steps = 72) {
    const sun = getSubsolarPoint(date);
    const sunLat = sun.lat;
    const sunLon = sun.lon;
    const coords = [];

    const antiLon = sunLon + 180;
    const antiLat = -sunLat;

    for (let i = 0; i <= steps; i++) {
        const bearing = (i / steps) * 360;
        const pt = destinationPoint(antiLat, normalizeLon(antiLon), 90, bearing);
        coords.push([pt.lat, pt.lon]);
    }

    coords.push(coords[0]);
    return coords;
}

function destinationPoint(latDeg, lonDeg, distanceDeg, bearingDeg) {
    const lat = latDeg * RAD;
    const lon = lonDeg * RAD;
    const brng = bearingDeg * RAD;
    const angDist = distanceDeg * RAD;
    const lat2 = Math.asin(
        Math.sin(lat) * Math.cos(angDist) + Math.cos(lat) * Math.sin(angDist) * Math.cos(brng),
    );
    const lon2 =
        lon +
        Math.atan2(
            Math.sin(brng) * Math.sin(angDist) * Math.cos(lat),
            Math.cos(angDist) - Math.sin(lat) * Math.sin(lat2),
        );
    return { lat: lat2 / RAD, lon: normalizeLon(lon2 / RAD) };
}