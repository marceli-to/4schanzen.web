# Progress

A ski jumping game in the browser: the hills of the Vierschanzentournee, and ski flying in Vikersund.

## Where things stand

- **2026-12-31: one hill is playable** (Oberstdorf, HS 137): start, inrun, take-off, flight, landing, distance, marks.
  `npm install`, `npm run dev`, then https://4schanzen.web.test (or http://localhost:5191). `npm test`, `npm run build`.
  - Herd proxies the domain to the dev server, so it only works while that runs. Once per Mac:
    `herd proxy 4schanzen.web http://127.0.0.1:5191 --secure`.
  - Keys: Space (start, take-off, landing), arrows (↑ / ↓ lean, ← / → tilt against the side wind), R (restart at any time), M (mute), F (full screen). Touch: four arrows on the left, a button on the right.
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
  - The first three jumps (`TEACH`) are practice («Probesprung 1 von 3»): none from the side, and they don't count for the record (`api.php` turns them
    away too), only for the player's own best. Not with `?auto` or `?wind`.
  - The side wind was halved (Marcel: too difficult). Simulated players who correct one gauge at a time (the one further off), 500 jumps each,
    reacting 0.35 s late, fell in 49 % of jumps before and in about 19 % now; good ones (0.27 s) in 27 % and 5 %. With the steadier controls (see Decisions)
    hardly any of them falls. Who corrects both at once hardly
    falls either way, so tune with the one-at-a-time player (`tests/jump.test.ts`). The wind along the hill hardly causes falls.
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
- **The HUD is glass** (2026-12-31): `src/ui/Hud.ts`, `src/style.css`, after Line's (glass, pills, key caps, text shadow), but darker
  (60 % shade, Line's has 32 %), because white type has to stand on bright snow. Blurred only where it stands still.
  - Speed without a box; after the landing the distance takes its place, until the result card has it.
  - In the air two curved gauges on one circle round the jumper's body (`#ring`, `Gauge`): lean on the right, tilt at the bottom; metres above,
    hint below. Once the landing is pressed the lean fades out, the tilt stays (a slant still costs the telemark). `hintFor` says what to do.
  - The landing's moment is shown where the eyes are: a white ring closes round the jumper in the last 0.9 s (`CLOSING`, `Jump.landIn`)
    and is green when it's time. With reduced motion it doesn't close, only turns green.
  - The result card in three parts: the distance (with the best, or «Neue Bestweite»), how the jump went, the points as a sum with the marks
    beside «Haltung». R isn't mentioned any more. It has a real button (`onAgain`); on a phone the card is low, clear of the jumper, fallen or not.
  - Touch (`src/ui/Touch.ts`, `arrows` in `src/input.ts`): a pad of four arrows after line.web's (a stick was hard to use, Marcel, 2026-12-31). The thumb
    may slide, between two arrows both are pressed, and a near miss on the left half counts; full strength, as with the keys. The button says what
    it does (Los, Absprung, Landen); a tap anywhere on the right half counts too. In the first jumps the arrow to press is green.
  - Checked at 1280 and 360 px in headless Chrome, not on a real phone.
- **Start screen** (2026-12-31): in `index.html`, so it's there before any script; `src/ui/Loading.ts` takes it away once everything is loaded and
  the first pictures are drawn, or says so if the game can't start. The jumper is preloaded.
- **Deploy** (2026-12-31): `./deploy.sh` (`--dry-run` only shows it) tests and builds the last commit and syncs `dist/` to Hostpoint,
  https://flieg-simi-flieg.kimiyu.ch. Server settings (https, caching, compression, noindex) are in `public/.htaccess`.
- **It's called «Flieg Simi Flieg»** (Marcel, 2026-12-31): title, description, canonical and OG tags in `index.html`; `favicon.svg` (the .ico and
  `apple-touch-icon.png` are made from it) and `og.jpg` (a picture out of the game, without the hill's name) in `public/`.
- **The record of everybody** (2026-12-31): `public/api.php` (PHP, SQLite) and `src/records.ts`. No names, no accounts, no addresses stored.
  Without the server the game goes on with the player's own best. Everything is in `data/` beside the web root (results, the tickets' secret).
  - Against cheating: a signed ticket per jump (once, an hour, not before the jump can be over), the wind's seed from the server, and the moves
    are sent along (`src/game/Flight.ts`). The server doesn't jump them again; a perfect robot isn't stopped either.
  - `npm run records` fetches the ten best over SSH and jumps them again: real or FAKE. `npm run records -- remove <id>` deletes one.
    After a change to `T`, `W` or the hill, older jumps can't be checked any more (shown as `?`).
  - Locally: `npm run api` beside `npm run dev`, `npm run records -- --local`. Falls, practice jumps, `?auto` and `?wind` don't count.

