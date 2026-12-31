'use strict';
// End-to-end UAT: boots the real index.html + JS in a simulated browser, talks to a fake GitHub
// (and, when the repo has one, the real Cloudflare Worker module). Written as *expected* behaviour.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { FakeGitHub, sleep } = require('./lib/fakegithub');
const { boot } = require('./lib/harness');

const ROOT = process.env.APP_ROOT || path.resolve(__dirname, '..');
const WORKER_FILE = path.join(ROOT, 'worker', 'worker.mjs');
const HAS_WORKER = fs.existsSync(WORKER_FILE);
const PASS = 'test-pass-123';
const REAL = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
const ID = Object.fromEntries(REAL.players.map(p => [p.name, p.id]));          // Adam -> p1 ...
const T = (...n) => n.map(x => ID[x]);

async function world({ matches = [], players = REAL.players } = {}) {
  const fake = new FakeGitHub({ players, matches });
  let worker, workerEnv;
  if (HAS_WORKER) {
    worker = (await import(pathToFileURL(WORKER_FILE).href + '?' + Math.random())).default;
    workerEnv = { GITHUB_TOKEN: 'test-token', ADMIN_PASSCODE: PASS, GH_OWNER: 'nz-g', GH_REPO: 'cwood-badminton', GH_BRANCH: 'main', DATA_PATH: 'data.json', LOG_DIR: 'logs', ALLOWED_ORIGIN: 'https://nz-g.github.io', FAIL_DELAY_MS: '0' };
    fake.validTokens.add('test-token');
    globalThis.fetch = fake.fetch;                                              // the Worker's outbound calls
  }
  const clients = [];
  const client = async (opts = {}) => {
    const u = await boot({ root: ROOT, fake, worker, workerEnv, passcode: HAS_WORKER ? PASS : 'cwood' });
    if (HAS_WORKER) u.w.eval('API_URL = "https://cwood-api.test"');
    if (!opts.noLoad) await u.load();
    clients.push(u); return u;
  };
  return { fake, client, worker, workerEnv, done: () => clients.forEach(c => c.close()) };
}
const matchesOf = fake => fake.json().matches;
const T_ = (name, fn) => test(name, async t => { const W = await world(); try { await fn(W, t); } finally { W.done(); } });

// ───────────────────────── security ─────────────────────────
test('SEC: no GitHub credentials are shipped to browsers (any served file, any encoding we can spot)', () => {
  const hits = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      if (['.git', 'node_modules', 'tests', 'worker'].includes(f.name)) continue;
      const p = path.join(d, f.name);
      if (f.isDirectory()) { walk(p); continue; }
      if (!/\.(html|js|json|css|md)$/.test(f.name)) continue;
      const s = fs.readFileSync(p, 'utf8');
      if (/github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,}|Z2l0aHViX3BhdF|getGitHubToken|["']?Authorization["']?\s*:|method:\s*["'](PUT|PATCH|DELETE)["']/i.test(s)) hits.push(path.relative(ROOT, p));
    }
  })(ROOT);
  assert.deepEqual(hits, [], 'files containing a token, a token decoder, or direct GitHub write calls: ' + hits.join(', '));
});
T_('SEC: with the passcode the browser can sign in; with a wrong one it cannot', async ({ client }) => {
  const u = await client();
  await u.login('definitely-wrong'); assert.equal(u.state().isAdmin, false); assert.match(u.lastAlert() || '', /incorrect/i);
  await u.login(); assert.equal(u.state().isAdmin, true);
  assert.equal(u.w.document.querySelectorAll('.admin-only.hidden').length, 0, 'admin tabs revealed');
});
test('SEC: the write API refuses callers without the passcode and foreign origins', { skip: !HAS_WORKER && 'no worker in this tree' }, async () => {
  const { fake, worker, workerEnv, done } = await world();
  const call = (body, origin = 'https://nz-g.github.io') => worker.fetch(new Request('https://cwood-api.test/action', { method: 'POST', headers: { 'content-type': 'application/json', Origin: origin }, body: JSON.stringify(body) }), workerEnv, { waitUntil() {} });
  const before = fake.text('data.json');
  const good = { action: 'addPlayer', payload: { name: 'Mallory', ageBracket: '20-30' } };
  assert.equal((await call({ ...good })).status, 401, 'no passcode');
  assert.equal((await call({ ...good, passcode: 'nope' })).status, 401, 'wrong passcode');
  assert.equal((await call({ ...good, passcode: PASS }, 'https://evil.example')).status, 403, 'foreign origin');
  assert.equal(fake.text('data.json'), before, 'data untouched by refused calls');
  assert.equal((await call({ ...good, passcode: PASS })).status, 200, 'sanity: valid call works');
  done();
});
test('SEC: browser never presents a GitHub token (all writes go through the API)', { skip: !HAS_WORKER && 'legacy client talks to GitHub directly' }, async () => {
  const W = await world(); const u = await W.client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  assert.equal(matchesOf(W.fake).length, 1);
  assert.ok(u.ui.apiCalls.length > 0, 'client used the API');
  W.done();
});

