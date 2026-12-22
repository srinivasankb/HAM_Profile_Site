import React, { useEffect, useMemo, useState } from 'react';
import {
    Radio,
    Copy,
    Check,
    ExternalLink,
    X,
    Mic,
    Image as ImageIcon,
    Waves,
    Cpu,
    MessageSquare,
    ArrowDownLeft,
    ArrowUpRight,
    SlidersHorizontal,
    Calendar,
    Download,
} from 'lucide-react';
import {
    CATEGORY_META,
    applyDoppler,
    computePassDoppler,
    formatMHz,
    formatRangeMHz,
    formatShiftKHz,
    nominalCenterHz,
} from '../lib/satellite-doppler';
import {
    buildChirpCsv,
    buildFiveStepForTransmitter,
    buildPassesIcs,
    triggerFileDownload,
} from '../lib/satellite-tools';

const CATEGORY_ICONS = {
    voice: Mic,
    aprs: MessageSquare,
    sstv: ImageIcon,
    linear: Waves,
    cw: Radio,
    digital: Cpu,
};

function DopplerIllustration({ primaryTx, passDoppler, liveRx, liveTx, showLive }) {
    const hasRx = Boolean(primaryTx?.downlinkLow);
    const hasTx = Boolean(primaryTx?.uplinkLow);
    const [dir, setDir] = useState('rx');
    const activeDir = dir === 'tx' && hasTx ? 'tx' : hasRx ? 'rx' : hasTx ? 'tx' : 'rx';
    const isTx = activeDir === 'tx';

    const aosSample = isTx ? passDoppler?.aos?.tx : passDoppler?.aos?.rx;
    const tcaSample = isTx ? passDoppler?.tca?.tx : passDoppler?.tca?.rx;
    const losSample = isTx ? passDoppler?.los?.tx : passDoppler?.los?.rx;

    const dirLabel = isTx ? 'TX' : 'RX';
    const nomHz = isTx
        ? nominalCenterHz(primaryTx?.uplinkLow, primaryTx?.uplinkHigh)
        : nominalCenterHz(primaryTx?.downlinkLow, primaryTx?.downlinkHigh);

    const aosVal = aosSample
        ? `${formatMHz(aosSample.shiftedHz, 3)} (${formatShiftKHz(aosSample.shiftHz)})`
        : isTx
          ? '−Δf'
          : '+Δf';
    const tcaVal = tcaSample
        ? `${formatMHz(tcaSample.shiftedHz, 3)}`
        : nomHz
          ? `${formatMHz(nomHz, 3)}`
          : 'Nominal';
    const losVal = losSample
        ? `${formatMHz(losSample.shiftedHz, 3)} (${formatShiftKHz(losSample.shiftHz)})`
        : isTx
          ? '+Δf'
          : '−Δf';

    const aosColor = isTx ? '#b91c1c' : '#1d4ed8';
    const losColor = isTx ? '#1d4ed8' : '#b91c1c';

    return (
        <figure className="sat-doppler-figure" aria-label="Doppler shift tuning diagram">
            {hasRx && hasTx && (
                <div className="sat-doppler-head">
                    <span className="sat-doppler-head-label">
                        Showing <strong>{isTx ? 'TX (Uplink)' : 'RX (Downlink)'}</strong> Doppler curve
                    </span>
                    <div className="sat-seg" role="group" aria-label="Doppler diagram direction">
                        <button
                            type="button"
                            className={!isTx ? 'active' : ''}
                            onClick={() => setDir('rx')}
                        >
                            RX Downlink
                        </button>
                        <button
                            type="button"
                            className={isTx ? 'active' : ''}
                            onClick={() => setDir('tx')}
                        >
                            TX Uplink
                        </button>
                    </div>
                </div>
            )}
            <svg viewBox="0 0 520 132" className="sat-doppler-svg" role="img" aria-hidden="true">
                <defs>
                    <linearGradient id="satArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor={isTx ? '#ef4444' : '#2563eb'} />
                        <stop offset="50%" stopColor="#eab308" />
                        <stop offset="100%" stopColor={isTx ? '#2563eb' : '#ef4444'} />
                    </linearGradient>
                </defs>
                {/* Horizon baseline */}
                <line x1="28" y1="104" x2="492" y2="104" stroke="currentColor" strokeOpacity="0.18" strokeWidth="1.5" strokeDasharray="4 4" />
                {/* Pass arc */}
                <path
                    d="M 56 100 Q 260 4 464 100"
                    fill="none"
                    stroke="url(#satArcGrad)"
                    strokeWidth="3"
                    strokeLinecap="round"
                />
                {/* Observer tower at center */}
                <circle cx="260" cy="104" r="5" fill="#0f172a" />
                <path d="M 260 104 L 253 118 L 267 118 Z" fill="#0f172a" opacity="0.75" />
                <text x="260" y="129" textAnchor="middle" className="sat-doppler-svg-sub">
                    Your QTH
                </text>

                {/* AOS node */}
                <circle cx="72" cy="92" r="6" fill={isTx ? '#ef4444' : '#2563eb'} stroke="#fff" strokeWidth="2" />
                <text x="86" y="58" textAnchor="middle" className="sat-doppler-svg-kicker" fill={aosColor}>
                    AOS · Approaching
                </text>
                <text x="86" y="43" textAnchor="middle" className="sat-doppler-svg-val" fill={aosColor}>
                    {dirLabel} {aosVal}
                </text>

                {/* TCA node */}
                <circle cx="260" cy="52" r="6.5" fill="#eab308" stroke="#fff" strokeWidth="2" />
                <text x="260" y="34" textAnchor="middle" className="sat-doppler-svg-kicker" fill="#a16207">
                    TCA · Peak (0 shift)
                </text>
                <text x="260" y="19" textAnchor="middle" className="sat-doppler-svg-val">
                    {dirLabel} {tcaVal} MHz
                </text>

                {/* LOS node */}
                <circle cx="448" cy="92" r="6" fill={isTx ? '#2563eb' : '#ef4444'} stroke="#fff" strokeWidth="2" />
                <text x="434" y="58" textAnchor="middle" className="sat-doppler-svg-kicker" fill={losColor}>
                    LOS · Receding
                </text>
                <text x="434" y="43" textAnchor="middle" className="sat-doppler-svg-val" fill={losColor}>
                    {dirLabel} {losVal}
                </text>
            </svg>
            <figcaption className="sat-doppler-legend">
                <span>
                    <strong className="sat-dir-rx">RX (Downlink)</strong> starts higher (+Δf) and tunes <strong>down</strong> across the pass.
                </span>
                {hasTx && (
                    <span>
                        <strong className="sat-dir-tx">TX (Uplink)</strong> starts lower (−Δf) and tunes <strong>up</strong> across the pass.
                    </span>
                )}
                {showLive && (liveRx || liveTx) && (
                    <span className="sat-doppler-pill sat-doppler-pill--live mono">
                        Now: {liveRx ? `RX ${formatShiftKHz(liveRx.shiftHz)}` : ''}
                        {liveRx && liveTx ? ' · ' : ''}
                        {liveTx ? `TX ${formatShiftKHz(liveTx.shiftHz)}` : ''}
                    </span>
                )}
            </figcaption>
        </figure>
    );
}

