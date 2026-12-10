function getLocalDateStr(d) {
  var date = d || new Date();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}
function getMonthKey(d) { return getLocalDateStr(d).slice(0, 7); }
function apiUrl(path) {
  if (!API_BASE_URL) throw new Error("Secure API is not configured. Deploy the Worker and set API_BASE_URL in js/config.js.");
  return API_BASE_URL.replace(/\/$/, "") + path;
}
async function verifyAdminPasscode(passcode) {
  var response = await fetch(apiUrl("/api/auth"), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode: passcode })
  });
  if (!response.ok) return false;
  return (await response.json()).authenticated === true;
}
function initData() {
  fetch("https://raw.githubusercontent.com/" + GH_OWNER + "/" + GH_REPO + "/main/" + GH_FILE_PATH + "?t=" + Date.now())
    .then(function(res) { if (!res.ok) throw new Error("Unable to load league data"); return res.json(); })
    .then(function(data) {
      window.state.players = data.players || SEED_PLAYERS;
      window.state.matches = data.matches || [];
      refreshAllViews();
    })
    .catch(function(err) {
      console.error("League data load failed:", err);
      window.state.players = SEED_PLAYERS;
      window.state.matches = [];
      refreshAllViews();
    });
}
async function commitToGitHub(updatedData, cb, logInfo) {
  try {
    if (!window.state.adminPasscode) throw new Error("Admin session expired. Please sign in again.");
    var response = await fetch(apiUrl("/api/data"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Passcode": window.state.adminPasscode },
      body: JSON.stringify({ data: updatedData, logInfo: logInfo || null })
    });
    var result = await response.json().catch(function() { return {}; });
    if (!response.ok) throw new Error(result.error || "GitHub save failed (HTTP " + response.status + ").");
    if (cb) cb();
  } catch (err) {
    console.error("Save failed:", err);
    alert("Save failed: " + err.message);
  }
}
