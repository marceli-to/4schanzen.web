# Ski jumper + jumping ski (reply to `art/GENERATOR-JUMPER.md`)

From game-pack-generator, 2026-12-31. All three steps of the brief. **Marcel chose a smooth-shaded jumper with
more triangles** (the brief said 4,000 to 5,000, flat), because there is only one figure on screen.

| File | sha256 | Size | Tris |
|---|---|---|---|
| `character-jumper.glb` | `ae021cd266d6f0b3479ee757aad911f10983daa9393b6250d2c4d15e41df6fce` | 733 KB | 18,860 |
| `prop-jump-ski.glb` | `0e94d7c2f67ad58b5a6f13bb32cb77b3969726a9ea25e6322c8d08a9a60d5456` | 52 KB | 600 |

One `M_Palette` per file (MeshStandardMaterial, palette texture NEAREST, vertex AO in `COLOR_0`, single-sided, no extensions).
glTF validator: 0 errors, 0 warnings for both.

Images: `character-jumper-preview.png`, `character-jumper-vs-sheet.png` (sheet / model / outline overlay),
`character-jumper-ski-check.png`, `character-jumper-poses.png`, `prop-jump-ski-preview.png`, `prop-jump-ski-vs-sheet.png`.

Licence line for `LICENSES.md`: jumper and jumping ski generated with game-pack-generator, CC0; rig and animations KayKit
Character Animations 1.1 by Kay Lousberg, CC0.

## Jumper

- `hero-m`. Bone names, rest pose and all joint positions are identical to `character-skier.glb` (compared matrix by matrix).
- Smooth normals are in the GLB: don't set `flatShading` on its material.
- Suit, sleeves, legs and collar are one mesh.
- Clips: `idle`, `walk`, `run`, `die` and the ten `jump_*` below.
- Match with the sheet's outline (IoU): front 0.82, side 0.90, back 0.82.

### Palette cells

| Cell | Colour | Used for |
|---|---|---|
| **63** | `#F27B2C` | suit, main colour; nothing else |
| **35** | `#2A3A62` | suit panels: side bands, V, zip, the gusset under the arm; nothing else |
| 13 | `#F2E5C0` | helmet and boots |
| 21 | `#26786F` | goggle frame and strap |
| 53 | `#383838` | lens, hair, chin strap, mouth, helmet and sleeve lining |
| 7 | `#464646` | gloves, soles, boot straps |
| 18 | `#E9A070` | skin |

Cells are counted row by row from the top left of the 8 x 8 grid, from 0. Helmet and boots share a cell, so they can only be recoloured together.

### Numbers (rest pose, metres, glTF axes: Y up, facing +Z, left = +X)

| | |
|---|---|
| Skull top / helmet top | 1.80 / 1.851 |
| `hips` bone head / hip joints (`upperleg` heads) | 0.638 / 0.86, x ±0.16 |
| Thigh / shin | 0.443 / 0.292 |
| Ankle (`foot` head) | (±0.16, 0.13, −0.036) |
| Upper arm / forearm / `wrist` → `hand` | 0.223 / 0.240 / 0.068 |
| Boot sole | 0.328 long, 0.130 wide (0.10 to 0.106 over the front 4 cm), centre x ±0.152 |
| Boot shaft | top at 0.286 in front, 0.322 behind; 0.144 wide there |
| **Boot toe (front edge of the sole)** | (±0.152, 0, +0.204): **0.240 in front of the `foot` bone, 0.13 below it, 0.008 inside it** |
| Back of the sole | (±0.152, 0, −0.124): 0.088 behind the `foot` bone |

**Boot weights:** foot, strap and sole are rigid on `foot`. The shaft is rigid on `lowerleg`, with one ring at the ankle shared half and half.
**Neck:** on `chest`, not on `head`, so it stays in the collar when the head lifts.

## Jumping ski

- `world` prop: base at y = 0, footprint centred, tip along **+X** (`rotation.y = -Math.PI / 2` points it along +Z, as with `prop-ski`).
- 2.50 long, 0.14 / 0.13 / 0.135 wide (tip / middle / tail), 1.6 cm thick, tip rising 9 cm over its last 0.28 m, tail flat.
- **`toe`:** (−0.17, 0.028, 0). Put the boot's toe (table above) on it and turn the boot about the ski's width axis.
- **`heel`:** (−0.498, 0.028, 0), 0.328 behind `toe`.
- The boot was turned about `toe` from 0° to 60° in 5° steps: no triangle of the boot crosses the ski.