// ───────────────────────── core flows ─────────────────────────
T_('FLOW: record a match -> saved to data.json, Elo and history update', async ({ fake, client }) => {
  const u = await client(); await u.login();
  assert.equal(u.eloOf('Adam'), 1000);
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  const saved = matchesOf(fake);
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].team1, T('Adam', 'Paul')); assert.deepEqual(saved[0].scores, [{ a: 21, b: 15 }]);
  assert.match(saved[0].date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(u.eloOf('Adam'), 1016); assert.equal(u.eloOf('Paul'), 1016);
  assert.equal(u.eloOf('Vince'), 984); assert.equal(u.eloOf('Truc'), 984);
  assert.equal(u.eloOf('Phil'), 1000);
  assert.match(u.historyText()[0], /Adam & Paul \(21\) - \(15\) Vince & Truc/);
});
T_('FLOW: every change is written to the audit log', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  const id = matchesOf(fake)[0].id;
  await u.editMatch(id, 21, 10); await u.deleteMatch(id); await u.addPlayer('Zed');
  const logs = Object.keys(fake.files).filter(k => k.startsWith('logs/')).map(k => fake.text(k)).join('\n');
  for (const a of ['MATCH_ADD', 'MATCH_EDIT', 'MATCH_DELETE', 'PLAYER_ADD']) assert.match(logs, new RegExp(a), a + ' logged');
});
T_('EDIT: changing a score is saved and shown; Elo ignores margin so ratings do not move', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  const id = matchesOf(fake)[0].id;
  await u.editMatch(id, 21, 10);
  assert.deepEqual(matchesOf(fake)[0].scores, [{ a: 21, b: 10 }]);
  assert.match(u.historyText()[0], /\(21\) - \(10\)/);
  assert.equal(u.eloOf('Adam'), 1016);
});
T_('EDIT: invalid scores are refused and nothing changes (tie, loser>=winner, non-numbers, out of range)', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  const id = matchesOf(fake)[0].id, before = fake.text('data.json');
  for (const [w, l] of [[21, 21], [5, 30], [15, 21], ['abc', 'x'], [31, 10], [21, -3]]) {
    await u.editMatch(id, w, l);
    assert.equal(fake.text('data.json'), before, `edit ${w}-${l} must not be saved`);
    assert.deepEqual(u.state().matches.find(m => m.id === id).scores, [{ a: 21, b: 15 }], `edit ${w}-${l} must not change what the page holds`);
  }
});
T_('DELETE: removing a match restores ratings, history, data.json', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  await u.record(T('Adam', 'Phil'), T('Max', 'Jay'), 21, 19);
  const first = matchesOf(fake)[0].id;
  await u.deleteMatch(first);
  assert.equal(matchesOf(fake).length, 1);
  assert.equal(u.eloOf('Paul'), 1000); assert.equal(u.eloOf('Vince'), 1000);
  assert.equal(u.eloOf('Adam'), 1016, 'only the second match counts now');
  assert.equal(u.historyText().length, 1);
  const adam = u.state().computedPlayers.find(p => p.name === 'Adam');
  assert.equal(adam.uniquePartners, 1, 'Social award forgets the deleted partnership');
});
T_('DELETE: cancelling the confirmation deletes nothing', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  u.ui.confirmAnswer = false; await u.w.deleteMatch(matchesOf(fake)[0].id); await u.settle();
  assert.equal(matchesOf(fake).length, 1);
});
T_('GUARD: after "Exit Admin", edit/delete do nothing', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  const id = matchesOf(fake)[0].id, before = fake.text('data.json');
  await u.logout();
  assert.equal(u.state().isAdmin, false);
  await u.editMatch(id, 21, 3); await u.deleteMatch(id);
  assert.equal(fake.text('data.json'), before);
});

