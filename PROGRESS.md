# Progress

A ski jumping game in the browser on the four hills of the Vierschanzentournee.

## Where things stand

- **2026-12-31: one hill is playable** (Oberstdorf, HS 137): start, inrun, take-off, flight, landing, distance, marks.
  `npm install`, `npm run dev`, then http://localhost:5191. `npm test`, `npm run build`.
  - Keys: Space (start, take-off, landing), ↑ / ↓ (lean), M (mute). Touch: drag on the left half, tap on the right.
  - `?auto` jumps by itself, `?side` shows it from the side (to judge the poses), `?time=morning|noon|golden|overcast|night` changes the light.
  - `src/world/Hill.ts` the profile, `src/game/Jump.ts` the physics (every tuning value is in `T`), `src/player/poses.ts` the poses.
- **The environment is in** (2026-12-31), as much of Line as fits: sky, clouds, light, snow, spruces, ski tracks, spray,
  crowd, flags, nets, chalets, bloom and grading.
  - `src/line/` holds Line's modules nearly unchanged (its README says from which commit, and what was written anew).
  - `src/world/Land.ts` the land round the hill (made up, not a survey), `src/render/World.ts` puts it all together.
  - Steady 60 fps on an M4 Max. Not measured on a phone or an older computer.
- The jumper is Line's skier as a stand-in (`public/models/`, CC0, from `../line.web`), without poles, its skis stretched.
- Both sheets (jumper, jumping ski) are in `art/` and good; the models aren't built yet.

## Next

1. Marcel: play it. Is the take-off timing fair, does holding the angle feel good, is it fun? Then tune `T`.
2. game-pack-generator: both models from `art/GENERATOR-JUMPER.md`, then the key poses.
3. The flight's controls aren't clear (Marcel, 2026-12-31): ↑ moves the needle down. Proposed: flip the bar, add a landing cue.
4. Check it on a phone (touch, frame rate).
5. If it's fun: the real jumper, the other three hills. For evening jumps: floodlights (`?time=night` is too dark to play).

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
- **The sun stands ahead and to the right, not where it is in Oberstdorf:** from behind, the landing hill would be in shade.
- **Production dependency `postprocessing`,** the same version as Line's, for bloom, grading and tone mapping.
- **Plain Vite, TypeScript and three.js, no server** until something needs one.
