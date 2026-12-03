import type { APIRoute } from 'astro';
import fs from 'node:fs/promises';
import { getBeaconFilePath } from '../../lib/aprs-data-path.mjs';

export const prerender = false;

const BEACON_FILE = getBeaconFilePath();

export const GET: APIRoute = async () => {
  let entries: unknown[] = [];
  let dataUpdatedAt: string | null = null;

  try {
    const raw = await fs.readFile(BEACON_FILE, 'utf8');
    const stat = await fs.stat(BEACON_FILE);
    dataUpdatedAt = stat.mtime.toISOString();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      entries = parsed;
    }
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? err.code : null;
    if (code !== 'ENOENT') {
      console.error('[api/aprs.json] read error:', err);
    }
  }

  return new Response(
    JSON.stringify({
      result: 'ok',
      entries,
      dataUpdatedAt,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
      },
    },
  );
};