// ───────────────────────── input validation ─────────────────────────
T_('VALIDATION: new match rejects ties, impossible scores, duplicate players', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 21);
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 25);
  await u.record(T('Adam', 'Adam'), T('Vince', 'Truc'), 21, 10);
  await u.record(T('Adam', 'Paul'), T('Paul', 'Truc'), 21, 10);
  assert.equal(matchesOf(fake).length, 0, 'none of those should be stored');
  assert.equal(u.state().matches.length, 0);
});
T_('VALIDATION: HTML in a player name cannot inject markup (rejected or escaped)', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.addPlayer('<img src=x onerror=alert(1)>');
  assert.equal(u.w.document.querySelectorAll('img').length, 0, 'no <img> element created from a name');
});
test('RENDER: names already in data.json are shown as text, never parsed as HTML', async () => {
  const evil = [...REAL.players, { id: 'p_evil', name: '<b id="pwn">x</b>', ageBracket: '20-30' }];
  const W = await world({ players: evil }); const u = await W.client();
  assert.equal(u.w.document.getElementById('pwn'), null, 'name must not become an element');
  assert.match(u.w.document.getElementById('age-leaderboard-body').textContent, /<b id="pwn">x<\/b>/, 'shown literally');
  W.done();
});
T_('PLAYERS: add (appears everywhere), reject duplicate names, edit name + age bracket, filter by bracket', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.addPlayer('Zed', '20-30');
  assert.ok(fake.json().players.some(p => p.name === 'Zed' && p.ageBracket === '20-30'));
  assert.equal(u.eloOf('Zed'), 1000);
  assert.ok([...u.$('t1p1').options].some(o => o.textContent === 'Zed'), 'selectable in the match form');
  const before = fake.json().players.length;
  await u.addPlayer('zed', '30-40');
  assert.equal(fake.json().players.length, before, 'duplicate name (case-insensitive) is refused');
  await u.editPlayer(ID.Adam, 'Adam B', '30-40');
  assert.deepEqual(fake.json().players.find(p => p.id === ID.Adam), { id: ID.Adam, name: 'Adam B', ageBracket: '30-40' });
  assert.ok(u.eloOf('Adam B') === 1000);
  u.w.setAgeGroupFilter('30-40');
  assert.deepEqual(u.leaderboard().map(r => r[1]), ['Adam B']);
});