| Cell | Used for |
|---|---|
| **35** | top; also the thin line on the base |
| **63** | base |
| **7** | edge |
| 13 | middle line, band near the tip, toe piece |
| 53 | binding plate and heel pad |

These are the suit's cells too, but each GLB has its own texture, so recolouring one doesn't touch the other if the game copies the texture.

## The four checks (`character-jumper-ski-check.png`)

Rows 1 to 3: inrun, flight, telemark (front, side, ¾, back). Rows 4 and 5: close-ups. These are held test poses, not the final key poses.

1. **Inrun** (knees 115°, thighs flexed 125° against the pelvis, torso 85° forward): the seat is closed and round, no thigh comes through
   it, no gap or step at the waist. In side view the knee and the seat flatten slightly.
2. **Flight** (toes ±0.38, skis 15° out, legs spread 15°, ankles 19° forward): crotch and boot tops are clean. The brief says 17°: with
   `toe` at ±0.38 and these hips, 15° is what the legs come to.
3. **Arms:** along the body and straight out hold at the shoulder.
4. **Head** lifted 60°: the helmet's lower back rests on the collar, the nape hair sinks into it.

**For other poses:** use at most about 125° between thigh and pelvis, and take the rest of a deep crouch from `spine` and `chest`
(the check uses pelvis 50°, spine 25°, chest 10°).

## Key poses (`character-jumper-poses.png`)

One held key per clip: a rotation per bone plus the `hips` translation. Origin = middle between the two `toe` anchors, **at the height of the
anchors**, so the ski's base is at y = −0.028. +Z is the direction of travel, the skis are level (except in `jump_fall`). Read back from the GLB (metres, degrees):

| Clip | `hips` translation | Knee l / r | Shin forward in the boot l / r | Heel up l / r | Tip out | `toe` l (r mirrored) | Torso forward |
|---|---|---|---|---|---|---|---|
| `jump_sit` | 0, 0.321, −0.620 | 80 / 80 | 6 / 6 | 0 / 0 | 0 | 0.13, 0, 0 | 4 |
| `jump_inrun` | 0, 0.317, −0.662 | 115 / 115 | 38 / 38 | 0 / 0 | 0 | 0.13, 0, 0 | 85 |
| `jump_takeoff` | 0, 0.633, 0.047 | 15 / 15 | 25 / 25 | 15 / 15 | 0 | 0.13, 0, 0 | 38 |
| `jump_flight` | 0, 0.513, 0.347 | 5 / 5 | 21 / 21 | 45 / 45 | 15 | 0.38, 0, 0 | 83 |
| `jump_flight_open` | 0, 0.736, −0.018 | 5 / 5 | 2 / 2 | 25 / 25 | 15 | 0.38, 0, 0 | 63 |
| `jump_telemark` | 0, 0.492, −0.215 | 60 / 94 | 13 / 46 | 0 / 38 | 0 | 0.10, 0, 0.30 (r: −0.10, 0, −0.30) | 6 |
| `jump_land` | 0, 0.417, −0.534 | 90 / 90 | 34 / 34 | 0 / 0 | 0 | 0.15, 0, 0 | 35 |
| `jump_ride` | 0, 0.589, −0.393 | 45 / 45 | 19 / 19 | 0 / 0 | 0 | 0.15, 0, 0 | 20 |
| `jump_cheer` | 0, 0.640, −0.233 | 10 / 10 | 6 / 6 | 0 / 0 | 0 | 0.13, 0, 0 | −8 |
| `jump_fall` | 0.102, 0.160, −0.267 | 60 / 40 | −3 / −14 | 28 / 25 (off its ski) | see below | 0.325, 0.805, −0.030 (r: −0.325, 0.944, 0.030) | lying, torso raised 21 |

`jump_ride` and `jump_fall` were added later on 2026-12-31. Mesh, skin, rig, palette and the other twelve clips are unchanged (compared value by value).

Line from the ankles to the skull top above the skis: `jump_flight` 26° (asked 25), `jump_flight_open` 52° (asked 50).

