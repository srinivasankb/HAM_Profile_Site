import React, { useEffect, useMemo, useState } from 'react';
import {
    ArrowLeft,
    Bell,
    BellRing,
    Calendar,
    Check,
    Clock,
    Download,
    ExternalLink,
    Radio,
    CalendarClock,
    Trash2,
    Volume2,
    X,
} from 'lucide-react';
import { formatMHz } from '../lib/satellite-doppler';
import { searchSatellites } from '../lib/satellite-catalog';
import {
    buildChirpCsv,
    buildFiveStepMemories,
    buildMultiSatSchedule,
    buildPassesIcs,
    getSavedCalendarPref,
    pickPrimaryHtTransmitter,
    playAlertChime,
    saveCalendarPref,
    triggerFileDownload,
} from '../lib/satellite-tools';

const ALERTS_STORAGE_KEY = 'ham_sat_pass_alerts_v1';

function loadSavedAlerts() {
    try {
        const raw = localStorage.getItem(ALERTS_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        const now = Date.now();
        return Array.isArray(parsed) ? parsed.filter((a) => a && a.losMs > now) : [];
    } catch {
        return [];
    }
}

function fmtShortTime(date, tz) {
    const d = date instanceof Date ? date : new Date(date);
    if (tz === 'UTC') {
        return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    }
    return d.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
}

function fmtDayShort(date, tz) {
    const d = date instanceof Date ? date : new Date(date);
    return d.toLocaleDateString('en-GB', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        ...(tz === 'UTC' ? { timeZone: 'UTC' } : {}),
    });
}

