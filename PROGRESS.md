# Progress

A ski jumping game in the browser on the four hills of the Vierschanzentournee.

## Where things stand

- **2026-12-31: one hill is playable** (Oberstdorf, HS 137): start, inrun, take-off, flight, landing, distance, marks.
  `npm install`, `npm run dev`, then https://4schanzen.web.test (or http://localhost:5191). `npm test`, `npm run build`.
  - Herd proxies the domain to the dev server, so it only works while that runs. Once per Mac:
    `herd proxy 4schanzen.web http://127.0.0.1:5191 --secure`.
  - Keys: Space (start, take-off, landing), arrows (↑ / ↓ lean, ← / → tilt against the side wind), R (restart at any time), M (mute). Touch: drag on the left half (all four ways), tap on the right.
  - `?auto` jumps by itself, `?side` shows it from the side (to judge the poses), `?time=morning|noon|golden|overcast|night` changes the light.
  - `src/world/Hill.ts` the profile, `src/game/Jump.ts` the physics (every tuning value is in `T`), `src/player/Jumper.ts` the figure.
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
- **There's wind** (2026-12-31): `src/game/Wind.ts`, every number in `W`; what it does to the jumper is in `T` (`kick`, `sideGust`, `tilt…`).
  Along the hill it carries or presses down, from the side it rolls the jumper and blows them off the middle (`Jump.tilt`, `Jump.side`).
  Each jump has its own, with three gusts on the way. The display shows it 0.5 s ahead, flags and snowflakes follow it, the sound swells.
  `?wind=along,side` sets a steady one (`?wind=-2,1.5`).
  - Which way to lean is only said in the first three jumps (`TEACH`); when to land, always.
  - Tuned with simulated players (300 jumps each, reacting late): good (0.27 s) median 125 m, 3 % reach 140 m; average (0.35 s) 115 m;
    beginner (0.45 s) 97 m with a fall in every fifth jump; without steering nine of ten end in a fall.
- **The fall is a tumble in code** (2026-12-31): `src/player/Tumble.ts`, every number in `F`. Two kinds (`Jump.fallKind`): tipped over in the air
  = somersaults, landed too late = the legs give way, then rolls. The skis come off, bounce and slide on their own (`LooseSki`).
  Every hit on the snow (`Tumble.hit`: touchdown, hops, half turns) gives a burst of snow, a thud (`Wind.thud`) and a camera shake
  (not with reduced motion); the track is ragged, with gaps where the body is in the air.
  Ends in the generator's `jump_fall`, with the legs laid down (`legsDown`), because it holds them up for skis that are now gone.
  `?fall=forward` and `?fall=late` show it, with `&side` from the side. Distance and marks are unchanged.
- **The generator's jumper is in the game** (2026-12-31), with its own skis. `src/player/Jumper.ts` blends the model's held key poses itself
  (no AnimationMixer), moves the hips so the boots' toes stay put, and seats each ski under its boot. The skis follow the attack angle.
  - The start bar (`BAR` in `src/render/Inrun.ts`) is placed to the `jump_sit` pose.
  - `tests/jumper.test.ts` runs the real model through whole jumps: boots on the skis, seat on the bar.
  - Files as delivered, with JUMPER.md: `resources/models/`. The game loads the copies in `public/models/`.

## Next

1. **A nicer HUD** (Marcel, 2026-12-31: the next session). Now it's plain white boxes: `index.html` (`#hud`), `src/ui/Hud.ts`, `src/style.css`.
   - What it shows: speed, distance, wind (arrow, along, side); in the air by the jumper: metres flown, lean bar, tilt bar, hint; at the end the result card.
   - The bars and the hint follow the jumper on the screen (`Hud.place`), so the eyes stay on them. Keep that, or have a good reason.
   - It has to work at 360 px width, with touch, and over bright snow. The fallen jumper lies above the result card on a phone (`follow` in `src/main.ts`).
   - To look at it: `?auto`, `?fall=late`, `?wind=-2,1.5`.
   Then the wind's difficulty: definitely harder now, perhaps too hard with the side wind; left as it is for now (`sideGust`, `steer` in `T`, `gustSide` in `W`).
2. Wind, the rest of the plan: waiting on the bar for a good moment (traffic light, limited time), and wind points in the score.
   Perhaps the fallen jumper sits up at the end (needs a pose from the generator).
3. Check it on a phone (touch, frame rate).
4. If it's fun: the other three hills. For evening jumps: floodlights (`?time=night` is too dark to play).
5. Report back to the generator: the poses sit on skis and bar, the hips correction works (worst gap left 2.3 cm, for a moment at a two-footed
   landing; flight to telemark is hidden by letting the skis hang on the boots). Recolouring 63 / 35 not tried.

## Decisions

- **The real four hills:** Oberstdorf (Schattenbergschanze), Garmisch-Partenkirchen, Innsbruck, Bischofshofen. Not the
  Heini-Klopfer ski flying hill.
- **A new repo with selected modules copied from `../line.web` (`main`), not a fork:** Line's history contains purchased songs.
- **The jumper keeps the rig of Line's skier,** so Line's posing code can be reused.
- **Names and logos** of the tournament and the hills need clearing before a public release.
- **The hill's profile follows the FIS construction norm 2018**, from the published K 120, HS 137, table 11° / 6.5 m / 3.38 m and
  landing angle 35.5°. Not found, so chosen within the norm: r1, h/n, βP, rL, r2, the outrun. Sources differ on the inrun
  (99 or 108 m; 99 used: it gives 92.6 km/h, published 93.2).
- **Lift and drag are tuned, not measured:** a perfect jump in still air is about 135 m, 140 m needs wind from the front (hill record 143.5 to 144.5 m).
- **The run-out brakes harder than real** (`T.brake`, 12 m/s²; Marcel, 2026-12-31): the result comes 4 to 5.5 s after the landing.
- **A fall is over within 5.5 s too** (`T.fallTime`; Marcel, 2026-12-31): after a short jump it brakes harder, and may come to rest on the slope.
- **The sun stands ahead and to the right, not where it is in Oberstdorf:** from behind, the landing hill would be in shade.
- **Production dependency `postprocessing`,** the same version as Line's, for bloom, grading and tone mapping.
- **Plain Vite, TypeScript and three.js, no server** until something needs one.
