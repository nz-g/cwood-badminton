// Cloudflare Worker for Cwood Smash Lab.
//
// This is the ONLY place the GitHub token lives. The website never sees it: it sends the admin
// passcode plus a specific action ("add this match", "delete that one"...) and this Worker validates
// it, applies it to the *latest* data.json on GitHub, and commits the result.
//
// Secrets (set in Cloudflare, never in this repo):  GITHUB_TOKEN, ADMIN_PASSCODE
// Optional variables (defaults below):               GH_OWNER, GH_REPO, GH_BRANCH, DATA_PATH,
//                                                    LOG_DIR, ALLOWED_ORIGIN, FAIL_DELAY_MS
// Setup instructions: worker/README.md

const DEFAULTS = {
  GH_OWNER: 'nz-g',
  GH_REPO: 'cwood-badminton',
  GH_BRANCH: 'main',
  DATA_PATH: 'data.json',
  LOG_DIR: 'logs',
  ALLOWED_ORIGIN: 'https://nz-g.github.io',   // comma-separated list allowed
  FAIL_DELAY_MS: '400'                         // small delay on a wrong passcode to slow guessing
};

const BRACKETS = ['5-15', '15-20', '20-30', '30-40', '40-50', '50-60', '60-70', '70-80', '80-90'];
const MAX_BODY_BYTES = 10000;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export default {
  async fetch(request, env, ctx) {
    const cfg = { ...DEFAULTS, ...env };
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowed = String(cfg.ALLOWED_ORIGIN).split(',').map(s => s.trim()).filter(Boolean);
    const originOk = !origin || allowed.includes(origin);
    const headers = responseHeaders(origin && originOk ? origin : null);

    if (request.method === 'OPTIONS') return new Response(null, { status: originOk ? 204 : 403, headers });
    if (!originOk) return reply(403, { ok: false, error: 'Origin not allowed' }, headers);

    try {
      if (request.method === 'GET' && url.pathname === '/') return reply(200, { ok: true, service: 'cwood-badminton-api' }, headers);
      if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
      if (!cfg.GITHUB_TOKEN || !cfg.ADMIN_PASSCODE) throw new HttpError(500, 'The server is not set up yet (missing secrets).');

      const body = await readJson(request);
      if (!(await passcodeOk(body.passcode, cfg.ADMIN_PASSCODE))) {
        await sleep(Number(cfg.FAIL_DELAY_MS) || 0);
        throw new HttpError(401, 'Incorrect passcode');
      }
      if (url.pathname === '/login') return reply(200, { ok: true }, headers);
      if (url.pathname !== '/action') throw new HttpError(404, 'Not found');

      if (typeof body.action !== 'string' || !Object.prototype.hasOwnProperty.call(ACTIONS, body.action)) throw new HttpError(400, 'Unknown action');
      const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
      const { data, log } = await mutate(cfg, d => ACTIONS[body.action](d, payload));
      ctx.waitUntil(appendLog(cfg, log));
      return reply(200, { ok: true, data }, headers);
    } catch (err) {
      if (err instanceof HttpError) return reply(err.status, { ok: false, error: err.message }, headers);
      console.error('Unexpected error', err);
      return reply(500, { ok: false, error: 'Unexpected server error' }, headers);
    }
  }
};

