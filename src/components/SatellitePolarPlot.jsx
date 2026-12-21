import React, { useMemo } from 'react';
import { Compass } from 'lucide-react';

const SIZE = 200;
const CX = SIZE / 2;
const CY = SIZE / 2;
const R = SIZE / 2 - 14;

function polarXY(azimuthDeg, elevationDeg) {
    const el = Math.max(0, Math.min(90, elevationDeg));
    const radius = ((90 - el) / 90) * R;
    const azRad = (azimuthDeg * Math.PI) / 180;
    const x = CX + radius * Math.sin(azRad);
    const y = CY - radius * Math.cos(azRad);
    return { x, y, radius };
}

function elToR(elDeg) {
    return ((90 - Math.max(0, Math.min(90, elDeg))) / 90) * R;
}

function skyPathToSvg(points) {
    if (!points.length) return '';
    const segments = [];
    let current = [];
    for (const p of points) {
        if (p.elevationDeg < 0) {
            if (current.length > 1) segments.push(current);
            current = [];
            continue;
        }
        current.push(polarXY(p.azimuthDeg, p.elevationDeg));
    }
    if (current.length > 1) segments.push(current);

    return segments
        .map((seg) => {
            const d = seg.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`).join(' ');
            return d;
        })
        .join(' ');
}

function maskPathToSvg(points, minEl) {
    const filtered = points.filter((p) => p.elevationDeg >= minEl);
    if (filtered.length < 2) return '';
    return filtered
        .map((p, i) => {
            const { x, y } = polarXY(p.azimuthDeg, p.elevationDeg);
            return `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
        })
        .join(' ');
}

export default function SatellitePolarPlot({
    skyPath = [],
    minElevationDeg = 10,
    aos,
    tca,
    los,
    live,
    label = 'Sky track',
    deviceHeadingDeg = null,
    compassActive = false,
    compassSupported = false,
    compassError = '',
    onToggleCompass,
    variant = 'default',
}) {
    const horizonPath = useMemo(() => skyPathToSvg(skyPath), [skyPath]);
    const maskPath = useMemo(() => maskPathToSvg(skyPath, minElevationDeg), [skyPath, minElevationDeg]);

    const rotate =
        compassActive && deviceHeadingDeg != null && !Number.isNaN(deviceHeadingDeg)
            ? -deviceHeadingDeg
            : 0;

    const marker = (pt, fill, title) => {
        if (!pt) return null;
        const { x, y } = polarXY(pt.azimuthDeg, pt.elevationDeg);
        return (
            <g key={title}>
                <circle cx={x} cy={y} r={5} fill={fill} stroke="#fff" strokeWidth={1.5} />
                <title>{title}</title>
            </g>
        );
    };

    return (
        <div
            className={`sat-polar-wrap${variant === 'stacked' ? ' sat-polar-wrap--stacked' : ''}`}
            aria-label={`${label} polar plot`}
        >
            <div className="sat-polar-header">
                <div className="sat-polar-label">{label}</div>
                {compassSupported && onToggleCompass && (
                    <button
                        type="button"
                        className={`sat-compass-btn${compassActive ? ' active' : ''}`}
                        onClick={onToggleCompass}
                        aria-pressed={compassActive}
                        title={compassActive ? 'Lock north up' : 'Rotate plot with device compass'}
                    >
                        <Compass size={14} aria-hidden />
                        <span>{compassActive ? 'North up' : 'Live compass'}</span>
                    </button>
                )}
            </div>
            {compassActive && deviceHeadingDeg != null && (
                <p className="sat-compass-hint">
                    Hold phone level · top edge = {Math.round(deviceHeadingDeg)}° · sky moves with you
                </p>
            )}
            {compassError && <p className="sat-compass-error">{compassError}</p>}
            <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="sat-polar-svg" role="img">
                {compassActive && (
                    <g className="sat-polar-phone-top" aria-hidden>
                        <path
                            d={`M ${CX} 6 L ${CX + 6} 18 L ${CX} 14 L ${CX - 6} 18 Z`}
                            fill="#2563eb"
                            opacity={0.9}
                        />
                    </g>
                )}
                <g transform={rotate ? `rotate(${rotate} ${CX} ${CY})` : undefined}>
                    <circle cx={CX} cy={CY} r={R} className="sat-polar-horizon" />
                    <circle cx={CX} cy={CY} r={elToR(30)} className="sat-polar-ring" />
                    <circle cx={CX} cy={CY} r={elToR(60)} className="sat-polar-ring" />
                    <line x1={CX} y1={CY - R} x2={CX} y2={CY + R} className="sat-polar-cross" />
                    <line x1={CX - R} y1={CY} x2={CX + R} y2={CY} className="sat-polar-cross" />
                    <text x={CX} y={10} className="sat-polar-compass">
                        N
                    </text>
                    <text x={SIZE - 8} y={CY + 4} className="sat-polar-compass">
                        E
                    </text>
                    <text x={CX} y={SIZE - 4} className="sat-polar-compass">
                        S
                    </text>
                    <text x={6} y={CY + 4} className="sat-polar-compass">
                        W
                    </text>
                    {horizonPath && <path d={horizonPath} className="sat-polar-path-horizon" fill="none" />}
                    {maskPath && <path d={maskPath} className="sat-polar-path-mask" fill="none" />}
                    {marker(aos, '#22c55e', 'AOS')}
                    {marker(tca, '#eab308', 'Max elevation')}
                    {marker(los, '#ef4444', 'LOS')}
                    {marker(live, '#2563eb', 'Now')}
                </g>
            </svg>
            <div className="sat-polar-legend">
                <span>
                    <i className="dot green" /> AOS
                </span>
                <span>
                    <i className="dot gold" /> Max
                </span>
                <span>
                    <i className="dot red" /> LOS
                </span>
            </div>
        </div>
    );
}