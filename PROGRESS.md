# Progress

A ski jumping game in the browser on the four hills of the Vierschanzentournee.

## Where things stand

- 2026-12-31: the sheet prompts and the generator brief for the jumper and the skis are written (`art/`). No code yet.

## Next

1. Marcel: make the two sheets from `art/SHEET-PROMPTS.md`.
2. game-pack-generator: build both from `art/GENERATOR-JUMPER.md`, then the key poses.
3. Here: one grey hill (Schattenbergschanze, Oberstdorf), with inrun, take-off, flight and landing. Decide there whether it's fun.

## Decisions

- **The real four hills:** Oberstdorf (Schattenbergschanze), Garmisch-Partenkirchen, Innsbruck, Bischofshofen. Not the
  Heini-Klopfer ski flying hill.
- **A new repo with selected modules copied from `../line.web` (`main`), not a fork:** Line's history contains purchased songs.
- **The jumper keeps the rig of Line's skier,** so Line's posing code can be reused.
- **Names and logos** of the tournament and the hills need clearing before a public release.
