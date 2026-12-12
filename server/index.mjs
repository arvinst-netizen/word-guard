import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = process.env.DATA_DIR || '/data';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const MAX_BODY = 2 * 1024 * 1024; // 2 MB

const SYNC_DIR = path.join(DATA_DIR, 'sync');
const SHARE_DIR = path.join(DATA_DIR, 'shares');
const TELEMETRY_FILE = path.join(DATA_DIR, 'telemetry.ndjson');

await fs.mkdir(SYNC_DIR, { recursive: true });
await fs.mkdir(SHARE_DIR, { recursive: true });

const safeKey = (s) => String(s || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(body);
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function atomicWrite(filePath, content) {
  const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmp, content, 'utf8');
  await fs.rename(tmp, filePath);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;

  try {
    if (p === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, version: '4.0', uptimeSec: Math.round(process.uptime()) });
    }

    // Cloud Sync: GET / PUT /api/sync/:code
    const syncMatch = p.match(/^\/api\/sync\/([a-zA-Z0-9_-]{4,24})$/);
    if (syncMatch) {
      const code = safeKey(syncMatch[1]).toUpperCase();
      const profileId = safeKey(url.searchParams.get('profileId') || 'default') || 'default';
      const file = path.join(SYNC_DIR, `${code}__${profileId}.json`);

      if (req.method === 'GET') {
        try {
          const raw = await fs.readFile(file, 'utf8');
          return sendJson(res, 200, JSON.parse(raw));
        } catch {
          return sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
        }
      }

      if (req.method === 'PUT') {
        const raw = await readBody(req);
        const body = JSON.parse(raw);
        if (!body || typeof body.data !== 'object' || body.data === null) {
          return sendJson(res, 400, { ok: false, error: 'INVALID_DATA' });
        }
        const pid = safeKey(body.profileId || profileId) || 'default';
        const target = path.join(SYNC_DIR, `${code}__${pid}.json`);
        const record = {
          code,
          profileId: pid,
          updatedAt: Date.now(),
          xp: Number(body.xp) || 0,
          sessions: Number(body.sessions) || 0,
          data: body.data,
        };
        await atomicWrite(target, JSON.stringify(record));
        return sendJson(res, 200, { ok: true, updatedAt: record.updatedAt });
      }
    }

    // Short-link Share Storage: POST /api/share, GET /api/share/:id
    if (p === '/api/share' && req.method === 'POST') {
      const raw = await readBody(req);
      const body = JSON.parse(raw);
      const id = crypto.randomBytes(4).toString('base64url').slice(0, 6);
      await atomicWrite(path.join(SHARE_DIR, `${id}.json`), JSON.stringify({ id, at: Date.now(), payload: body }));
      return sendJson(res, 200, { ok: true, id });
    }
    const shareMatch = p.match(/^\/api\/share\/([a-zA-Z0-9_-]{4,16})$/);
    if (shareMatch && req.method === 'GET') {
      const id = safeKey(shareMatch[1]);
      try {
        const raw = await fs.readFile(path.join(SHARE_DIR, `${id}.json`), 'utf8');
        return sendJson(res, 200, JSON.parse(raw));
      } catch {
        return sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
      }
    }

    // Self-hosted Telemetry: POST /api/track
    if (p === '/api/track' && req.method === 'POST') {
      const raw = await readBody(req);
      const body = JSON.parse(raw);
      const events = Array.isArray(body?.events) ? body.events.slice(0, 100) : [];
      if (events.length) {
        const lines = events.map((ev) => JSON.stringify({ ts: Date.now(), ...ev })).join('\n') + '\n';
        await fs.appendFile(TELEMETRY_FILE, lines, 'utf8');
      }
      return sendJson(res, 200, { ok: true, accepted: events.length });
    }

    // Simple Admin Dashboard: GET /api/dashboard?token=...
    if (p === '/api/dashboard' && req.method === 'GET') {
      const token = url.searchParams.get('token') || '';
      if (!ADMIN_TOKEN || token !== ADMIN_TOKEN) {
        return sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
      }
      const syncFiles = await fs.readdir(SYNC_DIR);
      let eventCount = 0;
      const byEvent = {};
      try {
        const text = await fs.readFile(TELEMETRY_FILE, 'utf8');
        for (const line of text.split('\n')) {
          if (!line.trim()) continue;
          eventCount++;
          const ev = JSON.parse(line);
          const name = String(ev.event || 'unknown');
          byEvent[name] = (byEvent[name] || 0) + 1;
        }
      } catch {
        // no telemetry yet
      }
      return sendJson(res, 200, {
        ok: true,
        syncedProfiles: syncFiles.filter((f) => f.endsWith('.json')).length,
        totalEvents: eventCount,
        byEvent,
      });
    }

    return sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return sendJson(res, msg === 'BODY_TOO_LARGE' ? 413 : 500, { ok: false, error: msg });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[word-guard-api] listening on :${PORT}, dataDir=${DATA_DIR}`);
});
