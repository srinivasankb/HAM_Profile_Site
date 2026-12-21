import { getLookAngles } from './satellite-passes';

const SPEED_OF_LIGHT_MPS = 299_792_458;

export const CATEGORY_META = {
    voice: { label: 'FM Voice', short: 'Voice' },
    aprs: { label: 'APRS / Packet', short: 'APRS' },
    sstv: { label: 'SSTV', short: 'SSTV' },
    linear: { label: 'Linear / SSB', short: 'Linear' },
    cw: { label: 'CW / Beacon', short: 'CW' },
    digital: { label: 'Telemetry / Data', short: 'Data' },
};

let cachedPromise = null;

/**
 * Load SatNOGS DB amateur transmitter snapshot synced at build time.
 * Keeps data scalable for all active amateur satellites without CORS failures.
 */
export async function fetchTransmitterCatalog() {
    if (!cachedPromise) {
        cachedPromise = fetch('/sat-transmitters.json')
            .then((res) => {
                if (!res.ok) throw new Error(`Transmitter catalog HTTP ${res.status}`);
                return res.json();
            })
            .catch((err) => {
                cachedPromise = null;
                throw err;
            });
    }
    return cachedPromise;
}

/**
 * Centered finite-difference range rate (m/s).
 * Negative = satellite approaching observer (downlink shifted higher).
 * Positive = satellite receding (downlink shifted lower).
 */
export function getRangeRateMps(satrec, latDeg, lonDeg, heightKm, date) {
    if (!satrec || !date) return null;
    const t = date.getTime();
    const dtSec = 1.0;
    const halfMs = (dtSec * 1000) / 2;
    const l1 = getLookAngles(satrec, latDeg, lonDeg, heightKm, new Date(t - halfMs));
    const l2 = getLookAngles(satrec, latDeg, lonDeg, heightKm, new Date(t + halfMs));
    if (!l1 || !l2 || l1.rangeKm == null || l2.rangeKm == null) return null;
    const rangeRateMps = ((l2.rangeKm - l1.rangeKm) * 1000) / dtSec;
    return {
        rangeKm: (l1.rangeKm + l2.rangeKm) / 2,
        rangeRateMps,
    };
}

/**
 * Compute Doppler-shifted frequency for RX (downlink) or TX (uplink).
 * @param {number} freqHz Nominal frequency in Hz
 * @param {number} rangeRateMps Range rate in m/s (negative when approaching)
 * @param {'downlink' | 'uplink'} direction
 */
export function applyDoppler(freqHz, rangeRateMps, direction = 'downlink') {
    if (!freqHz || rangeRateMps == null) return null;
    const factor =
        direction === 'uplink'
            ? 1 + rangeRateMps / SPEED_OF_LIGHT_MPS
            : 1 - rangeRateMps / SPEED_OF_LIGHT_MPS;
    const shiftedHz = freqHz * factor;
    return {
        nominalHz: freqHz,
        shiftedHz,
        shiftHz: shiftedHz - freqHz,
    };
}

/** Center frequency for a transmitter band or single channel. */
export function nominalCenterHz(low, high) {
    if (!low) return null;
    if (high && high > low) return (low + high) / 2;
    return low;
}

export function formatMHz(hz, decimals = 3) {
    if (!hz) return '—';
    return `${(hz / 1_000_000).toFixed(decimals)}`;
}

export function formatRangeMHz(low, high) {
    if (!low) return '—';
    if (high && high > low) {
        return `${formatMHz(low, 3)}–${formatMHz(high, 3)} MHz`;
    }
    return `${formatMHz(low, 3)} MHz`;
}

export function formatShiftKHz(shiftHz) {
    if (shiftHz == null || Number.isNaN(shiftHz)) return '—';
    const khz = shiftHz / 1000;
    const sign = khz >= 0 ? '+' : '';
    return `${sign}${khz.toFixed(1)} kHz`;
}

/**
 * Compute AOS, TCA, and LOS Doppler-shifted RX & TX frequencies for a pass.
 */
export function computePassDoppler(tx, satrec, observer, pass) {
    if (!tx || !satrec || !observer || !pass) return null;
    const downNom = nominalCenterHz(tx.downlinkLow, tx.downlinkHigh);
    const upNom = nominalCenterHz(tx.uplinkLow, tx.uplinkHigh);

    const sampleAt = (date) => {
        const rr = getRangeRateMps(satrec, observer.lat, observer.lon, observer.heightKm, date);
        if (!rr) return null;
        return {
            rangeRateMps: rr.rangeRateMps,
            rx: downNom ? applyDoppler(downNom, rr.rangeRateMps, 'downlink') : null,
            tx: upNom ? applyDoppler(upNom, rr.rangeRateMps, 'uplink') : null,
        };
    };

    return {
        downNom,
        upNom,
        aos: sampleAt(pass.aos),
        tca: sampleAt(pass.tca),
        los: sampleAt(pass.los),
    };
}
