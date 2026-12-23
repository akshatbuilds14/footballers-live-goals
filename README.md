# Footballers Live Goals ⚽

Famous footballers' career goals, mapped on one pitch — one dot per goal.

**👉 View it live: https://akshatbuilds14.github.io/footballers-live-goals/**

## What's inside

- **The Race to 1,000** — Cristiano Ronaldo vs Lionel Messi career goal totals
- **Pitch map** — pick any of 14 players (Ronaldo, Messi, Pelé, Lewandowski, Kane, Neymar, Mbappé, Salah, Haaland, Maradona, De Bruyne, Vinícius Jr, Bellingham, Yamal) and see every career goal as a dot on the pitch
- **Famous goals** — ⭐ star markers for iconic goals (Ronaldo's 40-yard strike vs Porto, Messi's solo run vs Getafe, Maradona's Goal of the Century…). Tap a star to see the goal type, opponent, and watch it on YouTube
- **All-time leaderboard** — club/country goal splits and current clubs
- ❄️ Snowy winter pitch theme

## Notes

- Goal totals are official senior club + country goals (sources linked on the page per player).
- **Auto-update:** a GitHub Actions workflow (`.github/workflows/update-goals.yml`) runs daily at 02:00 UTC, fetches the latest totals from Wikipedia via `scripts/update.mjs`, and commits `data.json` when goals change. The page loads `data.json` at runtime, so new totals appear automatically. Only increases are ever applied — totals never go down.
- Dot placement is an approximate, style-based map — exact shot locations don't exist for full careers. The dot *count* is the real sourced total.

Made by **Akshat Ojha**.
