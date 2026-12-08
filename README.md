# Rotunda of Gateways

An interactive three.js scene inspired by Doctor Strange's Sanctum. You stand in a circular rotunda with three magical doors; each door can lead to one of three realms (nine realms in total) and you can walk through to explore them.

## Run

```
npm install
npm run dev           # dev server
npm run build         # production build in dist/
npm run build:single  # one self-contained dist-single/index.html
npm run check         # headless Chrome (macOS) smoke test: fps, draw calls, screenshots in shots/
```

## Controls

- WASD / arrow keys: walk; Shift: run
- V: third-person follow camera; mouse wheel zooms it (and the orbit view)
- Drag: look around
- Click a door, or press 1-3: select it
- `[` / `]`: cycle the realm behind the selected door
- Enter: step through
- O: orbit view
- Q: quality high/low; F: fps and draw-call readout

## Source map (`src/`)

- `boot.js` - preloads the glTF models, then loads `main.js`
- `models.js` - GLTFLoader, `instance(name)` returns a clone or null
- `models/*.glb` - Blender-made door frames and props (scripts in `blender/`)
- `main.js` - camera, input, UI, loading veil, travel between scenes
- `render.js` - render pipeline: HDR scene pass, bloom, tone mapping
- `materials.js` - colour helpers (`srgb`, `hdr`) and GLSL output chunks
- `util.js` - math/noise helpers and canvas texture helpers
- `sky.js` - sky dome and followers
- `rotunda.js` - the rotunda room and its per-frame update; `rotunda/` holds its architecture, details, kit and textures
- `player/` - walking gait, avatar, follow camera, portal wipe
- `portal.js` - portal/gate geometry; `portal/` holds the window shader, runes, sparks and `capture.js` (live cube-map views of each realm)
- `doors.js` - the three doors and their state
- `style.css` - page and HUD styling
- `realms/catalog.js` - realm definitions and preview textures
- `realms/common.js` - helpers shared by realm builders
- `realms/index.js` - builds each realm's environment (`getEnv`)
- `realms/coldKit.js`, `fireKit.js`, `arcaneKit.js` - shared builders for the cold, fire and arcane realms
- `realms/<name>.js` - one builder per realm: snowPeak, auroraLake, iceCavern, darkDimension, desertDusk, emberCanyon, neonRooftop, nebulaDais, mirrorDimension

`reference/original-artifact.html` is the original single-file version.
