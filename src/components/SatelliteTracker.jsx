import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Satellite,
    RefreshCw,
    MapPin,
    Copy,
    Share2,
    Check,
    Sun,
    Moon,
    Clock,
    ChevronDown,
    Loader2,
    Map as MapIcon,
    Radio,
    Settings2,
    ChevronUp,
    ChevronsDown,
    X,
} from 'lucide-react';
import SatelliteMap from './SatelliteMap';
import SatellitePolarPlot from './SatellitePolarPlot';
import SatelliteRadioPanel from './SatelliteRadioPanel';
import {
    fetchTransmitterCatalog,
    getRangeRateMps,
} from '../lib/satellite-doppler';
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
    sampleExtendedGroundTrack,
    sampleSkyPath,
    getSubsatellitePoint,
    getLookAngles,
    getCurrentElevation,
    sampleLiveGroundTrack,
} from '../lib/satellite-passes';
import { useDeviceCompass, useMediaQuery } from '../lib/use-device-compass';
import '../styles/satellite-tracker.css';

const STACK_SKY_MQ = '(max-width: 1099px)';

const PRIMARY_STATION = STATIONS.find((s) => s.isPrimary) || STATIONS[0];
const PREFS_KEY = 'vu35kb-sat-prefs';
const PASS_DAYS = 7;
/** Neutral default when no URL or saved coords — prompts visitors to set location. */
const NEUTRAL_OBSERVER = { lat: 20, lon: 0 };

const LOC_MODES = ['coords', 'grid', 'station'];

function resolveInitialLocation(url, prefs) {
    const hasUrlCoords =
        url.lat != null && !Number.isNaN(url.lat) && url.lon != null && !Number.isNaN(url.lon);
    if (hasUrlCoords) {
        return {
            locMode: LOC_MODES.includes(prefs.locMode) ? prefs.locMode : 'coords',
            coords: { lat: url.lat, lon: url.lon },
            stationId: prefs.stationId || PRIMARY_STATION.id,
        };
    }
    if (
        prefs.lat != null &&
        prefs.lon != null &&
        !Number.isNaN(prefs.lat) &&
        !Number.isNaN(prefs.lon)
    ) {
        return {
            locMode: LOC_MODES.includes(prefs.locMode) ? prefs.locMode : 'coords',
            coords: { lat: prefs.lat, lon: prefs.lon },
            stationId: prefs.stationId || PRIMARY_STATION.id,
        };
    }
    return {
        locMode: 'coords',
        coords: { ...NEUTRAL_OBSERVER },
        stationId: PRIMARY_STATION.id,
    };
}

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

