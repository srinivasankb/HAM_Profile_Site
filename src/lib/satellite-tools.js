import { findPasses, satrecFromCatalogItem } from './satellite-passes';
import { applyDoppler, formatMHz, nominalCenterHz } from './satellite-doppler';

/**
 * Create a short, HT-LCD-friendly prefix from an AMSAT/satellite name.
 * Examples: "ISS" -> "ISS", "SO-50" -> "SO50", "AO-91" -> "AO91", "RS-44" -> "RS44".
 */
export function shortSatPrefix(name = 'SAT', maxLen = 5) {
    const cleaned = String(name)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
    return (cleaned || 'SAT').slice(0, maxLen);
}

/**
 * Estimate max line-of-sight radial velocity (m/s) for a satellite's orbit.
 * Uses mean motion (rad/min) from SGP4 satrec when available, falling back to LEO ~7.1 km/s.
 */
function estimateMaxRadialVelocityMps(satrec) {
    const MU = 3.986004418e14; // Earth gravitational parameter (m^3/s^2)
    const R_EARTH = 6_371_000; // meters
    if (!satrec?.no) return 7100;
    const nRadPerSec = satrec.no / 60;
    if (!Number.isFinite(nRadPerSec) || nRadPerSec <= 0) return 7100;
    const a = Math.cbrt(MU / (nRadPerSec * nRadPerSec));
    const vOrb = Math.sqrt(MU / a);
    // Max horizontal projection at horizon is vOrb * (R_EARTH / a)
    const vMax = vOrb * Math.min(1, R_EARTH / a);
    return Number.isFinite(vMax) && vMax > 500 ? vMax : 7100;
}

function roundToStepHz(hz, stepHz) {
    if (!hz) return null;
    if (!stepHz || stepHz <= 0) return Math.round(hz);
    return Math.round(hz / stepHz) * stepHz;
}

/** Pick best voice/FM (or primary) transmitter for HT memory programming. */
export function pickPrimaryHtTransmitter(transmitters = []) {
    if (!transmitters.length) return null;
    return (
        transmitters.find((t) => t.category === 'voice' && t.downlinkLow && t.uplinkLow) ||
        transmitters.find((t) => t.category === 'voice' && t.downlinkLow) ||
        transmitters.find((t) => t.downlinkLow && t.uplinkLow) ||
        transmitters.find((t) => t.downlinkLow) ||
        transmitters[0]
    );
}

const STEP_SPECS = [
    { idx: 1, tag: 'AOS', frac: -1.0 },
    { idx: 2, tag: 'APP', frac: -0.5 },
    { idx: 3, tag: 'TCA', frac: 0.0 },
    { idx: 4, tag: 'REC', frac: 0.5 },
    { idx: 5, tag: 'LOS', frac: 1.0 },
];

/**
 * Build 5-step HT Doppler memory channels for a single selected transmitter.
 */
export function buildFiveStepForTransmitter({
    satName = 'SAT',
    satrec = null,
    tx,
    startSlot = 1,
    stepHz = 5000,
}) {
    if (!tx) return [];
    const downNom = nominalCenterHz(tx.downlinkLow, tx.downlinkHigh);
    const upNom = nominalCenterHz(tx.uplinkLow, tx.uplinkHigh);
    if (!downNom) return [];

    const vMax = estimateMaxRadialVelocityMps(satrec);
    const prefix = shortSatPrefix(satName, 5);
    const ctcssNum = tx.ctcss ? parseFloat(String(tx.ctcss)) : null;
    let slot = Math.max(0, Number(startSlot) || 1);

    return STEP_SPECS.map((step) => {
        const rr = step.frac * vMax;
        const rxDop = applyDoppler(downNom, rr, 'downlink');
        const txDop = upNom ? applyDoppler(upNom, rr, 'uplink') : null;
        const rxHz = roundToStepHz(rxDop?.shiftedHz, stepHz);
        const txHz = txDop ? roundToStepHz(txDop.shiftedHz, stepHz) : null;
        return {
            slot: slot++,
            name: `${prefix}-${step.idx}`,
            satName,
            phase: step.tag,
            rxHz,
            txHz,
            ctcss: Number.isFinite(ctcssNum) ? ctcssNum : null,
            mode: (tx.mode || 'FM').toUpperCase().includes('SSB') ? 'USB' : 'FM',
            comment: `${satName} ${step.tag} ${tx.description || ''}`.trim(),
        };
    });
}