// ──────────────────────── actions (each validates, then mutates `data`) ─────────────────────────
const ACTIONS = {
  addPlayer(data, p) {
    const name = cleanName(p.name), bracket = cleanBracket(p.ageBracket);
    if (data.players.some(x => sameName(x.name, name))) throw new HttpError(409, `A player named "${name}" already exists.`);
    const player = { id: newId('p_', data.players), name, ageBracket: bracket };
    data.players.push(player);
    return { action: 'PLAYER_ADD', detail: `id=${player.id} name="${name}" bracket=${bracket}` };
  },

  editPlayer(data, p) {
    const player = data.players.find(x => x.id === p.id);
    if (!player) throw new HttpError(404, 'That player no longer exists.');
    const name = cleanName(p.name), bracket = cleanBracket(p.ageBracket);
    if (data.players.some(x => x.id !== player.id && sameName(x.name, name))) throw new HttpError(409, `A player named "${name}" already exists.`);
    const was = `"${player.name}" (${player.ageBracket})`;
    player.name = name; player.ageBracket = bracket;
    return { action: 'PLAYER_EDIT', detail: `id=${player.id} | ${was} -> "${name}" (${bracket})` };
  },

  addMatch(data, p) {
    const t1 = teamOf(data, p.team1), t2 = teamOf(data, p.team2);
    if (new Set([...t1, ...t2]).size !== 4) throw new HttpError(400, 'All 4 players must be different.');
    const [a, b] = checkScores(p.scoreA, p.scoreB);
    const match = { id: newId('m_', data.matches), date: cleanDate(p.date), type: 'doubles', team1: t1, team2: t2, scores: [{ a, b }] };
    data.matches.push(match);
    return { action: 'MATCH_ADD', detail: `id=${match.id} date=${match.date} | ${names(data, t1)} (${a}) - (${b}) ${names(data, t2)}` };
  },

  editMatch(data, p) {
    const m = data.matches.find(x => x.id === p.id);
    if (!m) throw new HttpError(404, 'That match no longer exists (it may have been deleted on another device).');
    const [a, b] = checkScores(p.scoreA, p.scoreB);
    const old = m.scores[0];
    m.scores = [{ a, b }];
    return { action: 'MATCH_EDIT', detail: `id=${m.id} date=${m.date} | ${names(data, m.team1)} vs ${names(data, m.team2)} | ${old.a}-${old.b} -> ${a}-${b}` };
  },

  deleteMatch(data, p) {
    const i = data.matches.findIndex(x => x.id === p.id);
    if (i === -1) throw new HttpError(404, 'That match was already deleted.');
    const [m] = data.matches.splice(i, 1);
    const s = m.scores[0];
    return { action: 'MATCH_DELETE', detail: `id=${m.id} date=${m.date} | ${names(data, m.team1)} (${s.a}) - (${s.b}) ${names(data, m.team2)}` };
  }
};

// ──────────────────────── validation helpers ────────────────────────
function cleanName(v) {
  if (typeof v !== 'string') throw new HttpError(400, 'Enter a player name.');
  const name = v.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 40) throw new HttpError(400, 'Player names must be 1 to 40 characters.');
  if (/[\u0000-\u001f\u007f<>]/.test(name)) throw new HttpError(400, 'Player names cannot contain < or > or control characters.');
  return name;
}
function cleanBracket(v) {
  if (!BRACKETS.includes(v)) throw new HttpError(400, 'Choose an age bracket from the list.');
  return v;
}
const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

function whole(v) {
  if (typeof v === 'number' && Number.isInteger(v)) return v;
  if (typeof v === 'string' && /^\d{1,3}$/.test(v.trim())) return Number(v);
  return NaN;
}
function checkScores(winner, loser) {
  const a = whole(winner), b = whole(loser);
  if (Number.isNaN(a) || Number.isNaN(b)) throw new HttpError(400, 'Scores must be whole numbers.');
  if (a < 21 || a > 30) throw new HttpError(400, 'The winner score must be between 21 and 30.');
  if (b < 0 || b > 29) throw new HttpError(400, 'The runner-up score must be between 0 and 29.');
  if (a <= b) throw new HttpError(400, 'The winner score must be higher than the runner-up score.');
  return [a, b];
}
function cleanDate(v) {
  if (v === undefined || v === null || v === '') return new Date().toISOString().slice(0, 10);
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, 'Invalid date.');
  const d = new Date(v + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new HttpError(400, 'Invalid date.');
  if (d.getTime() > Date.now() + 2 * 86400000) throw new HttpError(400, 'The date cannot be in the future.');
  if (d.getUTCFullYear() < 2020) throw new HttpError(400, 'Invalid date.');
  return v;
}
function teamOf(data, ids) {
  const ok = Array.isArray(ids) && ids.length === 2 && ids.every(id => typeof id === 'string' && data.players.some(p => p.id === id));
  if (!ok) throw new HttpError(400, 'Select two valid players for each team.');
  return [ids[0], ids[1]];
}
const names = (data, ids) => ids.map(id => (data.players.find(p => p.id === id) || { name: 'Unknown' }).name).join(' & ');
function newId(prefix, existing) {
  const used = new Set(existing.map(x => x.id));
  let id = prefix + Date.now(), n = 0;
  while (used.has(id)) id = prefix + Date.now() + '_' + (++n);
  return id;
}

