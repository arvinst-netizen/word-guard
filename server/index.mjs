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
const LEADERBOARD_DIR = path.join(DATA_DIR, 'leaderboards');
const WORLD_BOSS_DIR = path.join(DATA_DIR, 'world-boss');
const RADAR_DIR = path.join(DATA_DIR, 'class-radar');
const TELEMETRY_FILE = path.join(DATA_DIR, 'telemetry.ndjson');

await fs.mkdir(SYNC_DIR, { recursive: true });
await fs.mkdir(SHARE_DIR, { recursive: true });
await fs.mkdir(LEADERBOARD_DIR, { recursive: true });
await fs.mkdir(WORLD_BOSS_DIR, { recursive: true });
await fs.mkdir(RADAR_DIR, { recursive: true });

const safeKey = (s) => String(s || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendHtml(res, status, html) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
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

function checkAdminAuth(req, url) {
  if (!ADMIN_TOKEN) return false;
  const header = String(req.headers.authorization || '');
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const query = url.searchParams.get('token') || '';
  return bearer === ADMIN_TOKEN || query === ADMIN_TOKEN;
}

async function buildDashboardData() {
  const syncFiles = (await fs.readdir(SYNC_DIR)).filter((f) => f.endsWith('.json'));
  const shareFiles = (await fs.readdir(SHARE_DIR)).filter((f) => f.endsWith('.json'));

  // Aggregate anonymous weak words across synced profiles
  const wordMisses = new Map();
  for (const f of syncFiles.slice(0, 200)) {
    try {
      const rec = JSON.parse(await fs.readFile(path.join(SYNC_DIR, f), 'utf8'));
      const words = rec?.data?.words || {};
      for (const [wid, st] of Object.entries(words)) {
        const miss = (st?.recognize?.missed || 0) + (st?.spell?.missed || 0);
        if (miss > 0) wordMisses.set(wid, (wordMisses.get(wid) || 0) + miss);
      }
    } catch {
      // ignore corrupt file
    }
  }
  const topWeakWords = [...wordMisses.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([word, missed]) => ({ word, missed }));

  let totalEvents = 0;
  const byEvent = new Map();
  const allUsers = new Set();
  const retainedUsers = new Set();
  const users7d = new Set();
  const now = Date.now();
  const dayMs = 86_400_000;
  const dayKey = (ts) => new Date(ts + 8 * 3600_000).toISOString().slice(0, 10);

  const dailyMap = new Map();
  for (let i = 13; i >= 0; i--) {
    dailyMap.set(dayKey(now - i * dayMs), { users: new Set(), sessions: 0, wins: 0 });
  }
  const levelMap = new Map();

  try {
    const text = await fs.readFile(TELEMETRY_FILE, 'utf8');
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let ev;
      try {
        ev = JSON.parse(line);
      } catch {
        continue;
      }
      totalEvents++;
      const name = String(ev.event || 'unknown');
      byEvent.set(name, (byEvent.get(name) || 0) + 1);
      const props = ev.properties || {};
      const uid = String(props.distinct_id || '');
      const ts = Number(ev.ts) || Date.parse(ev.timestamp || '') || now;
      const dk = dayKey(ts);

      if (uid) {
        allUsers.add(uid);
        if (Number(props.day_n) >= 1) retainedUsers.add(uid);
        if (now - ts <= 7 * dayMs) users7d.add(uid);
      }

      const dBucket = dailyMap.get(dk);
      if (dBucket) {
        if (uid) dBucket.users.add(uid);
        if (name === 'level_end') {
          dBucket.sessions++;
          if (props.result === 'win') dBucket.wins++;
        }
      }

      if (name === 'level_end' && props.level) {
        const lid = String(props.level);
        const cur = levelMap.get(lid) || { level: lid, plays: 0, fails: 0 };
        cur.plays++;
        if (props.result !== 'win') cur.fails++;
        levelMap.set(lid, cur);
      }
    }
  } catch {
    // telemetry file not created yet
  }

  const daily = [...dailyMap.entries()].map(([date, d]) => ({
    date,
    users: d.users.size,
    sessions: d.sessions,
    winRate: d.sessions ? Math.round((d.wins / d.sessions) * 100) : null,
  }));

  const hardLevels = [...levelMap.values()]
    .filter((l) => l.fails > 0)
    .sort((a, b) => b.fails - a.fails || b.plays - a.plays)
    .slice(0, 10)
    .map((l) => ({ ...l, failRate: Math.round((l.fails / l.plays) * 100) }));

  const topEvents = [...byEvent.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([event, count]) => ({ event, count }));

  return {
    ok: true,
    version: '4.2',
    syncedProfiles: syncFiles.length,
    shareLinks: shareFiles.length,
    totalEvents,
    uniqueUsersTotal: allUsers.size,
    uniqueUsers7d: users7d.size,
    retentionRatePct: allUsers.size ? Math.round((retainedUsers.size / allUsers.size) * 100) : 0,
    daily,
    hardLevels,
    topEvents,
    topWeakWords,
  };
}

