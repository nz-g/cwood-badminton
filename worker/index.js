const cors = (origin) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Admin-Passcode",
  "Vary": "Origin"
});
const json = (data, status, origin) => new Response(JSON.stringify(data), {
  status, headers: { ...cors(origin), "Content-Type": "application/json" }
});
const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let binary = "";
  bytes.forEach(b => binary += String.fromCharCode(b));
  return btoa(binary);
};
const fromB64 = (s) => {
  const bytes = Uint8Array.from(atob((s || "").replace(/\n/g, "")), c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};
async function gh(env, path, options = {}) {
  return fetch("https://api.github.com/repos/" + env.GH_OWNER + "/" + env.GH_REPO + "/contents/" + path, {
    ...options,
    headers: {
      "Authorization": "Bearer " + env.GITHUB_TOKEN,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {})
    }
  });
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) return new Response("Forbidden origin", { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400, origin); }
    const path = new URL(request.url).pathname;
    if (path === "/api/auth") {
      return json({ authenticated: !!env.ADMIN_PASSCODE && body.passcode === env.ADMIN_PASSCODE }, 200, origin);
    }
    if (path !== "/api/data") return json({ error: "Not found" }, 404, origin);
    if (!env.ADMIN_PASSCODE || request.headers.get("X-Admin-Passcode") !== env.ADMIN_PASSCODE) {
      return json({ error: "Unauthorized" }, 401, origin);
    }
    if (!body.data || !Array.isArray(body.data.players) || !Array.isArray(body.data.matches)) {
      return json({ error: "Invalid league data" }, 400, origin);
    }
    const current = await gh(env, "data.json");
    let sha = null;
    if (current.ok) sha = (await current.json()).sha;
    else if (current.status !== 404) return json({ error: "Could not read current GitHub data" }, 502, origin);
    const payload = { message: "Update league data", content: b64(JSON.stringify(body.data, null, 2)) };
    if (sha) payload.sha = sha;
    const saved = await gh(env, "data.json", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    });
    if (!saved.ok) return json({ error: "GitHub save failed", detail: (await saved.text()).slice(0, 400) }, 502, origin);
    if (body.logInfo && body.logInfo.action) {
      try {
        const now = new Date(), month = now.toISOString().slice(0, 7), logPath = "logs/" + month + ".log";
        const old = await gh(env, logPath);
        let logSha = null, content = "";
        if (old.ok) { const file = await old.json(); logSha = file.sha; content = fromB64(file.content); }
        else if (old.status !== 404) throw new Error("Cannot read log");
        const line = "[" + now.toISOString() + "] [" + body.logInfo.action + "] " + String(body.logInfo.detail || "").replace(/[\r\n]/g, " ") + "\n";
        const logPayload = { message: "Log " + body.logInfo.action, content: b64(content + line) };
        if (logSha) logPayload.sha = logSha;
        await gh(env, logPath, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(logPayload) });
      } catch (e) { console.warn("Audit log error", e); }
    }
    return json({ saved: true }, 200, origin);
  }
};