// ──────────────────────── GitHub: read-modify-write with conflict retry ────────────────────────
async function mutate(cfg, apply) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const file = await ghGet(cfg, cfg.DATA_PATH);
    if (!file) throw new HttpError(502, `${cfg.DATA_PATH} was not found in the repository.`);
    let data;
    try { data = JSON.parse(file.text); } catch { throw new HttpError(502, `${cfg.DATA_PATH} on GitHub is not valid JSON; refusing to overwrite it.`); }
    if (!data || !Array.isArray(data.players) || !Array.isArray(data.matches)) throw new HttpError(502, `${cfg.DATA_PATH} has an unexpected shape; refusing to overwrite it.`);

    const log = apply(data);                       // throws HttpError on invalid input; nothing is written then
    const res = await ghPut(cfg, cfg.DATA_PATH, JSON.stringify(data, null, 2), file.sha, `Update league data (${log.action})`);
    if (res.status === 409) continue;               // someone saved in between: re-read the newest data and re-apply
    if (!res.ok) throw githubError(res.status);
    return { data, log };
  }
  throw new HttpError(409, 'The league data kept changing while saving. Please try again.');
}

async function appendLog(cfg, log) {                // best effort: never fails the request
  const month = new Date().toISOString().slice(0, 7);
  const path = `${cfg.LOG_DIR}/${month}.log`;
  const line = `[${new Date().toISOString()}] [${log.action}] ${log.detail}\n`;
  try {
    for (let i = 0; i < 3; i++) {
      const cur = await ghGet(cfg, path);
      const res = await ghPut(cfg, path, (cur ? cur.text : '') + line, cur ? cur.sha : undefined, `Log ${log.action} (${month})`);
      if (res.status !== 409 && res.status !== 422) { if (!res.ok) console.warn('audit log write failed', res.status); return; }
    }
  } catch (err) { console.warn('audit log skipped', err); }
}

function ghUrl(cfg, path) {
  return `https://api.github.com/repos/${encodeURIComponent(cfg.GH_OWNER)}/${encodeURIComponent(cfg.GH_REPO)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
}
const ghHeaders = cfg => ({
  Authorization: `Bearer ${cfg.GITHUB_TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'cwood-badminton-worker'          // GitHub rejects requests without one
});
async function ghGet(cfg, path) {
  const res = await fetch(`${ghUrl(cfg, path)}?ref=${encodeURIComponent(cfg.GH_BRANCH)}`, { headers: ghHeaders(cfg) });
  if (res.status === 404) return null;
  if (!res.ok) throw githubError(res.status);
  const j = await res.json();
  return { sha: j.sha, text: fromB64(j.content) };
}
function ghPut(cfg, path, text, sha, message) {
  return fetch(ghUrl(cfg, path), {
    method: 'PUT',
    headers: { ...ghHeaders(cfg), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, content: toB64(text), branch: cfg.GH_BRANCH, ...(sha ? { sha } : {}) })
  });
}
function githubError(status) {
  if (status === 401 || status === 403) return new HttpError(502, "The server's GitHub token was rejected (expired or revoked?). The site owner needs to update it.");
  return new HttpError(502, 'GitHub could not save the change. Nothing was changed; please try again.');
}

// ──────────────────────── small utilities ────────────────────────
async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, 'Request too large');
  let body;
  try { body = JSON.parse(text); } catch { throw new HttpError(400, 'Invalid request'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid request');
  return body;
}
async function digest(s) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }
async function passcodeOk(given, expected) {       // compares fixed-length hashes in constant time
  if (typeof given !== 'string' || given.length === 0 || given.length > 200) return false;
  const [a, b] = await Promise.all([digest(given), digest(String(expected))]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
function toB64(s) { let bin = ''; for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b); return btoa(bin); }
function fromB64(b64) { const bin = atob(String(b64).replace(/\s/g, '')); return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
function responseHeaders(origin) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (origin) Object.assign(h, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
  return h;
}
function reply(status, body, headers) { return new Response(JSON.stringify(body), { status, headers }); }
