import React, { useEffect, useState } from 'react';
import { Calendar, Download, ExternalLink, X } from 'lucide-react';
import { executeCalendarExport, saveCalendarPref } from '../lib/satellite-tools';

export default function CalendarExportModal({ item, observerLabel = '', onClose }) {
    const [remember, setRemember] = useState(false);

    useEffect(() => {
        if (!item) return;
        const onKey = (e) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [item, onClose]);

    if (!item?.pass) return null;

    const handleSelect = (provider) => {
        if (remember) saveCalendarPref(provider);
        executeCalendarExport(provider, item, observerLabel);
        onClose();
    };

    const maxEl = item.pass.maxElevationDeg?.toFixed(1) ?? '?';

    return (
        <div
            className="sat-modal-backdrop"
            role="presentation"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div
                className="sat-modal sat-modal--narrow"
                role="dialog"
                aria-modal="true"
                aria-labelledby="sat-cal-modal-title"
            >
                <header className="sat-modal-head">
                    <div className="sat-modal-title-wrap">
                        <Calendar size={18} aria-hidden />
                        <div>
                            <h2 id="sat-cal-modal-title">Add Pass to Calendar</h2>
                            <p className="mono">
                                {item.satName} · {maxEl}° max
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="sat-ctrl-btn sat-ctrl-btn--icon"
                        onClick={onClose}
                        aria-label="Close calendar options"
                    >
                        <X size={16} />
                    </button>
                </header>

                <div className="sat-modal-body">
                    <p className="sat-tools-note">
                        Choose how to add this pass (includes AOS/LOS, azimuths, and radio frequencies):
                    </p>

                    <div className="sat-cal-options">
                        <button
                            type="button"
                            className="sat-cal-option-btn"
                            onClick={() => handleSelect('google')}
                        >
                            <span>
                                <strong>Google Calendar</strong>
                                <small>Opens pre-filled event in browser or Android app</small>
                            </span>
                            <ExternalLink size={15} aria-hidden />
                        </button>

                        <button
                            type="button"
                            className="sat-cal-option-btn"
                            onClick={() => handleSelect('outlook')}
                        >
                            <span>
                                <strong>Outlook Calendar</strong>
                                <small>Opens pre-filled event in Outlook Web</small>
                            </span>
                            <ExternalLink size={15} aria-hidden />
                        </button>

                        <button
                            type="button"
                            className="sat-cal-option-btn"
                            onClick={() => handleSelect('ics')}
                        >
                            <span>
                                <strong>Apple Calendar / Other (.ics)</strong>
                                <small>Downloads standard .ics file with 5-min reminder</small>
                            </span>
                            <Download size={15} aria-hidden />
                        </button>
                    </div>

                    <label className="sat-cal-remember">
                        <input
                            type="checkbox"
                            checked={remember}
                            onChange={(e) => setRemember(e.target.checked)}
                        />
                        <span>Remember my choice for future passes</span>
                    </label>
                </div>
            </div>
        </div>
    );
}
