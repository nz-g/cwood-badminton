function getLocalDateStr(d) {
  var date = d || new Date();
  var y = date.getFullYear();
  var m = String(date.getMonth() + 1).padStart(2, "0");
  var day = String(date.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

function getMonthKey(d) {
  return getLocalDateStr(d).slice(0, 7);
}

function encodeBase64Utf8(str) {
  return btoa(unescape(encodeURIComponent(str)));
}

function decodeBase64Utf8(b64) {
  return decodeURIComponent(escape(atob(b64.replace(/\n/g, ""))));
}

function appendMonthlyLog(action, detail) {
  var token = getGitHubToken();
  if (!token) return;
  var now = new Date();
  var logPath = GH_LOG_DIR + "/" + getMonthKey(now) + ".log";
  var url = "https://api.github.com/repos/" + GH_OWNER + "/" + GH_REPO + "/contents/" + logPath;
  var line = "[" + now.toISOString() + "] [" + action + "] " + detail + "\n";

  fetch(url, {
    headers: { "Authorization": "token " + token, "Accept": "application/vnd.github.v3+json" }
  })
  .then(function(res) {
    if (res.status === 404) return { content: "", sha: null };
    return res.json();
  })
  .then(function(fileData) {
    var existing = fileData && fileData.content ? decodeBase64Utf8(fileData.content) : "";
    var updated = existing + line;
    var payload = {
      message: "Log " + action + " (" + getMonthKey(now) + ")",
      content: encodeBase64Utf8(updated)
    };
    if (fileData && fileData.sha) payload.sha = fileData.sha;

    return fetch(url, {
      method: "PUT",
      headers: {
        "Authorization": "token " + token,
        "Accept": "application/vnd.github.v3+json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  })
  .catch(function(err) {
    console.warn("Audit log write skipped:", err);
  });
}

function initData() {
  fetch("https://raw.githubusercontent.com/" + GH_OWNER + "/" + GH_REPO + "/main/" + GH_FILE_PATH + "?t=" + Date.now())
    .then(res => res.json())
    .then(data => {
      window.state.players = data.players || SEED_PLAYERS;
      window.state.matches = data.matches || [];
      refreshAllViews();
    })
    .catch(() => {
      window.state.players = SEED_PLAYERS;
      window.state.matches = [];
      refreshAllViews();
    });
}

function commitToGitHub(updatedData, cb, logInfo) {
  var token = getGitHubToken();
  var url = "https://api.github.com/repos/" + GH_OWNER + "/" + GH_REPO + "/contents/" + GH_FILE_PATH;
  fetch(url, { headers: { "Authorization": "token " + token, "Accept": "application/vnd.github.v3+json" } })
  .then(res => res.json())
  .then(fileData => {
    return fetch(url, {
      method: "PUT",
      headers: {
        "Authorization": "token " + token,
        "Accept": "application/vnd.github.v3+json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: "Update league data",
        content: encodeBase64Utf8(JSON.stringify(updatedData, null, 2)),
        sha: fileData.sha
      })
    });
  })
  .then(res => {
    if (res.ok) {
      if (logInfo && logInfo.action) appendMonthlyLog(logInfo.action, logInfo.detail || "");
      if (cb) cb();
    } else {
      alert("GitHub save error.");
    }
  });
}