// ───────────────────────── reliability ─────────────────────────
T_('RELIABILITY: double-tapping Submit records exactly one match', async ({ fake, client }) => {
  const u = await client(); await u.login();
  u.selectTeams(T('Adam', 'Paul'), T('Vince', 'Truc')); u.$('winner-score').value = 21; u.$('loser-score').value = 15;
  const ev = { preventDefault() {} };
  await Promise.all([u.w.handleMatchSubmit(ev), u.w.handleMatchSubmit(ev)]); await u.settle();
  assert.equal(matchesOf(fake).length, 1, 'saved matches');
  assert.equal(u.state().matches.length, 1, 'matches shown');
});
T_('RELIABILITY: rapid back-to-back different matches are all saved (no lost updates)', async ({ fake, client }) => {
  fake.latency = 15;
  const u = await client(); await u.login();
  const go = async (a, b, w, l) => { u.selectTeams(a, b); u.$('winner-score').value = w; u.$('loser-score').value = l; return u.w.handleMatchSubmit({ preventDefault() {} }); };
  await go(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15); await sleep(2);
  await go(T('Phil', 'Max'), T('Jay', 'Kylie'), 21, 12); await u.settle(); await sleep(150); await u.settle();
  assert.equal(matchesOf(fake).length, 2, 'both matches present in data.json');
});
T_('RELIABILITY: a failed save is reported, not shown as success, and does not leave a "ghost" match behind', async ({ fake, client }) => {
  const u = await client(); await u.login();
  fake.failPut = 1;
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  assert.ok(u.ui.alerts.some(a => /error|fail|could not|couldn/i.test(a)), 'user is told: ' + JSON.stringify(u.ui.alerts));
  assert.equal(matchesOf(fake).length, 0);
  assert.equal(u.state().matches.length, 0, 'page must not keep the unsaved match');
  assert.equal(u.eloOf('Adam'), 1000);
  await u.addPlayer('Zed');                                    // a later, unrelated, successful save
  assert.equal(matchesOf(fake).length, 0, 'the failed match must not sneak in with the next save');
});
T_('RELIABILITY: if the league data fails to load, nothing can overwrite it (no seed-data fallback)', async ({ fake, client }) => {
  fake.rawDown = true;
  const u = await client();
  await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  await u.addPlayer('Zed');
  const after = fake.json();
  assert.equal(after.players.length, REAL.players.length + (after.players.some(p => p.name === 'Zed') ? 1 : 0), 'roster of ' + REAL.players.length + ' intact, found ' + after.players.length);
  assert.ok(after.players.some(p => p.name === 'Sylvain') && after.players.some(p => p.name === 'Ian'), 'later-added players still there');
});
T_('RELIABILITY: two devices — a stale page cannot erase the other device\'s match', async ({ fake, client }) => {
  const a = await client(), b = await client();
  await a.login(); await b.login();
  await b.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  await a.record(T('Phil', 'Max'), T('Jay', 'Kylie'), 21, 12);          // A never reloaded
  assert.equal(matchesOf(fake).length, 2, 'both devices\' matches survive');
  assert.equal(a.state().matches.length, 2, 'A\'s screen catches up');
});

// ───────────────────────── awards display ─────────────────────────
T_('AWARDS: with no matches played, nobody is announced as a "leader"', async ({ client }) => {
  const u = await client();
  const leaders = [...u.w.document.querySelectorAll('#award-spotlight-grid .text-base.font-black.text-white')].map(e => e.textContent.trim()).filter(n => n.length);
  const names = new Set(REAL.players.map(p => p.name));
  assert.deepEqual(leaders.filter(n => names.has(n)), [], 'leaders shown: ' + leaders.join(', '));
});
T_('AWARDS: ties for the lead are all shown (not just whoever is first on the roster)', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  assert.equal(typeof u.w.getAwardLeaders, 'function', 'getAwardLeaders() exists');
  const iron = u.w.getAwardLeaders('iron');
  assert.deepEqual(Array.from(iron.leaders.map(p => p.name)).sort(), ['Adam', 'Paul', 'Truc', 'Vince'], 'four-way tie for Iron Player');
});
T_('AWARDS: all categories move correctly through a mini season, and after a delete', async ({ fake, client }) => {
  const u = await client(); await u.login();
  const season = [['Adam', 'Paul', 'Vince', 'Truc', 21, 10], ['Adam', 'Vince', 'Paul', 'Truc', 21, 10], ['Adam', 'Truc', 'Paul', 'Vince', 21, 10], ['Adam', 'Phil', 'Max', 'Jay', 21, 10], ['Adam', 'Jay', 'Kylie', 'Max', 21, 15]];
  for (const [a, b, c, d, w, l] of season) await u.record(T(a, b), T(c, d), w, l);
  const rk = () => u.state().computedRankings, by = n => u.state().computedPlayers.find(p => p.name === n);
  assert.equal(rk().mvp[0].name, 'Adam'); assert.equal(by('Adam').matches, 5);
  assert.equal(rk().iron[0].name, 'Adam'); assert.equal(rk().social[0].name, 'Adam'); assert.equal(by('Adam').uniquePartners, 5);
  assert.equal(rk().streak[0].name, 'Adam'); assert.equal(by('Adam').maxStreak, 5);
  // delete Adam's last two wins -> his numbers must fall accordingly
  const ids = matchesOf(fake).map(m => m.id);
  await u.deleteMatch(ids[4]); await u.deleteMatch(ids[3]);
  assert.equal(by('Adam').matches, 3); assert.equal(by('Adam').uniquePartners, 3); assert.equal(by('Adam').maxStreak, 3);
  assert.equal(by('Phil').matches, 0); assert.equal(by('Max').matches, 0); assert.equal(by('Phil').elo, 1000);
});

