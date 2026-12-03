import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { getAprsDataDir, getBeaconFilePath } from './src/lib/aprs-data-path.mjs';

const require = createRequire(import.meta.url);
const { APRSParser } = require('aprs-parser');

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = getAprsDataDir(ROOT);
const BEACON_FILE = getBeaconFilePath(ROOT);

const APRS_HOST = process.env.APRS_HOST || 'asia.aprs2.net';
const APRS_PORT = Number(process.env.APRS_PORT || 14580);
const APRS_CALL = process.env.APRS_CALL || 'VU35KB-10';
const APRS_PASS = process.env.APRS_PASS || '-1';
const APRS_FILTER = process.env.APRS_FILTER || 'b/VU35KB';
const RECONNECT_MS = Number(process.env.APRS_RECONNECT_MS || 10_000);
const STATS_MS = Number(process.env.APRS_STATS_MS || 300_000);

const LOGIN = `user ${APRS_CALL} pass ${APRS_PASS} vers VU35KB-Web 1.0 filter ${APRS_FILTER}\r\n`;

const parser = new APRSParser();
/** @type {Map<string, object>} */
const beacons = new Map();

let linesReceived = 0;
let packetsParsed = 0;
let vu35Lines = 0;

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

function handlePacketLine(line) {
  const trimmed = line.replace(/\r/g, '').trim();
  if (!trimmed || trimmed.startsWith('#')) return;

  linesReceived++;
  if (trimmed.toUpperCase().includes('VU35KB')) vu35Lines++;

  try {
    const message = parser.parse(trimmed);
    const beacon = beaconFromMessage(message);
    if (!beacon) {
      if (process.env.APRS_DEBUG && trimmed.toUpperCase().includes('VU35KB')) {
        console.debug('[aprs-worker] VU35KB packet without position:', trimmed.slice(0, 120));
      }
      return;
    }

    packetsParsed++;
    beacons.set(beacon.name, beacon);
    persistBeacons();
    console.log(`[aprs-worker] ${beacon.name} @ ${beacon.lat.toFixed(5)}, ${beacon.lng.toFixed(5)}`);
  } catch (err) {
    if (process.env.APRS_DEBUG && trimmed.toUpperCase().includes('VU35KB')) {
      console.debug('[aprs-worker] parse error:', err.message, trimmed.slice(0, 120));
    }
  }
}

function connect() {
  let buffer = '';
  let loggedIn = false;

  const socket = net.createConnection({ host: APRS_HOST, port: APRS_PORT });

  socket.setEncoding('utf8');

  socket.on('connect', () => {
    console.log(`[aprs-worker] Connected to ${APRS_HOST}:${APRS_PORT}`);
  });

  socket.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);

      const trimmed = line.replace(/\r/g, '').trim();
      if (!trimmed) continue;

      if (!loggedIn && trimmed.startsWith('#')) {
        socket.write(LOGIN);
        loggedIn = true;
        console.log(`[aprs-worker] Login sent (filter ${APRS_FILTER})`);
        continue;
      }

      if (!loggedIn) {
        socket.write(LOGIN);
        loggedIn = true;
      }

      if (trimmed.startsWith('#') && trimmed.includes('logresp')) {
        console.log(`[aprs-worker] ${trimmed}`);
        continue;
      }

      if (!trimmed.startsWith('#')) {
        handlePacketLine(trimmed);
      }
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
    if (!loggedIn) scheduleReconnect('connection closed before login');
    else scheduleReconnect('connection closed');
  });
}

setInterval(() => {
  console.log(
    `[aprs-worker] stats: lines=${linesReceived} vu35kb_lines=${vu35Lines} positions_saved=${beacons.size} parsed=${packetsParsed} file=${BEACON_FILE}`,
  );
}, STATS_MS);

loadBeacons();
console.log(`[aprs-worker] VU35KB collector → ${BEACON_FILE}`);
connect();