'use strict';
// Boots the real index.html + js/*.js in jsdom and exposes a small "user" API.
// Network is routed to FakeGitHub (and, when given, to the real Worker module).
const fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom');
const { sleep } = require('./fakegithub');

async function boot({ root, fake, worker, workerEnv, passcode, quiet = true }) {
  let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/<script[\s\S]*?<\/script>/g, '');                      // we run the app scripts ourselves
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://nz-g.github.io/cwood-badminton/' });
  const w = dom.window;
  const ui = { alerts: [], confirms: [], prompts: [], promptAnswers: [], confirmAnswer: true, apiCalls: [], pending: 0 };
  w.alert = m => ui.alerts.push(String(m));
  w.confirm = m => (ui.confirms.push(String(m)), ui.confirmAnswer);
  w.prompt = (m, d) => (ui.prompts.push(String(m)), ui.promptAnswers.length ? ui.promptAnswers.shift() : d);

  const apiBase = () => w.eval('typeof API_URL!=="undefined" ? API_URL : ""');
  w.fetch = async (url, opts) => {
    ui.pending++;
    try {
      url = String(url);
      const base = apiBase();
      if (worker && base && url.startsWith(base)) {
        ui.apiCalls.push(url.slice(base.length));
        const req = new Request(url, opts);
        // the Worker's own outbound calls use the global fetch -> FakeGitHub
        const ctx = { waitUntil(p) { ui.pending++; Promise.resolve(p).finally(() => ui.pending--); } };
        return await worker.fetch(req, workerEnv, ctx);
      }
      return await fake.fetch(url, opts);
    } finally { ui.pending--; }
  };

  for (const f of ['config', 'elo', 'github', 'render', 'app'])
    w.eval(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8') + '\n//# sourceURL=js/' + f + '.js');
  if (!worker) fake.validTokens.add(w.eval('getGitHubToken()'));   // legacy client brings its own (embedded) token

  const $ = id => w.document.getElementById(id);
  const settle = async () => { do { await sleep(5); } while (ui.pending > 0); await sleep(10); };
  const ev = () => ({ preventDefault() {} });
  const user = {
    w, ui, $, settle,
    async load() { w.initData(); await settle(); },
    async login(pass = passcode) { $('admin-pass-input').value = pass; await w.handleAdminLogin(ev()); await settle(); },
    async logout() { await w.handleAuthToggle(); await settle(); },
    selectTeams(t1, t2) { ['t1p1', 't1p2'].forEach((id, i) => $(id).value = t1[i]); ['t2p1', 't2p2'].forEach((id, i) => $(id).value = t2[i]); },
    async record(t1, t2, win, lose) {
      user.selectTeams(t1, t2); $('winner-score').value = win; $('loser-score').value = lose;
      await w.handleMatchSubmit(ev()); await settle();
    },
    async addPlayer(name, bracket = '20-30') { $('new-player-name').value = name; $('new-player-age-bracket').value = bracket; await w.handleAddPlayer(ev()); await settle(); },
    async editMatch(id, win, lose) { ui.promptAnswers.push(String(win), String(lose)); await w.editMatchScore(id); await settle(); },
    async deleteMatch(id) { ui.confirmAnswer = true; await w.deleteMatch(id); await settle(); },
    async editPlayer(id, name, bracket) { $('edit-player-id').value = id; $('edit-player-name').value = name; $('edit-player-bracket').value = bracket; await w.handleEditPlayerSubmit(ev()); await settle(); },
    state: () => w.state,
    // what a visitor actually sees
    leaderboard() { return [...w.document.querySelectorAll('#age-leaderboard-body tr')].map(tr => [...tr.children].map(td => td.textContent.trim())); },
    eloOf(name) { const r = user.leaderboard().find(r => r[1] === name); return r ? Number(r[3]) : undefined; },
    historyText() { return [...w.document.querySelectorAll('#night-log-list > div')].map(d => d.textContent.replace(/\s+/g, ' ').trim()); },
    spotlight() { return w.document.getElementById('award-spotlight-grid').textContent.replace(/\s+/g, ' '); },
    lastAlert: () => ui.alerts[ui.alerts.length - 1],
    close() { w.close(); }
  };
  return user;
}
module.exports = { boot };