export default function SatelliteRadioPanel({
    satName,
    noradId,
    transmitters = [],
    txSyncedAt,
    txLoading,
    satrec,
    observer,
    selectedPass,
    mapTrackMode,
    inPass,
    liveRangeRateMps,
    observerLabel = '',
    modalOpen,
    onOpenModal,
    onCloseModal,
    onOpenBatchTools = null,
    onActiveTxChange = null,
    onRequestCalendar = null,
}) {
    const [activeCategory, setActiveCategory] = useState('all');
    const [selectedTxId, setSelectedTxId] = useState(null);
    const [detailTab, setDetailTab] = useState('doppler');
    const [htStartSlot, setHtStartSlot] = useState(1);
    const [htStepHz, setHtStepHz] = useState(5000);
    const [copiedId, setCopiedId] = useState(null);

    useEffect(() => {
        setSelectedTxId(null);
    }, [noradId]);

    useEffect(() => {
        if (!modalOpen) return;
        const onKey = (e) => {
            if (e.key === 'Escape') onCloseModal();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [modalOpen, onCloseModal]);

    const availableCategories = useMemo(() => {
        const seen = new Set(transmitters.map((t) => t.category));
        return Object.keys(CATEGORY_META).filter((c) => seen.has(c));
    }, [transmitters]);

    const effectiveCategory =
        activeCategory === 'all' || availableCategories.includes(activeCategory)
            ? activeCategory
            : 'all';

    const visibleTx = useMemo(() => {
        if (effectiveCategory === 'all') return transmitters;
        return transmitters.filter((t) => t.category === effectiveCategory);
    }, [transmitters, effectiveCategory]);

    const primaryTx = useMemo(() => {
        if (!transmitters.length) return null;
        return (
            transmitters.find((t) => t.category === 'voice' && t.uplinkLow && t.downlinkLow) ||
            transmitters.find((t) => t.category === 'voice') ||
            transmitters[0]
        );
    }, [transmitters]);

    const activeTx = useMemo(() => {
        if (selectedTxId) {
            const match = transmitters.find((t) => t.id === selectedTxId);
            if (match) return match;
        }
        return visibleTx[0] || primaryTx;
    }, [selectedTxId, transmitters, visibleTx, primaryTx]);

    useEffect(() => {
        onActiveTxChange?.(activeTx || null);
    }, [activeTx, onActiveTxChange]);

    const showLiveDoppler = (mapTrackMode === 'live' || inPass) && liveRangeRateMps != null;

    const activePreview = useMemo(() => {
        if (!activeTx) return null;
        const downNom = nominalCenterHz(activeTx.downlinkLow, activeTx.downlinkHigh);
        const upNom = nominalCenterHz(activeTx.uplinkLow, activeTx.uplinkHigh);
        const liveRx =
            showLiveDoppler && downNom ? applyDoppler(downNom, liveRangeRateMps, 'downlink') : null;
        const liveTx =
            showLiveDoppler && upNom ? applyDoppler(upNom, liveRangeRateMps, 'uplink') : null;
        const passDoppler =
            selectedPass && satrec
                ? computePassDoppler(activeTx, satrec, observer, selectedPass)
                : null;
        return { downNom, upNom, liveRx, liveTx, passDoppler };
    }, [activeTx, showLiveDoppler, liveRangeRateMps, selectedPass, satrec, observer]);

    const primaryPreview = useMemo(() => {
        if (!primaryTx) return null;
        const downNom = nominalCenterHz(primaryTx.downlinkLow, primaryTx.downlinkHigh);
        const upNom = nominalCenterHz(primaryTx.uplinkLow, primaryTx.uplinkHigh);
        const liveRx =
            showLiveDoppler && downNom ? applyDoppler(downNom, liveRangeRateMps, 'downlink') : null;
        const liveTx =
            showLiveDoppler && upNom ? applyDoppler(upNom, liveRangeRateMps, 'uplink') : null;
        return { downNom, upNom, liveRx, liveTx };
    }, [primaryTx, showLiveDoppler, liveRangeRateMps]);

    const openWithCategory = (cat = 'all') => {
        setActiveCategory(cat);
        onOpenModal();
    };

    const copyTx = (tx, passDoppler, liveRx, liveTx) => {
        const parts = [`${satName || 'SAT'} · ${tx.description}`];
        if (tx.downlinkLow) {
            const rx = liveRx
                ? `${formatMHz(liveRx.shiftedHz, 3)} MHz (${formatShiftKHz(liveRx.shiftHz)})`
                : formatRangeMHz(tx.downlinkLow, tx.downlinkHigh);
            parts.push(`RX ${rx}`);
        }
        if (tx.uplinkLow) {
            const up = liveTx
                ? `${formatMHz(liveTx.shiftedHz, 3)} MHz (${formatShiftKHz(liveTx.shiftHz)})`
                : formatRangeMHz(tx.uplinkLow, tx.uplinkHigh);
            parts.push(`TX ${up}`);
        }
        if (tx.ctcss) parts.push(`CTCSS ${tx.ctcss}`);
        if (!liveRx && passDoppler?.aos?.rx && passDoppler?.los?.rx) {
            parts.push(
                `Doppler RX AOS ${formatMHz(passDoppler.aos.rx.shiftedHz, 3)} -> TCA ${formatMHz(passDoppler.tca?.rx?.shiftedHz, 3)} -> LOS ${formatMHz(passDoppler.los.rx.shiftedHz, 3)} MHz`,
            );
        }
        navigator.clipboard.writeText(parts.join(' | ')).catch(() => {});
        setCopiedId(tx.id);
        setTimeout(() => setCopiedId((prev) => (prev === tx.id ? null : prev)), 1800);
    };

    const dbUrl = 'https://db.satnogs.org/';

    return (
        <>
            {/* Compact, non-cluttered summary bar below map */}
            <section className="sat-radio-summary" aria-label="Amateur radio summary">
                <div className="sat-radio-summary-left">
                    <span className="sat-radio-summary-icon" aria-hidden>
                        <Radio size={15} />
                    </span>
                    <div className="sat-radio-summary-copy">
                        <div className="sat-radio-summary-line">
                            <strong>{satName || 'Satellite'} Radio</strong>
                            {activeTx ? (
                                <>
                                    <span className={`sat-tx-badge sat-tx-badge--${activeTx.category}`}>
                                        {CATEGORY_META[activeTx.category]?.short || activeTx.category}
                                    </span>
                                    {activePreview?.downNom && (
                                        <span className="sat-radio-quick-freq mono">
                                            <ArrowDownLeft size={12} aria-hidden />
                                            RX {formatMHz(activePreview.liveRx?.shiftedHz || activePreview.downNom, 3)}
                                        </span>
                                    )}
                                    {activePreview?.upNom && (
                                        <span className="sat-radio-quick-freq sat-radio-quick-freq--tx mono">
                                            <ArrowUpRight size={12} aria-hidden />
                                            TX {formatMHz(activePreview.liveTx?.shiftedHz || activePreview.upNom, 3)}
                                        </span>
                                    )}
                                    {activeTx.ctcss && (
                                        <span className="sat-tx-meta sat-tx-meta--tone">PL {activeTx.ctcss}</span>
                                    )}
                                </>
                            ) : (
                                <span className="sat-radio-empty">
                                    {txLoading ? 'Loading transponders…' : 'No active amateur transmitters listed'}
                                </span>
                            )}
                        </div>
                        {availableCategories.length > 0 && (
                            <div className="sat-radio-summary-modes">
                                {availableCategories.map((cat) => {
                                    const Icon = CATEGORY_ICONS[cat] || Radio;
                                    const count = transmitters.filter((t) => t.category === cat).length;
                                    return (
                                        <button
                                            key={cat}
                                            type="button"
                                            className="sat-radio-mode-chip"
                                            onClick={() => openWithCategory(cat)}
                                        >
                                            <Icon size={12} aria-hidden />
                                            {CATEGORY_META[cat]?.short || cat}
                                            <span className="sat-radio-mode-count">{count}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
                <button
                    type="button"
                    className="sat-ctrl-btn sat-ctrl-btn--primary"
                    onClick={() => openWithCategory('all')}
                    disabled={txLoading}
                >
                    <SlidersHorizontal size={14} aria-hidden />
                    <span>
                        Radio &amp; Doppler{transmitters.length ? ` (${transmitters.length})` : ''}
                    </span>
                </button>
            </section>

            {/* Full structured Radio & Doppler Modal */}
            {modalOpen && (
                <div
                    className="sat-modal-backdrop"
                    role="presentation"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) onCloseModal();
                    }}
                >
                    <div
                        className="sat-modal sat-modal--wide"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="sat-radio-modal-title"
                    >
                        <header className="sat-modal-head">
                            <div className="sat-modal-title-wrap">
                                <Radio size={18} aria-hidden />
                                <div>
                                    <h2 id="sat-radio-modal-title">
                                        {satName || 'Satellite'} · Amateur Radio &amp; Doppler
                                    </h2>
                                    <p>
                                        {showLiveDoppler
                                            ? 'Live RX/TX Doppler tuning from current range-rate'
                                            : selectedPass
                                              ? 'AOS → TCA → LOS Doppler tuning for the selected pass'
                                              : 'Nominal amateur-band frequencies'}
                                    </p>
                                </div>
                            </div>
                            <div className="sat-modal-head-actions">
                                <a
                                    href={dbUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="sat-ctrl-btn"
                                    title={
                                        txSyncedAt
                                            ? `Synced from SatNOGS DB (${new Date(txSyncedAt).toLocaleDateString()})`
                                            : 'SatNOGS DB'
                                    }
                                >
                                    SatNOGS DB
                                    <ExternalLink size={13} aria-hidden />
                                </a>
                                <button
                                    type="button"
                                    className="sat-ctrl-btn sat-ctrl-btn--icon"
                                    onClick={onCloseModal}
                                    aria-label="Close radio and Doppler details"
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        </header>

                        <div className="sat-modal-body">
                            {activeTx && (
                                <>
                                    {transmitters.length > 1 && (
                                        <div className="sat-radio-selector">
                                            <label className="card-label" htmlFor="sat-tx-select">
                                                Active radio / channel
                                            </label>
                                            <select
                                                id="sat-tx-select"
                                                className="input-field"
                                                value={activeTx.id}
                                                onChange={(e) => setSelectedTxId(e.target.value)}
                                            >
                                                {transmitters.map((t) => {
                                                    const rx = t.downlinkLow ? `RX ${formatMHz(t.downlinkLow, 3)}` : '';
                                                    const tx = t.uplinkLow ? `TX ${formatMHz(t.uplinkLow, 3)}` : '';
                                                    const freqs = [rx, tx].filter(Boolean).join(' / ');
                                                    return (
                                                        <option key={t.id} value={t.id}>
                                                            {CATEGORY_META[t.category]?.short || t.category}: {t.description}
                                                            {freqs ? ` (${freqs} MHz)` : ''}
                                                        </option>
                                                    );
                                                })}
                                            </select>
                                        </div>
                                    )}
                                    <div className="sat-tools-tabs" role="tablist" aria-label="Selected channel actions">
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={detailTab === 'doppler'}
                                            className={`sat-tools-tab${detailTab === 'doppler' ? ' active' : ''}`}
                                            onClick={() => setDetailTab('doppler')}
                                        >
                                            <Waves size={13} aria-hidden />
                                            <span>Doppler Curve</span>
                                        </button>
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={detailTab === 'ht'}
                                            className={`sat-tools-tab${detailTab === 'ht' ? ' active' : ''}`}
                                            onClick={() => setDetailTab('ht')}
                                        >
                                            <Radio size={13} aria-hidden />
                                            <span>5-Step HT &amp; CHIRP</span>
                                        </button>
                                        {selectedPass && (
                                            <button
                                                type="button"
                                                className="sat-ctrl-btn"
                                                onClick={() => {
                                                    const item = {
                                                        satName: satName || 'SAT',
                                                        noradId,
                                                        pass: selectedPass,
                                                        tx: activeTx,
                                                    };
                                                    if (onRequestCalendar) {
                                                        onRequestCalendar(item);
                                                    } else {
                                                        const ics = buildPassesIcs([item], observerLabel);
                                                        const safe = String(satName || 'sat').replace(/[^A-Za-z0-9_-]/g, '');
                                                        triggerFileDownload(`${safe}-pass.ics`, ics, 'text/calendar;charset=utf-8');
                                                    }
                                                }}
                                                title="Add selected pass with this channel's frequencies to calendar"
                                            >
                                                <Calendar size={13} aria-hidden />
                                                <span>Add to Calendar</span>
                                            </button>
                                        )}
                                    </div>

                                    {detailTab === 'doppler' && (
                                        <DopplerIllustration
                                            primaryTx={activeTx}
                                            passDoppler={activePreview?.passDoppler}
                                            liveRx={activePreview?.liveRx}
                                            liveTx={activePreview?.liveTx}
                                            showLive={showLiveDoppler}
                                        />
                                    )}

                                    {detailTab === 'ht' && (() => {
                                        const htRows = buildFiveStepForTransmitter({
                                            satName: satName || 'SAT',
                                            satrec,
                                            tx: activeTx,
                                            startSlot: htStartSlot,
                                            stepHz: htStepHz,
                                        });
                                        return (
                                            <div className="sat-tools-section">
                                                <div className="sat-tools-toolbar">
                                                    <div className="sat-chirp-opts">
                                                        <label className="sat-chirp-opt">
                                                            <span className="card-label">Start slot</span>
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                max={999}
                                                                className="input-field sat-chirp-slot-input"
                                                                value={htStartSlot}
                                                                onChange={(e) => setHtStartSlot(Number(e.target.value))}
                                                            />
                                                        </label>
                                                        <label className="sat-chirp-opt">
                                                            <span className="card-label">Step</span>
                                                            <select
                                                                className="input-field"
                                                                value={htStepHz}
                                                                onChange={(e) => setHtStepHz(Number(e.target.value))}
                                                            >
                                                                <option value={5000}>5 kHz (HT)</option>
                                                                <option value={2500}>2.5 kHz</option>
                                                                <option value={0}>Exact (1 Hz)</option>
                                                            </select>
                                                        </label>
                                                    </div>
                                                    <div className="sat-alerts-btn-row">
                                                        <button
                                                            type="button"
                                                            className="sat-ctrl-btn sat-ctrl-btn--primary"
                                                            disabled={!htRows.length}
                                                            onClick={() => {
                                                                const csv = buildChirpCsv(htRows);
                                                                const safe = String(satName || 'sat').replace(/[^A-Za-z0-9_-]/g, '');
                                                                triggerFileDownload(`${safe}-chirp-5step.csv`, csv, 'text/csv;charset=utf-8');
                                                            }}
                                                        >
                                                            <Download size={13} aria-hidden />
                                                            <span>CHIRP .csv (5 ch)</span>
                                                        </button>
                                                        {onOpenBatchTools && (
                                                            <button
                                                                type="button"
                                                                className="sat-ctrl-btn"
                                                                onClick={() => {
                                                                    onCloseModal();
                                                                    onOpenBatchTools('chirp');
                                                                }}
                                                            >
                                                                <span>Multi-sat CHIRP…</span>
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                                {htRows.length > 0 ? (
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
                                                                {htRows.map((r) => (
                                                                    <tr key={`${r.slot}-${r.name}`}>
                                                                        <td>{r.slot}</td>
                                                                        <td><strong>{r.name}</strong></td>
                                                                        <td>{r.phase}</td>
                                                                        <td>{formatMHz(r.rxHz, 3)}</td>
                                                                        <td>{r.txHz ? formatMHz(r.txHz, 3) : '—'}</td>
                                                                        <td>{r.ctcss ? `${r.ctcss.toFixed(1)} Hz` : '—'}</td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                ) : (
                                                    <p className="sat-radio-empty">
                                                        This channel has no downlink frequency to generate HT memories.
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    })()}
                                </>
                            )}

                            {availableCategories.length > 1 && (
                                <div className="sat-radio-filters" role="tablist" aria-label="Filter by radio mode">
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={effectiveCategory === 'all'}
                                        className={`sat-radio-pill${effectiveCategory === 'all' ? ' active' : ''}`}
                                        onClick={() => setActiveCategory('all')}
                                    >
                                        All ({transmitters.length})
                                    </button>
                                    {availableCategories.map((cat) => {
                                        const Icon = CATEGORY_ICONS[cat] || Radio;
                                        return (
                                            <button
                                                key={cat}
                                                type="button"
                                                role="tab"
                                                aria-selected={effectiveCategory === cat}
                                                className={`sat-radio-pill${effectiveCategory === cat ? ' active' : ''}`}
                                                onClick={() => setActiveCategory(cat)}
                                            >
                                                <Icon size={12} aria-hidden />
                                                {CATEGORY_META[cat]?.label || cat}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            {visibleTx.length === 0 ? (
                                <p className="sat-radio-empty">
                                    No active amateur-band transmitters listed in SatNOGS DB for this satellite.
                                </p>
                            ) : (
                                <div className="sat-radio-list">
                                    {visibleTx.map((tx) => {
                                        const Icon = CATEGORY_ICONS[tx.category] || Radio;
                                        const downNom = nominalCenterHz(tx.downlinkLow, tx.downlinkHigh);
                                        const upNom = nominalCenterHz(tx.uplinkLow, tx.uplinkHigh);
                                        const liveRx =
                                            showLiveDoppler && downNom
                                                ? applyDoppler(downNom, liveRangeRateMps, 'downlink')
                                                : null;
                                        const liveTx =
                                            showLiveDoppler && upNom
                                                ? applyDoppler(upNom, liveRangeRateMps, 'uplink')
                                                : null;
                                        const passDoppler =
                                            !showLiveDoppler && selectedPass && satrec
                                                ? computePassDoppler(tx, satrec, observer, selectedPass)
                                                : null;

                                        return (
                                            <article
                                                key={tx.id}
                                                className={`sat-tx-card${activeTx?.id === tx.id ? ' sat-tx-card--active' : ''}`}
                                                onClick={() => setSelectedTxId(tx.id)}
                                            >
                                                <div className="sat-tx-top">
                                                    <span className={`sat-tx-badge sat-tx-badge--${tx.category}`}>
                                                        <Icon size={11} aria-hidden />
                                                        {CATEGORY_META[tx.category]?.short || tx.category}
                                                    </span>
                                                    <strong className="sat-tx-desc">{tx.description}</strong>
                                                    <div className="sat-tx-tags">
                                                        {tx.mode && <span className="sat-tx-meta">{tx.mode}</span>}
                                                        {tx.ctcss && (
                                                            <span className="sat-tx-meta sat-tx-meta--tone">
                                                                PL {tx.ctcss}
                                                            </span>
                                                        )}
                                                        {tx.invert && <span className="sat-tx-meta">Inverting</span>}
                                                        {tx.baud && <span className="sat-tx-meta">{tx.baud} bd</span>}
                                                        <button
                                                            type="button"
                                                            className="sat-tx-copy"
                                                            onClick={() => copyTx(tx, passDoppler, liveRx, liveTx)}
                                                            title="Copy frequencies & Doppler"
                                                            aria-label={`Copy ${tx.description} frequencies`}
                                                        >
                                                            {copiedId === tx.id ? (
                                                                <Check size={13} />
                                                            ) : (
                                                                <Copy size={13} />
                                                            )}
                                                        </button>
                                                    </div>
                                                </div>

                                                {showLiveDoppler ? (
                                                    <div className="sat-tx-live-grid">
                                                        {downNom && (
                                                            <div className="sat-tx-ch">
                                                                <span className="sat-tx-dir">
                                                                    <ArrowDownLeft size={11} aria-hidden /> RX
                                                                </span>
                                                                <span className="sat-tx-tuned mono">
                                                                    {formatMHz(liveRx?.shiftedHz || downNom, 3)} MHz
                                                                </span>
                                                                <span className="sat-tx-shift mono">
                                                                    {formatShiftKHz(liveRx?.shiftHz)}
                                                                </span>
                                                                <span className="sat-tx-nom mono">
                                                                    nom {formatRangeMHz(tx.downlinkLow, tx.downlinkHigh)}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {upNom && (
                                                            <div className="sat-tx-ch">
                                                                <span className="sat-tx-dir sat-tx-dir--tx">
                                                                    <ArrowUpRight size={11} aria-hidden /> TX
                                                                </span>
                                                                <span className="sat-tx-tuned mono">
                                                                    {formatMHz(liveTx?.shiftedHz || upNom, 3)} MHz
                                                                </span>
                                                                <span className="sat-tx-shift mono">
                                                                    {formatShiftKHz(liveTx?.shiftHz)}
                                                                </span>
                                                                <span className="sat-tx-nom mono">
                                                                    nom {formatRangeMHz(tx.uplinkLow, tx.uplinkHigh)}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div className="sat-tx-pass-table">
                                                        <div
                                                            className="sat-tx-pass-row sat-tx-pass-row--head"
                                                            aria-hidden="true"
                                                        >
                                                            <span>Ch</span>
                                                            <span>Nominal</span>
                                                            <span>AOS</span>
                                                            <span>TCA</span>
                                                            <span>LOS</span>
                                                        </div>
                                                        {downNom && (
                                                            <div className="sat-tx-pass-row">
                                                                <span className="sat-tx-dir">
                                                                    <ArrowDownLeft size={10} aria-hidden /> RX
                                                                </span>
                                                                <span className="mono sat-tx-nom-cell">
                                                                    {formatMHz(downNom, 3)}
                                                                </span>
                                                                <span className="mono">
                                                                    {passDoppler?.aos?.rx
                                                                        ? formatMHz(passDoppler.aos.rx.shiftedHz, 3)
                                                                        : '—'}
                                                                </span>
                                                                <span className="mono">
                                                                    {passDoppler?.tca?.rx
                                                                        ? formatMHz(passDoppler.tca.rx.shiftedHz, 3)
                                                                        : '—'}
                                                                </span>
                                                                <span className="mono">
                                                                    {passDoppler?.los?.rx
                                                                        ? formatMHz(passDoppler.los.rx.shiftedHz, 3)
                                                                        : '—'}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {upNom && (
                                                            <div className="sat-tx-pass-row">
                                                                <span className="sat-tx-dir sat-tx-dir--tx">
                                                                    <ArrowUpRight size={10} aria-hidden /> TX
                                                                </span>
                                                                <span className="mono sat-tx-nom-cell">
                                                                    {formatMHz(upNom, 3)}
                                                                </span>
                                                                <span className="mono">
                                                                    {passDoppler?.aos?.tx
                                                                        ? formatMHz(passDoppler.aos.tx.shiftedHz, 3)
                                                                        : '—'}
                                                                </span>
                                                                <span className="mono">
                                                                    {passDoppler?.tca?.tx
                                                                        ? formatMHz(passDoppler.tca.tx.shiftedHz, 3)
                                                                        : '—'}
                                                                </span>
                                                                <span className="mono">
                                                                    {passDoppler?.los?.tx
                                                                        ? formatMHz(passDoppler.los.tx.shiftedHz, 3)
                                                                        : '—'}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