/**
 * Build 5-step HT Doppler memory channels for a list of satellites.
 * Each satellite produces 5 channels named `<PREFIX>-1` .. `<PREFIX>-5`.
 */
export function buildFiveStepMemories({
    satellites = [],
    txCatalog = {},
    startSlot = 1,
    stepHz = 5000,
}) {
    const rows = [];
    let slot = Math.max(0, Number(startSlot) || 1);

    for (const sat of satellites) {
        const norad = String(sat.NORAD_CAT_ID);
        const txs = txCatalog[norad] || [];
        const tx = pickPrimaryHtTransmitter(txs);
        if (!tx) continue;

        const downNom = nominalCenterHz(tx.downlinkLow, tx.downlinkHigh);
        const upNom = nominalCenterHz(tx.uplinkLow, tx.uplinkHigh);
        if (!downNom) continue;

        let satrec = null;
        try {
            satrec = satrecFromCatalogItem(sat);
        } catch {
            satrec = null;
        }
        const vMax = estimateMaxRadialVelocityMps(satrec);
        const prefix = shortSatPrefix(sat.AMSAT_NAME, 5);
        const ctcssNum = tx.ctcss ? parseFloat(String(tx.ctcss)) : null;

        for (const step of STEP_SPECS) {
            const rr = step.frac * vMax; // negative = approaching, positive = receding
            const rxDop = applyDoppler(downNom, rr, 'downlink');
            const txDop = upNom ? applyDoppler(upNom, rr, 'uplink') : null;
            const rxHz = roundToStepHz(rxDop?.shiftedHz, stepHz);
            const txHz = txDop ? roundToStepHz(txDop.shiftedHz, stepHz) : null;

            rows.push({
                slot: slot++,
                name: `${prefix}-${step.idx}`,
                satName: sat.AMSAT_NAME,
                phase: step.tag,
                rxHz,
                txHz,
                ctcss: Number.isFinite(ctcssNum) ? ctcssNum : null,
                mode: (tx.mode || 'FM').toUpperCase().includes('SSB') ? 'USB' : 'FM',
                comment: `${sat.AMSAT_NAME} ${step.tag} ${tx.description || ''}`.trim(),
            });
        }
    }

    return rows;
}

function csvEscape(val) {
    const s = String(val ?? '');
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

/**
 * Format 5-step memory rows into a standard CHIRP-compatible CSV string.
 */
export function buildChirpCsv(rows = []) {
    const header = [
        'Location',
        'Name',
        'Frequency',
        'Duplex',
        'Offset',
        'Tone',
        'rToneFreq',
        'cToneFreq',
        'DtcsCode',
        'DtcsPolarity',
        'RxDtcsCode',
        'CrossMode',
        'Mode',
        'TStep',
        'Skip',
        'Power',
        'Comment',
        'URCALL',
        'RPT1CALL',
        'RPT2CALL',
        'DVCODE',
    ];

    const lines = [header.join(',')];
    for (const r of rows) {
        const freqMHz = (r.rxHz / 1_000_000).toFixed(6);
        const hasSplit = Boolean(r.txHz);
        const duplex = hasSplit ? 'split' : 'off';
        const offset = hasSplit ? (r.txHz / 1_000_000).toFixed(6) : '0.000000';
        const tone = r.ctcss ? 'Tone' : '';
        const rTone = r.ctcss ? r.ctcss.toFixed(1) : '88.5';

        lines.push(
            [
                r.slot,
                r.name,
                freqMHz,
                duplex,
                offset,
                tone,
                rTone,
                '88.5',
                '023',
                'NN',
                '023',
                'Tone->Tone',
                r.mode || 'FM',
                '5.00',
                '',
                '5.0W',
                r.comment,
                '',
                '',
                '',
                '',
            ]
                .map(csvEscape)
                .join(','),
        );
    }

    return lines.join('\r\n') + '\r\n';
}

function pad2(n) {
    return String(n).padStart(2, '0');
}

function formatIcsUtc(date) {
    const d = date instanceof Date ? date : new Date(date);
    return (
        d.getUTCFullYear() +
        pad2(d.getUTCMonth() + 1) +
        pad2(d.getUTCDate()) +
        'T' +
        pad2(d.getUTCHours()) +
        pad2(d.getUTCMinutes()) +
        pad2(d.getUTCSeconds()) +
        'Z'
    );
}

function icsEscape(text = '') {
    return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r?\n/g, '\\n');
}

