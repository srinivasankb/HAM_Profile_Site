import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { APRSParser } = require('aprs-parser');

/** Captured from APRS-IS 2026-12-03 (VU35KB-13 shack WX beacon). */
const SAMPLE =
  'VU35KB-13>APRS,TCPIP*,qAC,T2CHILE:!1252.32N/07740.40E_.../...t078h71b09142';

const msg = new APRSParser().parse(SAMPLE);
const lat = msg.data?.latitude;
const lng = msg.data?.longitude;
const name = msg.from?.toString();

if (name !== 'VU35KB-13' || Math.abs(lat - 12.872) > 0.01 || Math.abs(lng - 77.673) > 0.01) {
  console.error('APRS parse regression failed', { name, lat, lng });
  process.exit(1);
}

console.log('OK', name, lat, lng, msg.data?.weather);