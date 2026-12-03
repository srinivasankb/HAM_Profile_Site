import React, { useEffect, useState, useCallback } from 'react';
import { Antenna, Clock, MapPin } from 'lucide-react';

const POLL_MS = 60_000;

function pickLatest(entries) {
  if (!entries?.length) return null;
  return entries.reduce((best, entry) => {
    if (!entry?.lasttime) return best;
    if (!best) return entry;
    return new Date(entry.lasttime) > new Date(best.lasttime) ? entry : best;
  }, null);
}

function formatLastSeen(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function AprsHomeStatus() {
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState([]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/aprs.json', { cache: 'no-store' });
      const data = await res.json();
      setEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    refresh();
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const latest = pickLatest(entries);
  const count = entries.length;

  return (
    <>
      <div className="card-label">
        <Antenna size={14} /> Live APRS
      </div>
      <div className="card-value" style={{ fontSize: '1.35rem' }}>
        {loading ? '…' : count > 0 ? `${count} beacon${count === 1 ? '' : 's'}` : 'No packets yet'}
      </div>
      <p style={{ fontSize: '0.8rem', color: 'var(--muted-foreground)', lineHeight: 1.45 }}>
        {loading ? (
          'Loading APRS feed…'
        ) : latest ? (
          <>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Clock size={12} aria-hidden /> Last heard: {formatLastSeen(latest.lasttime)}
            </span>
            <br />
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
              <MapPin size={12} aria-hidden /> {latest.name}
            </span>
          </>
        ) : (
          <>
            Waiting for VU35KB* on APRS-IS (e.g. shack WX beacon ~every 15 min). Ensure{' '}
            <code style={{ fontSize: '0.95em' }}>aprs:worker</code> is running on the server.
          </>
        )}
      </p>
    </>
  );
}