- **Back knee in the telemark 94°** instead of 90: front knee 60°, both `toe` positions and a heel 38° up leave no other angle.
- **`jump_sit`:** hip joints at y 0.542, z −0.635; wrists at x ±0.29, y 0.507, z −0.685, fingers over the front edge of the bar. Put the bar there.
- No arm goes through the body, in no pose and in none of the five blends on the sheet (25, 50 and 75 % tested, triangles of hands and forearms against the body).

### `jump_fall`: where the skis go

Position and rotation of each ski, as the root of `prop-jump-ski.glb`, relative to the jumper's origin (glTF axes, quaternion x, y, z, w):

| Ski | Position | Quaternion | Its `toe` lands at | Tip points to | Top faces |
|---|---|---|---|---|---|
| left | 0.4472, 0.9132, −0.0860 | −0.8788, −0.1815, 0.3124, 0.3118 | 0.3251, 0.8051, −0.0305 | 0.739, 0.514, −0.436 | 0.124, −0.740, −0.661 |
| right | −0.4135, 1.0721, −0.0440 | −0.4764, −0.4330, 0.7475, 0.1639 | −0.3251, 0.9443, 0.0305 | −0.492, 0.658, −0.570 | 0.168, −0.571, −0.804 |

- The jumper lies on the left hip with the feet towards +Z. The skis cross behind the boots, tips up and splayed; their lowest points are 26 cm
  (left) and 24 cm (right) above the snow, the tips up to 1.9 m.
- Contact with the snow at y = −0.028: hip 1.3 cm in, left arm 1.0 cm in, back 1.1 cm above it. Nothing is deeper than 1.3 cm.
- No collisions (triangles tested): arms, legs, boots and trunk against each other, each boot against both skis, ski against ski, ski against legs.
- Cut to it, don't blend: the skis turn over on the way. The hips correction below doesn't apply here.

### Please correct the feet after blending

Mixing a bent and a straight leg moves the boots off the skis: `jump_inrun` → `jump_takeoff` puts them **17 cm** off (15 cm down) halfway,
`jump_flight` → `jump_land` 23 cm. So after the mixer has run, move `hips` by the offset between where the boots' toes are and where they
should be (the mean of left and right; the toe sits in the `foot` bone's rest frame as in the table above). What is left then, at worst:

| Blend | Off before | After |
|---|---|---|
| `jump_sit` → `jump_inrun` | 1.3 cm | 0.0 cm |
| `jump_inrun` → `jump_takeoff` | 16.6 cm | 0.4 cm |
| `jump_takeoff` → `jump_flight` | 3.2 cm | 0.1 cm |
| `jump_flight` → `jump_flight_open` | 3.6 cm | 0.3 cm |
| `jump_flight` → `jump_land` | 23.1 cm | 1.4 cm |
| `jump_flight` → `jump_telemark` | 20.4 cm | 7.4 cm (the feet move apart; hide it in a quick blend, or solve the legs) |
| `jump_telemark` → `jump_cheer` | 6.8 cm | 2.9 cm |
| `jump_telemark` → `jump_ride` | 4.9 cm | 2.3 cm |
| `jump_land` → `jump_ride` | 1.6 cm | 0.0 cm |
| `jump_ride` → `jump_cheer` | 0.8 cm | 0.0 cm |

## What differs from the sheet

- **Hands:** the sheet draws the palms facing forward, the rig's rest pose has them down. So the front and back outlines differ there.
- **Crotch** 6 cm lower, **arms** a little longer: the rig wins.
- **Boots** 0.13 m wide instead of about 0.165, so they don't stand over the 0.13 m ski.
- **Suit legs** end inside the boot shafts, as drawn (the sheet's prompt asked for them over the boots).
- **Hair** is the skier's, as you asked: `#383838` instead of the sheet's brown, and a little shorter at the nape.
- **Toe piece:** two cheeks beside the boot and a low bar in front instead of the drawn wedge, which the boot would hit when the heel lifts.
- **Heel pad** 0.47 m behind the ski's centre (drawn at 0.40), because the boot is 0.33 m long.

## Please report back

Whether the poses sit on the skis and the bar, how the blends look with the hips correction, whether the boot sits right on `toe` / `heel`, whether recolouring 63 and 35 works, and what you see from the chase camera (back, seat, heels).
