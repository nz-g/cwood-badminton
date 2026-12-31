// Where the public league data is READ from (data.json is public in this repo).
var GH_OWNER = "nz-g";
var GH_REPO = "cwood-badminton";
var GH_BRANCH = "main";
var GH_FILE_PATH = "data.json";

// Where changes are SAVED: the Cloudflare Worker that holds the GitHub token (see worker/README.md).
// Replace REPLACE-ME with the address Cloudflare gives your Worker, e.g.
//   https://cwood-badminton-api.your-name.workers.dev
// No password or token belongs in this file: everything here is public.
var API_URL = "https://cwood-badminton-api2.zinner-nicholas.workers.dev";

var INITIAL_ELO = 1000;
var ELO_K = 32;

window.state = {
  players: [],
  matches: [],
  computedPlayers: [],
  computedRankings: {},
  isAdmin: false,
  adminPass: null,
  loaded: false,
  saving: false,
  activeAgeGroup: "all",
  sortField: "elo",
  sortAsc: false,
  historyPage: 1,
  historyPageSize: 25
};

var AWARDS_LIST = [
  { id: "mvp", title: "League MVP", icon: "🏆", desc: "Highest Elo rating performance in the league." },
  { id: "social", title: "Most Social", icon: "🤝", desc: "Partnered with the most unique teammates across all matches." },
  { id: "iron", title: "Iron Player", icon: "🔥", desc: "Most matches attended and played throughout the season." },
  { id: "underdog", title: "Underdog Champion", icon: "🐶", desc: "Most upset victories secured against higher-ranked teams." },
  { id: "streak", title: "Streak Master", icon: "⚡", desc: "Longest consecutive match win streak achieved." },
  { id: "improved", title: "Most Improved", icon: "📈", desc: "Highest net gain in Elo rating from baseline." }
];

var AGE_GROUPS = [
  { id: "all", label: "All Ages" },
  { id: "5-15", label: "5-15" },
  { id: "15-20", label: "15-20" },
  { id: "20-30", label: "20-30" },
  { id: "30-40", label: "30-40" },
  { id: "40-50", label: "40-50" },
  { id: "50-60", label: "50-60" },
  { id: "60-70", label: "60-70" },
  { id: "70-80", label: "70-80" },
  { id: "80-90", label: "80-90" }
];
