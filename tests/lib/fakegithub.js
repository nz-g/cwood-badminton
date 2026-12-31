'use strict';
// In-memory stand-in for the two GitHub endpoints this project touches:
//   raw.githubusercontent.com/<o>/<r>/<branch>/<path>   (public read)
//   api.github.com/repos/<o>/<r>/contents/<path>        (authenticated read/write, sha-checked)
// Mirrors GitHub semantics that matter for correctness: 401 on bad token, 409 on stale sha,
// 404 on missing file, plus latency and failure injection.
const crypto = require('node:crypto');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = s => crypto.createHash('sha1').update(s).digest('hex');
const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const unb64 = s => Buffer.from(s, 'base64').toString('utf8');

class FakeGitHub {
  constructor(initialData, { owner = 'nz-g', repo = 'cwood-badminton' } = {}) {
    this.owner = owner; this.repo = repo;
    this.files = {};
    this.validTokens = new Set();
    this.latency = 0;            // ms of delay on every request
    this.rawDown = false;        // simulate raw.githubusercontent failing (offline / 429 / 5xx)
    this.rawStale = null;        // text the raw CDN keeps serving after newer commits (5-minute cache)
    this.apiLimited = false;     // simulate the anonymous API rate limit (403)
    this.failPut = 0;            // number of upcoming PUTs to answer with HTTP 500
    this.forceConflict = 0;      // number of upcoming PUTs to answer 409 regardless of sha
    this.puts = [];              // log of accepted writes: {path, message, authHeader}
    this.authHeaders = [];       // every Authorization header ever presented
    this.requests = [];
    if (initialData !== undefined) this.write('data.json', JSON.stringify(initialData, null, 2));
  }
  write(path, text) { this.files[path] = { text, sha: sha(text + Math.random()) }; }
  json(path = 'data.json') { return JSON.parse(this.files[path].text); }
  text(path) { return this.files[path] ? this.files[path].text : null; }

  fetch = async (url, opts = {}) => {
    url = String(url && url.url ? url.url : url);
    const method = (opts.method || 'GET').toUpperCase();
    this.requests.push(method + ' ' + url);
    if (this.latency) await sleep(this.latency);
    const u = new URL(url);

    if (u.hostname === 'raw.githubusercontent.com') {
      if (this.rawDown) throw new TypeError('Failed to fetch');
      const m = u.pathname.split('/').filter(Boolean);               // owner, repo, branch, ...path
      const path = m.slice(3).join('/');
      if (!this.files[path]) return new Response('404: Not Found', { status: 404 });
      return new Response(this.rawStale !== null ? this.rawStale : this.files[path].text, { status: 200 });
    }

    if (u.hostname === 'api.github.com') {
      const auth = (opts.headers && (opts.headers.Authorization || opts.headers.authorization)) || '';
      if (!auth && method === 'GET') {                                // anonymous read of a public repo
        if (this.rawDown) throw new TypeError('Failed to fetch');
        if (this.apiLimited) return Response.json({ message: 'API rate limit exceeded' }, { status: 403 });
        const f = this.files[decodeURIComponent(u.pathname.split('/contents/')[1] || '')];
        return f ? new Response(f.text, { status: 200 }) : Response.json({ message: 'Not Found' }, { status: 404 });
      }
      this.authHeaders.push(auth);
      const tok = auth.replace(/^(token|Bearer)\s+/i, '');
      if (!this.validTokens.has(tok)) return Response.json({ message: 'Bad credentials' }, { status: 401 });
      const m = u.pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/contents\/(.+)$/);
      if (!m) return Response.json({ message: 'Not Found' }, { status: 404 });
      const path = decodeURIComponent(m[3]);
      const f = this.files[path];
      if (method === 'GET') {
        if (!f) return Response.json({ message: 'Not Found' }, { status: 404 });
        // real GitHub wraps base64 at 60 columns with newlines; mimic that
        return Response.json({ path, sha: f.sha, content: b64(f.text).replace(/(.{60})/g, '$1\n') });
      }
      if (method === 'PUT') {
        const body = JSON.parse(opts.body);
        if (this.failPut > 0) { this.failPut--; return Response.json({ message: 'Server Error' }, { status: 500 }); }
        if (this.forceConflict > 0) { this.forceConflict--; return Response.json({ message: path + ' does not match' }, { status: 409 }); }
        if (f && body.sha !== f.sha) return Response.json({ message: path + ' does not match ' + f.sha }, { status: 409 });
        if (!f && body.sha) return Response.json({ message: 'Invalid request' }, { status: 422 });
        this.write(path, unb64(body.content));
        this.puts.push({ path, message: body.message, authHeader: auth });
        return Response.json({ content: { path, sha: this.files[path].sha }, commit: { message: body.message } }, { status: f ? 200 : 201 });
      }
    }
    return new Response('unmocked: ' + url, { status: 599 });
  };
}
module.exports = { FakeGitHub, sleep };
