import * as THREE from 'three';
import { srgb, hdr } from './materials.js';
import { spriteTex } from './util.js';
import { Batch, TriBuilder } from './rotunda/kit.js';
import { propsGroup, updateProps } from './rotunda/props.js';
import { plaster, walnut, stone, floorTex, skyTex, roseTex, blobTex } from './rotunda/textures.js';
import { H, PILASTERS, buildArchitecture } from './rotunda/architecture.js';
import { buildSconces, buildEye, buildChalice, buildFurniture, addProps, shadowMesh, wallShadow, shaftMesh, flameMesh, flameUniforms } from './rotunda/details.js';

/* ---------- the rotunda: assembled from src/rotunda/* ---------- */
const rotunda = new THREE.Group();
const R = 9.6;
const toRad = d => d * Math.PI / 180;
const onWall = (deg, r) => new THREE.Vector3(Math.cos(toRad(deg)) * r, 0, Math.sin(toRad(deg)) * r);

/* shared materials: brass and darkWood are imported by other modules */
const brass = new THREE.MeshStandardMaterial({ color: srgb(0xb8893a), metalness: .85, roughness: .35 });
const darkWood = new THREE.MeshStandardMaterial({ color: srgb(0x1a0e09), roughness: .95, metalness: 0 });
const std = o => new THREE.MeshStandardMaterial(o);
const add = (hex, k) => ({ color: hdr(hex, k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const M = {
  brass, darkWood,
  plaster: std({ map: plaster.map, bumpMap: plaster.bump, bumpScale: .04, roughness: .92, vertexColors: true }),
  walnut: std({ map: walnut.map, bumpMap: walnut.bump, bumpScale: .04, roughness: .5, vertexColors: true }),
  stone: std({ map: stone.map, bumpMap: stone.bump, bumpScale: .04, roughness: .55, vertexColors: true }),
  brassLight: std({ color: srgb(0xd8b25a), metalness: .9, roughness: .3 }),
  eyeRing: std({ color: srgb(0xd8b25a), emissive: srgb(0x7a5a1e), emissiveIntensity: .5, metalness: .3, roughness: .5 }), /* low metalness: a metal with no env map goes black from some angles */
  bronze: std({ color: srgb(0x2c2016), metalness: .7, roughness: .45 }),
  candle: std({ color: srgb(0xd9ccb0), roughness: .8 }),
  dome: std({ vertexColors: true, roughness: .85 }),
  sky: new THREE.MeshBasicMaterial({ map: skyTex, color: srgb(0xffffff).multiplyScalar(.9) }), /* unlit materials stay below 1 so ACES keeps their colour */
  rose: new THREE.MeshBasicMaterial({ map: roseTex, color: srgb(0xffffff).multiplyScalar(1.1) }),
  oculus: new THREE.MeshBasicMaterial({ color: hdr(0xdbe8ff, 2.2) }),
  flameA: new THREE.MeshBasicMaterial({ color: hdr(0xffc070, 3) }),
  flameB: new THREE.MeshBasicMaterial({ color: hdr(0xffc070, 3) }),
  socket: new THREE.MeshBasicMaterial({ color: srgb(0x0b0806) }),
  gem: new THREE.MeshBasicMaterial({ color: hdr(0x2fe08a, .8) }), /* unlit: no specular/env, so it looks the same from every angle */
  core: new THREE.MeshBasicMaterial({ color: hdr(0xbfffe0, 1.5) }),
  glow: new THREE.MeshBasicMaterial({ map: spriteTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  blob: new THREE.MeshBasicMaterial({ map: blobTex, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  shaft: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
};

/* floor: polished parquet, glossy enough for soft highlights from the lamps */
const floor = new THREE.Mesh(new THREE.CircleGeometry(R + .15, 128), std({ map: floorTex, roughness: .38, metalness: .05 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; rotunda.add(floor);

/* architecture, furniture, props: merged by material */
const arch = new Batch(), props = new Batch(), cast = new Batch(), flames = new Batch(), glow = new Batch();
const colliders = [], shadows = [];
buildArchitecture(arch, M);
const flameMeshes = flameMesh(buildSconces(arch, M, flames, glow)); rotunda.add(flameMeshes);
buildFurniture(arch, M, shadows, colliders);
addProps(props, cast, shadows, colliders);
PILASTERS.forEach(a => wallShadow(shadows, a, R - .25, .6, .32, 1));
SCONCE_DUMMY();
function SCONCE_DUMMY() { }
arch.build(rotunda, false); props.build(rotunda, false); cast.build(rotunda, true); flames.build(rotunda, false); glow.build(rotunda, false);
rotunda.add(shadowMesh(shadows, M.blob), shaftMesh(M.shaft), propsGroup);

/* the Eye of Agamotto floats above a brass chalice on the pedestal; small, so the centre door stays readable */
const chalice = buildChalice(M); chalice.position.y = 1.11; chalice.castShadow = true;
const eye = buildEye(M); eye.scale.setScalar(.72); eye.position.y = 1.58; eye.traverse(o => { o.castShadow = o.isMesh; });
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTex, color: hdr(0x5dffb0, .18), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); halo.scale.setScalar(1.1); eye.add(halo);
const eyeLight = new THREE.PointLight(srgb(0xc8ffd8), .3, 9, 1.5); eye.add(eyeLight);
rotunda.add(chalice, eye);

/* lights: cool sky from above, warm key from the lamps, cool oculus, warm window key (the one shadow caster) */
const hemi = new THREE.HemisphereLight(srgb(0xa9bde6), srgb(0x4a2c1a), .75);
const keyLight = new THREE.PointLight(srgb(0xffd9a0), .9, 26, 1.2); keyLight.position.set(0, H - .8, 0);
const oculusLight = new THREE.PointLight(srgb(0xaec8ff), .5, 18, 1.5); oculusLight.position.set(0, 11, 0);
const spot = new THREE.SpotLight(srgb(0xffe2ad), 1.9, 34, .55, .7, 1);
spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -.0004; spot.shadow.normalBias = .03;
spot.position.set(0, 5.2, 8.3); spot.target.position.set(0, 0, -3);
rotunda.add(hemi, keyLight, oculusLight, spot, spot.target);

const look = { exposure: 1, bloom: { strength: .35, radius: .6, threshold: 1.6 }, vignette: .25, tint: [1, 1, 1] };
const sun = spot;
function updateRotunda(t) {
  updateProps(t);
  const k = i => .85 + .15 * Math.sin(t * 9 + i) * Math.sin(t * 3.7 + i * 2);
  M.flameA.color.copy(hdr(0xffc070, 3)).multiplyScalar(k(0)); M.flameB.color.copy(hdr(0xffc070, 3)).multiplyScalar(k(2.3));
  flameUniforms.uTime.value = t;
  M.glow.opacity = .85 + .08 * Math.sin(t * 9) * Math.sin(t * 3.7) + .05 * Math.sin(t * 2.1); /* halo flickers with the flames */
  eye.position.y = 1.58 + Math.sin(t * 1.2) * .03;
  eye.userData.rings.forEach((r, i) => { r.rotation.z += .004 * (i % 2 ? -1 : 1) * (i + 1); });
  M.gem.color.copy(hdr(0x2fe08a, .8 + .1 * Math.sin(t * 2)));
}
rotunda.updateMatrixWorld(true);

export { colliders, rotunda, look, sun, R, H, brass, darkWood, onWall, floorTex, updateRotunda };
