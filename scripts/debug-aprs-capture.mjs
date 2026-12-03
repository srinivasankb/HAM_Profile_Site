import net from 'node:net';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { APRSParser } = require('aprs-parser');

const hosts = process.argv[2]
  ? [process.argv[2]]
  : ['asia.aprs2.net', 'rotate.aprs2.net', 'noam.aprs2.net'];
const filter = process.argv[3] || 'b/VU35KB';
const seconds = Number(process.argv[4] || 120);

const parser = new APRSParser();

function capture(host) {
  return new Promise((resolve) => {
    const vu = [];
    let logged = false;
    const s = net.createConnection(14580, host);
    s.setEncoding('utf8');
    s.on('data', (chunk) => {
      for (const line of chunk.split('\n')) {
        const t = line.replace(/\r/g, '').trim();
        if (!t) continue;
        if (!logged && t.startsWith('#')) {
          s.write(`user VU35KB-10 pass -1 vers VU35KB-Debug 1.0 filter ${filter}\r\n`);
          logged = true;
        }
        if (t.startsWith('#')) continue;
        if (/VU35KB/i.test(t)) vu.push(t);
      }
    });
    s.on('error', (e) => {
      resolve({ host, error: e.message, vu: [] });
    });
    setTimeout(() => {
      s.destroy();
      resolve({ host, error: null, vu });
    }, seconds * 1000);
  });
}

console.log(`Capturing ${seconds}s filter=${filter} on ${hosts.join(', ')}`);

const results = await Promise.all(hosts.map(capture));
for (const r of results) {
  console.log(`\n=== ${r.host} ${r.error ? `(err: ${r.error})` : ''} count=${r.vu.length} ===`);
  for (const raw of r.vu.slice(0, 10)) {
    console.log(raw);
    try {
      const msg = parser.parse(raw);
      console.log(
        '  parsed:',
        msg.from?.toString(),
        msg.data?.constructor?.name,
        msg.data?.latitude,
        msg.data?.longitude,
      );
    } catch (e) {
      console.log('  parse err:', e.message);
    }
  }
}