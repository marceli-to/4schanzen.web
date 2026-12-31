# Progress

A ski jumping game in the browser on the four hills of the Vierschanzentournee.

## Where things stand

- **2026-12-31: the grey hill is playable** (Oberstdorf, HS 137): start, inrun, take-off, flight, landing, distance, marks.
  `npm install`, `npm run dev`, then http://localhost:5191. `npm test`, `npm run build`.
  - Keys: Space (start, take-off, landing), ↑ / ↓ (lean), M (mute). Touch: drag on the left half, tap on the right.
  - `?auto` jumps by itself, `?side` shows it from the side (to judge the poses).
  - `src/world/Hill.ts` the profile, `src/game/Jump.ts` the physics (every tuning value is in `T`), `src/player/poses.ts` the poses.
- The jumper is Line's skier as a stand-in (`public/models/`, CC0, from `../line.web`), without poles, its skis stretched.
- The jumping ski's sheet is in `art/`; the jumper's isn't yet.

## Next

1. Marcel: play it. Is the take-off timing fair, does holding the angle feel good, is it fun? Then tune `T`.
2. Marcel: the jumper's sheet (`art/SHEET-PROMPTS.md`). game-pack-generator: both models from `art/GENERATOR-JUMPER.md`, then the key poses.
3. If it's fun: the real jumper, the other three hills, Line's snow, sky and trees.

## Decisions

- **The real four hills:** Oberstdorf (Schattenbergschanze), Garmisch-Partenkirchen, Innsbruck, Bischofshofen. Not the
  Heini-Klopfer ski flying hill.
- **A new repo with selected modules copied from `../line.web` (`main`), not a fork:** Line's history contains purchased songs.
- **The jumper keeps the rig of Line's skier,** so Line's posing code can be reused.
- **Names and logos** of the tournament and the hills need clearing before a public release.
- **The hill's profile follows the FIS construction norm 2018**, from the published K 120, HS 137, table 11° / 6.5 m / 3.38 m and
  landing angle 35.5°. Not found, so chosen within the norm: r1, h/n, βP, rL, r2, the outrun. Sources differ on the inrun
  (99 or 108 m; 99 used: it gives 92.6 km/h, published 93.2).
- **Lift and drag are tuned, not measured:** a perfect jump is about 140 m (hill record 143.5 to 144.5 m).
- **Plain Vite, TypeScript and three.js, no server** until something needs one.
