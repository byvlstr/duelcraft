<p align="center">
  <img src="docs/logo.png" alt="Duelcraft: Wizards of the Ring" width="720">
</p>

<p align="center">
  A third-person wizard duel for the browser: split-screen for two players, or one player against the AI.
</p>

<p align="center">
  <img src="docs/screenshot-courtyard.jpg" alt="The Courtyard" width="420">
  <img src="docs/screenshot-ring.jpg" alt="The Ring" width="420">
</p>

## Play

**Play online:** https://byvlstr.github.io/duelcraft/

The game runs in any recent desktop browser (Chrome, Edge or Firefox recommended). A gamepad is the main controller; the keyboard works too.

To run it on your own computer, the game must be served over `http://`. Opening `index.html` by double-clicking it does not work.

```bash
npm install
node build.mjs          # builds the game into dist/
cd dist
python -m http.server 8000
```

Then open <http://localhost:8000>. Any static web server works in place of Python.

1. Choose **Two Wizards** (split screen) or **Against the AI**.
2. Pick a wizard for each side, then choose a map.
3. Win the duel by bringing your opponent's health to zero.

## Controls

| Action | Gamepad | Keyboard, player 1 | Keyboard, player 2 |
|---|---|---|---|
| Move (always facing the opponent) | Left stick | W A S D | Arrow keys |
| Cast spell 1–4 | Hold R2 + A / X / Y / B | 1 2 3 4 | 7 8 9 0 or Numpad 1–4 |
| Dodge roll | B | Left Shift | Right Shift or Numpad 0 |
| Pause | Start | Esc or P | Esc or P |

When two spells collide head-on, the duellists are locked in a beam struggle: mash your buttons to win it.

## Customising

All settings are in `config.json` and are read when the game starts:

- **Wizards:** names, spells and heights.
- **Spells:** damage, speed, colours and effects.
- **AI difficulty levels.**
- **Controls.**
- **Sounds and music:** each sound is a named event pointing at a file in `sounds/`, and the menu music lives in `music/`.
- **Maps:** the list of maps. To add one, put its map file (`maps/<id>.json`) and a 16:9 picture in `maps/`, then add one line to the `"maps"` list. A map is only downloaded when a player chooses it.

## Project layout

```
src/          game code (Three.js)
src/maps/     map builder: turns a map file into a 3D scene
maps/         map files and pictures
models/       wizard models (glTF)
sounds/       sound effects
music/        menu music
config.json   game settings
template.html page shell, menus and styles
build.mjs     build script (esbuild)
```

## Built with

| Library | Use | License |
|---|---|---|
| [three.js](https://threejs.org) | 3D rendering, post-processing, sky, glTF loading | MIT |
| [esbuild](https://esbuild.github.io) | Bundling (build only) | MIT |
| [Metamorphous](https://fonts.google.com/specimen/Metamorphous) by James Grieshaber (Sorkin Type) | Titles | SIL Open Font License 1.1 |
| [Alegreya Sans](https://fonts.google.com/specimen/Alegreya+Sans) | Interface text | SIL Open Font License 1.1 |

The fonts are loaded from Google Fonts.

## Credits

**Music:** "Magic Escape Room" Kevin MacLeod ([incompetech.com](https://incompetech.com))
Licensed under Creative Commons: By Attribution 4.0 License
<http://creativecommons.org/licenses/by/4.0/>

**Sound effects:** generated for this project. The voice of *Finis Anima* was made with [eSpeak NG](https://github.com/espeak-ng/espeak-ng).

**Wizards, maps and visual effects:** made for this project, built in code.

## Publishing on GitHub Pages

Every push to `main` builds the game and publishes it with GitHub Actions (`.github/workflows/pages.yml`).
One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## License

The game code is released under the [MIT License](LICENSE).
The music and fonts keep their own licenses, listed above.
