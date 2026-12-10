# Rotunda of Gateways

An interactive three.js scene inspired by Doctor Strange's Sanctum. You stand in a circular rotunda with three portals; each can lead to one of three realms (nine in total), and you can walk through to explore them.

Live: https://rohansh2017.github.io/rotunda-of-gateways/

## Run

```
npm install
npm run dev           # dev server
npm run build         # production build in dist/
npm run build:single  # one self-contained dist-single/index.html
npm run check         # headless Chrome smoke test: fps, draw calls, screenshots in shots/
```

## Controls

- WASD / arrow keys: walk; Shift: run
- Click to capture the mouse and look around; Esc releases it
- Walk up to a portal and press E at its dial to change the realm behind it
- E near the armillary globe spins it
- F: fps and draw-call readout
- On-screen buttons: Quality (high/low), Controls, Return to the Rotunda

## Source map (`src/`)

- `boot.js` - preloads the glTF models, then loads `main.js`
- `models.js` - GLTFLoader, `instance(name)` returns a clone or null
- `models/*.glb` - Blender-made door frames and props (scripts in `blender/`)
- `main.js` - camera, input, UI, loading veil, travel between scenes
- `render.js` - render pipeline: HDR scene pass, bloom, tone mapping
- `materials.js` - colour helpers (`srgb`, `hdr`) and GLSL output chunks
- `util.js` - math/noise helpers and canvas texture helpers
- `sky.js` - sky dome and followers
- `rotunda.js` - the rotunda room and its per-frame update; `rotunda/` holds its architecture, details, props, kit and textures
- `player/` - walking gait, avatar, follow camera, portal wipe
- `portal.js` - portal/gate geometry; `portal/` holds the window shader, runes, sparks, the realm dial (`dial.js`), live realm views (`live.js`, `capture.js`) and shader/realm pre-warming (`warm.js`)
- `doors.js` - the three doors and their state
- `style.css` - page and HUD styling
- `realms/catalog.js` - realm definitions and preview textures
- `realms/common.js` - helpers shared by realm builders
- `realms/index.js` - builds each realm's environment (`getEnv`)
- `realms/coldKit.js`, `fireKit.js`, `arcaneKit.js` - shared builders for the cold, fire and arcane realms
- `realms/<name>.js` - one builder per realm: snowPeak, auroraLake, iceCavern, darkDimension, desertDusk, emberCanyon, neonRooftop, nebulaDais, mirrorDimension

`reference/original-artifact.html` is the original single-file version.
