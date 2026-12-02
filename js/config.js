var GH_OWNER = "nz-gitweb";
var GH_REPO = "cwood-badminton";
var GH_FILE_PATH = "data.json";
var GH_LOG_DIR = "logs";

var part1 = "Z2l0aHViX3BhdF8xMUNSWjVPQ0kwakNKQlJvUU9LNlZ1X3FGWGREV2";
var part2 = "x0QTdwN2tTVnlLZVVBeTFYbk15M1ZHSzVCT3k4d2RmOUMxdUE3TjVITEdYTHVIS3Q3bkRo";

function getGitHubToken() {
  return atob(part1 + part2);
}

var INITIAL_ELO = 1000;
var ELO_K = 32;

var SEED_PLAYERS = [
  { id: "p1", name: "Adam", ageBracket: "20-30" },
  { id: "p2", name: "Paul", ageBracket: "30-40" },
  { id: "p3", name: "Vince", ageBracket: "30-40" },
  { id: "p4", name: "Truc", ageBracket: "20-30" },
  { id: "p5", name: "Phil", ageBracket: "40-50" },
  { id: "p6", name: "Max", ageBracket: "15-20" },
  { id: "p7", name: "Jay", ageBracket: "30-40" },
  { id: "p8", name: "Kylie", ageBracket: "20-30" },
  { id: "p9", name: "Jessie", ageBracket: "30-40" },
  { id: "p10", name: "Abe", ageBracket: "40-50" },
  { id: "p11", name: "Logan", ageBracket: "15-20" },
  { id: "p12", name: "Bruce", ageBracket: "60-70" }
];

window.state = {
  players: [],
  matches: [],
  computedPlayers: [],
  computedRankings: {},
  isAdmin: false,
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
