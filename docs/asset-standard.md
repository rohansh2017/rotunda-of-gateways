# Asset standard and redesign plan

Why: the room mixes assets of very different resolution and finish (512 px tiled canvas plaster next to a 3072 px unique floor, vertex-coloured dome, hand-built flat-shaded realms, Blender glTF props with baked AO). The eye reads the seams between those finishes as "iffy". This document reviews what exists, sets one standard, and phases the move to Blender-made glTF.

## 1. Current state

Texel density below is pixels per metre at the surface as shown. Rotunda wall radius 9.6 m, height 8 m.

### Rotunda

| Asset | Geometry | Texture / colour source | Density | Shading |
|---|---|---|---|---|
| Wall plaster | procedural grid, 0.5 deg strips (src/rotunda/architecture.js wallGrid) | canvas fbm 512 px, tile 2.4 m, + 512 bump, vertex-colour AO | ~210 px/m, tiled (repeats visibly every 2.4 m) | MeshStandard, rough .92 |
| Dado walnut | grid, tile 1 m | canvas 512, tile 1 m | ~512 px/m | Standard |
| Stone (pilasters, window surrounds, mouldings) | extruded profiles, TriBuilder; flutes 8 segs | canvas 512 shared; UVs are arbitrary arc-length | 100-500 px/m depending on UV scale | Standard |
| Floor | disc 128 seg | one unique canvas 3072 px over 19.5 m | ~157 px/m, unique, painted vector | Standard rough .38 |
| Rose window | disc fill | canvas 1024 over 3.2 m | ~320 px/m | Basic (unlit) |
| Window sky | disc | canvas 512x1024 (was 128x256) | ~270 px/m | Basic |
| Dome (before) | 192x48 grid heightfield, 18k tris, coffers = smoothstep displacement | vertex colours only | grid cell ~0.3 m wide at base, ~0.05 at top: colour edges blur over 10-20 cm | Standard, rough .85 |
| Brass trim, rosettes, bronze mullions | primitives, 4-14 segments (torus 6 radial segs, spheres 6x4) | flat colour | n/a; silhouettes are visibly polygonal up close | Standard metal |
| Pilaster / cornice / panels | boxes with 2-4 bevel segments | shared stone/walnut | as above | Standard |
| Door frames, props (door_*.glb, prop_*.glb) | Blender, 3k-22k tris, bevelled, smooth by angle | flat PBR factors + 512-1024 px baked AO (Cycles) | AO 30-100 px/m, no albedo texture | Standard, glTF PBR |
| Sconces, chalice, eye, furniture | procedural three.js | flat colour | n/a | Standard / Basic |
| Portals (A's work) | live cube capture | render targets | view-dependent | custom shader |

### Realms (nine) - briefly
All procedural: vertex-coloured low-poly (iceCavern, snowPeak, emberCanyon, coldKit), plus 256-2048 px canvas textures (paving 256, snow 256, marble 256, neon 1024, inlay 2048, crack 1024). No glTF, no normal/roughness maps apart from one roughness map in neonRooftop. Range of 256 to 2048 px across the set; some deliberately stylised (flat-shaded low poly), which clashes with the smoother rotunda if the stylisation is not intentional.

### Key mismatches seen in screenshots
1. Dome: vertex-colour gold/blue edges blurred over ~15 cm, soft "tie-dye" look next to the crisp walls. Fixed in the pilot (section 4).
2. Texture density varies 100 to 500 px/m within one room; tiling plaster at 210 px/m looks soft next to the floor's painted inlay and the geometrically crisp brass.
3. Polygon density jumps: hand-bevelled Blender props (rounded, smooth) vs 6-segment torus and 6x4 sphere details in the room.
4. Three different AO treatments: vertex-colour AO in the shell, Cycles AO maps on glTFs, nothing on furniture/sconces.
5. Everything unlit-flat (Basic) vs lit materials: windows and rose are brighter and sharper than their surroundings by construction.

## 2. The standard

**Texel density (the one number).** Near assets (anything a walking player can approach within 2 m): **~256 px/m** albedo/detail. Far assets (dome, upper wall above 5 m, anything only seen beyond 6 m): **~128 px/m**. Everything else follows from those two tiers. Where an asset is pure flat colour (gilded, painted, brass), use geometry and PBR factors instead of texture: it is resolution-independent and cannot be blurry.

**Textures.** Tileable materials (plaster, walnut, stone, marble) come from 1024 px tileable sets covering 4 m (= 256 px/m) rather than 512 px over 2.4 m, with per-instance variation from a baked AO/lightmap or vertex colour to hide repetition. Unique textures only where the image is the design (floor inlay, rose window, rune strips). Maximum sizes: 2048 for tiling sets, 4096 for one-off hero maps (floor, dome AO), because WebGL2 guarantees 4096 and 8192 is risky on mobile; budget total texture memory ~ 150 MB uncompressed (about 40 MB as KTX2 on the GPU).

**Maps.** Base colour + ORM (occlusion/roughness/metal packed) + normal map for tiling stone, plaster, wood; no normal maps on flat-colour metals. Retire bumpMap (canvas-derived height) in favour of normals baked in Blender or taken from CC0 sets.

**Ambient occlusion.** Always Cycles-baked in Blender into the glTF occlusion slot, 64+ samples, distance tuned to the feature size (1-1.5 m for architecture), one unique UV2 per object, 2048 px (4096 for the dome and floor). Remove hand-written vertex-colour AO. Props baked at >= 1024.

**Geometry.** Profiles are modelled, never faked in a shader: every visible edge on a near asset has a bevel (2 segments min), curves have >= 24 segments per full circle near, 12 far. Budget: rotunda shell + props <= 400k tris on desktop, <= 150k on the low quality mode (provide LOD/low glb variants later). One draw call per material per asset; merge static pieces per material. glTF files <= 2 MB each, <= 8 MB for the whole room; use meshopt/Draco + KTX2 compression when the total passes that.

**Shading.** One model everywhere: glTF PBR (MeshStandard) lit by the same environment. Emissive things (windows, flames) stay unlit but are authored in the same pipeline.

**Colour management.** Albedo sRGB, everything else linear; never convert glTF colours again (see src/materials.js).

## 3. Phased plan (effort for one person who knows Blender scripting; days of focused work)

| Phase | Content | Effort |
|---|---|---|
| 0 | This standard; shared Blender kit: tileable-material library, bake helper that takes UV and resolution (common.bake_ao currently only does smart_project), CI-style validator for tris/size/texel density | 1-2 d |
| 1 | Dome (done, pilot below), oculus | 0.5 d |
| 2 | Wall shell: one glTF per 30 degree bay (wall, pilasters with real flutes, window reveals, panels, cornice, skirting) instanced around the room, unique baked AO per bay; replaces wallGrid/buildPilaster/buildPanels/buildMouldings | 4-6 d |
| 3 | Floor: modelled parquet + inlay (geometry for the brass, tiled wood textures) with a 4096 AO; stop painting vectors into a canvas | 2 d |
| 4 | Windows, rose window frame/tracery, sconces, chalice, eye, furniture | 3-4 d |
| 5 | Materials: replace canvas plaster/walnut/stone with CC0 or Blender-generated 1024-2048 tileable sets (+ normal, ORM) | 1-2 d |
| 6 | Realms: bring each to the same two tiers; make the stylisation decision first (either all low-poly flat on purpose, or textured PBR). Terrain and large props to glTF, 9 realms at ~2-3 d each | 18-27 d |
| 7 | Compression pipeline (meshopt, KTX2), LOD/low-quality variants, regression screenshots | 2-3 d |

Rotunda only (phases 0-5, 7): about 2.5-3.5 weeks. Realms double it.

## 4. Pilot: the dome (blender/make_dome.py -> src/models/dome.glb)

- 24 x 5 coffers, each a stepped moulding: stone rib, gilded fillet, stone cove, gilded ledge, painted blue panel with a recessed floor; the profile is modelled (chamfered steps), not displaced vertex colour. Springing band and oculus collar included.
- Brass rosette (lathe, 10 segs) per coffer, brass oculus ring, stone collar. The sky disc stays in JS (M.oculus) because it is an unlit HDR material.
- Dimensions identical to DOME/H/R in architecture.js (springs at y = 8, apex 12.4, base radius 9.6). Coffer relief reaches 9.68 m (the old displaced mesh did the same).
- Four materials (DomeStone, DomeGold, DomeBlue, Brass), flat PBR factors, no albedo textures, so no resolution mismatch is possible; AO is one 2048x1024 map on cylindrical UVs (about 34 px/m at the base, 170 at the oculus; dome is a "far" asset). Rosettes and rings keep UV (0,0) and so receive no occlusion (white).
- 52k tris, 46k verts, 4 draw calls (was 1 dome + ~2 brass/stone merged; the brass material is now separate from M.brass), 2.0 MB.
- Fallback: addModelDome in architecture.js returns false when the glb is missing and the old vertex-coloured dome is built.
- Screenshots: before docs in scratch (see report), after `docs/blender/dome-after-up.png`, Blender preview `docs/blender/dome.png`.
- Possible follow-ups: AO 4096 (+1 MB), AO distance tuned against the real wall/cornice for the dark rim, instancing rosettes to cut ~15k tris.

## 5. CC0 assets and Blender MCP

- **Poly Haven (CC0)**: yes, helpful for phases 5-6: plaster, marble, wood, brick PBR sets (download 1k or 2k, diff + nor_gl + arm), HDRIs for a better environment map than RoomEnvironment. They can be fetched into the repo and referenced from the Blender scripts with no attribution burden. Check the licence per asset; ambientCG is also CC0. They do not give the bespoke architecture (coffers, pilasters), which still has to be modelled.
- **Blender MCP server** (e.g. the community blender-mcp): useful for interactive modelling, viewport screenshots and iteration on hero pieces; it does not replace the headless make_*.py pipeline, which stays the reproducible source of truth. Worth adding for phase 2-4 look-dev; the scripted route is better for anything repetitive (bays, props). It needs the Blender GUI plus an add-on and a socket server, and gives the agent arbitrary Python execution in Blender, so run it only on a trusted scene.