const ADMIN_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>单词守卫 4.2 · 运营数据看板</title>
<style>
  body { font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; margin: 0; background: #f8f4ec; color: #3a2618; }
  .wrap { max-width: 1020px; margin: 0 auto; padding: 20px 16px 40px; }
  h1 { margin: 0 0 6px; font-size: 24px; }
  .sub { color: #7a5a40; font-size: 14px; margin-bottom: 18px; }
  .login { background: #fff9ec; border: 3px solid #4a3426; border-radius: 16px; padding: 20px; max-width: 420px; margin: 48px auto; display: flex; flex-direction: column; gap: 12px; }
  input { font-size: 16px; padding: 10px; border: 2px solid #c9b99c; border-radius: 10px; }
  button { font-size: 16px; font-weight: 700; padding: 10px 16px; border-radius: 10px; border: 3px solid #4a3426; background: #f08a3c; color: #fff; cursor: pointer; }
  button.sec { background: #fff; color: #4a3426; font-size: 14px; padding: 6px 12px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 18px; }
  .card { background: #fff; border: 2px solid #dfd3bd; border-radius: 14px; padding: 14px; }
  .card .k { font-size: 13px; color: #7a5a40; }
  .card .v { font-size: 28px; font-weight: 800; margin-top: 4px; color: #4a3426; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(310px, 1fr)); gap: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #eee5d5; }
  th { color: #7a5a40; font-weight: 600; }
  .bar { height: 8px; border-radius: 4px; background: #f08a3c; display: inline-block; vertical-align: middle; }
  .topbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
  .err { color: #c0392b; font-size: 13px; }
</style>
</head>
<body>
<div class="wrap">
  <div id="loginBox" class="login" style="display:none;">
    <h2 style="margin:0;">🛡️ 单词守卫 · 运营数据看板</h2>
    <div style="font-size:13px;color:#7a5a40;">请输入 Oracle 实例上的 ADMIN_TOKEN（存储在 <code>/etc/word-guard-api.env</code>）</div>
    <input id="tok" type="password" placeholder="ADMIN_TOKEN" />
    <div id="err" class="err"></div>
    <button id="go">进入看板</button>
  </div>
  <div id="app" style="display:none;">
    <div class="topbar">
      <div>
        <h1>🛡️ 单词守卫 4.2 · 自有运营数据看板</h1>
        <div class="sub" id="meta">加载中……</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="sec" id="refresh">刷新数据</button>
        <button class="sec" id="logout">退出登录</button>
      </div>
    </div>
    <div class="grid" id="kpis"></div>
    <div class="two">
      <div class="card"><b>近 14 天活跃与对局</b><table id="daily"></table></div>
      <div class="card"><b>卡关 Top 10（按失败次数）</b><table id="hard"></table></div>
      <div class="card"><b>全网常错词 Top 20（云同步聚合）</b><table id="weak"></table></div>
      <div class="card"><b>玩法与事件分布</b><table id="events"></table></div>
    </div>
  </div>
</div>
<script>
const KEY = 'wg_admin_token';
const $ = (id) => document.getElementById(id);
async function load() {
  const token = sessionStorage.getItem(KEY) || '';
  if (!token) { $('loginBox').style.display = 'flex'; $('app').style.display = 'none'; return; }
  const res = await fetch('/api/dashboard', { headers: { Authorization: 'Bearer ' + token } });
  if (res.status === 401) {
    sessionStorage.removeItem(KEY);
    $('loginBox').style.display = 'flex';
    $('app').style.display = 'none';
    $('err').textContent = '口令不正确，请重新输入';
    return;
  }
  const d = await res.json();
  $('loginBox').style.display = 'none';
  $('app').style.display = 'block';
  $('meta').textContent = '版本 v' + d.version + ' · 更新时间 ' + new Date().toLocaleString();
  $('kpis').innerHTML = [
    ['近 7 天活跃设备', d.uniqueUsers7d],
    ['累计独立设备', d.uniqueUsersTotal],
    ['跨日留存率', d.retentionRatePct + '%'],
    ['云同步档案', d.syncedProfiles],
    ['分享短链数', d.shareLinks],
    ['累计上报事件', d.totalEvents],
  ].map(([k, v]) => '<div class="card"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>').join('');

  $('daily').innerHTML = '<tr><th>日期</th><th>设备</th><th>局数</th><th>过关率</th></tr>' +
    d.daily.slice().reverse().map((r) => '<tr><td>' + r.date + '</td><td>' + r.users + '</td><td>' + r.sessions + '</td><td>' + (r.winRate === null ? '-' : r.winRate + '%') + '</td></tr>').join('');

  $('hard').innerHTML = '<tr><th>关卡</th><th>玩/败</th><th>失败率</th></tr>' +
    (d.hardLevels.length ? d.hardLevels.map((r) => '<tr><td>' + r.level + '</td><td>' + r.plays + '/' + r.fails + '</td><td>' + r.failRate + '%</td></tr>').join('') : '<tr><td colspan="3">暂无失败记录</td></tr>');

  $('weak').innerHTML = '<tr><th>单词</th><th>累计错次</th></tr>' +
    (d.topWeakWords.length ? d.topWeakWords.map((r) => '<tr><td><b>' + r.word + '</b></td><td>' + r.missed + '</td></tr>').join('') : '<tr><td colspan="2">暂无云同步错词数据</td></tr>');

  const maxEv = Math.max(1, ...d.topEvents.map((e) => e.count));
  $('events').innerHTML = '<tr><th>事件</th><th>次数</th></tr>' +
    (d.topEvents.length ? d.topEvents.map((r) => '<tr><td>' + r.event + '</td><td><span class="bar" style="width:' + Math.max(8, Math.round((r.count / maxEv) * 90)) + 'px"></span> ' + r.count + '</td></tr>').join('') : '<tr><td colspan="2">暂无上报事件</td></tr>');
}
$('go').onclick = () => { const v = $('tok').value.trim(); if (!v) return; sessionStorage.setItem(KEY, v); $('err').textContent = ''; load(); };
$('tok').onkeydown = (e) => { if (e.key === 'Enter') $('go').click(); };
$('refresh').onclick = () => load();
$('logout').onclick = () => { sessionStorage.removeItem(KEY); load(); };
load();
</script>
</body>
</html>`;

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
      return sendJson(res, 200, { ok: true, version: '6.0', uptimeSec: Math.round(process.uptime()) });
    }

    if (p === '/api/admin' && req.method === 'GET') {
      return sendHtml(res, 200, ADMIN_HTML);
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

    // Weekly Seeded Leaderboard: GET / POST /api/leaderboard/:week
    const lbMatch = p.match(/^\/api\/leaderboard\/(\d{4}-W\d{2})$/);
    if (lbMatch) {
      const week = lbMatch[1];
      const file = path.join(LEADERBOARD_DIR, `${week}.json`);
      const loadBoard = async () => {
        try {
          const arr = JSON.parse(await fs.readFile(file, 'utf8'));
          return Array.isArray(arr) ? arr : [];
        } catch {
          return [];
        }
      };
      if (req.method === 'GET') {
        return sendJson(res, 200, { ok: true, week, entries: await loadBoard() });
      }
      if (req.method === 'POST') {
        const raw = await readBody(req);
        const body = JSON.parse(raw);
        const score = Math.max(0, Math.min(100_000, Math.round(Number(body?.score) || 0)));
        const combo = Math.max(0, Math.min(200, Math.round(Number(body?.combo) || 0)));
        const profileId = safeKey(body?.profileId || '') || crypto.randomBytes(4).toString('hex');
        const name = String(body?.name || '小守卫').replace(/[<>&"'\\]/g, '').trim().slice(0, 16) || '小守卫';
        const school = typeof body?.school === 'string' ? body.school.replace(/[<>&"'\\]/g, '').slice(0, 12) : undefined;
        const list = await loadBoard();
        const map = new Map(list.map((e) => [e.profileId, e]));
        const prev = map.get(profileId);
        if (!prev || score > prev.score) {
          map.set(profileId, { profileId, name, score, combo, ...(school ? { school } : {}), at: Date.now() });
        }
        const sorted = [...map.values()].sort((a, b) => b.score - a.score || b.combo - a.combo).slice(0, 25);
        await atomicWrite(file, JSON.stringify(sorted));
        const rank = sorted.findIndex((e) => e.profileId === profileId) + 1;
        return sendJson(res, 200, { ok: true, week, rank: rank || 1, entries: sorted });
      }
    }

    // World Boss Raid: GET /api/world-boss, POST /api/world-boss/hit
    if (p === '/api/world-boss' && req.method === 'GET') {
      const week = safeKey(url.searchParams.get('week') || 'default') || 'default';
      const file = path.join(WORLD_BOSS_DIR, `${week}.json`);
      try {
        const data = JSON.parse(await fs.readFile(file, 'utf8'));
        return sendJson(res, 200, { ok: true, ...data });
      } catch {
        return sendJson(res, 200, { ok: true, week, hp: 50000, maxHp: 50000, hits: 0, topHeroes: [] });
      }
    }
    if (p === '/api/world-boss/hit' && req.method === 'POST') {
      const raw = await readBody(req);
      const body = JSON.parse(raw);
      const week = safeKey(body?.week || 'default') || 'default';
      const maxHp = Math.max(1000, Math.min(500000, Number(body?.maxHp) || 50000));
      const dmg = Math.max(10, Math.min(5000, Math.round(Number(body?.damage) || 0)));
      const name = String(body?.name || '小守卫').replace(/[<>&"'\\]/g, '').trim().slice(0, 16) || '小守卫';
      const pid = safeKey(body?.profileId || name) || 'anon';
      const file = path.join(WORLD_BOSS_DIR, `${week}.json`);
      let st = { week, hp: maxHp, maxHp, hits: 0, heroes: {} };
      try {
        st = { ...st, ...JSON.parse(await fs.readFile(file, 'utf8')) };
      } catch {
        // fresh boss
      }
      st.hp = Math.max(0, (Number(st.hp) || maxHp) - dmg);
      st.hits = (Number(st.hits) || 0) + 1;
      const prev = st.heroes[pid] || { name, damage: 0 };
      st.heroes[pid] = { name, damage: (Number(prev.damage) || 0) + dmg };
      const topHeroes = Object.values(st.heroes)
        .sort((a, b) => b.damage - a.damage)
        .slice(0, 10);
      await atomicWrite(file, JSON.stringify({ ...st, topHeroes }));
      return sendJson(res, 200, { ok: true, week, hp: st.hp, maxHp: st.maxHp, hits: st.hits, topHeroes });
    }

    // Class Dictation Weak-Word Radar (Privacy-Safe Aggregate): GET / POST /api/class-radar/:id
    const radarMatch = p.match(/^\/api\/class-radar\/([a-zA-Z0-9_-]{3,24})$/);
    if (radarMatch) {
      const id = safeKey(radarMatch[1]);
      const file = path.join(RADAR_DIR, `${id}.json`);
      const loadRadar = async () => {
        try {
          return JSON.parse(await fs.readFile(file, 'utf8'));
        } catch {
          return { id, participants: 0, totalAcc: 0, misses: {} };
        }
      };
      if (req.method === 'GET') {
        const r = await loadRadar();
        const avgAcc = r.participants > 0 ? Math.round((r.totalAcc / r.participants) * 100) : 0;
        const topMissed = Object.entries(r.misses || {})
          .sort((a, b) => Number(b[1]) - Number(a[1]))
          .slice(0, 8)
          .map(([word, count]) => ({ word, count: Number(count) }));
        return sendJson(res, 200, { ok: true, id, participants: r.participants, avgAcc, topMissed });
      }
      if (req.method === 'POST') {
        const raw = await readBody(req);
        const body = JSON.parse(raw);
        const acc = Math.max(0, Math.min(1, Number(body?.accuracy) || 0));
        const missedWords = Array.isArray(body?.missedWords)
          ? body.missedWords.filter((w) => typeof w === 'string').slice(0, 40)
          : [];
        const r = await loadRadar();
        r.participants = (Number(r.participants) || 0) + 1;
        r.totalAcc = (Number(r.totalAcc) || 0) + acc;
        r.misses = r.misses || {};
        for (const w of missedWords) {
          const clean = String(w).toLowerCase().replace(/[^a-z '-]/g, '').slice(0, 24);
          if (clean) r.misses[clean] = (Number(r.misses[clean]) || 0) + 1;
        }
        await atomicWrite(file, JSON.stringify(r));
        const avgAcc = Math.round((r.totalAcc / r.participants) * 100);
        const topMissed = Object.entries(r.misses)
          .sort((a, b) => Number(b[1]) - Number(a[1]))
          .slice(0, 8)
          .map(([word, count]) => ({ word, count: Number(count) }));
        return sendJson(res, 200, { ok: true, id, participants: r.participants, avgAcc, topMissed });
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

    // Admin Analytics JSON: GET /api/dashboard
    if (p === '/api/dashboard' && req.method === 'GET') {
      if (!checkAdminAuth(req, url)) {
        return sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
      }
      return sendJson(res, 200, await buildDashboardData());
    }

    return sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'INTERNAL_ERROR';
    return sendJson(res, msg === 'BODY_TOO_LARGE' ? 413 : 500, { ok: false, error: msg });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[word-guard-api] v6.0 listening on :${PORT}, dataDir=${DATA_DIR}`);
});