// ───────────────────────── usability ─────────────────────────
test('USABILITY: Player Stats and Awards pages are reachable from a phone-sized screen', () => {
  const { JSDOM } = require('jsdom');
  const doc = new JSDOM(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')).window.document;
  const phoneVisible = id => [...doc.querySelectorAll('[onclick]')].some(el => {
    if (!new RegExp(`switchTab\\('${id}'\\)`).test(el.getAttribute('onclick'))) return false;
    for (let n = el; n && n.classList; n = n.parentElement) if (n.classList.contains('hidden') && !n.classList.contains('admin-only')) return false;
    return true;
  });
  const missing = ['profiles', 'awards', 'leaderboard'].filter(t => !phoneVisible(t));
  assert.deepEqual(missing, [], 'no on-screen way to reach these tabs below the md breakpoint: ' + missing.join(', '));
});

// ───────────────────────── freshness ─────────────────────────
T_('FRESH: matches survive a refresh even while the raw CDN still serves an old copy', async ({ fake, client }) => {
  const u = await client(); await u.login();
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  fake.rawStale = fake.text('data.json');                               // CDN caches the one-match version
  await u.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 10);
  await u.record(T('Vince', 'Truc'), T('Adam', 'Paul'), 21, 19);
  const visitor = await client();
  assert.equal(visitor.state().matches.length, 3);
  assert.equal(visitor.leaderboard().find(r => r[1] === 'Adam')[4], '3', 'standings count all three');
});
T_('FRESH: falls back to the raw copy when the API limit is reached', async ({ fake, client }) => {
  const admin = await client(); await admin.login();
  await admin.record(T('Adam', 'Paul'), T('Vince', 'Truc'), 21, 15);
  fake.apiLimited = true;
  const visitor = await client();
  assert.equal(visitor.state().loaded, true);
  assert.equal(visitor.state().matches.length, 1);
});

// ───────────────────────── feedback while saving ─────────────────────────
T_('SAVE: the button says Saving at once, locks, then confirms; a double tap records one match', async ({ fake, client }) => {
  const u = await client(); await u.login();
  const btn = u.w.document.querySelector('#match-form button[type="submit"]');
  fake.latency = 30;
  u.selectTeams(T('Adam', 'Paul'), T('Vince', 'Truc')); u.$('winner-score').value = 21; u.$('loser-score').value = 9;
  const ev = { preventDefault() {} };
  const first = u.w.handleMatchSubmit(ev); const second = u.w.handleMatchSubmit(ev);
  assert.match(btn.textContent, /Saving/); assert.equal(btn.disabled, true);
  await Promise.all([first, second]);
  assert.match(btn.textContent, /Saved/);
  await u.settle();
  assert.equal(matchesOf(fake).length, 1);
  await sleep(1600);
  assert.match(btn.textContent, /Submit Match Score/); assert.equal(btn.disabled, false);
});
T_('IDLE: going idle returns to scoring without clearing a half-entered game', async ({ client }) => {
  const u = await client(); await u.login();
  u.w.eval('IDLE_RETURN_MS = 40');
  u.selectTeams(T('Adam', 'Paul'), T('Vince', 'Truc')); u.$('loser-score').value = 17;
  u.w.switchTab('awards'); u.w.resetInactivityTimer();
  await sleep(120);
  assert.equal(u.$('section-record').classList.contains('hidden'), false);
  assert.equal(u.$('t1p1').value, T('Adam')[0]); assert.equal(u.$('loser-score').value, '17');
});
