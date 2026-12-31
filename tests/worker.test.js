'use strict';
// Direct tests of the Worker's behaviour at its edges (no browser involved).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { FakeGitHub } = require('./lib/fakegithub');

const ROOT = process.env.APP_ROOT || path.resolve(__dirname, '..');
const WORKER_FILE = path.join(ROOT, 'worker', 'worker.mjs');
const PASS = 'test-pass-123', ORIGIN = 'https://nz-g.github.io';
const PLAYERS = [1, 2, 3, 4, 5].map(i => ({ id: 'p' + i, name: 'P' + i, ageBracket: '20-30' }));

async function setup(data = { players: PLAYERS, matches: [] }) {
  const worker = (await import(pathToFileURL(WORKER_FILE).href + '?' + Math.random())).default;
  const fake = new FakeGitHub(data); fake.validTokens.add('tok'); globalThis.fetch = fake.fetch;
  const env = { GITHUB_TOKEN: 'tok', ADMIN_PASSCODE: PASS, FAIL_DELAY_MS: '0' };
  const bg = [];
  const call = async (pathname, body, { origin = ORIGIN, method = 'POST', raw } = {}) => {
    const res = await worker.fetch(new Request('https://api.test' + pathname, { method, headers: { 'content-type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: method === 'GET' || method === 'OPTIONS' ? undefined : (raw ?? JSON.stringify(body)) }), env, { waitUntil: p => bg.push(p) });
    await Promise.all(bg.splice(0)); return { status: res.status, headers: res.headers, json: await res.json().catch(() => null) };
  };
  const act = (action, payload, extra = {}) => call('/action', { passcode: PASS, action, payload, ...extra });
  return { fake, env, call, act, worker };
}
const M = { team1: ['p1', 'p2'], team2: ['p3', 'p4'], scoreA: 21, scoreB: 15 };

test('health check answers without auth and reveals nothing sensitive', async () => {
  const { call } = await setup(); const r = await call('/', null, { method: 'GET' });
  assert.equal(r.status, 200); assert.deepEqual(r.json, { ok: true, service: 'cwood-badminton-api' });
});
test('CORS: preflight allowed for the site, refused for others; responses echo only the allowed origin', async () => {
  const { call, act } = await setup();
  const ok = await call('/action', null, { method: 'OPTIONS' });
  assert.equal(ok.status, 204); assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal((await call('/action', null, { method: 'OPTIONS', origin: 'https://evil.example' })).status, 403);
  const r = await act('addMatch', M); assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN); assert.equal(r.headers.get('cache-control'), 'no-store');
});
test('a write conflict on GitHub is retried against the newest data, so no one else\'s change is lost', async () => {
  const { fake, act } = await setup();
  fake.forceConflict = 2;                                              // GitHub says "stale sha" twice
  const r = await act('addMatch', M);
  assert.equal(r.status, 200); assert.equal(fake.json().matches.length, 1);
  assert.equal(fake.requests.filter(x => x.startsWith('GET') && x.includes('/contents/data.json')).length, 3, 're-read before each retry');
});
test('gives up cleanly (409) if the data keeps changing, and writes nothing', async () => {
  const { fake, act } = await setup(); fake.forceConflict = 99;
  const r = await act('addMatch', M); assert.equal(r.status, 409); assert.equal(fake.json().matches.length, 0);
});
test('a revoked/expired GitHub token gives the admin a clear message (not a mystery error)', async () => {
  const { fake, act } = await setup(); fake.validTokens.clear();
  const r = await act('addMatch', M); assert.equal(r.status, 502); assert.match(r.json.error, /token was rejected/i);
});
test('a corrupted data.json is never overwritten', async () => {
  const { fake, act } = await setup(); fake.write('data.json', '{ not json');
  const r = await act('addMatch', M); assert.equal(r.status, 502); assert.equal(fake.text('data.json'), '{ not json');
  fake.write('data.json', JSON.stringify({ players: 'oops' }));
  assert.equal((await act('addMatch', M)).status, 502);
});
test('a GitHub outage reports "nothing was changed" and the file is untouched', async () => {
  const { fake, act } = await setup(); const before = fake.text('data.json'); fake.failPut = 1;
  const r = await act('addMatch', M); assert.equal(r.status, 502); assert.match(r.json.error, /nothing was changed/i); assert.equal(fake.text('data.json'), before);
});
test('input validation: every bad request is refused with a reason and changes nothing', async () => {
  const { fake, act } = await setup(); const before = fake.text('data.json');
  const bad = [
    ['addMatch', { ...M, scoreA: 21, scoreB: 21 }, 400], ['addMatch', { ...M, scoreA: 20, scoreB: 5 }, 400], ['addMatch', { ...M, scoreA: 31, scoreB: 5 }, 400],
    ['addMatch', { ...M, scoreA: 21, scoreB: -1 }, 400], ['addMatch', { ...M, scoreA: 21.5, scoreB: 3 }, 400], ['addMatch', { ...M, scoreA: '21; DROP', scoreB: 3 }, 400],
    ['addMatch', { ...M, team2: ['p1', 'p4'] }, 400], ['addMatch', { ...M, team1: ['p1', 'p1'] }, 400], ['addMatch', { ...M, team1: ['p1', 'ghost'] }, 400],
    ['addMatch', { ...M, team1: ['p1'] }, 400], ['addMatch', { ...M, date: '2026-13-45' }, 400], ['addMatch', { ...M, date: '2999-01-01' }, 400],
    ['addPlayer', { name: '', ageBracket: '20-30' }, 400], ['addPlayer', { name: 'x'.repeat(41), ageBracket: '20-30' }, 400], ['addPlayer', { name: '<script>', ageBracket: '20-30' }, 400],
    ['addPlayer', { name: 'Bob\u0000Injected', ageBracket: '20-30' }, 400], ['addPlayer', { name: 'Bob\u001b[31mred', ageBracket: '20-30' }, 400], ['addPlayer', { name: 'Bob', ageBracket: '99-100' }, 400], ['addPlayer', { name: ' p1 ', ageBracket: '20-30' }, 409],
    ['editPlayer', { id: 'nope', name: 'X', ageBracket: '20-30' }, 404], ['editPlayer', { id: 'p1', name: 'p2', ageBracket: '20-30' }, 409],
    ['editMatch', { id: 'nope', scoreA: 21, scoreB: 3 }, 404], ['deleteMatch', { id: 'nope' }, 404],
    ['__proto__', {}, 400], ['constructor', {}, 400], ['nonsense', {}, 400]
  ];
  for (const [a, p, status] of bad) { const r = await act(a, p); assert.equal(r.status, status, `${a} ${JSON.stringify(p)} -> ${r.status} ${r.json && r.json.error}`); assert.ok(r.json.error); }
  assert.equal(fake.text('data.json'), before, 'nothing changed');
});
test('malformed / oversized requests are refused', async () => {
  const { call } = await setup();
  assert.equal((await call('/action', null, { raw: 'not json' })).status, 400);
  assert.equal((await call('/action', null, { raw: '[1,2]' })).status, 400);
  assert.equal((await call('/action', null, { raw: JSON.stringify({ passcode: PASS, pad: 'x'.repeat(20000) }) })).status, 413);
  assert.equal((await call('/nowhere', { passcode: PASS })).status, 404);
  assert.equal((await call('/', null, { method: 'DELETE' })).status, 405);
});
test('passcode: wrong, empty, non-string and prefix guesses are all rejected', async () => {
  const { call } = await setup();
  for (const p of ['', 'test', PASS + 'x', PASS.slice(0, -1), null, 123, ['x'], { a: 1 }, 'x'.repeat(500)]) assert.equal((await call('/login', { passcode: p })).status, 401, JSON.stringify(p));
  assert.equal((await call('/login', {})).status, 401);
  assert.equal((await call('/login', { passcode: PASS })).status, 200);
});
test('server without secrets configured refuses to do anything', async () => {
  const { worker, fake } = await setup();
  const r = await worker.fetch(new Request('https://api.test/login', { method: 'POST', body: JSON.stringify({ passcode: 'x' }) }), {}, { waitUntil() {} });
  assert.equal(r.status, 500);
});
test('players\' ids and match ids are unique even when created in the same millisecond', async () => {
  const { fake, act } = await setup(); const realNow = Date.now; Date.now = () => 1700000000000;
  try { await act('addPlayer', { name: 'A1', ageBracket: '20-30' }); await act('addPlayer', { name: 'A2', ageBracket: '20-30' }); await act('addMatch', M); await act('addMatch', { ...M, scoreB: 3 }); } finally { Date.now = realNow; }
  const d = fake.json(); assert.equal(new Set(d.players.map(p => p.id)).size, d.players.length); assert.equal(new Set(d.matches.map(m => m.id)).size, 2);
});
test('audit log: one correctly-formatted line per change, appended in order, survives log conflicts', async () => {
  const { fake, act } = await setup();
  await act('addMatch', M); const id = fake.json().matches[0].id;
  await act('editMatch', { id, scoreA: 21, scoreB: 10 }); fake.forceConflict = 1; await act('deleteMatch', { id });
  const log = Object.entries(fake.files).find(([k]) => k.startsWith('logs/'))[1].text.trim().split('\n');
  assert.equal(log.length, 3); assert.match(log[0], /^\[\d{4}-\d\d-\d\dT[\d:.]+Z\] \[MATCH_ADD\] id=m_\d+ date=\d{4}-\d\d-\d\d \| P1 & P2 \(21\) - \(15\) P3 & P4$/);
  assert.match(log[1], /\[MATCH_EDIT\].*21-15 -> 21-10$/); assert.match(log[2], /\[MATCH_DELETE\]/);
});
test('a failing audit log never fails or blocks the actual change', async () => {
  const { fake, act } = await setup(); const orig = fake.fetch;
  globalThis.fetch = (u, o = {}) => String(u).includes('/logs/') ? Promise.reject(new Error('boom')) : orig(u, o);
  const r = await act('addMatch', M); assert.equal(r.status, 200); assert.equal(fake.json().matches.length, 1);
});
test('Unicode names round-trip through GitHub\'s base64 intact', async () => {
  const { fake, act } = await setup();
  await act('addPlayer', { name: 'Zoë Ñandú 李雷 🏸', ageBracket: '20-30' });
  assert.ok(fake.json().players.some(p => p.name === 'Zoë Ñandú 李雷 🏸'));
});

test('a name containing a newline cannot forge extra audit-log lines (whitespace is collapsed to one space)', async () => {
  const { fake, act } = await setup();
  const r = await act('addPlayer', { name: 'Bob\n[MATCH_DELETE] x\t', ageBracket: '20-30' });
  assert.equal(r.status, 200);
  const stored = fake.json().players.find(p => p.id.startsWith('p_')).name;
  assert.ok(!/[\n\r\t]/.test(stored), 'no line breaks or tabs survive: ' + JSON.stringify(stored));
  const log = Object.entries(fake.files).find(([k]) => k.startsWith('logs/'))[1].text.trim().split('\n');
  assert.equal(log.length, 1, 'still exactly one log line');
});