/**
 * Generate an RFC 5545 .ics calendar file for one or more satellite passes.
 * Each item: { satName, noradId, pass, tx }
 */
export function buildPassesIcs(items = [], observerLabel = '') {
    const nowStamp = formatIcsUtc(new Date());
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//VU35KB//HAM Satellite Tracker//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
    ];

    for (const item of items) {
        const { satName, noradId, pass, tx } = item;
        if (!pass?.aos || !pass?.los) continue;
        const uid = `sat-${noradId || satName}-${pass.aos.getTime()}@vu35kb`;
        const maxEl = pass.maxElevationDeg?.toFixed(1) ?? '?';
        const azSummary =
            pass.azimuthAosDeg != null
                ? `Azimuth: AOS ${pass.azimuthAosDeg.toFixed(0)}° -> TCA ${pass.azimuthTcaDeg.toFixed(0)}° -> LOS ${pass.azimuthLosDeg.toFixed(0)}°`
                : '';

        const freqParts = [];
        if (tx?.downlinkLow) freqParts.push(`RX ${formatMHz(tx.downlinkLow, 3)} MHz`);
        if (tx?.uplinkLow) freqParts.push(`TX ${formatMHz(tx.uplinkLow, 3)} MHz`);
        if (tx?.ctcss) freqParts.push(`PL ${tx.ctcss}`);

        const desc = [
            `Satellite: ${satName}${noradId ? ` (NORAD ${noradId})` : ''}`,
            `Max Elevation: ${maxEl}°`,
            azSummary,
            freqParts.length ? `Radio: ${freqParts.join(' · ')}` : '',
            observerLabel ? `Observer QTH: ${observerLabel}` : '',
        ]
            .filter(Boolean)
            .join('\n');

        lines.push(
            'BEGIN:VEVENT',
            `UID:${icsEscape(uid)}`,
            `DTSTAMP:${nowStamp}`,
            `DTSTART:${formatIcsUtc(pass.aos)}`,
            `DTEND:${formatIcsUtc(pass.los)}`,
            `SUMMARY:${icsEscape(`${satName} Pass (${maxEl}° max)`)}`,
            `DESCRIPTION:${icsEscape(desc)}`,
            'BEGIN:VALARM',
            'TRIGGER:-PT5M',
            'ACTION:DISPLAY',
            `DESCRIPTION:${icsEscape(`${satName} AOS in 5 minutes (${maxEl}° max)`)}`,
            'END:VALARM',
            'END:VEVENT',
        );
    }

    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
}

export const CALENDAR_PREF_KEY = 'ham_sat_calendar_pref_v1';

export function getSavedCalendarPref() {
    try {
        const val = localStorage.getItem(CALENDAR_PREF_KEY);
        return val === 'google' || val === 'outlook' || val === 'ics' ? val : null;
    } catch {
        return null;
    }
}

export function saveCalendarPref(pref) {
    try {
        if (!pref) localStorage.removeItem(CALENDAR_PREF_KEY);
        else localStorage.setItem(CALENDAR_PREF_KEY, pref);
    } catch {
        // ignore storage errors
    }
}

