import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    MapContainer,
    TileLayer,
    Marker,
    Polyline,
    Polygon,
    Popup,
    useMap,
    ZoomControl,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, LocateFixed, Globe } from 'lucide-react';
import { nightPolygonCoords } from '../lib/satellite-terminator';
import {
    SAT_MAP_MIN_ZOOM,
    SAT_MAP_MAX_ZOOM,
    SAT_MAP_MAX_BOUNDS,
    SAT_IMAGERY_URL,
    SAT_LABELS_URL,
    SAT_MAP_ATTRIBUTION,
} from '../lib/satellite-map-config';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
    iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

const observerIcon = new L.Icon({
    iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
    iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
});

function makeDotIcon(color, size = 14) {
    return L.divIcon({
        className: 'sat-map-dot-icon',
        html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.35)"></span>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
    });
}

const aosIcon = makeDotIcon('#22c55e', 12);
const tcaIcon = makeDotIcon('#eab308', 14);
const losIcon = makeDotIcon('#ef4444', 12);

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function makeSatelliteIcon(label) {
    const safeLabel = escapeHtml((label || 'SAT').slice(0, 18));
    return L.divIcon({
        className: 'sat-marker-icon',
        html: `<div class="sat-marker-badge"><span class="sat-marker-glyph"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 7 9 3 5 7l4 4"/><path d="m17 11 4 4-4 4-4-4"/><path d="m8 12 4 4 6-6-4-4Z"/><path d="m16 8 3-3"/><path d="M9 15a6 6 0 0 0 6-6"/></svg></span><span class="sat-marker-name">${safeLabel}</span></div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
    });
}

function NightOverlay() {
    const [coords, setCoords] = useState(() => nightPolygonCoords(new Date()));
    useEffect(() => {
        const tick = () => setCoords(nightPolygonCoords(new Date()));
        tick();
        const id = setInterval(tick, 60000);
        return () => clearInterval(id);
    }, []);
    return (
        <Polygon
            positions={coords}
            pathOptions={{
                color: 'transparent',
                fillColor: '#1e1b4b',
                fillOpacity: 0.22,
                weight: 0,
            }}
        />
    );
}

function boundsSpanDeg(bounds) {
    const ne = bounds.getNorthEast();
    const sw = bounds.getSouthWest();
    return Math.max(Math.abs(ne.lat - sw.lat), Math.abs(ne.lng - sw.lng));
}

function fitToSegments(map, segments, observer) {
    const flat = (segments || []).flat();
    const points = [...flat, [observer.lat, observer.lon]];
    if (points.length < 2) {
        map.setView([observer.lat, observer.lon], 5, { animate: true });
        return;
    }
    const bounds = L.latLngBounds(points);
    const span = boundsSpanDeg(bounds);
    const maxZoom = span > 80 ? 4 : span > 40 ? 5 : 8;
    const pad = span > 80 ? 0.08 : 0.18;
    map.fitBounds(bounds.pad(pad), {
        animate: true,
        maxZoom: Math.max(SAT_MAP_MIN_ZOOM, maxZoom),
    });
}

function FitPass({ fitKey, segments, observer }) {
    const map = useMap();
    useEffect(() => {
        if (!fitKey) return;
        fitToSegments(map, segments, observer);
    }, [fitKey, map, observer.lat, observer.lon, segments]);
    return null;
}

function MapResize({ containerRef }) {
    const map = useMap();
    useEffect(() => {
        const el = containerRef?.current;
        if (!el) return;
        const ro = new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [map, containerRef]);
    return null;
}

function MapFloatingActions({ fitSegments, observer, onMount }) {
    const map = useMap();
    useEffect(() => {
        onMount({
            fitPass: () => fitToSegments(map, fitSegments, observer),
            fitFullTrack: () => map.setView([observer.lat * 0.25, observer.lon], 1.5, { animate: true }),
            home: () => map.setView([observer.lat, observer.lon], 6, { animate: true }),
        });
        return () => onMount(null);
    }, [map, fitSegments, observer, onMount]);
    return null;
}

function FollowSatellite({ enabled, lat, lon }) {
    const map = useMap();
    useEffect(() => {
        if (!enabled || lat == null || lon == null) return;
        map.setView(L.latLng(lat, lon).wrap(), map.getZoom(), { animate: true });
    }, [enabled, lat, lon, map]);
    return null;
}

function TrackSegments({ segments, pathOptions, keyPrefix }) {
    if (!segments?.length) return null;
    const opts = { noWrap: true, ...pathOptions };
    return segments.map((positions, idx) => (
        <Polyline key={`${keyPrefix}-${idx}`} positions={positions} pathOptions={opts} />
    ));
}

function MapConstraints() {
    const map = useMap();
    useEffect(() => {
        map.setMinZoom(SAT_MAP_MIN_ZOOM);
        map.setMaxZoom(SAT_MAP_MAX_ZOOM);
        map.setMaxBounds(SAT_MAP_MAX_BOUNDS);
        map.options.maxBoundsViscosity = 0.6;
    }, [map]);
    return null;
}

/** Labels above night shade, below tracks and markers. */
function PlaceLabelsPane() {
    const map = useMap();
    const paneName = 'satLabelsPane';
    if (!map.getPane(paneName)) {
        map.createPane(paneName);
        const pane = map.getPane(paneName);
        pane.style.zIndex = '435';
        pane.style.pointerEvents = 'none';
    }
    return null;
}

export default function SatelliteMap({
    observer,
    trackData,
    selectedPass,
    satellitePosition,
    satName,
    fitKey,
    polarSlot,
    passCaption,
    liveTrackData,
    mapTrackMode = 'pass',
}) {
    const stageRef = useRef(null);
    const mapActionsRef = useRef(null);
    const [controlsReady, setControlsReady] = useState(false);
    const satelliteIcon = useMemo(() => makeSatelliteIcon(satName), [satName]);
    const onMountActions = useCallback((actions) => {
        mapActionsRef.current = actions;
        setControlsReady(Boolean(actions));
    }, []);

    const orbitSegments = trackData?.orbitSegments || [];
    const horizonSegments = trackData?.aboveHorizonSegments || [];
    const maskSegments = trackData?.aboveMaskSegments || [];

    const hasPassTrack = mapTrackMode === 'pass' && maskSegments.length > 0;
    const isLive = mapTrackMode === 'live';
    const liveTrail = liveTrackData?.trailSegments || [];
    const liveAhead = liveTrackData?.aheadSegments || [];

    const fitSegments = useMemo(
        () =>
            maskSegments.length > 0
                ? maskSegments
                : horizonSegments.length > 0
                  ? horizonSegments
                  : orbitSegments,
        [maskSegments, horizonSegments, orbitSegments],
    );

    const passMarkers = useMemo(() => {
        if (!selectedPass) return null;
        const subs = selectedPass.subsatellite || {};
        return {
            aos: subs.aos || null,
            tca: subs.tca || null,
            los: subs.los || null,
        };
    }, [selectedPass]);

    return (
        <div className="sat-map-stage map-wrapper" ref={stageRef}>
            {passCaption && (
                <div
                    className={`sat-map-pass-caption${passCaption.mode === 'live' ? ' sat-map-pass-caption--live' : ''}`}
                    aria-live="polite"
                >
                    {passCaption.mode === 'live' && <span className="sat-live-dot" aria-hidden />}
                    <strong>{passCaption.sat}</strong>
                    <span>{passCaption.window}</span>
                    <span>
                        {passCaption.mode === 'live'
                            ? `${passCaption.max}${passCaption.max ? ' · ' : ''}${passCaption.dur}`
                            : `${passCaption.max} · ${passCaption.dur}`}
                    </span>
                    {passCaption.detail && <span className="sat-map-pass-detail">{passCaption.detail}</span>}
                </div>
            )}
            <div className="sat-map-canvas">
            <MapContainer
                center={[observer.lat, observer.lon]}
                zoom={4}
                minZoom={SAT_MAP_MIN_ZOOM}
                maxZoom={SAT_MAP_MAX_ZOOM}
                zoomSnap={0.5}
                zoomDelta={0.5}
                maxBounds={[
                    [-85, -Infinity],
                    [85, Infinity],
                ]}
                maxBoundsViscosity={0.8}
                worldCopyJump
                style={{ height: '100%', width: '100%' }}
                scrollWheelZoom
                zoomControl={false}
            >
                <PlaceLabelsPane />
                <TileLayer url={SAT_IMAGERY_URL} attribution={SAT_MAP_ATTRIBUTION} />
                <TileLayer
                    url={SAT_LABELS_URL}
                    attribution=""
                    pane="satLabelsPane"
                    opacity={0.95}
                />
                <ZoomControl position="topright" />
                <MapConstraints />
                <NightOverlay />
                <Marker position={[observer.lat, observer.lon]} icon={observerIcon} worldCopyJump>
                    <Popup>Observer</Popup>
                </Marker>
                {isLive && liveTrail.length > 0 && (
                    <TrackSegments
                        keyPrefix="live-trail"
                        segments={liveTrail}
                        pathOptions={{ color: '#e9d5ff', weight: 2.5, opacity: 0.7, dashArray: '2 6' }}
                    />
                )}
                {isLive && liveAhead.length > 0 && (
                    <TrackSegments
                        keyPrefix="live-ahead"
                        segments={liveAhead}
                        pathOptions={{ color: '#c4b5fd', weight: 4, opacity: 0.95 }}
                    />
                )}
                {!isLive && orbitSegments.length > 0 && (
                    <TrackSegments
                        keyPrefix="orbit"
                        segments={orbitSegments}
                        pathOptions={{ color: '#f1f5f9', weight: 1.8, opacity: hasPassTrack ? 0.35 : 0.6, dashArray: '4 8' }}
                    />
                )}
                {!isLive && horizonSegments.length > 0 && (
                    <TrackSegments
                        keyPrefix="horizon"
                        segments={horizonSegments}
                        pathOptions={{
                            color: '#e2e8f0',
                            weight: hasPassTrack ? 2 : 2.5,
                            dashArray: '6 8',
                            opacity: hasPassTrack ? 0.55 : 0.8,
                        }}
                    />
                )}
                {!isLive && maskSegments.length > 0 && (
                    <TrackSegments
                        keyPrefix="mask"
                        segments={maskSegments}
                        pathOptions={{ color: '#38bdf8', weight: 4.5, opacity: 0.95 }}
                    />
                )}
                {!isLive && passMarkers?.aos && (
                    <Marker position={passMarkers.aos} icon={aosIcon}>
                        <Popup>AOS</Popup>
                    </Marker>
                )}
                {!isLive && passMarkers?.tca && (
                    <Marker position={passMarkers.tca} icon={tcaIcon}>
                        <Popup>Max elevation</Popup>
                    </Marker>
                )}
                {!isLive && passMarkers?.los && (
                    <Marker position={passMarkers.los} icon={losIcon}>
                        <Popup>LOS</Popup>
                    </Marker>
                )}
                {satellitePosition && (
                    <Marker
                        position={[satellitePosition.lat, satellitePosition.lon]}
                        icon={satelliteIcon}
                        worldCopyJump
                    >
                        <Popup>
                            {isLive ? 'Satellite (now)' : 'Satellite'}
                            {satellitePosition.heightKm != null && (
                                <>
                                    <br />
                                    {satellitePosition.heightKm.toFixed(0)} km altitude
                                </>
                            )}
                        </Popup>
                    </Marker>
                )}
                <FitPass fitKey={fitKey} segments={fitSegments} observer={observer} />
                <FollowSatellite
                    enabled={isLive}
                    lat={satellitePosition?.lat}
                    lon={satellitePosition?.lon}
                />
                <MapResize containerRef={stageRef} />
                <MapFloatingActions
                    fitSegments={fitSegments}
                    observer={observer}
                    onMount={onMountActions}
                />
            </MapContainer>
            <div className="sat-map-toolbar">
                <button
                    type="button"
                    className="sat-map-tool-btn"
                    disabled={!controlsReady || isLive}
                    onClick={() => mapActionsRef.current?.fitPass()}
                    title="Fit selected pass"
                >
                    <Crosshair size={14} />
                    <span className="sat-map-tool-label">Fit pass</span>
                </button>
                <button
                    type="button"
                    className="sat-map-tool-btn"
                    disabled={!controlsReady}
                    onClick={() => mapActionsRef.current?.fitFullTrack()}
                    title="Zoom out to full track"
                >
                    <Globe size={14} />
                    <span className="sat-map-tool-label">Full track</span>
                </button>
                <button
                    type="button"
                    className="sat-map-tool-btn"
                    disabled={!controlsReady}
                    onClick={() => mapActionsRef.current?.home()}
                    title="Center on observer"
                >
                    <LocateFixed size={14} />
                    <span className="sat-map-tool-label">QTH</span>
                </button>
            </div>
            <div className="sat-map-legend" aria-hidden>
                {isLive ? (
                    <>
                        <span><i className="leg live-ahead" /> Predicted</span>
                        <span><i className="leg live-trail" /> Trail</span>
                    </>
                ) : hasPassTrack ? (
                    <>
                        <span><i className="leg mask" /> Pass</span>
                        <span><i className="leg horizon" /> &gt;0°</span>
                    </>
                ) : (
                    <>
                        <span><i className="leg orbit" /> Orbit</span>
                        <span><i className="leg horizon" /> &gt;0°</span>
                    </>
                )}
            </div>
            {!isLive && !hasPassTrack && !orbitSegments.length && (
                <div className="sat-map-hint" role="status">
                    Select a pass in the list to draw its ground track.
                </div>
            )}
            {polarSlot}
            </div>
        </div>
    );
}