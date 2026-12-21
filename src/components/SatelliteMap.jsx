import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Polygon, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { nightPolygonCoords } from '../lib/satellite-terminator';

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

const satelliteIcon = L.divIcon({
    className: 'sat-marker-icon',
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 7 9 3 5 7l4 4"/><path d="m17 11 4 4-4 4-4-4"/><path d="m8 12 4 4 6-6-4-4Z"/><path d="m16 8 3-3"/><path d="M9 15a6 6 0 0 0 6-6"/></svg>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
});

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
                fillOpacity: 0.28,
                weight: 0,
            }}
        />
    );
}

function FitTrack({ track, observer }) {
    const map = useMap();
    useEffect(() => {
        const points = [...(track || []), [observer.lat, observer.lon]];
        if (points.length < 2) return;
        const bounds = L.latLngBounds(points);
        map.fitBounds(bounds.pad(0.25), { animate: true, maxZoom: 6 });
    }, [track, observer.lat, observer.lon, map]);
    return null;
}

export default function SatelliteMap({
    observer,
    trackData,
    selectedPass,
    satellitePosition,
}) {
    const track = trackData?.track || [];
    const visible = trackData?.visible || [];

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
        <div className="sat-map-wrapper map-wrapper">
            <MapContainer
                center={[observer.lat, observer.lon]}
                zoom={4}
                style={{ height: '100%', width: '100%' }}
                scrollWheelZoom
            >
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <NightOverlay />
                <Marker position={[observer.lat, observer.lon]} icon={observerIcon}>
                    <Popup>Observer</Popup>
                </Marker>
                {track.length > 1 && (
                    <Polyline
                        positions={track}
                        pathOptions={{ color: '#94a3b8', weight: 2, dashArray: '6 8', opacity: 0.85 }}
                    />
                )}
                {visible.length > 1 && (
                    <Polyline
                        positions={visible}
                        pathOptions={{ color: '#2563eb', weight: 3, opacity: 0.95 }}
                    />
                )}
                {passMarkers?.aos && (
                    <Marker position={passMarkers.aos} icon={aosIcon}>
                        <Popup>AOS</Popup>
                    </Marker>
                )}
                {passMarkers?.tca && (
                    <Marker position={passMarkers.tca} icon={tcaIcon}>
                        <Popup>Max elevation</Popup>
                    </Marker>
                )}
                {passMarkers?.los && (
                    <Marker position={passMarkers.los} icon={losIcon}>
                        <Popup>LOS</Popup>
                    </Marker>
                )}
                {satellitePosition && (
                    <Marker position={[satellitePosition.lat, satellitePosition.lon]} icon={satelliteIcon}>
                        <Popup>Satellite</Popup>
                    </Marker>
                )}
                {(track.length > 0 || satellitePosition) && (
                    <FitTrack track={track.length ? track : satellitePosition ? [[satellitePosition.lat, satellitePosition.lon]] : []} observer={observer} />
                )}
            </MapContainer>
        </div>
    );
}