- **A second hill: Vikersund** (2027-01-01), ski flying, K 200, HS 240. Chosen in the menu (the page loads
  anew), or with `?hill=vikersund`; the last one is remembered. The list is `src/world/hills.ts`, and `MAX_DISTANCE` in `public/api.php`.
  - `HillSpec` is what a jump depends on, `Site` (both in `src/world/Hill.ts`) is how the place looks. `T`, `W` and Oberstdorf's spec are unchanged, so its
    records can still be checked (a test in `tests/flight.test.ts` holds that).
  - The same physics fits without tuning: 105.5 km/h (published 105), 223 m with a perfect jump in still air, about 245 to 255 m with the best wind.
  - It has its own wind (`wind` in its spec; without one a hill has `W`), since it was too easy (Marcel, 2027-01-01): five gusts, from the side 2.6 to 4.4 m/s
    (Oberstdorf: three, 0.6 to 1.6). Simulated players who correct one gauge at a time fall in 0 / 5 / 18 % of jumps when 0.25 / 0.35 / 0.45 s late
    (with Oberstdorf's strength: 0 / 0 / 2 %). Still too easy or too hard: `side` and `gustSide` there. A change makes older jumps uncheckable, but only Vikersund's.
  - Every hill has its own record and own best. On the server a column `hill`, added by the first request after the deploy; all results from before are Oberstdorf's.
  - Modelled after photos in `src/render/Vikersund.ts`, notes in `art/VIKERSUND.md`. The practice jumps are counted over both hills together.
- **A menu** (2027-01-01) behind the burger at the top right: `src/ui/Menu.ts`, a `<dialog>` in `index.html`. Hill, light, sound, full screen (not on iPhones, which can't).
  The burger is there before and after a jump only, so a tap for the landing can't hit it. While it's open the keys aren't the game's (`Input.paused`).
  Light and sound are remembered; `?time=` goes before the remembered light.
- **Golden hour and night** (2027-01-01): Line's palettes, switched without loading anew (`World.setTime`). At night the masts light the hill
  (`src/render/Floodlights.ts`, six lights without shadows, four on phones), and there's less fog than in Line, or the landing couldn't be seen from the air.

## Next

1. Play it with the gentler side wind (halved 2026-12-31) and see if it's right now: `side`, `gustSide` in `W`.
2. Wind, the rest of the plan: waiting on the bar for a good moment (traffic light, limited time), and wind points in the score.
   Perhaps the fallen jumper sits up at the end (needs a pose from the generator).
3. Check it on a phone (touch, frame rate).
4. If it's fun: the tournament's other three hills (a new one: spec and site, `hills.ts`, `api.php`, its buildings).
5. Report back to the generator: the poses sit on skis and bar, the hips correction works (worst gap left 2.3 cm, for a moment at a two-footed
   landing; flight to telemark is hidden by letting the skis hang on the boots). Recolouring 63 / 35 not tried.

## Decisions

- **The real four hills:** Oberstdorf (Schattenbergschanze), Garmisch-Partenkirchen, Innsbruck, Bischofshofen. Not the
  Heini-Klopfer ski flying hill. Vikersund came first all the same (Marcel, 2027-01-01), with a record per hill and no total over both.
- **A new repo with selected modules copied from `../line.web` (`main`), not a fork:** Line's history contains purchased songs.
- **The jumper keeps the rig of Line's skier,** so Line's posing code can be reused.
- **Names and logos** of the tournament and the hills need clearing before a public release.
- **The hill's profile follows the FIS construction norm 2018**, from the published K 120, HS 137, table 11° / 6.5 m / 3.38 m and
  landing angle 35.5°. Not found, so chosen within the norm: r1, h/n, βP, rL, r2, the outrun. Sources differ on the inrun
  (99 or 108 m; 99 used: it gives 92.6 km/h, published 93.2).
- **Lift and drag are tuned, not measured:** a perfect jump in still air is about 135 m, 140 m needs wind from the front (hill record 143.5 to 144.5 m).
- **Space does nothing when it can't be meant** (Marcel, 2026-12-31): more than 1 s before the edge (`popFrom`), and in the air more than 1.5 s before
  the snow (`landFrom`).
- **The lean stops soon after the key is let go** (`damping` 1.6 → 3, `control` 95 → 120; Marcel, 2026-12-31): stopping it out of the green took
  0.45 s of the other key, now 0.25 s. The same to the side
  (`tiltDamping` 1.6 → 3.5, `steer` 80 → 160): from 20° in 2 m/s of side wind the key didn't bring the jumper back at all, now it takes 0.9 s.
  Simulated players now hardly ever fall, so if it gets too easy: more side wind (`side`, `gustSide` in `W`), not weaker keys.
- **The take-off pushes harder than real** (`popMin`, `popMax`, 1.4 to 3.1 m/s, real about 2.5; Marcel, 2026-12-31: 2.5 was flat, 3.8 too much).
  With less lift (`liftMax` 0.83 → 0.805) the distances stay about the same. Less lift also means less wind in the distance, so no further that way.
  The camera stays below for the first 1.6 s (`RISE` in `src/main.ts`), or the climb can't be seen from behind; not with reduced motion.
- **The run-out brakes harder than real** (`T.brake`, 12 m/s²; Marcel, 2026-12-31): the result comes 4 to 5.5 s after the landing.
- **A fall is over within 5.5 s too** (`T.fallTime`; Marcel, 2026-12-31): after a short jump it brakes harder, and may come to rest on the slope.
- **The sun stands ahead and to the right, not where it is in Oberstdorf:** from behind, the landing hill would be in shade.
- **Production dependency `postprocessing`,** the same version as Line's, for bloom, grading and tone mapping.
- **Fonts: Inter for text (as Line), Barlow Condensed for the numbers** (Marcel, 2026-12-31), not Line's serif: a sports broadcast, not freeriding.
- **Plain Vite, TypeScript and three.js; on the server only `api.php`** for the record, no framework.
- **The all-time record, not a daily one** (Marcel, 2026-12-31). Every result is kept with its time, so a daily best can come later.
