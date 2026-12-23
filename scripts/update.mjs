#!/usr/bin/env node
// Daily goal-total updater for Footballers Live Goals.
//
// Source: Wikipedia (no API key needed, actively maintained).
//  - Players with 500+ goals: "List of footballers with 500 or more goals"
//    table (club total / country / total columns).
//  - Everyone else: their own page — "Career total" row of the club
//    career-statistics table (all competitions) + senior national-team
//    goals from the infobox.
//
// Counting methods differ slightly between sources and the totals already
// shown on the site, so this script NEVER replaces a total with the fetched
// number. Instead it stores a per-player `baseline` (the fetched numbers at
// last check) and only ADDS increases since that baseline. Totals can only
// go up, never down, and a broken fetch/parse simply leaves a player as-is.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = join(ROOT, "data.json");
const UA = "footballers-live-goals-updater/1.0 (https://github.com/akshatbuilds14/footballers-live-goals)";
// A player cannot plausibly score more than this between daily runs; a bigger
// jump means we parsed the wrong number, so skip that player.
const MAX_DAILY_JUMP = 50;

async function fetchWikitext(page, section) {
  const params = new URLSearchParams({
    action: "parse",
    page,
    prop: "wikitext",
    format: "json",
    formatversion: "2",
  });
  if (section !== undefined) params.set("section", String(section));
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status} for ${page}`);
  const json = await res.json();
  const text = json?.parse?.wikitext;
  if (!text) throw new Error(`No wikitext returned for ${page}`);
  return text;
}

const firstInt = (s) => {
  const m = String(s).match(/\d+/);
  return m ? parseInt(m[0], 10) : null;
};

// Parse one player's row from the 500+ goals list.
// Row cells: rank | player | league | cup | continental | club total |
//            country | total | career span
function parseList500Row(wikitext, name) {
  const row = wikitext
    .split("\n")
    .find((l) => /^\|\d+\|\|/.test(l) && l.includes(`[[${name}]]`));
  if (!row) throw new Error(`Row not found in 500+ list for ${name}`);
  const cells = row.split("||");
  const club = firstInt(cells[5]);
  const countryCell = cells[6] ?? "";
  const country = firstInt(countryCell.slice(countryCell.lastIndexOf("|") + 1));
  const total = firstInt(cells[7]);
  if (!club || country === null || !total) {
    throw new Error(`Could not parse numbers for ${name}: ${cells.slice(5, 8)}`);
  }
  return { club, country };
}

// Parse a player's own page: all-competitions club goals from the
// "Career total" row, senior national goals from the infobox.
function parsePlayerPage(wikitext, name) {
  let club = null;
  for (const m of wikitext.matchAll(/Career total[^\n]*\n([^\n]+)/g)) {
    const nums = m[1].match(/\d+/g);
    if (nums?.length) club = parseInt(nums[nums.length - 1], 10);
  }
  if (!club) throw new Error(`No career-total row found for ${name}`);

  const teams = {};
  for (const m of wikitext.matchAll(/national_team(\d+)\s*=\s*(.*?)\s*\|\s*national_caps/g)) {
    teams[m[1]] = m[2];
  }
  const goals = {};
  for (const m of wikitext.matchAll(/national_goals(\d+)\s*=\s*(?:\[\[[^\]]*\|)?(\d+)/g)) {
    goals[m[1]] = parseInt(m[2], 10);
  }
  let country = null;
  for (const [idx, team] of Object.entries(teams)) {
    if (/under|U1\d|U2\d|Olympic|youth/i.test(team)) continue; // senior team only
    if (goals[idx] !== undefined) country = goals[idx];
  }
  if (country === null) throw new Error(`No senior national goals found for ${name}`);
  return { club, country };
}

// Current club from the infobox (section 0). Returns null if absent
// (retired players) or unparseable — caller keeps the existing value.
function parseCurrentClub(section0) {
  const m = section0.match(/\|\s*current_club\s*=\s*([^\n]+)/);
  if (!m) return null;
  let v = m[1].trim();
  const link = v.match(/\[\[[^\]|]+(?:\|([^\]]+))?\]\]/);
  if (link) v = (link[1] ?? v.match(/\[\[([^\]|]+)/)[1]).trim();
  v = v.replace(/\{\{[^}]*\}\}/g, "").trim();
  return v.length >= 2 && v.length <= 40 && !/[{}<>]/.test(v) ? v : null;
}

async function main() {
  const data = JSON.parse(readFileSync(DATA_PATH, "utf8"));
  let changed = false;
  let successes = 0;

  // Fetch the 500+ list once for all players who use it.
  let list500 = null;
  try {
    list500 = await fetchWikitext("List of footballers with 500 or more goals");
  } catch (e) {
    console.warn(`WARN: could not fetch 500+ list: ${e.message}`);
  }

  for (const p of data.players) {
    try {
      let fetched;
      if (p.wiki?.mode === "list500") {
        if (!list500) throw new Error("500+ list unavailable");
        fetched = parseList500Row(list500, p.wiki.page);
      } else {
        fetched = parsePlayerPage(await fetchWikitext(p.wiki.page), p.name);
      }

      // Current club (best effort, never blocks the goals update).
      try {
        const club = parseCurrentClub(await fetchWikitext(p.wiki.page, 0));
        if (club && club !== p.club) {
          console.log(`${p.name}: club ${p.club} -> ${club}`);
          p.club = club;
          changed = true;
        }
      } catch { /* keep existing club */ }

      if (!p.baseline) {
        // First run: record where the source stands today; site totals
        // stay exactly as they are. (Exception: fill a missing country
        // split, e.g. Vinícius Júnior, so the split adds up.)
        p.baseline = { club: fetched.club, country: fetched.country };
        if (p.countryGoals == null) {
          p.countryGoals = fetched.country;
          p.total = p.clubGoals + p.countryGoals;
          console.log(`${p.name}: filled missing country goals = ${fetched.country}, total = ${p.total}`);
        }
        console.log(`${p.name}: baseline set club=${fetched.club} country=${fetched.country} (site total ${p.total})`);
        changed = true;
        successes++;
        continue;
      }

      const dClub = fetched.club - p.baseline.club;
      const dCountry = fetched.country - p.baseline.country;
      if (dClub > MAX_DAILY_JUMP || dCountry > MAX_DAILY_JUMP) {
        throw new Error(`implausible jump club +${dClub} country +${dCountry}; skipping`);
      }
      if (dClub > 0) { p.clubGoals += dClub; p.baseline.club = fetched.club; changed = true; }
      if (dCountry > 0) {
        p.countryGoals = (p.countryGoals ?? 0) + dCountry;
        p.baseline.country = fetched.country;
        changed = true;
      }
      const newTotal = p.clubGoals + (p.countryGoals ?? 0);
      if (newTotal !== p.total) {
        console.log(`${p.name}: total ${p.total} -> ${newTotal} (club +${Math.max(dClub, 0)}, country +${Math.max(dCountry, 0)})`);
        p.total = newTotal;
      } else {
        console.log(`${p.name}: no change (site total ${p.total}, source club=${fetched.club} country=${fetched.country})`);
      }
      successes++;
    } catch (e) {
      console.warn(`WARN: ${p.name} skipped, keeping existing data: ${e.message}`);
    }
  }

  if (successes === 0) {
    console.error("All players failed to update; leaving data.json untouched.");
    process.exit(1);
  }
  if (!changed) {
    console.log("No changes; data.json left untouched.");
    return;
  }
  data.updatedAt = new Date().toISOString().slice(0, 10);
  writeFileSync(DATA_PATH, JSON.stringify(data, null, 1) + "\n");
  console.log(`data.json updated (updatedAt=${data.updatedAt}, ${successes}/${data.players.length} players checked).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