/** Time only — day comes from the grouped row header in the pass table. */
function formatPassTimeShort(date, tz) {
    if (!date) return '--';
    if (tz === 'UTC') {
        return date.toISOString().slice(11, 16);
    }
    return date.toLocaleString('en-IN', {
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
    if (m > 0) return `${m}:${String(s).padStart(2, '0')}`;
    return `${s}s`;
}

/** Ham-friendly pass window for lists and hero (date when not “today”). */
function formatPassWindow(aos, los, tz) {
    const sameDay = dayKey(aos, tz) === dayKey(los, tz);
    const dayPart =
        sameDay && dayKey(aos, tz) === dayKey(new Date(), tz)
            ? ''
            : `${dayLabel(aos, tz)} · `;
    return `${dayPart}${formatPassTimeShort(aos, tz)} – ${formatPassTimeShort(los, tz)}`;
}

function PassAzimuth({ aos, tca, los, className = '' }) {
    return (
        <span className={`sat-az-strip mono ${className}`.trim()}>
            <span>
                <abbr title="Acquisition of signal">A</abbr> {aos.toFixed(0)}°
            </span>
            <span>
                <abbr title="Time of closest approach">T</abbr> {tca.toFixed(0)}°
            </span>
            <span>
                <abbr title="Loss of signal">L</abbr> {los.toFixed(0)}°
            </span>
        </span>
    );
}

function LiveMetricGrid({ lookNow, observerLabel }) {
    if (!lookNow) return null;
    return (
        <dl className="sat-metric-grid sat-metric-grid--live">
            <div className="sat-metric-cell">
                <dt>Elevation</dt>
                <dd className="mono">
                    {lookNow.elevationDeg >= 0 ? `${lookNow.elevationDeg.toFixed(1)}°` : 'Below horizon'}
                </dd>
            </div>
            <div className="sat-metric-cell">
                <dt>Azimuth</dt>
                <dd className="mono">{lookNow.azimuthDeg.toFixed(1)}°</dd>
            </div>
            <div className="sat-metric-cell">
                <dt>Range</dt>
                <dd className="mono">{lookNow.rangeKm != null ? `${lookNow.rangeKm.toFixed(0)} km` : '—'}</dd>
            </div>
            <div className="sat-metric-cell sat-metric-cell--wide">
                <dt>Observer</dt>
                <dd className="mono">{observerLabel}</dd>
            </div>
        </dl>
    );
}

function PassMetricGrid({ pass, timeZone }) {
    if (!pass) return null;
    return (
        <dl className="sat-metric-grid">
            <div className="sat-metric-cell">
                <dt>AOS</dt>
                <dd className="mono">{formatPassTime(pass.aos, timeZone)}</dd>
            </div>
            <div className="sat-metric-cell">
                <dt>TCA</dt>
                <dd className="mono">{formatPassTime(pass.tca, timeZone)}</dd>
            </div>
            <div className="sat-metric-cell">
                <dt>LOS</dt>
                <dd className="mono">{formatPassTime(pass.los, timeZone)}</dd>
            </div>
            <div className="sat-metric-cell">
                <dt>Max elev</dt>
                <dd className="mono">{pass.maxElevationDeg.toFixed(1)}°</dd>
            </div>
            <div className="sat-metric-cell">
                <dt>Duration</dt>
                <dd className="mono">{formatDuration(pass.durationSec)}</dd>
            </div>
            <div className="sat-metric-cell sat-metric-cell--wide">
                <dt>Azimuth (A / T / L)</dt>
                <dd>
                    <PassAzimuth aos={pass.azimuthAosDeg} tca={pass.azimuthTcaDeg} los={pass.azimuthLosDeg} />
                </dd>
            </div>
            <div className="sat-metric-cell sat-metric-cell--icon">
                <dt>TCA sky</dt>
                <dd className="sat-metric-sky">
                    {pass.nightAtTca ? (
                        <>
                            <Moon size={15} aria-hidden /> Night at peak
                        </>
                    ) : (
                        <>
                            <Sun size={15} aria-hidden /> Daylight at peak
                        </>
                    )}
                </dd>
            </div>
        </dl>
    );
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
    const trackData = sampleExtendedGroundTrack(
        satrec,
        pass.aos,
        pass.los,
        lat,
        lon,
        heightKm,
        minEl,
        { paddingOrbits: 0.45, stepSec: 10 },
    );
    const skyPath = sampleSkyPath(
        satrec,
        trackData.windowStart,
        trackData.windowEnd,
        lat,
        lon,
        heightKm,
        4,
    );
    const look = (t) => getLookAngles(satrec, lat, lon, heightKm, t);
    const pt = (t) => {
        const p = getSubsatellitePoint(satrec, t);
        return p ? [p.lat, p.lon] : null;
    };
    const sky = (t) => {
        const la = look(t);
        return la ? { azimuthDeg: la.azimuthDeg, elevationDeg: la.elevationDeg } : null;
    };
    return {
        ...pass,
        trackData,
        skyPath,
        skyMarkers: {
            aos: sky(pass.aos),
            tca: sky(pass.tca),
            los: sky(pass.los),
        },
        subsatellite: { aos: pt(pass.aos), tca: pt(pass.tca), los: pt(pass.los) },
    };
}

export default function SatelliteTracker() {
    const prefs = readPrefs();
    const url = parseUrlState();
    const initialLoc = useMemo(() => resolveInitialLocation(url, prefs), []);

    const [catalog, setCatalog] = useState([]);
    const [catalogUpdated, setCatalogUpdated] = useState(null);
    const [catalogLoading, setCatalogLoading] = useState(true);
    const [catalogError, setCatalogError] = useState('');
    const [txByNorad, setTxByNorad] = useState({});
    const [txSyncedAt, setTxSyncedAt] = useState(null);
    const [txLoading, setTxLoading] = useState(true);

    const [satName, setSatName] = useState(url.sat || prefs.satName || 'ISS');
    const [search, setSearch] = useState('');
    const [pickerOpen, setPickerOpen] = useState(false);

    const [locMode, setLocMode] = useState(initialLoc.locMode);
    const [stationId, setStationId] = useState(initialLoc.stationId);
    const [coords, setCoords] = useState(initialLoc.coords);
    const [inputCoords, setInputCoords] = useState({
        lat: String(initialLoc.coords.lat),
        lon: String(initialLoc.coords.lon),
    });
    const [inputGrid, setInputGrid] = useState(prefs.inputGrid || '');
    const [locError, setLocError] = useState('');
    const [geoLoading, setGeoLoading] = useState(false);

    const [minEl, setMinEl] = useState(url.minEl ?? prefs.minEl ?? 10);
    const [maxEl, setMaxEl] = useState(url.maxEl ?? prefs.maxEl ?? 90);
    const defaultTz =
        prefs.timeZone === 'IST' || prefs.timeZone === 'UTC'
            ? prefs.timeZone
            : typeof Intl !== 'undefined' &&
                Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Kolkata'
              ? 'IST'
              : 'UTC';
    const [timeZone, setTimeZone] = useState(defaultTz);

    const [selectedPassId, setSelectedPassId] = useState(null);
    const [mapTrackMode, setMapTrackMode] = useState(prefs.mapTrackMode === 'live' ? 'live' : 'pass');
    const [nowTick, setNowTick] = useState(Date.now());
    const passListRef = useRef(null);
    const selectedPassRowRef = useRef(null);
    const [copied, setCopied] = useState(false);
    const [passDetailOpen, setPassDetailOpen] = useState(false);
    const [setupOpen, setSetupOpen] = useState(false);
    const [radioModalOpen, setRadioModalOpen] = useState(false);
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
        let active = true;
        fetchTransmitterCatalog()
            .then((data) => {
                if (!active) return;
                setTxByNorad(data?.byNorad || {});
                setTxSyncedAt(data?.syncedAt || null);
            })
            .catch(() => {
                /* optional enrichment */
            })
            .finally(() => {
                if (active) setTxLoading(false);
            });
        return () => {
            active = false;
        };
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
        () => ({
            lat: coords.lat,
            lon: coords.lon,
            heightKm: Number.isFinite(coords.altitudeM) ? coords.altitudeM / 1000 : 0,
        }),
        [coords.lat, coords.lon, coords.altitudeM],
    );

    const passes = useMemo(() => {
        if (!satrec) return [];
        const start = new Date(nowTick);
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
            passes
                .filter((p) => p.los.getTime() > nowTick)
                .map((p, i) => ({
                    ...p,
                    id: `${p.aos.getTime()}-${i}`,
                    nightAtTca: isNightAt(observer.lat, observer.lon, p.tca),
                })),
        [passes, observer.lat, observer.lon, nowTick],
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

    useEffect(() => {
        const ms = mapTrackMode === 'live' || inPass ? 2000 : 30000;
        const id = setInterval(() => setNowTick(Date.now()), ms);
        setNowTick(Date.now());
        return () => clearInterval(id);
    }, [mapTrackMode, inPass]);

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
                locMode,
                stationId,
                timeZone,
                inputGrid,
                mapTrackMode,
            });
        }
    }, [selectedSat, coords, minEl, maxEl, locMode, stationId, timeZone, inputGrid, mapTrackMode]);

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
        setLocMode('station');
    };

    const observerLabel = `${coords.lat.toFixed(4)}°, ${coords.lon.toFixed(4)}°${
        Number.isFinite(coords.altitudeM) && coords.altitudeM !== 0
            ? ` · ${Math.round(coords.altitudeM)}m`
            : ''
    }`;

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
                const altitudeM =
                    typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
                        ? pos.coords.altitude
                        : 0;
                setCoords({ lat, lon, altitudeM });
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
        if (mapTrackMode === 'live' || inPass) {
            return getSubsatellitePoint(satrec, now);
        }
        if (selectedPass?.tca) {
            return getSubsatellitePoint(satrec, selectedPass.tca);
        }
        return null;
    }, [satrec, mapTrackMode, inPass, now, selectedPass, nowTick]);

    const liveTrackData = useMemo(() => {
        if (!satrec || mapTrackMode !== 'live') return null;
        return sampleLiveGroundTrack(satrec, now);
    }, [satrec, mapTrackMode, now, nowTick]);

    const lookNow = useMemo(() => {
        if (!satrec) return null;
        return getLookAngles(satrec, observer.lat, observer.lon, observer.heightKm, now);
    }, [satrec, observer, now, nowTick]);

    const liveRangeRate = useMemo(() => {
        if (!satrec || (mapTrackMode !== 'live' && !inPass)) return null;
        return getRangeRateMps(satrec, observer.lat, observer.lon, observer.heightKm, now);
    }, [satrec, observer, now, nowTick, mapTrackMode, inPass]);

    const selectedTransmitters = useMemo(() => {
        if (!selectedSat?.NORAD_CAT_ID) return [];
        return txByNorad[String(selectedSat.NORAD_CAT_ID)] || [];
    }, [selectedSat, txByNorad]);

    const polarLive = useMemo(() => {
        if (!lookNow || lookNow.elevationDeg < 0) return null;
        if (mapTrackMode === 'live' || inPass) {
            return { azimuthDeg: lookNow.azimuthDeg, elevationDeg: lookNow.elevationDeg };
        }
        return null;
    }, [lookNow, mapTrackMode, inPass]);

    const nextPassId = nextPass.upcoming?.id ?? null;
    const activePassId = nextPass.active?.id ?? null;

    const selectedPassIndex = useMemo(
        () => passesWithMeta.findIndex((p) => p.id === selectedPassId),
        [passesWithMeta, selectedPassId],
    );

    const selectPassByIndex = useCallback(
        (index) => {
            const pass = passesWithMeta[index];
            if (!pass) return;
            setSelectedPassId(pass.id);
            setMapTrackMode('pass');
        },
        [passesWithMeta],
    );

    const goPrevPass = useCallback(() => {
        if (selectedPassIndex <= 0) return;
        selectPassByIndex(selectedPassIndex - 1);
    }, [selectedPassIndex, selectPassByIndex]);

    const goNextPass = useCallback(() => {
        if (selectedPassIndex < 0 || selectedPassIndex >= passesWithMeta.length - 1) return;
        selectPassByIndex(selectedPassIndex + 1);
    }, [selectedPassIndex, passesWithMeta.length, selectPassByIndex]);

    const jumpToNextPass = useCallback(() => {
        if (!nextPassId) return;
        setSelectedPassId(nextPassId);
        setMapTrackMode('pass');
    }, [nextPassId]);

    const jumpToActivePass = useCallback(() => {
        if (!activePassId) return;
        setSelectedPassId(activePassId);
        setMapTrackMode('pass');
    }, [activePassId]);

    const hasMountedRef = useRef(false);

    useEffect(() => {
        if (!hasMountedRef.current) {
            hasMountedRef.current = true;
            return;
        }
        const row = selectedPassRowRef.current;
        const container = passListRef.current;
        if (!selectedPassId || !row || !container) return;
        const cRect = container.getBoundingClientRect();
        const rRect = row.getBoundingClientRect();
        const headerPad = 48;
        if (rRect.top < cRect.top + headerPad) {
            container.scrollTop -= cRect.top + headerPad - rRect.top;
        } else if (rRect.bottom > cRect.bottom - 8) {
            container.scrollTop += rRect.bottom - (cRect.bottom - 8);
        }
    }, [selectedPassId, satName]);

    const onPassListKeyDown = (e) => {
        if (!passesWithMeta.length) return;
        const idx = selectedPassIndex >= 0 ? selectedPassIndex : 0;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            selectPassByIndex(Math.min(passesWithMeta.length - 1, idx + 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectPassByIndex(Math.max(0, idx - 1));
        } else if (e.key === 'Home') {
            e.preventDefault();
            selectPassByIndex(0);
        } else if (e.key === 'End') {
            e.preventDefault();
            selectPassByIndex(passesWithMeta.length - 1);
        } else if (e.key === 'PageDown') {
            e.preventDefault();
            selectPassByIndex(Math.min(passesWithMeta.length - 1, idx + 5));
        } else if (e.key === 'PageUp') {
            e.preventDefault();
            selectPassByIndex(Math.max(0, idx - 5));
        }
    };

    const mapPassCaption = useMemo(() => {
        if (mapTrackMode === 'live' && selectedSat && satellitePosition) {
            const elStr = lookNow?.elevationDeg != null ? `${lookNow.elevationDeg.toFixed(1)}°` : '—';
            const azStr = lookNow?.azimuthDeg != null ? `${lookNow.azimuthDeg.toFixed(0)}°` : '—';
            return {
                mode: 'live',
                sat: selectedSat.AMSAT_NAME,
                window: `Sub-sat ${satellitePosition.lat.toFixed(2)}°, ${satellitePosition.lon.toFixed(2)}°`,
                max:
                    satellitePosition.heightKm != null
                        ? `${satellitePosition.heightKm.toFixed(0)} km alt`
                        : '',
                dur: `Now ${elStr} el · ${azStr} az`,
            };
        }
        if (!selectedPass || !selectedSat) return null;
        return {
            mode: 'pass',
            sat: selectedSat.AMSAT_NAME,
            window: formatPassWindow(selectedPass.aos, selectedPass.los, timeZone),
            max: `${selectedPass.maxElevationDeg.toFixed(1)}° max`,
            dur: `TCA ${formatPassTimeShort(selectedPass.tca, timeZone)} · ${formatDuration(selectedPass.durationSec)}`,
            detail: `Az A ${selectedPass.azimuthAosDeg.toFixed(0)}° · T ${selectedPass.azimuthTcaDeg.toFixed(0)}° · L ${selectedPass.azimuthLosDeg.toFixed(0)}°`,
        };
    }, [mapTrackMode, selectedPass, selectedSat, timeZone, satellitePosition, lookNow]);

    const displayPass = useMemo(() => {
        if (mapTrackMode === 'pass' && selectedPass) return selectedPass;
        if (inPass && nextPass.active) return nextPass.active;
        return null;
    }, [mapTrackMode, selectedPass, inPass, nextPass.active]);

    const stackSkyPanel = useMediaQuery(STACK_SKY_MQ);
    const compass = useDeviceCompass();

    const polarPlot = (
        <SatellitePolarPlot
            skyPath={selectedPass?.skyPath || []}
            minElevationDeg={Number(minEl) || 0}
            aos={selectedPass?.skyMarkers?.aos}
            tca={selectedPass?.skyMarkers?.tca}
            los={selectedPass?.skyMarkers?.los}
            live={polarLive}
            label={selectedSat ? selectedSat.AMSAT_NAME : 'Sky track'}
            deviceHeadingDeg={compass.heading}
            compassActive={compass.active}
            compassSupported={compass.supported}
            compassError={compass.error}
            onToggleCompass={compass.toggle}
            variant={stackSkyPanel ? 'stacked' : 'default'}
        />
    );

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

    useEffect(() => {
        if (!setupOpen) return;
        const onKey = (e) => {
            if (e.key === 'Escape') setSetupOpen(false);
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [setupOpen]);

    const maskLabel = `${Number(minEl) || 0}°–${Number(maxEl) || 90}°`;

    return (
        <div className="sat-tracker">
            <header className="sat-bar">
                <div className="sat-bar-top">
                    <div className="sat-bar-brand">
                        <span className="sat-bar-brand-icon" aria-hidden>
                            <Satellite size={19} />
                        </span>
                        <span className="sat-bar-brand-text">
                            <strong>HAM Satellite Tracker</strong>
                            <small>Amateur radio birds · FM · APRS · SSTV · Doppler</small>
                        </span>
                    </div>
                    <div className="sat-bar-actions">
                        <button
                            type="button"
                            className="sat-ctrl-btn sat-ctrl-btn--qth"
                            onClick={() => setSetupOpen(true)}
                            title="Edit observer location and elevation mask"
                        >
                            <MapPin size={14} aria-hidden />
                            <span className="mono">{observerLabel}</span>
                            <span className="sat-ctrl-sep" aria-hidden>·</span>
                            <span className="mono sat-ctrl-mask">{maskLabel}</span>
                        </button>
                        <div className="sat-seg" role="group" aria-label="Time zone">
                            <button
                                type="button"
                                className={timeZone === 'UTC' ? 'active' : ''}
                                onClick={() => setTimeZone('UTC')}
                            >
                                UTC
                            </button>
                            <button
                                type="button"
                                className={timeZone === 'IST' ? 'active' : ''}
                                onClick={() => setTimeZone('IST')}
                            >
                                IST
                            </button>
                        </div>
                        <div className="sat-bar-icon-group">
                            <button
                                type="button"
                                className="sat-ctrl-btn sat-ctrl-btn--icon"
                                onClick={copyLink}
                                title="Copy link"
                                aria-label={copied ? 'Link copied' : 'Copy share link'}
                            >
                                {copied ? <Check size={15} /> : <Copy size={15} />}
                            </button>
                            <button
                                type="button"
                                className="sat-ctrl-btn sat-ctrl-btn--icon"
                                onClick={onRefreshTle}
                                disabled={refreshing}
                                title="Refresh TLEs"
                                aria-label="Refresh TLE catalog"
                            >
                                {refreshing ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
                            </button>
                            <button
                                type="button"
                                className="sat-ctrl-btn sat-ctrl-btn--accent"
                                onClick={() => setSetupOpen(true)}
                                title="Configure observer QTH and elevation mask"
                                aria-label="Observer and elevation settings"
                            >
                                <Settings2 size={14} aria-hidden />
                                <span>Settings</span>
                            </button>
                        </div>
                    </div>
                </div>
                <div className="sat-bar-sats">
                    <div className="sat-bar-chips" aria-label="Popular satellites">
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
                    <div className="sat-picker sat-bar-search">
                        <label className="visually-hidden" htmlFor="sat-search">
                            Search satellites
                        </label>
                        <input
                            id="sat-search"
                            className="input-field"
                            placeholder={selectedSat ? `Search (${selectedSat.AMSAT_NAME})…` : 'Search satellite…'}
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPickerOpen(true);
                            }}
                            onFocus={() => setPickerOpen(true)}
                        />
                        <ChevronDown className="sat-picker-chevron" size={16} aria-hidden />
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
            </header>

            <div
                className={`sat-ribbon${inPass ? ' sat-ribbon--live' : ''}${!inPass && nextPass.upcoming ? ' sat-ribbon--next' : ''}`}
                aria-live="polite"
                role="status"
            >
                <span className="sat-ribbon-tag">
                    {selectedSat?.AMSAT_NAME || 'Satellite'} · {maskLabel}
                </span>
                {catalogLoading ? (
                    <span>
                        <Loader2 size={14} className="spin" aria-hidden /> Loading TLEs…
                    </span>
                ) : inPass && nextPass.active ? (
                    <>
                        <span className="sat-live-dot" aria-hidden />
                        <span className="sat-ribbon-window">
                            {formatPassWindow(nextPass.active.aos, nextPass.active.los, timeZone)}
                        </span>
                        <span className="sat-ribbon-meta">
                            {currentEl?.toFixed(1)}° now · LOS in {formatCountdown(nextPass.active.los)}
                        </span>
                    </>
                ) : nextPass.upcoming ? (
                    <>
                        <Clock size={14} aria-hidden />
                        <span className="sat-ribbon-window">
                            {formatPassWindow(nextPass.upcoming.aos, nextPass.upcoming.los, timeZone)}
                        </span>
                        <span className="sat-ribbon-meta">
                            Starts in {formatCountdown(nextPass.upcoming.aos)} · TCA{' '}
                            {formatPassTimeShort(nextPass.upcoming.tca, timeZone)} ·{' '}
                            {nextPass.upcoming.maxElevationDeg.toFixed(1)}° max
                        </span>
                    </>
                ) : (
                    <span className="sat-ribbon-meta">
                        No passes in the next {PASS_DAYS} days — lower min elevation or change satellite.
                    </span>
                )}
                {catalogUpdated && (
                    <span className="sat-ribbon-tle">
                        TLE {new Date(catalogUpdated).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: 'Asia/Kolkata',
                        })}
                    </span>
                )}
            </div>

            {catalogError && <div className="sat-error-card">{catalogError}</div>}

            <div className="sat-shell">
                <section className="sat-schedule" aria-busy={catalogLoading}>
                    <header className="sat-schedule-head">
                        <div className="sat-schedule-title">
                            <h2>Passes</h2>
                            <span className="sat-schedule-meta">
                                {passesWithMeta.length > 0 && selectedPassIndex >= 0 ? (
                                    <span className="mono">
                                        {selectedPassIndex + 1}/{passesWithMeta.length}
                                    </span>
                                ) : null}
                                {passesWithMeta.length > 0 && selectedPassIndex >= 0 ? ' · ' : ''}
                                <span className="mono">{timeZone}</span>
                            </span>
                        </div>
                        {passesWithMeta.length > 0 && (
                            <nav className="sat-pass-nav" aria-label="Pass list navigation">
                                <button
                                    type="button"
                                    className="sat-pass-nav-btn"
                                    onClick={goPrevPass}
                                    disabled={selectedPassIndex <= 0}
                                    title="Previous pass (↑)"
                                    aria-label="Previous pass"
                                >
                                    <ChevronUp size={15} aria-hidden />
                                </button>
                                <button
                                    type="button"
                                    className="sat-pass-nav-btn"
                                    onClick={goNextPass}
                                    disabled={
                                        selectedPassIndex < 0 ||
                                        selectedPassIndex >= passesWithMeta.length - 1
                                    }
                                    title="Next pass (↓)"
                                    aria-label="Next pass"
                                >
                                    <ChevronDown size={15} aria-hidden />
                                </button>
                                {nextPassId && nextPassId !== selectedPassId && (
                                    <button
                                        type="button"
                                        className="sat-pass-nav-btn sat-pass-nav-btn--accent"
                                        onClick={jumpToNextPass}
                                    >
                                        <ChevronsDown size={14} aria-hidden />
                                        Next
                                    </button>
                                )}
                                {activePassId && activePassId !== selectedPassId && (
                                    <button
                                        type="button"
                                        className="sat-pass-nav-btn sat-pass-nav-btn--live"
                                        onClick={jumpToActivePass}
                                    >
                                        Now
                                    </button>
                                )}
                            </nav>
                        )}
                    </header>

                    {(displayPass || (mapTrackMode === 'live' && lookNow)) && (
                        <details
                            className="sat-detail"
                            open={passDetailOpen}
                            onToggle={(e) => setPassDetailOpen(e.currentTarget.open)}
                        >
                            <summary>
                                <span className="sat-detail-summary-text">
                                    {mapTrackMode === 'live'
                                        ? 'Live look angles'
                                        : displayPass
                                          ? `Pass details · ${formatPassWindow(displayPass.aos, displayPass.los, timeZone)}`
                                          : 'Pass details'}
                                </span>
                                <ChevronDown size={14} className="sat-detail-chevron" aria-hidden />
                            </summary>
                            {mapTrackMode === 'live' && lookNow ? (
                                <LiveMetricGrid lookNow={lookNow} observerLabel={observerLabel} />
                            ) : (
                                <PassMetricGrid pass={displayPass} timeZone={timeZone} />
                            )}
                        </details>
                    )}

                    {catalogLoading && (
                        <p className="sat-loading">
                            <Loader2 size={14} className="spin" aria-hidden /> Computing passes…
                        </p>
                    )}

                    {!catalogLoading && passesWithMeta.length === 0 && (
                        <p className="sat-empty">No passes match this mask. Adjust elevation or satellite above.</p>
                    )}

                    <div className="sat-pass-scroll" ref={passListRef}>
                        <div
                            role="listbox"
                            tabIndex={0}
                            aria-label="Satellite passes"
                            aria-activedescendant={
                                selectedPassId ? `sat-pass-opt-${selectedPassId}` : undefined
                            }
                            onKeyDown={onPassListKeyDown}
                            className="sat-pass-listbox sat-pass-table"
                        >
                            <div className="sat-pass-thead" aria-hidden="true">
                                <span className="sat-pass-col-mark" />
                                <span className="sat-pass-col-max">Max</span>
                                <span className="sat-pass-col-time">AOS</span>
                                <span className="sat-pass-col-time">LOS</span>
                                <span className="sat-pass-col-time sat-pass-col-tca">TCA</span>
                                <span className="sat-pass-col-dur">Dur</span>
                                <span className="sat-pass-col-az" title="Azimuth AOS / TCA / LOS">
                                    Az
                                </span>
                                <span className="sat-pass-col-sky" />
                            </div>
                            {groupedPasses.map((group) => (
                                <React.Fragment key={group.key}>
                                    <div className="sat-pass-day">{group.label}</div>
                                    {group.items.map((p) => {
                                        const rowClass = [
                                            'sat-pass-row',
                                            selectedPassId === p.id ? 'selected' : '',
                                            p.id === nextPassId ? 'sat-pass-next' : '',
                                            p.id === activePassId ? 'sat-pass-active' : '',
                                        ]
                                            .filter(Boolean)
                                            .join(' ');
                                        const azCompact = `${p.azimuthAosDeg.toFixed(0)}/${p.azimuthTcaDeg.toFixed(0)}/${p.azimuthLosDeg.toFixed(0)}`;
                                        const label = `${p.maxElevationDeg.toFixed(1)}° max, ${formatPassWindow(p.aos, p.los, timeZone)}, az ${azCompact}`;
                                        return (
                                            <button
                                                key={p.id}
                                                id={`sat-pass-opt-${p.id}`}
                                                type="button"
                                                role="option"
                                                ref={
                                                    selectedPassId === p.id ? selectedPassRowRef : undefined
                                                }
                                                className={rowClass}
                                                onClick={() => {
                                                    setSelectedPassId(p.id);
                                                    setMapTrackMode('pass');
                                                }}
                                                aria-selected={selectedPassId === p.id}
                                                aria-label={label}
                                                title={label}
                                            >
                                                <span className="sat-pass-col-mark">
                                                    {p.id === nextPassId && (
                                                        <span className="sat-pass-mark sat-pass-mark--next">
                                                            N
                                                        </span>
                                                    )}
                                                    {p.id === activePassId && (
                                                        <span className="sat-pass-mark sat-pass-mark--now">
                                                            ●
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="sat-pass-col-max mono">
                                                    {p.maxElevationDeg.toFixed(0)}°
                                                </span>
                                                <span className="sat-pass-col-time mono">
                                                    {formatPassTimeShort(p.aos, timeZone)}
                                                </span>
                                                <span className="sat-pass-col-time mono">
                                                    {formatPassTimeShort(p.los, timeZone)}
                                                </span>
                                                <span className="sat-pass-col-time sat-pass-col-tca mono">
                                                    {formatPassTimeShort(p.tca, timeZone)}
                                                </span>
                                                <span className="sat-pass-col-dur mono">
                                                    {formatDuration(p.durationSec)}
                                                </span>
                                                <span className="sat-pass-col-az mono">{azCompact}</span>
                                                <span className="sat-pass-col-sky">
                                                    {p.nightAtTca ? (
                                                        <Moon size={12} aria-label="Night at TCA" />
                                                    ) : (
                                                        <Sun size={12} aria-label="Daylight at TCA" />
                                                    )}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </React.Fragment>
                            ))}
                        </div>
                    </div>
                </section>

                <main className="sat-map-pane">
                    <SatelliteRadioPanel
                        satName={selectedSat?.AMSAT_NAME || satName}
                        noradId={selectedSat?.NORAD_CAT_ID}
                        transmitters={selectedTransmitters}
                        txSyncedAt={txSyncedAt}
                        txLoading={txLoading}
                        satrec={satrec}
                        observer={observer}
                        selectedPass={selectedPass}
                        mapTrackMode={mapTrackMode}
                        inPass={inPass}
                        liveRangeRateMps={liveRangeRate?.rangeRateMps ?? null}
                        modalOpen={radioModalOpen}
                        onOpenModal={() => setRadioModalOpen(true)}
                        onCloseModal={() => setRadioModalOpen(false)}
                    />
                    <header className="sat-map-head">
                        <div>
                            <h2>{mapTrackMode === 'live' ? 'Live ground track' : 'Pass ground track'}</h2>
                            <p className="mono">{observerLabel}</p>
                        </div>
                        <div
                            className="sat-seg sat-seg--map"
                            role="tablist"
                            aria-label="Map display mode"
                        >
                            <button
                                type="button"
                                role="tab"
                                id="sat-view-pass"
                                aria-selected={mapTrackMode === 'pass'}
                                aria-controls="sat-visual-panel"
                                className={mapTrackMode === 'pass' ? 'active' : ''}
                                onClick={() => setMapTrackMode('pass')}
                            >
                                <MapIcon size={15} aria-hidden /> Pass
                            </button>
                            <button
                                type="button"
                                role="tab"
                                id="sat-view-live"
                                aria-selected={mapTrackMode === 'live'}
                                aria-controls="sat-visual-panel"
                                className={mapTrackMode === 'live' ? 'active' : ''}
                                onClick={() => setMapTrackMode('live')}
                            >
                                <Radio size={15} aria-hidden /> Live
                            </button>
                        </div>
                    </header>
                    <div className="sat-map-frame" id="sat-visual-panel" role="tabpanel">
                        <SatelliteMap
                            observer={observer}
                            trackData={mapTrackMode === 'pass' ? selectedPass?.trackData : null}
                            selectedPass={selectedPass}
                            satellitePosition={satellitePosition}
                            satName={selectedSat?.AMSAT_NAME || satName}
                            liveTrackData={liveTrackData}
                            mapTrackMode={mapTrackMode}
                            fitKey={mapTrackMode === 'pass' ? selectedPassId : null}
                            passCaption={mapPassCaption}
                            polarSlot={
                                stackSkyPanel ? null : (
                                    <div className="sat-polar-overlay">{polarPlot}</div>
                                )
                            }
                        />
                    </div>
                    {stackSkyPanel && (
                        <section className="sat-sky-below" aria-label="Sky plot">
                            <h3>Sky plot · compass</h3>
                            {polarPlot}
                        </section>
                    )}
                </main>
            </div>

            {setupOpen && (
                <div
                    className="sat-modal-backdrop"
                    role="presentation"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) setSetupOpen(false);
                    }}
                >
                    <div
                        className="sat-modal sat-modal--narrow"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="sat-setup-modal-title"
                    >
                        <header className="sat-modal-head">
                            <div className="sat-modal-title-wrap">
                                <Settings2 size={18} aria-hidden />
                                <div>
                                    <h2 id="sat-setup-modal-title">Observer &amp; Pass Filters</h2>
                                    <p className="mono">{observerLabel} · Mask {maskLabel}</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                className="sat-ctrl-btn sat-ctrl-btn--icon"
                                onClick={() => setSetupOpen(false)}
                                aria-label="Close observer settings"
                            >
                                <X size={16} />
                            </button>
                        </header>
                        <div className="sat-modal-body sat-setup-modal-body">
                            <div className="sat-field-block">
                                <div className="sat-field-head">
                                    <h3 className="sat-field-title">Observer QTH</h3>
                                    <button
                                        type="button"
                                        className="sat-ctrl-btn sat-ctrl-btn--primary"
                                        onClick={useGeolocation}
                                        disabled={geoLoading}
                                    >
                                        <MapPin size={14} />
                                        {geoLoading ? 'Locating…' : 'Use GPS'}
                                    </button>
                                </div>
                                <div
                                    className="tabs-header sat-loc-tabs"
                                    role="tablist"
                                    aria-label="Location input method"
                                >
                                    {[
                                        ['coords', 'Coords'],
                                        ['grid', 'Grid'],
                                        ['station', 'Station'],
                                    ].map(([mode, label]) => (
                                        <button
                                            key={mode}
                                            type="button"
                                            role="tab"
                                            aria-selected={locMode === mode}
                                            className={`tab-btn${locMode === mode ? ' active' : ''}`}
                                            onClick={() => {
                                                setLocMode(mode);
                                                if (mode === 'station') applyStation(stationId);
                                            }}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>

                                {locMode === 'coords' && (
                                    <div className="sat-coords-form">
                                        <div className="sat-coords-grid">
                                            <div className="input-group">
                                                <label className="card-label" htmlFor="obs-lat">
                                                    Latitude
                                                </label>
                                                <input
                                                    id="obs-lat"
                                                    className="input-field"
                                                    inputMode="decimal"
                                                    placeholder="12.97"
                                                    value={inputCoords.lat}
                                                    onChange={(e) =>
                                                        setInputCoords((p) => ({ ...p, lat: e.target.value }))
                                                    }
                                                />
                                            </div>
                                            <div className="input-group">
                                                <label className="card-label" htmlFor="obs-lon">
                                                    Longitude
                                                </label>
                                                <input
                                                    id="obs-lon"
                                                    className="input-field"
                                                    inputMode="decimal"
                                                    placeholder="77.59"
                                                    value={inputCoords.lon}
                                                    onChange={(e) =>
                                                        setInputCoords((p) => ({ ...p, lon: e.target.value }))
                                                    }
                                                />
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className="sat-ctrl-btn sat-ctrl-btn--primary"
                                            onClick={applyCoords}
                                        >
                                            Apply coordinates
                                        </button>
                                    </div>
                                )}

                                {locMode === 'grid' && (
                                    <div className="sat-coords-form">
                                        <div className="input-group">
                                            <label className="card-label" htmlFor="obs-grid">
                                                Maidenhead grid
                                            </label>
                                            <input
                                                id="obs-grid"
                                                className="input-field"
                                                placeholder="e.g. MK68"
                                                value={inputGrid}
                                                maxLength={6}
                                                onChange={(e) => setInputGrid(formatGrid(e.target.value))}
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            className="sat-ctrl-btn sat-ctrl-btn--primary"
                                            onClick={applyGrid}
                                        >
                                            Apply grid
                                        </button>
                                    </div>
                                )}

                                {locMode === 'station' && (
                                    <div className="input-group">
                                        <label className="card-label" htmlFor="station-select">
                                            Station on this site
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
                                )}

                                {locError && <div className="error-text">{locError}</div>}
                            </div>

                            <div className="sat-field-block">
                                <h3 className="sat-field-title">Elevation mask (°)</h3>
                                <div className="sat-mask-row">
                                    <div className="input-group">
                                        <label className="card-label" htmlFor="min-el">
                                            Minimum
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
                                            Maximum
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
                                </div>
                            </div>

                            <div className="sat-modal-foot">
                                <button type="button" className="sat-ctrl-btn" onClick={copyLink}>
                                    {copied ? <Check size={14} /> : <Copy size={14} />}
                                    {copied ? 'Copied' : 'Copy link'}
                                </button>
                                <button
                                    type="button"
                                    className="sat-ctrl-btn"
                                    onClick={() =>
                                        navigator
                                            .share?.({ title: 'HAM Satellite Tracker', url: shareUrl })
                                            .catch(copyLink)
                                    }
                                >
                                    <Share2 size={14} /> Share
                                </button>
                                <button
                                    type="button"
                                    className="sat-ctrl-btn sat-ctrl-btn--primary sat-modal-done"
                                    onClick={() => setSetupOpen(false)}
                                >
                                    Done
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}