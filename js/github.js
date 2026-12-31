function getLocalDateStr(d) {
  var date = d || new Date();
  var y = date.getFullYear();
  var m = String(date.getMonth() + 1).padStart(2, "0");
  var day = String(date.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

// ---- Loading (read-only, public) -------------------------------------------------------------

function applyData(data) {
  window.state.players = data.players;
  window.state.matches = data.matches;
}

function showLoadError(message) {
  var el = document.getElementById("load-error-banner");
  if (!message) { if (el) el.classList.add("hidden"); return; }
  if (!el) {
    el = document.createElement("div");
    el.id = "load-error-banner";
    el.className = "bg-rose-950/90 border border-rose-700 rounded-xl px-4 py-3 text-sm text-rose-100 flex items-center justify-between gap-3";
    var main = document.querySelector("main");
    main.insertBefore(el, main.firstChild);
  }
  el.classList.remove("hidden");
  el.textContent = "";
  var span = document.createElement("span");
  span.textContent = message;
  var btn = document.createElement("button");
  btn.textContent = "Retry";
  btn.className = "bg-rose-800 hover:bg-rose-700 text-white font-bold px-3 py-1 rounded-lg text-xs";
  btn.onclick = function () { initData(); };
  el.appendChild(span);
  el.appendChild(btn);
}

function fetchJson(url, opts) {
  return fetch(url, opts).then(function (res) {
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  });
}

// raw.githubusercontent.com can serve a copy up to 5 minutes old (it ignores "?t=..."), which made
// just-recorded matches vanish on refresh. GitHub's API is at most about a minute behind, so ask it
// first. It allows 60 anonymous reads an hour per network, so fall back to the raw copy if it refuses.
function fetchLeagueData() {
  var repoPath = GH_OWNER + "/" + GH_REPO;
  return fetchJson("https://api.github.com/repos/" + repoPath + "/contents/" + GH_FILE_PATH + "?ref=" + GH_BRANCH, {
    headers: { "Accept": "application/vnd.github.raw+json" },
    cache: "no-store"
  }).catch(function () {
    return fetchJson("https://raw.githubusercontent.com/" + repoPath + "/" + GH_BRANCH + "/" + GH_FILE_PATH + "?t=" + Date.now());
  });
}

// If the league data cannot be loaded we show an error and an empty board. We never fall back to
// placeholder data, because anything shown (or saved) from it would be wrong.
function initData() {
  return fetchLeagueData()
    .then(function (data) {
      if (!data || !Array.isArray(data.players) || !Array.isArray(data.matches)) throw new Error("Unexpected data format");
      applyData(data);
      window.state.loaded = true;
      showLoadError("");
      refreshAllViews();
    })
    .catch(function () {
      window.state.loaded = false;
      showLoadError("Couldn't load the league data, so nothing is shown and nothing can be saved. Check your connection and retry.");
      refreshAllViews();
    });
}

// ---- Saving (through the Worker; this page never holds a GitHub token) -------------------------

function callApi(path, body) {
  if (!API_URL || API_URL.indexOf("REPLACE-ME") !== -1) {
    var e = new Error("Saving isn't set up yet (API_URL in js/config.js still needs the Worker address).");
    e.status = 0;
    return Promise.reject(e);
  }
  return fetch(API_URL + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  }).then(function (res) {
    return res.json().catch(function () { return null; }).then(function (json) {
      if (!res.ok || !json || json.ok === false) {
        var err = new Error((json && json.error) || ("Server error (" + res.status + ")"));
        err.status = res.status || 500;
        throw err;
      }
      return json;
    });
  });
}

function friendlyError(err) {
  if (err && err.status !== undefined) return err.message;
  // The connection may have dropped after the server saved, so do not claim either way.
  return "Lost the connection before the save was confirmed. Check your connection, refresh, and look in Game History before entering it again.";
}

// Locks every submit button straight away and says what is happening, so nobody taps twice.
function setSavingUi(on, label) {
  document.body.classList.toggle("saving", on);
  document.querySelectorAll("form button[type='submit']").forEach(function (b) {
    b.disabled = on;
    if (on) {
      if (b.idleHtml === undefined) b.idleHtml = b.innerHTML;
      b.innerHTML = '<span class="spinner"></span> ' + (label || "Saving...");
    } else if (b.idleHtml !== undefined) {
      b.innerHTML = b.idleHtml;
      b.idleHtml = undefined;
    }
  });
}

// Sends one change to the server. On success the page adopts the server's fresh copy of the data;
// on failure the page is left exactly as it was. Ignores taps while a save is already running.
function runAction(action, payload) {
  var st = window.state;
  if (!st.isAdmin || !st.adminPass) return Promise.resolve(false);
  if (st.saving) return Promise.resolve(false);
  st.saving = true;
  setSavingUi(true);
  return callApi("/action", { passcode: st.adminPass, action: action, payload: payload })
    .then(function (res) {
      st.saving = false;
      setSavingUi(false);
      applyData(res.data);
      refreshAllViews();
      return res;
    })
    .catch(function (err) {
      st.saving = false;
      setSavingUi(false);
      if (err && err.status === 401) {
        lockAdmin();
        alert("The admin passcode was not accepted, so you have been signed out. Nothing was saved.");
      } else {
        alert(friendlyError(err));
      }
      return false;
    });
}
