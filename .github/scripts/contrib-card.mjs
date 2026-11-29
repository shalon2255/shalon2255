// Draws contrib-card.svg from your GitHub contribution calendar: the same data as the graph on your profile.
// Runs in GitHub Actions with the built-in GITHUB_TOKEN, so no personal token is needed.
// Private-repo work is counted too, because "Private contributions" is turned on in the profile's Contribution settings.
import { readFileSync, writeFileSync } from "node:fs";

const login = process.env.LOGIN;
const out = process.env.OUT || "contrib-card.svg";

async function loadCalendar() {
  if (process.env.CALENDAR_JSON) return JSON.parse(readFileSync(process.env.CALENDAR_JSON, "utf8")); // local testing only
  const query = `query($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar {
    totalContributions weeks { contributionDays { date contributionCount contributionLevel } } } } } }`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, "Content-Type": "application/json", "User-Agent": "contrib-card" },
    body: JSON.stringify({ query, variables: { login } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API error: ${JSON.stringify(json)}`);
  return json.data.user.contributionsCollection.contributionCalendar;
}

const cal = await loadCalendar();
const weeks = cal.weeks;
const days = weeks.flatMap((w) => w.contributionDays);

// streaks (a day with 0 contributions today doesn't break the streak yet: the day isn't over)
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
let i = days.length - 1;
if (i >= 0 && days[i].contributionCount === 0) i--;
let current = 0;
while (i >= 0 && days[i].contributionCount > 0) { current++; i--; }
const activeDays = days.filter((d) => d.contributionCount > 0).length;

// drawing
const COLORS = { NONE: "#161b22", FIRST_QUARTILE: "#0e4429", SECOND_QUARTILE: "#006d32", THIRD_QUARTILE: "#26a641", FOURTH_QUARTILE: "#39d353" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const CELL = 11, STEP = 14, PAD = 24, LEFT = PAD + 30, GRID_TOP = 136;
const width = LEFT + weeks.length * STEP - 3 + PAD;
const height = GRID_TOP + 7 * STEP - 3 + 46;
const FONT = `font-family="Segoe UI, Ubuntu, Helvetica, Arial, sans-serif"`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const dateOf = (s) => new Date(`${s}T00:00:00Z`);

const stats = [
  [String(cal.totalContributions), "contributions in the last year", "#39d353"],
  [plural(current, "day"), "current streak", "#f0f6fc"],
  [plural(longest, "day"), "longest streak", "#f0f6fc"],
  [String(activeDays), "active days", "#f0f6fc"],
];
const colW = (width - PAD * 2) / stats.length;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${cal.totalContributions} contributions in the last year, current streak ${plural(current, "day")}, longest streak ${plural(longest, "day")}">`;
svg += `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="#0d1117" stroke="#30363d"/>`;
svg += `<text x="${PAD}" y="38" ${FONT} font-size="15" font-weight="600" fill="#e6edf3">Contribution activity</text>`;
stats.forEach(([value, label, color], k) => {
  const x = PAD + k * colW;
  svg += `<text x="${x}" y="80" ${FONT} font-size="26" font-weight="700" fill="${color}">${value}</text>`;
  svg += `<text x="${x}" y="102" ${FONT} font-size="12" fill="#8b949e">${label}</text>`;
});

const labels = [];                     // month names over the week where each month starts
weeks.forEach((w, wi) => {
  const x = LEFT + wi * STEP;
  for (const d of w.contributionDays) {
    const y = GRID_TOP + dateOf(d.date).getUTCDay() * STEP;
    svg += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${COLORS[d.contributionLevel] || COLORS.NONE}"/>`;
  }
  const m = dateOf(w.contributionDays[w.contributionDays.length - 1].date).getUTCMonth();
  if (!labels.length || labels[labels.length - 1].m !== m) labels.push({ wi, m });
});
if (labels.length > 1 && labels[1].wi - labels[0].wi < 3) labels.shift();   // a partial first month would overlap the next name
for (const { wi, m } of labels) {
  if (wi > weeks.length - 3) continue;
  svg += `<text x="${LEFT + wi * STEP}" y="${GRID_TOP - 8}" ${FONT} font-size="11" fill="#8b949e">${MONTHS[m]}</text>`;
}
[["Mon", 1], ["Wed", 3], ["Fri", 5]].forEach(([t, r]) => { svg += `<text x="${PAD}" y="${GRID_TOP + r * STEP + 9}" ${FONT} font-size="11" fill="#8b949e">${t}</text>`; });

const legendY = GRID_TOP + 7 * STEP + 16;
let lx = width - PAD - (5 * STEP) - 30;
svg += `<text x="${lx - 34}" y="${legendY + 9}" ${FONT} font-size="11" fill="#8b949e">Less</text>`;
Object.values(COLORS).forEach((c, k) => { svg += `<rect x="${lx + k * STEP}" y="${legendY}" width="${CELL}" height="${CELL}" rx="2" fill="${c}"/>`; });
svg += `<text x="${lx + 5 * STEP + 4}" y="${legendY + 9}" ${FONT} font-size="11" fill="#8b949e">More</text>`;
svg += `</svg>\n`;

writeFileSync(out, svg);
console.log(`${out}: ${cal.totalContributions} contributions, current streak ${current}, longest ${longest}, active days ${activeDays}`);
