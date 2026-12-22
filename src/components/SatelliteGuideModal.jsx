import React, { useEffect } from 'react';
import {
    Bell,
    BookOpen,
    CalendarClock,
    Compass,
    MapPin,
    Play,
    Radio,
    Satellite,
    X,
} from 'lucide-react';

const GUIDE_SECTIONS = [
    {
        icon: MapPin,
        title: '1. Set Your QTH & Elevation Mask',
        steps: [
            'Click Settings (or the QTH pill) in the top bar.',
            'Tap Use GPS to auto-fill coordinates + altitude, or enter Coords, Maidenhead Grid, or a saved Station.',
            'Set Minimum elevation (e.g. 10°) to hide low-horizon passes.',
        ],
    },
    {
        icon: Satellite,
        title: '2. Choose a Satellite & Inspect Passes',
        steps: [
            'Pick a popular bird pill (ISS, SO-50, AO-91…) or search any amateur satellite by name or NORAD ID.',
            'Switch Local | UTC in the top bar — all times across the app follow your choice.',
            'Click any pass (or use ↑ / ↓ keys) to inspect AOS, TCA, LOS, duration, and azimuths.',
        ],
    },
    {
        icon: Compass,
        title: '3. Ground Track Map & Sky Compass',
        steps: [
            'Toggle Pass to view the selected pass track, or Live to follow the satellite in real time.',
            'Use Full track to zoom out to the complete orbit, Fit pass to frame the pass, or QTH to center on your station.',
            'Read azimuth (0°–360°) and elevation rings (30°, 60°) on the Sky plot · compass. On mobile, tap Live compass to rotate the dial with your phone.',
        ],
    },
    {
        icon: Radio,
        title: '4. Radio Frequencies, Doppler & CHIRP',
        steps: [
            'Click Radio & Doppler (or any mode chip like Voice, APRS, SSTV) above the map.',
            'Select the exact channel you want to work — the summary bar above the map stays synced to it.',
            'Use the RX Downlink / TX Uplink toggle on the Doppler curve to see AOS → TCA → LOS tuning.',
            'Switch to 5-Step HT & CHIRP inside the modal to preview short-named HT channels (e.g. ISS-1…ISS-5) and download a CHIRP .csv.',
        ],
    },
    {
        icon: Play,
        title: '5. Rehearse a Pass with Simulator',
        steps: [
            'Select any upcoming pass and click Simulator beside the Pass | Live toggle.',
            'Press Play (1× to 30×) or drag the timeline scrubber between AOS, TCA, and LOS.',
            'Watch the satellite move on the map, the dot move across the Sky compass, and exact RX/TX Doppler frequencies update in real time.',
        ],
    },
    {
        icon: CalendarClock,
        title: '6. Next Up Planner, Alerts & Calendar',
        steps: [
            'Click Next Up in the top bar to see a combined chronological pass schedule across multiple favorite satellites (6h / 12h / 24h).',
            'Tap the Bell icon (in the Passes header or Next Up) to arm a 5-minute pre-AOS audio chime and notification.',
            'Tap the Calendar icon anywhere to add a pass to Google Calendar, Outlook, or Apple (.ics) — check "Remember my choice" for 1-click future use.',
        ],
    },
];

export default function SatelliteGuideModal({ open, onClose }) {
    useEffect(() => {
        if (!open) return;
        const onKey = (e) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    return (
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
                aria-labelledby="sat-guide-modal-title"
            >
                <header className="sat-modal-head">
                    <div className="sat-modal-title-wrap">
                        <BookOpen size={18} aria-hidden />
                        <div>
                            <h2 id="sat-guide-modal-title">Quick Operator Guide</h2>
                            <p>Short step-by-step instructions for every tool on /sat</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="sat-ctrl-btn sat-ctrl-btn--icon"
                        onClick={onClose}
                        aria-label="Close operator guide"
                    >
                        <X size={16} />
                    </button>
                </header>

                <div className="sat-modal-body">
                    <div className="sat-guide-grid">
                        {GUIDE_SECTIONS.map(({ icon: Icon, title, steps }) => (
                            <section key={title} className="sat-guide-card">
                                <h3 className="sat-guide-card-title">
                                    <Icon size={15} aria-hidden />
                                    <span>{title}</span>
                                </h3>
                                <ul className="sat-guide-steps">
                                    {steps.map((step) => (
                                        <li key={step}>{step}</li>
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>

                    <div className="sat-modal-foot">
                        <span className="sat-tools-note">
                            <Bell size={12} aria-hidden style={{ verticalAlign: '-2px', marginRight: '4px' }} />
                            Tip: Press <strong>Esc</strong> to close any modal, or click the green status ribbon during an active pass to jump straight to Live mode.
                        </span>
                        <button
                            type="button"
                            className="sat-ctrl-btn sat-ctrl-btn--primary sat-modal-done"
                            onClick={onClose}
                        >
                            Got it
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
