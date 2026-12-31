# From Line

Rendering modules copied from [line.web](https://github.com/marceli-to/line.web) `main` at `5192393` (2026-12-30), indentation turned to tabs, otherwise as they are there.
To take over a later change, compare with `git -C ../line.web show main:src/render/<file>` and `diff -w`.

Written for this game in their place: `config.ts` (only the values these modules read), `world/Biomes.ts`, `render/Props.ts`.

`uArea` is always 1: a jumping hill is lit and groomed as one of Line's ski areas. `origin` never moves, its `y` is the take-off edge's altitude.

Changed here: `render/Particles.ts` has `carried`, how far a changing wind has blown the snowflakes.