function formatPassEventMeta({ satName, noradId, pass, tx }, observerLabel = '') {
    const maxEl = pass.maxElevationDeg?.toFixed(1) ?? '?';
    const azSummary =
        pass.azimuthAosDeg != null
            ? `Azimuth: AOS ${pass.azimuthAosDeg.toFixed(0)}° -> TCA ${pass.azimuthTcaDeg.toFixed(0)}° -> LOS ${pass.azimuthLosDeg.toFixed(0)}°`
            : '';
    const freqParts = [];
    if (tx?.downlinkLow) freqParts.push(`RX ${formatMHz(tx.downlinkLow, 3)} MHz`);
    if (tx?.uplinkLow) freqParts.push(`TX ${formatMHz(tx.uplinkLow, 3)} MHz`);
    if (tx?.ctcss) freqParts.push(`PL ${tx.ctcss}`);

    const title = `${satName} Pass (${maxEl}° max)`;
    const description = [
        `Satellite: ${satName}${noradId ? ` (NORAD ${noradId})` : ''}`,
        `Max Elevation: ${maxEl}°`,
        azSummary,
        freqParts.length ? `Radio: ${freqParts.join(' · ')}` : '',
        observerLabel ? `Observer QTH: ${observerLabel}` : '',
    ]
        .filter(Boolean)
        .join('\n');

    return { title, description };
}

export function buildGoogleCalendarUrl(item, observerLabel = '') {
    const { title, description } = formatPassEventMeta(item, observerLabel);
    const dates = `${formatIcsUtc(item.pass.aos)}/${formatIcsUtc(item.pass.los)}`;
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: title,
        dates,
        details: description,
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildOutlookCalendarUrl(item, observerLabel = '') {
    const { title, description } = formatPassEventMeta(item, observerLabel);
    const params = new URLSearchParams({
        path: '/calendar/action/compose',
        rru: 'addevent',
        subject: title,
        startdt: item.pass.aos.toISOString(),
        enddt: item.pass.los.toISOString(),
        body: description,
    });
    return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

export function executeCalendarExport(provider, item, observerLabel = '') {
    if (!item?.pass) return;
    if (provider === 'google') {
        window.open(buildGoogleCalendarUrl(item, observerLabel), '_blank', 'noopener,noreferrer');
    } else if (provider === 'outlook') {
        window.open(buildOutlookCalendarUrl(item, observerLabel), '_blank', 'noopener,noreferrer');
    } else {
        const ics = buildPassesIcs([item], observerLabel);
        const safe = String(item.satName || 'sat').replace(/[^A-Za-z0-9_-]/g, '');
        triggerFileDownload(`${safe}-pass.ics`, ics, 'text/calendar;charset=utf-8');
    }
}

export function triggerFileDownload(filename, content, mimeType = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Compute merged chronological upcoming passes across multiple satellites.
 */
export function buildMultiSatSchedule({
    satellites = [],
    observer,
    hours = 12,
    minElevationDeg = 10,
    maxElevationDeg = 90,
    nowMs = Date.now(),
}) {
    const start = new Date(nowMs);
    const end = new Date(nowMs + hours * 3600 * 1000);
    const all = [];

    for (const sat of satellites) {
        let satrec;
        try {
            satrec = satrecFromCatalogItem(sat);
        } catch {
            continue;
        }
        if (!satrec) continue;
        const passes = findPasses({
            satrec,
            lat: observer.lat,
            lon: observer.lon,
            heightKm: observer.heightKm || 0,
            start,
            end,
            minElevationDeg,
            maxElevationDeg,
        });
        for (const pass of passes) {
            if (pass.los.getTime() <= nowMs) continue;
            all.push({
                key: `${sat.NORAD_CAT_ID}-${pass.aos.getTime()}`,
                sat,
                satName: sat.AMSAT_NAME,
                noradId: sat.NORAD_CAT_ID,
                pass,
            });
        }
    }

    all.sort((a, b) => a.pass.aos.getTime() - b.pass.aos.getTime());
    return all;
}

/** Play a brief 2-tone amateur-style alert chime via Web Audio API. */
export function playAlertChime() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        [880, 1174.66].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + i * 0.16);
            gain.gain.setValueAtTime(0.001, now + i * 0.16);
            gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.16 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.14);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + i * 0.16);
            osc.stop(now + i * 0.16 + 0.15);
        });
        setTimeout(() => ctx.close().catch(() => {}), 600);
    } catch {
        // Ignore if audio context is blocked
    }
}
