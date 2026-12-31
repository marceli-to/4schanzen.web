# Ski jumper + jumping ski for game-pack-generator

Handoff from **4schanzen** (`../4schanzen.web`, a three.js ski jumping game on the four hills of the
Vierschanzentournee) to the game-pack-generator agent. The game reuses Line's skier code, so this builds on `skier`
and `ski` (`specs/skier`, `specs/ski`). Two assets, then the key poses.

## 1. Jumper (character)

- **Sheet:** `../4schanzen.web/art/jumper-turnaround.png`
- **Style / body:** `tinfox`, `hero-m`. **Same skeleton, bone names, rest pose and joint positions as
  `character-skier.glb`.** If the sheet's proportions differ, the rig wins.
- **Slots:**
  - `headwear`: smooth jumping helmet + goggles (covers the eyes and ears), chin strap
  - `face`, `hair`: as the skier's
  - `torso`, `arms`, `legs`: together a one-piece suit. No hem, no visible seam or step at the waist, also when bent
  - `hands`: new, open and flat, fingers together, thumb slightly apart (not the skier's fist). No pole channel
  - `feet`: tall soft boots, not the ski boots. The upper follows the shin, the sole stays rigid on `foot`
- **Colours:** suit `#F27B2C`, panels `#2A3A62`, helmet + boots `#F2E5C0`, goggle frame and strap `#26786F`, lens +
  hair `#383838`, gloves + soles `#464646`, skin `#E9A070`. These are existing tinfox cells.
- **Recolouring:** the game makes the other jumpers by changing palette cells. So the suit's main colour and its panel
  colour must each have a cell that nothing else on the figure uses. Tell me the cell indices.
- **Budget:** as the skier, about 4,000 to 5,000 tris.
- **Clips:** the default set.

### Deformation that matters

The camera is close behind the jumper, so the back, seat and heels are seen most. Please check:

1. **Inrun crouch:** knees 115°, hips flexed over 120°, torso level. No seat or thigh through the suit, no gap at the waist.
2. **Flight:** body almost straight, legs spread 17° to each side, ankles bent forward 20°. Clean crotch and boot tops.
3. **Arms:** straight back along the body (inrun), and straight out to the sides at shoulder height (telemark).
4. **Head** lifted 60° against the chest (inrun, flight): collar, neck and the helmet's lower back.

## 2. Jumping ski (prop)

- **Sheet:** `../4schanzen.web/art/jump-ski-sheet.png`. For the size, these numbers win over the sheet:

| | |
|---|---|
| Length | 2.50 m |
| Width | 0.14 m at the tip, 0.13 m in the middle, 0.135 m at the tail |
| Thickness | 1.6 cm |
| Tip | rises 9 cm over its last 0.28 m |
| Tail | flat |

- **Type:** `world`, as `prop-ski`: base at y = 0, footprint centred, the tip along +X.
- **Anchor `toe`:** the axis the boot turns about when the heel lifts: the middle of the toe piece, at the height of the
  boot's sole, 0.17 m behind the ski's centre.
- **Anchor `heel`:** where the back of the sole rests on the pad when the boot is flat.
- The boot must fit: sole flat on the binding, toe at the toe piece, and free to turn up to 60° about `toe` without
  going through the ski.
- One ski, used for both sides. Top, bottom and edge in separate palette cells (the game recolours it too).
- **Budget:** `prop`, about 700 tris.

## 3. Key poses

Do these after Marcel has approved the model. Conventions as for the skier's poses (`SKIER-POSES.md` in `line.web`):
one held key per clip, a rotation for each bone plus the `hips` translation, authored with the skis in place, numbers read
back from the GLB. No poles.

`root` is the middle between the two `toe` anchors, +Z is the direction of travel. **Author every pose with the skis
level**: the game pitches the whole figure to the slope and the air, and steers the skis itself. Knee flexion: 0° = straight.
All numbers are goals; if one looks wrong or can't be reached, change it and tell me.

| Clip | Body | Skis |
|---|---|---|
| `jump_sit` | sitting on the start bar, knees 80°, torso upright, hands on the bar beside the hips | parallel, ±0.13 |
| `jump_inrun` | deep crouch: knees 115°, shins 38° forward, torso level, back flat, arms straight back along the body, palms up, head up looking ahead | parallel, ±0.13, boots flat |
| `jump_takeoff` | legs almost straight (knees 15°), body leaning forward 35° from vertical, hips open, arms back along the body | parallel, ±0.13, heels up 15° |
| `jump_flight` | the V: body one long line, about 25° above the skis, hips bent only 15°, knees 5°, arms straight back and slightly out, palms down, head up, chest between the skis | V: each tip 15° out, `toe` at ±0.38, tails close but not touching; heels up about 45° |
| `jump_flight_open` | flying too upright, for a lost or braked flight: body 50° above the skis, hips bent 35°, arms further out | same V, heels up about 25° |
| `jump_telemark` | landing: left foot ahead, front knee 60°, back knee 90° with the heel up, torso upright, arms straight out to the sides at shoulder height | parallel, ±0.10, left `toe` 0.30 ahead, right 0.30 behind |
| `jump_land` | landing on both feet: knees 90°, torso 35° forward, arms forward and out for balance | parallel, ±0.15, boots flat |
| `jump_cheer` | standing, knees 10°, both arms up in a V, head up | parallel, ±0.13, boots flat |

The game blends these, so please also show two blends at 50 %: `jump_inrun` → `jump_takeoff` and `jump_flight` →
`jump_flight_open`. Neither may put an arm through the body.

The three that matter most: `jump_inrun`, `jump_flight`, `jump_telemark`.

## 4. Delivery

Into `../4schanzen.web/resources/models/`:

- `character-jumper.glb`, `prop-jump-ski.glb`, each with `-preview.png` and `-vs-sheet.png`
- `character-jumper-ski-check.png`: the four checks above, on the skis, front, side, ¾ and back
- `JUMPER.md`: file, sha256, size, tris, the rest-pose numbers as in `SKIER.md`, boot length and width, where the boot's
  toe sits against the `foot` bone, the anchors, the palette cell indices, the licence line, and what differs from the sheet
- After step 3: the GLB with the poses, `character-jumper-poses.png`, and the read-back table in `JUMPER.md`

Material as for the skier: one `M_Palette` `MeshStandardMaterial`, palette texture `NEAREST`, vertex AO in `COLOR_0`,
single-sided, no extensions.
