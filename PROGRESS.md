# Progress

A ski jumping game in the browser on the four hills of the Vierschanzentournee.

## Where things stand

- **2026-12-31: one hill is playable** (Oberstdorf, HS 137): start, inrun, take-off, flight, landing, distance, marks.
  `npm install`, `npm run dev`, then http://localhost:5191. `npm test`, `npm run build`.
  - Keys: Space (start, take-off, landing), ↑ / ↓ (lean), M (mute). Touch: drag on the left half, tap on the right.
  - `?auto` jumps by itself, `?side` shows it from the side (to judge the poses), `?time=morning|noon|golden|overcast|night` changes the light.
  - `src/world/Hill.ts` the profile, `src/game/Jump.ts` the physics (every tuning value is in `T`), `src/player/poses.ts` the poses.
- **The environment is in** (2026-12-31), as much of Line as fits: sky, clouds, light, snow, spruces, ski tracks, spray,
  crowd, flags, nets, bloom and grading.
  - `src/line/` holds Line's modules nearly unchanged (its README says from which commit, and what was written anew).
  - `src/world/Land.ts` the land round the hill (made up, not a survey), `src/render/World.ts` puts it all together.
  - Steady 60 fps on an M4 Max. Not measured on a phone or an older computer.
- **The Schattenbergschanze is modelled in code** (2026-12-31), after photos: `src/render/Inrun.ts` (inrun, take-off, pier),
  `src/render/Schattenberg.ts` (towers, lift, masts, stands), `src/render/build.ts` (shapes), `src/render/surfaces.ts` (planks, concrete, glass), `src/world/stands.ts` (the U-shaped stadium: where the rows are). What's there and what isn't: `art/SCHATTENBERG.md`.
  `?look=x,y,z,x,y,z` puts the camera anywhere (from, to).
- **Help in the air** (2026-12-31): the needle goes the way of the key, the hint says which way to lean and when to land, all of it
  right by the jumper. At the end the camera
  turns round to the hill.
- The jumper is Line's skier as a stand-in (`public/models/`, CC0, from `../line.web`), without poles, its skis stretched.
- The generator has delivered the jumper and the ski (`resources/models/`). Marcel approved them on 2026-12-31. Not in the game yet: that's next.

## Next

1. **Put the jumper in the game** (see below).
2. Marcel: play it. Is the take-off timing fair, is it fun, or too easy? Then tune `T`. (The flight makes sense, 2026-12-31.)
3. Check it on a phone (touch, frame rate).
4. If it's fun: the other three hills. For evening jumps: floodlights (`?time=night` is too dark to play).

### The jumper's integration

Read `resources/models/JUMPER.md` first: sizes, anchors, clips, palette cells, what to report back to the generator.

- **Copy** `character-jumper.glb` and `prop-jump-ski.glb` to `public/models/`, and remove `character-skier.glb` and
  `prop-ski.glb` once nothing loads them. The licence line for `LICENSES.md` is in JUMPER.md (that file doesn't exist yet).
- **`src/player/Jumper.ts`** poses the stand-in from the numbers in `src/player/poses.ts`. The new GLB has the same rig and brings
  eight held key poses as clips: `jump_sit`, `jump_inrun`, `jump_takeoff`, `jump_flight`, `jump_flight_open`, `jump_telemark`,
  `jump_land`, `jump_cheer`. Suggested: blend those, with `jump_flight` ↔ `jump_flight_open` following the angle of attack.
- **No clip for** the fall (`POSES.fall`) and the ride-out (`POSES.ride`): keep them from numbers, or ask the generator.
- **Skis:** tip along +X, 2.50 m long, so `SKI_SCALE` goes. Put the boot's toe on the ski's `toe` anchor and turn the heel up about it.
- **After blending, move `hips`** so the boots stay on the skis (JUMPER.md, "Please correct the feet"). Flight to telemark is still
  7 cm off after that: a quick blend, or solve the legs.
- **Smooth normals:** no `flatShading`.
- **The start bar** (`src/render/Inrun.ts`) has to meet the hands and seat of `jump_sit`.
- **Keep** what the rest uses: `Jumper.load()`, `update(dt, jump, pos, slope)`, `reset()`, `center()`, the rim light and the atmosphere patch.
- **Judge it** from the chase camera and with `?auto&side`, on the bar, in the inrun, at take-off, in the air, at the telemark and at the end.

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
