import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Satellite,
    RefreshCw,
    MapPin,
    Copy,
    Share2,
    Check,
    Info,
    Sun,
    Moon,
    Clock,
    ChevronDown,
    Loader2,
} from 'lucide-react';
import SatelliteMap from './SatelliteMap';
import {
    STATIONS,
    getGridBounds,
    formatGrid,
    isNightAt,
} from '../lib/ham-utils';
import {
    fetchSatelliteCatalog,
    findSatelliteByName,
    getPopularSatellites,
    searchSatellites,
} from '../lib/satellite-catalog';
import {
    satrecFromCatalogItem,
    findPasses,
    sampleGroundTrack,
    getSubsatellitePoint,
    getCurrentElevation,
} from '../lib/satellite-passes';
import '../styles/satellite-tracker.css';

const PRIMARY_STATION = STATIONS.find((s) => s.isPrimary) || STATIONS[0];
const PREFS_KEY = 'vu35kb-sat-prefs';
const PASS_DAYS = 7;

function readPrefs() {
    try {
        const raw = localStorage.getItem(PREFS_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

function writePrefs(partial) {
    try {
        const next = { ...readPrefs(), ...partial };
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
        /* ignore */
    }
}

function formatPassTime(date, tz) {
    if (!date) return '--';
    if (tz === 'UTC') {
        return (
            date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
        );
    }
    return date.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
    });
}

function dayLabel(date, tz) {
    const opts = {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        ...(tz === 'UTC' ? { timeZone: 'UTC' } : { timeZone: 'Asia/Kolkata' }),
    };
    return date.toLocaleDateString('en-IN', opts);
}

function dayKey(date, tz) {
    return date.toLocaleDateString('en-CA', tz === 'UTC' ? { timeZone: 'UTC' } : { timeZone: 'Asia/Kolkata' });
}

function formatDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatCountdown(target) {
    const diff = Math.max(0, target.getTime() - Date.now());
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
}

function parseUrlState() {
    const params = new URLSearchParams(window.location.search);
    return {
        sat: params.get('sat') || null,
        lat: params.get('lat') != null ? Number(params.get('lat')) : null,
        lon: params.get('lon') != null ? Number(params.get('lon')) : null,
        minEl: params.get('minEl') != null ? Number(params.get('minEl')) : null,
        maxEl: params.get('maxEl') != null ? Number(params.get('maxEl')) : null,
    };
}

function syncUrl({ satName, lat, lon, minEl, maxEl }) {
    const params = new URLSearchParams();
    if (satName) params.set('sat', satName);
    params.set('lat', lat.toFixed(5));
    params.set('lon', lon.toFixed(5));
    params.set('minEl', String(minEl));
    params.set('maxEl', String(maxEl));
    const qs = params.toString();
    window.history.replaceState(null, '', `/sat${qs ? `?${qs}` : ''}`);
}

function enrichPass(pass, satrec, lat, lon, heightKm, minEl) {
    const trackData = sampleGroundTrack(satrec, pass.aos, pass.los, lat, lon, heightKm, minEl);
    const pt = (t) => {
        const p = getSubsatellitePoint(satrec, t);
        return p ? [p.lat, p.lon] : null;
    };
    return {
        ...pass,
        trackData,
        subsatellite: { aos: pt(pass.aos), tca: pt(pass.tca), los: pt(pass.los) },
    };
}

export default function SatelliteTracker() {
    const prefs = readPrefs();
    const url = parseUrlState();

    const [catalog, setCatalog] = useState([]);
    const [catalogUpdated, setCatalogUpdated] = useState(null);
    const [catalogLoading, setCatalogLoading] = useState(true);
    const [catalogError, setCatalogError] = useState('');

    const [satName, setSatName] = useState(url.sat || prefs.satName || 'ISS');
    const [search, setSearch] = useState('');
    const [pickerOpen, setPickerOpen] = useState(false);

    const [locMode, setLocMode] = useState('station');
    const [stationId, setStationId] = useState(PRIMARY_STATION.id);
    const [coords, setCoords] = useState({
        lat: url.lat ?? prefs.lat ?? PRIMARY_STATION.lat,
        lon: url.lon ?? prefs.lon ?? PRIMARY_STATION.lon,
    });
    const [inputCoords, setInputCoords] = useState({
        lat: String(url.lat ?? prefs.lat ?? PRIMARY_STATION.lat),
        lon: String(url.lon ?? prefs.lon ?? PRIMARY_STATION.lon),
    });
    const [inputGrid, setInputGrid] = useState(PRIMARY_STATION.grid);
    const [locError, setLocError] = useState('');
    const [geoLoading, setGeoLoading] = useState(false);

    const [minEl, setMinEl] = useState(url.minEl ?? prefs.minEl ?? 10);
    const [maxEl, setMaxEl] = useState(url.maxEl ?? prefs.maxEl ?? 90);
    const [timeZone, setTimeZone] = useState('IST');

    const [selectedPassId, setSelectedPassId] = useState(null);
    const [nowTick, setNowTick] = useState(Date.now());
    const [copied, setCopied] = useState(false);
    const [refreshing, setRefreshing] = useState(false);

    const loadCatalog = useCallback(async (force = false) => {
        setCatalogLoading(true);
        setCatalogError('');
        try {
            const { satellites, lastUpdated } = await fetchSatelliteCatalog({ force });
            setCatalog(satellites);
            setCatalogUpdated(lastUpdated);
        } catch (e) {
            setCatalogError(e.message || 'Failed to load TLE catalog');
        } finally {
            setCatalogLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        loadCatalog();
    }, [loadCatalog]);

    useEffect(() => {
        const id = setInterval(() => setNowTick(Date.now()), 30000);
        return () => clearInterval(id);
    }, []);

    const selectedSat = useMemo(
        () => findSatelliteByName(catalog, satName) || catalog[0],
        [catalog, satName],
    );

    const satrec = useMemo(() => {
        if (!selectedSat) return null;
        try {
            return satrecFromCatalogItem(selectedSat);
        } catch {
            return null;
        }
    }, [selectedSat]);

    const observer = useMemo(
        () => ({ lat: coords.lat, lon: coords.lon, heightKm: 0 }),
        [coords.lat, coords.lon],
    );

    const passes = useMemo(() => {
        if (!satrec) return [];
        const start = new Date();
        const end = new Date(start.getTime() + PASS_DAYS * 86400000);
        return findPasses({
            satrec,
            lat: observer.lat,
            lon: observer.lon,
            heightKm: observer.heightKm,
            start,
            end,
            minElevationDeg: Number(minEl) || 0,
            maxElevationDeg: Number(maxEl) || 90,
        });
    }, [satrec, observer, minEl, maxEl, nowTick]);

    const passesWithMeta = useMemo(
        () =>
            passes.map((p, i) => ({
                ...p,
                id: `${p.aos.getTime()}-${i}`,
                nightAtTca: isNightAt(observer.lat, observer.lon, p.tca),
            })),
        [passes, observer.lat, observer.lon],
    );

    const groupedPasses = useMemo(() => {
        const groups = new Map();
        for (const p of passesWithMeta) {
            const key = dayKey(p.aos, timeZone);
            if (!groups.has(key)) {
                groups.set(key, { key, label: dayLabel(p.aos, timeZone), items: [] });
            }
            groups.get(key).items.push(p);
        }
        return [...groups.values()];
    }, [passesWithMeta, timeZone]);

    const now = new Date(nowTick);
    const currentEl = useMemo(() => {
        if (!satrec) return null;
        return getCurrentElevation(satrec, observer.lat, observer.lon, observer.heightKm, now);
    }, [satrec, observer, now]);

    const inPass = currentEl != null && currentEl >= (Number(minEl) || 0);

    const nextPass = useMemo(() => {
        const t = Date.now();
        const upcoming = passesWithMeta.find((p) => p.aos.getTime() > t);
        const active = passesWithMeta.find(
            (p) => p.aos.getTime() <= t && p.los.getTime() >= t,
        );
        return { upcoming, active };
    }, [passesWithMeta, nowTick]);

    const selectedPass = useMemo(() => {
        const base = passesWithMeta.find((p) => p.id === selectedPassId);
        if (!base || !satrec) return null;
        return enrichPass(
            base,
            satrec,
            observer.lat,
            observer.lon,
            observer.heightKm,
            Number(minEl) || 0,
        );
    }, [selectedPassId, passesWithMeta, satrec, observer, minEl]);

    useEffect(() => {
        if (!passesWithMeta.length) return;
        if (!passesWithMeta.some((p) => p.id === selectedPassId)) {
            setSelectedPassId(passesWithMeta[0].id);
        }
    }, [passesWithMeta, selectedPassId]);

    useEffect(() => {
        if (selectedSat?.AMSAT_NAME) {
            syncUrl({
                satName: selectedSat.AMSAT_NAME,
                lat: coords.lat,
                lon: coords.lon,
                minEl: Number(minEl),
                maxEl: Number(maxEl),
            });
            writePrefs({
                satName: selectedSat.AMSAT_NAME,
                lat: coords.lat,
                lon: coords.lon,
                minEl: Number(minEl),
                maxEl: Number(maxEl),
            });
        }
    }, [selectedSat, coords, minEl, maxEl]);

    const popular = useMemo(() => getPopularSatellites(catalog, 8), [catalog]);
    const filteredSats = useMemo(
        () => searchSatellites(catalog, search),
        [catalog, search],
    );

    const applyStation = (id) => {
        const st = STATIONS.find((s) => s.id === id);
        if (!st) return;
        setStationId(id);
        setCoords({ lat: st.lat, lon: st.lon });
        setInputCoords({ lat: st.lat.toFixed(5), lon: st.lon.toFixed(5) });
        setInputGrid(st.grid);
        setLocError('');
    };

    const applyCoords = () => {
        const lat = parseFloat(inputCoords.lat);
        const lon = parseFloat(inputCoords.lon);
        if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
            setLocError('Enter valid latitude and longitude');
            return;
        }
        setLocError('');
        setCoords({ lat, lon });
    };

    const applyGrid = () => {
        const bounds = getGridBounds(inputGrid);
        if (!bounds) {
            setLocError('Enter a valid 4 or 6 character grid square');
            return;
        }
        const lat = (bounds[0][0] + bounds[1][0]) / 2;
        const lon = (bounds[0][1] + bounds[1][1]) / 2;
        setLocError('');
        setCoords({ lat, lon });
        setInputCoords({ lat: lat.toFixed(5), lon: lon.toFixed(5) });
    };

    const useGeolocation = () => {
        if (!navigator.geolocation) {
            setLocError('Geolocation is not supported in this browser');
            return;
        }
        setGeoLoading(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const lat = pos.coords.latitude;
                const lon = pos.coords.longitude;
                setCoords({ lat, lon });
                setInputCoords({ lat: lat.toFixed(5), lon: lon.toFixed(5) });
                setLocMode('coords');
                setLocError('');
                setGeoLoading(false);
            },
            () => {
                setLocError('Could not get your location');
                setGeoLoading(false);
            },
            { enableHighAccuracy: true, timeout: 12000 },
        );
    };

    const shareUrl = `${window.location.origin}/sat?${new URLSearchParams({
        sat: selectedSat?.AMSAT_NAME || satName,
        lat: coords.lat.toFixed(5),
        lon: coords.lon.toFixed(5),
        minEl: String(minEl),
        maxEl: String(maxEl),
    }).toString()}`;

    const copyLink = () => {
        navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const satellitePosition = useMemo(() => {
        if (!satrec) return null;
        const t = inPass ? now : selectedPass?.tca;
        if (!t) return null;
        return getSubsatellitePoint(satrec, t);
    }, [satrec, inPass, now, selectedPass, nowTick]);

    const onRefreshTle = () => {
        setRefreshing(true);
        loadCatalog(true);
    };

    useEffect(() => {
        const closePicker = (e) => {
            if (!e.target.closest?.('.sat-picker')) setPickerOpen(false);
        };
        document.addEventListener('click', closePicker);
        return () => document.removeEventListener('click', closePicker);
    }, []);

    return (
        <div className="sat-tracker modern-container">
            <header className="sat-header">
                <h2 className="name-heading sat-title">
                    <Satellite size={22} aria-hidden />
                    Satellite Tracker
                </h2>
                <p className="sat-subtitle">
                    AOS / LOS pass predictions for amateur radio satellites — computed in your browser from daily TLE data.
                </p>
                {catalogUpdated && (
                    <div className="sat-tle-badge">
                        TLE updated{' '}
                        {new Date(catalogUpdated).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: 'Asia/Kolkata',
                        })}{' '}
                        IST
                    </div>
                )}
            </header>

            <div className="modern-card sat-toolbar">
                <div className="sat-field">
                    <label className="card-label" htmlFor="sat-search">
                        Satellite
                    </label>
                    <div className="sat-popular-chips">
                        {popular.map((s) => (
                            <button
                                key={s.NORAD_CAT_ID}
                                type="button"
                                className={`sat-chip${s.AMSAT_NAME === selectedSat?.AMSAT_NAME ? ' active' : ''}`}
                                onClick={() => {
                                    setSatName(s.AMSAT_NAME);
                                    setSelectedPassId(null);
                                }}
                            >
                                {s.AMSAT_NAME}
                            </button>
                        ))}
                    </div>
                    <div className="sat-picker">
                        <input
                            id="sat-search"
                            className="input-field"
                            placeholder={
                                selectedSat
                                    ? `${selectedSat.AMSAT_NAME} — ${selectedSat.OBJECT_NAME}`
                                    : 'Search satellites'
                            }
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPickerOpen(true);
                            }}
                            onFocus={() => setPickerOpen(true)}
                        />
                        <ChevronDown className="sat-picker-chevron" size={18} />
                        {pickerOpen && filteredSats.length > 0 && (
                            <ul className="sat-picker-list" role="listbox">
                                {filteredSats.slice(0, 40).map((s) => (
                                    <li key={s.NORAD_CAT_ID}>
                                        <button
                                            type="button"
                                            role="option"
                                            aria-selected={s.AMSAT_NAME === selectedSat?.AMSAT_NAME}
                                            onClick={() => {
                                                setSatName(s.AMSAT_NAME);
                                                setSearch('');
                                                setPickerOpen(false);
                                                setSelectedPassId(null);
                                            }}
                                        >
                                            <strong>{s.AMSAT_NAME}</strong>
                                            <span>{s.OBJECT_NAME}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>

                <div className="tabs-header sat-loc-tabs" role="tablist">
                    {[
                        ['station', 'Station'],
                        ['coords', 'Coordinates'],
                        ['grid', 'Grid square'],
                    ].map(([mode, label]) => (
                        <button
                            key={mode}
                            type="button"
                            role="tab"
                            aria-selected={locMode === mode}
                            className={`tab-btn${locMode === mode ? ' active' : ''}`}
                            onClick={() => setLocMode(mode)}
                        >
                            {label}
                        </button>
                    ))}
                    <button
                        type="button"
                        className="sat-geo-btn"
                        onClick={useGeolocation}
                        disabled={geoLoading}
                    >
                        <MapPin size={14} />
                        {geoLoading ? 'Locating…' : 'My location'}
                    </button>
                </div>

                {locMode === 'station' && (
                    <div className="input-row sat-loc-row">
                        <div className="input-group">
                            <label className="card-label" htmlFor="station-select">
                                Station preset
                            </label>
                            <select
                                id="station-select"
                                className="input-field"
                                value={stationId}
                                onChange={(e) => applyStation(e.target.value)}
                            >
                                {STATIONS.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name} ({s.grid})
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                )}

                {locMode === 'coords' && (
                    <div className="input-row sat-loc-row">
                        <div className="input-group">
                            <label className="card-label" htmlFor="obs-lat">
                                Latitude
                            </label>
                            <input
                                id="obs-lat"
                                className="input-field"
                                value={inputCoords.lat}
                                onChange={(e) => setInputCoords((p) => ({ ...p, lat: e.target.value }))}
                            />
                        </div>
                        <div className="input-group">
                            <label className="card-label" htmlFor="obs-lon">
                                Longitude
                            </label>
                            <input
                                id="obs-lon"
                                className="input-field"
                                value={inputCoords.lon}
                                onChange={(e) => setInputCoords((p) => ({ ...p, lon: e.target.value }))}
                            />
                        </div>
                        <button type="button" className="calc-button" onClick={applyCoords}>
                            Apply
                        </button>
                    </div>
                )}

                {locMode === 'grid' && (
                    <div className="input-row sat-loc-row">
                        <div className="input-group">
                            <label className="card-label" htmlFor="obs-grid">
                                Grid square
                            </label>
                            <input
                                id="obs-grid"
                                className="input-field"
                                value={inputGrid}
                                maxLength={6}
                                onChange={(e) => setInputGrid(formatGrid(e.target.value))}
                            />
                        </div>
                        <button type="button" className="calc-button" onClick={applyGrid}>
                            Apply
                        </button>
                    </div>
                )}

                {locError && <div className="error-text">{locError}</div>}

                <div className="sat-el-row">
                    <div className="input-group">
                        <label className="card-label" htmlFor="min-el">
                            Min elevation (°)
                        </label>
                        <input
                            id="min-el"
                            type="number"
                            min={0}
                            max={90}
                            className="input-field"
                            value={minEl}
                            onChange={(e) => setMinEl(Number(e.target.value))}
                        />
                    </div>
                    <div className="input-group">
                        <label className="card-label" htmlFor="max-el">
                            Max elevation (°)
                        </label>
                        <input
                            id="max-el"
                            type="number"
                            min={0}
                            max={90}
                            className="input-field"
                            value={maxEl}
                            onChange={(e) => setMaxEl(Number(e.target.value))}
                        />
                    </div>
                    <div className="sat-actions">
                        <button
                            type="button"
                            className="share-btn"
                            onClick={onRefreshTle}
                            disabled={refreshing}
                        >
                            {refreshing ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                            Refresh TLEs
                        </button>
                        <button type="button" className="share-btn" onClick={copyLink}>
                            {copied ? <Check size={14} /> : <Copy size={14} />}
                            {copied ? 'Copied' : 'Copy link'}
                        </button>
                        <button
                            type="button"
                            className="share-btn"
                            onClick={() => navigator.share?.({ title: 'Satellite Tracker', url: shareUrl }).catch(copyLink)}
                        >
                            <Share2 size={14} /> Share
                        </button>
                    </div>
                </div>
            </div>

            {catalogError && (
                <div className="modern-card sat-error-card">{catalogError}</div>
            )}

            <div
                className={`sat-next-banner${inPass ? ' in-pass' : ''}`}
                aria-live="polite"
            >
                {catalogLoading ? (
                    <span><Loader2 size={16} className="spin" /> Loading TLE catalog…</span>
                ) : inPass ? (
                    <>
                        <span className="sat-live-dot" />
                        Pass in progress — elevation {currentEl?.toFixed(1)}°
                        {nextPass.active && (
                            <> · LOS in {formatCountdown(nextPass.active.los)}</>
                        )}
                    </>
                ) : nextPass.upcoming ? (
                    <>
                        <Clock size={16} />
                        Next pass in {formatCountdown(nextPass.upcoming.aos)} · max {nextPass.upcoming.maxElevationDeg.toFixed(1)}° · {formatPassTime(nextPass.upcoming.aos, timeZone)}
                    </>
                ) : (
                    <>No passes in the next {PASS_DAYS} days at these settings.</>
                )}
            </div>

            <div className="sat-main-grid">
                <section className="modern-card sat-pass-panel" aria-busy={catalogLoading}>
                    <div className="sat-pass-toolbar">
                        <h3 className="sat-panel-title">Passes ({PASS_DAYS} days)</h3>
                        <div className="tabs-header sat-tz-tabs" role="group">
                            <button
                                type="button"
                                className={`tab-btn${timeZone === 'IST' ? ' active' : ''}`}
                                onClick={() => setTimeZone('IST')}
                            >
                                IST
                            </button>
                            <button
                                type="button"
                                className={`tab-btn${timeZone === 'UTC' ? ' active' : ''}`}
                                onClick={() => setTimeZone('UTC')}
                            >
                                UTC
                            </button>
                        </div>
                    </div>

                    {!catalogLoading && passesWithMeta.length === 0 && (
                        <p className="sat-empty">
                            No qualifying passes. Try lowering the minimum elevation or choose another satellite.
                        </p>
                    )}

                    <div className="sat-pass-table-wrap">
                        <table className="sat-pass-table">
                            <thead>
                                <tr>
                                    <th>AOS</th>
                                    <th>LOS</th>
                                    <th>Dur</th>
                                    <th>Max°</th>
                                    <th>Az</th>
                                    <th aria-label="Day or night at max elevation" />
                                </tr>
                            </thead>
                            <tbody>
                                {groupedPasses.map((group) => (
                                    <React.Fragment key={group.key}>
                                        <tr className="sat-day-row">
                                            <td colSpan={6}>{group.label}</td>
                                        </tr>
                                        {group.items.map((p) => (
                                            <tr
                                                key={p.id}
                                                className={selectedPassId === p.id ? 'selected' : ''}
                                                onClick={() => setSelectedPassId(p.id)}
                                                aria-selected={selectedPassId === p.id}
                                                tabIndex={0}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        setSelectedPassId(p.id);
                                                    }
                                                }}
                                            >
                                                <td className="mono">{formatPassTime(p.aos, timeZone)}</td>
                                                <td className="mono">{formatPassTime(p.los, timeZone)}</td>
                                                <td>{formatDuration(p.durationSec)}</td>
                                                <td>{p.maxElevationDeg.toFixed(1)}</td>
                                                <td className="mono">
                                                    {p.azimuthAosDeg.toFixed(0)}° / {p.azimuthTcaDeg.toFixed(0)}° /{' '}
                                                    {p.azimuthLosDeg.toFixed(0)}°
                                                </td>
                                                <td>
                                                    {p.nightAtTca ? (
                                                        <Moon size={14} aria-label="Night at max elevation" />
                                                    ) : (
                                                        <Sun size={14} aria-label="Daylight at max elevation" />
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </React.Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>

                <SatelliteMap
                    observer={observer}
                    trackData={selectedPass?.trackData}
                    selectedPass={selectedPass}
                    satellitePosition={satellitePosition}
                />
            </div>

            <div className="modern-card sat-help-card">
                <Info size={16} />
                <ul>
                    <li>
                        <strong>AOS</strong> (acquisition of signal) and <strong>LOS</strong> (loss of signal) use your minimum elevation as the horizon mask.
                    </li>
                    <li>Blue track segments meet the elevation filter; dashed grey is above the geometric horizon.</li>
                    <li>Times default to IST; switch to UTC for logging. Night icon at max elevation marks local darkness at your QTH.</li>
                </ul>
            </div>
        </div>
    );
}