import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { APRSParser } = require('aprs-parser');

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(ROOT, 'data');
const BEACON_FILE = path.join(DATA_DIR, 'vu35kb-beacons.json');

const APRS_HOST = 'rotate.aprs2.net';
const APRS_PORT = 14580;
const LOGIN =
  'user VU35KB-10 pass -1 vers VU35KB-Web 1.0 filter p/VU35KB\r\n';
const RECONNECT_MS = 10_000;

const parser = new APRSParser();
/** @type {Map<string, object>} */
const beacons = new Map();

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadBeacons() {
  ensureDataDir();
  if (!fs.existsSync(BEACON_FILE)) {
    fs.writeFileSync(BEACON_FILE, '[]\n', 'utf8');
    return;
  }
  try {
    const raw = fs.readFileSync(BEACON_FILE, 'utf8');
    const list = JSON.parse(raw);
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (entry?.name) beacons.set(entry.name, entry);
      }
    }
  } catch {
    console.warn('[aprs-worker] Could not read existing beacon file; starting fresh');
  }
}

function persistBeacons() {
  ensureDataDir();
  const entries = [...beacons.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  fs.writeFileSync(BEACON_FILE, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
}

/**
 * @param {import('aprs-parser')} message
 */
function beaconFromMessage(message) {
  const data = message?.data;
  if (!data) return null;

  const lat = data.latitude;
  const lng = data.longitude;
  if (
    lat == null ||
    lng == null ||
    Number.isNaN(lat) ||
    Number.isNaN(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return null;
  }

  const name = message.from?.toString?.() ?? '';
  if (!name.toUpperCase().startsWith('VU35KB')) return null;

  let speed = null;
  let course = null;
  const ext = data.extension;
  if (ext && typeof ext === 'object') {
    if (ext.courseDeg != null) course = ext.courseDeg;
    if (ext.speedMPerS != null) speed = Math.round(ext.speedMPerS * 3.6 * 10) / 10;
  }

  const ts = data.timestamp instanceof Date ? data.timestamp : new Date();

  return {
    name,
    lat,
    lng,
    speed,
    course,
    altitude: data.altitude ?? null,
    comment: typeof data.comment === 'string' ? data.comment.trim() : '',
    raw: message.raw ?? '',
    lasttime: ts.toISOString(),
  };
}

function handleLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return;

  try {
    const message = parser.parse(trimmed);
    const beacon = beaconFromMessage(message);
    if (!beacon) return;

    beacons.set(beacon.name, beacon);
    persistBeacons();
    console.log(`[aprs-worker] ${beacon.name} @ ${beacon.lat.toFixed(5)}, ${beacon.lng.toFixed(5)}`);
  } catch (err) {
    // Unparsed packet types are normal on APRS-IS
    if (process.env.APRS_DEBUG) {
      console.debug('[aprs-worker] parse skip:', err.message);
    }
  }
}

function connect() {
  let buffer = '';
  const socket = net.createConnection({ host: APRS_HOST, port: APRS_PORT }, () => {
    console.log(`[aprs-worker] Connected to ${APRS_HOST}:${APRS_PORT}`);
    socket.write(LOGIN);
  });

  socket.setEncoding('utf8');

  socket.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      handleLine(line);
    }
  });

  const scheduleReconnect = (reason) => {
    console.warn(`[aprs-worker] ${reason}; reconnecting in ${RECONNECT_MS / 1000}s`);
    setTimeout(connect, RECONNECT_MS);
  };

  socket.on('error', (err) => {
    console.error('[aprs-worker] socket error:', err.message);
    scheduleReconnect('connection error');
  });

  socket.on('close', () => {
    scheduleReconnect('connection closed');
  });
}

loadBeacons();
console.log('[aprs-worker] Starting VU35KB APRS-IS collector (read-only)');
connect();