function fmtCountdown(targetMs, nowMs) {
    const diffSec = Math.round((targetMs - nowMs) / 1000);
    if (diffSec <= 0) return 'NOW';
    const h = Math.floor(diffSec / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    if (h > 0) return `in ${h}h ${m}m`;
    return `in ${Math.max(1, m)}m`;
}

export default function SatelliteToolsModal({
    open,
    onClose,
    initialTab = 'planner',
    catalog = [],
    popular = [],
    txCatalog = {},
    observer,
    observerLabel = '',
    minEl = 10,
    maxEl = 90,
    timeZone = 'Local',
    selectedSat,
    selectedPass,
    passesWithMeta = [],
    alerts: externalAlerts = null,
    setAlerts: externalSetAlerts = null,
    onJumpToPass,
    onAlertsCountChange,
    onRequestCalendar = null,
}) {
    const [tab, setTab] = useState(initialTab);
    const [nowMs, setNowMs] = useState(() => Date.now());

    // Multi-sat Planner state
    const [plannerHours, setPlannerHours] = useState(12);
    const [plannerSatIds, setPlannerSatIds] = useState([]);
    const [plannerAddSearch, setPlannerAddSearch] = useState('');

    // 5-Step HT & CHIRP state
    const [chirpSatIds, setChirpSatIds] = useState([]);
    const [chirpStartSlot, setChirpStartSlot] = useState(1);
    const [chirpStepHz, setChirpStepHz] = useState(5000);
    const [chirpSearch, setChirpSearch] = useState('');

    // Pass Alerts state (supports controlled state from parent or standalone)
    const [internalAlerts, setInternalAlerts] = useState(() =>
        typeof window !== 'undefined' ? loadSavedAlerts() : [],
    );
    const alerts = externalAlerts ?? internalAlerts;
    const setAlerts = externalSetAlerts ?? setInternalAlerts;
    const [firedBanner, setFiredBanner] = useState(null);
    const [notifStatus, setNotifStatus] = useState(() =>
        typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
    );

    useEffect(() => {
        if (open) setTab(initialTab);
    }, [open, initialTab]);

    // Initialize default satellite selections once popular list loads
    useEffect(() => {
        if (!popular.length) return;
        setPlannerSatIds((prev) =>
            prev.length ? prev : popular.slice(0, 6).map((s) => String(s.NORAD_CAT_ID)),
        );
        setChirpSatIds((prev) => {
            if (prev.length) return prev;
            const withTx = popular.filter((s) => (txCatalog[String(s.NORAD_CAT_ID)] || []).length > 0);
            return (withTx.length ? withTx : popular).slice(0, 4).map((s) => String(s.NORAD_CAT_ID));
        });
    }, [popular, txCatalog]);

    // Persist alerts & report active count to parent badge
    useEffect(() => {
        try {
            localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(alerts));
        } catch {
            // ignore storage errors
        }
        onAlertsCountChange?.(alerts.length);
    }, [alerts, onAlertsCountChange]);

    // Escape key closes modal
    useEffect(() => {
        if (!open) return;
        const onKey = (e) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    // Background 15s alert monitor (fires 5 min before AOS even when modal is closed)
    useEffect(() => {
        const check = () => {
            const now = Date.now();
            setNowMs(now);
            setAlerts((prev) => {
                let changed = false;
                const next = [];
                for (const item of prev) {
                    if (item.losMs <= now) {
                        changed = true;
                        continue;
                    }
                    const msUntilAos = item.aosMs - now;
                    if (!item.fired && msUntilAos <= 5 * 60 * 1000 && msUntilAos > -60 * 1000) {
                        changed = true;
                        playAlertChime();
                        setFiredBanner(item);
                        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                            try {
                                new Notification(`${item.satName} pass starting soon`, {
                                    body: `AOS ${fmtShortTime(item.aosMs, timeZone)} ${timeZone} · ${item.maxEl}° max`,
                                });
                            } catch {
                                // ignore
                            }
                        }
                        next.push({ ...item, fired: true });
                    } else {
                        next.push(item);
                    }
                }
                return changed ? next : prev;
            });
        };
        check();
        const id = setInterval(check, 15000);
        return () => clearInterval(id);
    }, [timeZone]);

    // Satellites with at least 1 amateur transmitter (for CHIRP picker)
    const satsWithTx = useMemo(
        () => catalog.filter((s) => (txCatalog[String(s.NORAD_CAT_ID)] || []).length > 0),
        [catalog, txCatalog],
    );

    const plannerSats = useMemo(() => {
        const set = new Set(plannerSatIds);
        return catalog.filter((s) => set.has(String(s.NORAD_CAT_ID)));
    }, [catalog, plannerSatIds]);

    const plannerSchedule = useMemo(() => {
        if (!open || tab !== 'planner' || !plannerSats.length) return [];
        return buildMultiSatSchedule({
            satellites: plannerSats,
            observer,
            hours: plannerHours,
            minElevationDeg: Number(minEl) || 0,
            maxElevationDeg: Number(maxEl) || 90,
            nowMs,
        });
    }, [open, tab, plannerSats, observer, plannerHours, minEl, maxEl, nowMs]);

    const chirpSats = useMemo(() => {
        const set = new Set(chirpSatIds);
        return catalog.filter((s) => set.has(String(s.NORAD_CAT_ID)));
    }, [catalog, chirpSatIds]);

    const chirpRows = useMemo(() => {
        if (!open || tab !== 'chirp' || !chirpSats.length) return [];
        return buildFiveStepMemories({
            satellites: chirpSats,
            txCatalog,
            startSlot: chirpStartSlot,
            stepHz: chirpStepHz,
        });
    }, [open, tab, chirpSats, txCatalog, chirpStartSlot, chirpStepHz]);

    const toggleId = (setter, id) => {
        const key = String(id);
        setter((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
    };

    const isAlertArmed = (noradId, aosMs) =>
        alerts.some((a) => a.key === `${noradId}-${aosMs}`);

    const toggleAlert = (entry) => {
        const { satName, noradId, pass } = entry;
        const aosMs = pass.aos.getTime();
        const losMs = pass.los.getTime();
        const key = `${noradId}-${aosMs}`;
        setAlerts((prev) => {
            if (prev.some((a) => a.key === key)) {
                return prev.filter((a) => a.key !== key);
            }
            return [
                ...prev,
                {
                    key,
                    satName,
                    noradId: String(noradId),
                    aosMs,
                    losMs,
                    maxEl: pass.maxElevationDeg.toFixed(0),
                    fired: false,
                },
            ].sort((a, b) => a.aosMs - b.aosMs);
        });
    };

    const exportSinglePassIcs = (satName, noradId, pass) => {
        const tx = pickPrimaryHtTransmitter(txCatalog[String(noradId)] || []);
        const item = { satName, noradId, pass, tx };
        if (onRequestCalendar) {
            onRequestCalendar(item);
            return;
        }
        const ics = buildPassesIcs([item], observerLabel);
        const safeName = String(satName).replace(/[^A-Za-z0-9_-]/g, '');
        triggerFileDownload(`${safeName}-pass.ics`, ics, 'text/calendar;charset=utf-8');
    };

    const exportPlannerIcs = () => {
        if (!plannerSchedule.length) return;
        const items = plannerSchedule.slice(0, 30).map((entry) => ({
            satName: entry.satName,
            noradId: entry.noradId,
            pass: entry.pass,
            tx: pickPrimaryHtTransmitter(txCatalog[String(entry.noradId)] || []),
        }));
        const ics = buildPassesIcs(items, observerLabel);
        triggerFileDownload(`sat-session-${plannerHours}h.ics`, ics, 'text/calendar;charset=utf-8');
    };

    const downloadChirp = () => {
        if (!chirpRows.length) return;
        const csv = buildChirpCsv(chirpRows);
        triggerFileDownload('amateur-sats-chirp-5step.csv', csv, 'text/csv;charset=utf-8');
    };

    const requestNotifications = async () => {
        if (typeof Notification === 'undefined') return;
        try {
            const res = await Notification.requestPermission();
            setNotifStatus(res);
        } catch {
            // ignore
        }
    };

    const plannerSearchMatches = useMemo(() => {
        const q = plannerAddSearch.trim();
        if (!q) return [];
        return searchSatellites(catalog, q)
            .filter((s) => !plannerSatIds.includes(String(s.NORAD_CAT_ID)))
            .slice(0, 10);
    }, [catalog, plannerAddSearch, plannerSatIds]);

    const chirpSearchMatches = useMemo(() => {
        const q = chirpSearch.trim();
        if (!q) return [];
        return searchSatellites(satsWithTx, q)
            .filter((s) => !chirpSatIds.includes(String(s.NORAD_CAT_ID)))
            .slice(0, 10);
    }, [satsWithTx, chirpSearch, chirpSatIds]);

    return (
        <>
            {firedBanner && (
                <div className="sat-alert-toast" role="alert">
                    <BellRing size={16} aria-hidden />
                    <span>
                        <strong>{firedBanner.satName}</strong> pass starting soon · AOS{' '}
                        <span className="mono">
                            {fmtShortTime(firedBanner.aosMs, timeZone)} {timeZone}
                        </span>{' '}
                        ({firedBanner.maxEl}° max)
                    </span>
                    <button
                        type="button"
                        className="sat-ctrl-btn sat-ctrl-btn--icon"
                        onClick={() => setFiredBanner(null)}
                        aria-label="Dismiss pass alert"
                    >
                        <X size={14} />
                    </button>
                </div>
            )}

            {open && (
                <div
                    className="sat-modal-backdrop"
                    role="presentation"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) onClose();
                    }}
                >
                    <div
                        className="sat-modal sat-modal--wide"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="sat-tools-modal-title"
                    >
                        <header className="sat-modal-head">
                            <div className="sat-modal-title-wrap">
                                <CalendarClock size={18} aria-hidden />
                                <div>
                                    <h2 id="sat-tools-modal-title">Operating Tools</h2>
                                    <p className="mono">
                                        {observerLabel} · Mask {minEl}°–{maxEl}° · {timeZone}
                                    </p>
                                </div>
                            </div>
                            <div className="sat-modal-head-actions">
                                <button
                                    type="button"
                                    className="sat-ctrl-btn"
                                    onClick={onClose}
                                    title={`Return to ${selectedSat?.AMSAT_NAME || 'satellite'} view`}
                                >
                                    <ArrowLeft size={14} aria-hidden />
                                    <span>Back to {selectedSat?.AMSAT_NAME || 'Tracker'}</span>
                                </button>
                                <button
                                    type="button"
                                    className="sat-ctrl-btn sat-ctrl-btn--icon"
                                    onClick={onClose}
                                    aria-label="Close operating tools"
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        </header>

                        <div className="sat-tools-tabs" role="tablist" aria-label="Satellite operating tools">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'planner'}
                                className={`sat-tools-tab${tab === 'planner' ? ' active' : ''}`}
                                onClick={() => setTab('planner')}
                            >
                                <Clock size={14} aria-hidden />
                                <span>Next Up Planner</span>
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'chirp'}
                                className={`sat-tools-tab${tab === 'chirp' ? ' active' : ''}`}
                                onClick={() => setTab('chirp')}
                            >
                                <Radio size={14} aria-hidden />
                                <span>5-Step HT &amp; CHIRP</span>
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'alerts'}
                                className={`sat-tools-tab${tab === 'alerts' ? ' active' : ''}`}
                                onClick={() => setTab('alerts')}
                            >
                                <Bell size={14} aria-hidden />
                                <span>Alerts &amp; Calendar{alerts.length ? ` (${alerts.length})` : ''}</span>
                            </button>
                        </div>

                        <div className="sat-modal-body">
                            {tab === 'planner' && (
                                <div className="sat-tools-section">
                                    <div className="sat-tools-toolbar">
                                        <div className="sat-seg" role="group" aria-label="Session window">
                                            {[6, 12, 24].map((h) => (
                                                <button
                                                    key={h}
                                                    type="button"
                                                    className={plannerHours === h ? 'active' : ''}
                                                    onClick={() => setPlannerHours(h)}
                                                >
                                                    Next {h}h
                                                </button>
                                            ))}
                                        </div>
                                        <button
                                            type="button"
                                            className="sat-ctrl-btn"
                                            onClick={exportPlannerIcs}
                                            disabled={!plannerSchedule.length}
                                        >
                                            <Calendar size={14} aria-hidden />
                                            <span>Export session (.ics)</span>
                                        </button>
                                    </div>

                                    <div className="sat-tools-picker">
                                        <div className="sat-tools-chips">
                                            {popular.map((s) => {
                                                const id = String(s.NORAD_CAT_ID);
                                                const active = plannerSatIds.includes(id);
                                                return (
                                                    <button
                                                        key={id}
                                                        type="button"
                                                        className={`sat-chip${active ? ' active' : ''}`}
                                                        onClick={() => toggleId(setPlannerSatIds, id)}
                                                    >
                                                        {s.AMSAT_NAME}
                                                    </button>
                                                );
                                            })}
                                            {plannerSats
                                                .filter((s) => !popular.some((p) => p.NORAD_CAT_ID === s.NORAD_CAT_ID))
                                                .map((s) => (
                                                    <button
                                                        key={s.NORAD_CAT_ID}
                                                        type="button"
                                                        className="sat-chip active"
                                                        onClick={() => toggleId(setPlannerSatIds, s.NORAD_CAT_ID)}
                                                    >
                                                        {s.AMSAT_NAME} ×
                                                    </button>
                                                ))}
                                        </div>
                                        <div className="sat-tools-add">
                                            <input
                                                className="input-field"
                                                placeholder="Add another satellite…"
                                                value={plannerAddSearch}
                                                onChange={(e) => setPlannerAddSearch(e.target.value)}
                                            />
                                            {plannerSearchMatches.length > 0 && (
                                                <div className="sat-tools-suggestions">
                                                    {plannerSearchMatches.map((s) => (
                                                        <button
                                                            key={s.NORAD_CAT_ID}
                                                            type="button"
                                                            className="sat-tools-sugg-btn"
                                                            onClick={() => {
                                                                toggleId(setPlannerSatIds, s.NORAD_CAT_ID);
                                                                setPlannerAddSearch('');
                                                            }}
                                                        >
                                                            + {s.AMSAT_NAME}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {plannerSchedule.length === 0 ? (
                                        <p className="sat-radio-empty">
                                            No passes found in the next {plannerHours} hours for the selected satellites.
                                        </p>
                                    ) : (
                                        <div className="sat-planner-list">
                                            {plannerSchedule.map((entry) => {
                                                const armed = isAlertArmed(entry.noradId, entry.pass.aos.getTime());
                                                const isLiveNow =
                                                    entry.pass.aos.getTime() <= nowMs &&
                                                    entry.pass.los.getTime() >= nowMs;
                                                return (
                                                    <div key={entry.key} className="sat-planner-row">
                                                        <div className="sat-planner-main">
                                                            <span
                                                                className={`sat-planner-sat${isLiveNow ? ' sat-planner-sat--live' : ''}`}
                                                            >
                                                                {entry.satName}
                                                            </span>
                                                            <span className="sat-planner-el mono">
                                                                {entry.pass.maxElevationDeg.toFixed(0)}° max
                                                            </span>
                                                            <span className="sat-planner-when mono">
                                                                {fmtDayShort(entry.pass.aos, timeZone)} ·{' '}
                                                                {fmtShortTime(entry.pass.aos, timeZone)}–
                                                                {fmtShortTime(entry.pass.los, timeZone)} {timeZone}
                                                            </span>
                                                            <span className="sat-planner-cd">
                                                                {fmtCountdown(entry.pass.aos.getTime(), nowMs)}
                                                            </span>
                                                        </div>
                                                        <div className="sat-planner-actions">
                                                            <button
                                                                type="button"
                                                                className="sat-ctrl-btn"
                                                                onClick={() => {
                                                                    onJumpToPass?.(entry.satName, entry.pass.aos.getTime());
                                                                    onClose();
                                                                }}
                                                                title="Track this pass on map"
                                                            >
                                                                <ExternalLink size={13} aria-hidden />
                                                                <span>Track</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="sat-ctrl-btn sat-ctrl-btn--icon"
                                                                onClick={() =>
                                                                    exportSinglePassIcs(
                                                                        entry.satName,
                                                                        entry.noradId,
                                                                        entry.pass,
                                                                    )
                                                                }
                                                                title="Add to calendar (.ics)"
                                                                aria-label={`Export ${entry.satName} pass to calendar`}
                                                            >
                                                                <Calendar size={13} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className={`sat-ctrl-btn sat-ctrl-btn--icon${armed ? ' sat-ctrl-btn--accent' : ''}`}
                                                                onClick={() => toggleAlert(entry)}
                                                                title={armed ? 'Remove 5-min alert' : 'Set 5-min pre-AOS alert'}
                                                                aria-label={armed ? 'Remove alert' : 'Set alert'}
                                                            >
                                                                {armed ? <BellRing size={13} /> : <Bell size={13} />}
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}

                            {tab === 'chirp' && (
                                <div className="sat-tools-section">
                                    <p className="sat-tools-note">
                                        Generates the classic <strong>5-step FM HT Doppler channels</strong> (AOS → Approach
                                        → TCA → Recede → LOS) with short satellite-prefix channel names (e.g.{' '}
                                        <code className="mono">ISS-1</code>…<code className="mono">ISS-5</code>) ready for
                                        CHIRP import.
                                    </p>

                                    <div className="sat-tools-picker">
                                        <div className="sat-tools-chips">
                                            {popular
                                                .filter((s) => (txCatalog[String(s.NORAD_CAT_ID)] || []).length > 0)
                                                .map((s) => {
                                                    const id = String(s.NORAD_CAT_ID);
                                                    const active = chirpSatIds.includes(id);
                                                    return (
                                                        <button
                                                            key={id}
                                                            type="button"
                                                            className={`sat-chip${active ? ' active' : ''}`}
                                                            onClick={() => toggleId(setChirpSatIds, id)}
                                                        >
                                                            {s.AMSAT_NAME}
                                                        </button>
                                                    );
                                                })}
                                            {chirpSats
                                                .filter((s) => !popular.some((p) => p.NORAD_CAT_ID === s.NORAD_CAT_ID))
                                                .map((s) => (
                                                    <button
                                                        key={s.NORAD_CAT_ID}
                                                        type="button"
                                                        className="sat-chip active"
                                                        onClick={() => toggleId(setChirpSatIds, s.NORAD_CAT_ID)}
                                                    >
                                                        {s.AMSAT_NAME} ×
                                                    </button>
                                                ))}
                                        </div>
                                        <div className="sat-tools-add">
                                            <input
                                                className="input-field"
                                                placeholder="Add satellite with transmitters…"
                                                value={chirpSearch}
                                                onChange={(e) => setChirpSearch(e.target.value)}
                                            />
                                            {chirpSearchMatches.length > 0 && (
                                                <div className="sat-tools-suggestions">
                                                    {chirpSearchMatches.map((s) => (
                                                        <button
                                                            key={s.NORAD_CAT_ID}
                                                            type="button"
                                                            className="sat-tools-sugg-btn"
                                                            onClick={() => {
                                                                toggleId(setChirpSatIds, s.NORAD_CAT_ID);
                                                                setChirpSearch('');
                                                            }}
                                                        >
                                                            + {s.AMSAT_NAME}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="sat-tools-toolbar">
                                        <div className="sat-chirp-opts">
                                            <label className="sat-chirp-opt">
                                                <span className="card-label">Start slot</span>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    max={999}
                                                    className="input-field sat-chirp-slot-input"
                                                    value={chirpStartSlot}
                                                    onChange={(e) => setChirpStartSlot(Number(e.target.value))}
                                                />
                                            </label>
                                            <label className="sat-chirp-opt">
                                                <span className="card-label">Tuning step</span>
                                                <select
                                                    className="input-field"
                                                    value={chirpStepHz}
                                                    onChange={(e) => setChirpStepHz(Number(e.target.value))}
                                                >
                                                    <option value={5000}>5 kHz (Standard HT)</option>
                                                    <option value={2500}>2.5 kHz</option>
                                                    <option value={0}>Exact (1 Hz)</option>
                                                </select>
                                            </label>
                                        </div>
                                        <button
                                            type="button"
                                            className="sat-ctrl-btn sat-ctrl-btn--primary"
                                            onClick={downloadChirp}
                                            disabled={!chirpRows.length}
                                        >
                                            <Download size={14} aria-hidden />
                                            <span>Download CHIRP .csv ({chirpRows.length} ch)</span>
                                        </button>
                                    </div>

                                    {chirpRows.length === 0 ? (
                                        <p className="sat-radio-empty">
                                            Select one or more satellites above to generate 5-step HT memory channels.
                                        </p>
                                    ) : (
                                        <div className="sat-chirp-table-wrap">
                                            <table className="sat-chirp-table mono">
                                                <thead>
                                                    <tr>
                                                        <th>Loc</th>
                                                        <th>Name</th>
                                                        <th>Step</th>
                                                        <th>RX (MHz)</th>
                                                        <th>TX (MHz)</th>
                                                        <th>Tone</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {chirpRows.map((r) => (
                                                        <tr key={`${r.slot}-${r.name}`}>
                                                            <td>{r.slot}</td>
                                                            <td>
                                                                <strong>{r.name}</strong>
                                                            </td>
                                                            <td>{r.phase}</td>
                                                            <td>{formatMHz(r.rxHz, 3)}</td>
                                                            <td>{r.txHz ? formatMHz(r.txHz, 3) : '—'}</td>
                                                            <td>{r.ctcss ? `${r.ctcss.toFixed(1)} Hz` : '—'}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>
                            )}

                            {tab === 'alerts' && (
                                <div className="sat-tools-section">
                                    <div className="sat-alerts-cards">
                                        <div className="sat-alerts-card">
                                            <h3 className="sat-field-title">Calendar Export (.ics)</h3>
                                            <p className="sat-tools-note">
                                                Includes AOS/LOS times, azimuths, RX/TX/PL frequencies, and a 5-minute
                                                calendar reminder.
                                            </p>
                                            <div className="sat-alerts-btn-row">
                                                <button
                                                    type="button"
                                                    className="sat-ctrl-btn sat-ctrl-btn--primary"
                                                    disabled={!selectedPass || !selectedSat}
                                                    onClick={() =>
                                                        exportSinglePassIcs(
                                                            selectedSat.AMSAT_NAME,
                                                            selectedSat.NORAD_CAT_ID,
                                                            selectedPass,
                                                        )
                                                    }
                                                >
                                                    <Calendar size={14} aria-hidden />
                                                    <span>
                                                        Export selected {selectedSat?.AMSAT_NAME || ''} pass
                                                    </span>
                                                </button>
                                                <button
                                                    type="button"
                                                    className="sat-ctrl-btn"
                                                    disabled={!passesWithMeta.length || !selectedSat}
                                                    onClick={() => {
                                                        const tx = pickPrimaryHtTransmitter(
                                                            txCatalog[String(selectedSat.NORAD_CAT_ID)] || [],
                                                        );
                                                        const items = passesWithMeta.slice(0, 10).map((p) => ({
                                                            satName: selectedSat.AMSAT_NAME,
                                                            noradId: selectedSat.NORAD_CAT_ID,
                                                            pass: p,
                                                            tx,
                                                        }));
                                                        const ics = buildPassesIcs(items, observerLabel);
                                                        triggerFileDownload(
                                                            `${selectedSat.AMSAT_NAME}-next-passes.ics`,
                                                            ics,
                                                            'text/calendar;charset=utf-8',
                                                        );
                                                    }}
                                                >
                                                    <Download size={14} aria-hidden />
                                                    <span>Next {Math.min(10, passesWithMeta.length)} passes (.ics)</span>
                                                </button>
                                                {getSavedCalendarPref() && (
                                                    <button
                                                        type="button"
                                                        className="sat-ctrl-btn"
                                                        onClick={() => {
                                                            saveCalendarPref(null);
                                                            setNowMs(Date.now());
                                                        }}
                                                    >
                                                        <span>Reset calendar app ({getSavedCalendarPref()})</span>
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        <div className="sat-alerts-card">
                                            <h3 className="sat-field-title">5-Minute Pre-AOS Alerts</h3>
                                            <p className="sat-tools-note">
                                                Plays an audio chime and shows a notification 5 minutes before AOS while
                                                this page is open.
                                            </p>
                                            <div className="sat-alerts-btn-row">
                                                {selectedPass && selectedSat && (
                                                    <button
                                                        type="button"
                                                        className={`sat-ctrl-btn${
                                                            isAlertArmed(
                                                                selectedSat.NORAD_CAT_ID,
                                                                selectedPass.aos.getTime(),
                                                            )
                                                                ? ' sat-ctrl-btn--accent'
                                                                : ' sat-ctrl-btn--primary'
                                                        }`}
                                                        onClick={() =>
                                                            toggleAlert({
                                                                satName: selectedSat.AMSAT_NAME,
                                                                noradId: selectedSat.NORAD_CAT_ID,
                                                                pass: selectedPass,
                                                            })
                                                        }
                                                    >
                                                        {isAlertArmed(
                                                            selectedSat.NORAD_CAT_ID,
                                                            selectedPass.aos.getTime(),
                                                        ) ? (
                                                            <>
                                                                <Check size={14} aria-hidden />
                                                                <span>Alert armed for selected pass</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Bell size={14} aria-hidden />
                                                                <span>Arm alert for selected pass</span>
                                                            </>
                                                        )}
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    className="sat-ctrl-btn"
                                                    onClick={playAlertChime}
                                                >
                                                    <Volume2 size={14} aria-hidden />
                                                    <span>Test chime</span>
                                                </button>
                                                {notifStatus === 'default' && (
                                                    <button
                                                        type="button"
                                                        className="sat-ctrl-btn"
                                                        onClick={requestNotifications}
                                                    >
                                                        <BellRing size={14} aria-hidden />
                                                        <span>Allow browser notifications</span>
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <h3 className="sat-field-title">Armed Alerts ({alerts.length})</h3>
                                    {alerts.length === 0 ? (
                                        <p className="sat-radio-empty">
                                            No alerts armed yet. Arm one above or tap the bell icon on any pass in the{' '}
                                            <strong>Next Up Planner</strong> tab.
                                        </p>
                                    ) : (
                                        <div className="sat-planner-list">
                                            {alerts.map((a) => (
                                                <div key={a.key} className="sat-planner-row">
                                                    <div className="sat-planner-main">
                                                        <span className="sat-planner-sat">{a.satName}</span>
                                                        <span className="sat-planner-el mono">{a.maxEl}° max</span>
                                                        <span className="sat-planner-when mono">
                                                            {fmtDayShort(a.aosMs, timeZone)} · AOS{' '}
                                                            {fmtShortTime(a.aosMs, timeZone)} {timeZone}
                                                        </span>
                                                        <span className="sat-planner-cd">
                                                            {a.fired ? 'Alerted' : fmtCountdown(a.aosMs, nowMs)}
                                                        </span>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="sat-ctrl-btn sat-ctrl-btn--icon"
                                                        onClick={() =>
                                                            setAlerts((prev) => prev.filter((x) => x.key !== a.key))
                                                        }
                                                        title="Remove alert"
                                                        aria-label={`Remove alert for ${a.satName}`}
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
