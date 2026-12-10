import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const mergeBufferGeometries = g => BufferGeometryUtils.mergeBufferGeometries(g);
import { instance } from '../models.js';
import { WALL_R as R, D2R, pol, TriBuilder, wrap, rbox, frameAt } from './kit.js';
import { adoptProp } from './props.js';
import { H, ROSE } from './architecture.js';

/* props, lamps, the Eye, grounding shadows and light shafts */
const SCONCES = [45, 105, 165, 230, 290, 350]; /* each stands on a pilaster */
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg || 14);

/* contact shadows: soft dark blobs on the floor under everything (one merged mesh, one draw call) */
export function shadowMesh(list, mat) {
  const tb = new TriBuilder();
  list.forEach(([x, z, rx, rz, rot, k]) => {
    const T = [Math.cos(rot || 0), Math.sin(rot || 0)], N = [-T[1], T[0]], c = [k || 1, k || 1, k || 1];
    const pts = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].map(([sx, sz, u, v]) => tb.v([x + T[0] * rx * sx + N[0] * rz * sz, .014, z + T[1] * rx * sx + N[1] * rz * sz], [0, 1, 0], [u, v], c));
    tb.quad(pts[0], pts[1], pts[2], pts[3]);
  });
  const m = new THREE.Mesh(tb.geometry(), mat); m.renderOrder = 1; return m;
}
export const wallShadow = (list, deg, r, rx, rz, k) => { const p = pol(deg, r, 0); list.push([p[0], p[2], rx, rz, (deg + 90) * D2R, k]); };

export function buildSconces(arch, M, fl, glowBatch) {
  const centers = [];
  SCONCES.forEach(a => {
    const glowTb = new TriBuilder();
    const F = frameAt(a, R - .01, 0), add = (mat, g, x, y, z) => { g.translate(x, y, z); arch.add(mat, g, F); };
    add(M.brass, rbox(.16, .5, .04, .012), 0, 2.82, .24);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 3, .27), new THREE.Vector3(0, 3, .4), new THREE.Vector3(0, 3.08, .52), new THREE.Vector3(0, 3.22, .58)]);
    arch.add(M.brass, new THREE.TubeGeometry(curve, 12, .022, 6), F);
    add(M.brass, lathe([[0, 0], [.03, .01], [.045, .04], [.09, .12], [.1, .15], [.085, .15], [.06, .1], [0, .06]]), 0, 3.2, .58);
    add(M.candle, new THREE.CylinderGeometry(.028, .028, .16, 8), 0, 3.34, .58);
    centers.push(new THREE.Vector3(0, 3.4, .58).applyMatrix4(F)); /* flame base, drawn by flameMesh */
    /* warm wash on the pilaster and the wall around it (additive decal, wrapped on the wall) */
    [[2.9, 3.8, .03, 1], [1.3, 1.9, .3, .6]].forEach(([w, h, z, k]) => {
      const q = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].map(([sx, sy, u, v]) => glowTb.v([sx * w / 2, 3.5 + sy * h / 2, z], [0, 0, 1], [u, v], [1 * k * .6, .6 * k * .6, .3 * k * .6]));
      glowTb.quad(...q);
    });
    glowBatch.add(M.glow, wrap(glowTb.geometry(), a));
  });
  return centers;
}

/* all candle flames in one draw call: camera-facing quads, teardrop shape, hot core to orange rim, noise sway/licking per flame phase */
export const flameUniforms = { uTime: { value: 0 } };
export function flameMesh(centers) {
  const pos = [], cor = [], ph = [], idx = [];
  centers.forEach((c, i) => {
    [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(([x, y]) => { pos.push(c.x, c.y, c.z); cor.push(x, y); ph.push(i * 2.7 + 1); });
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('corner', new THREE.Float32BufferAttribute(cor, 2)); g.setAttribute('phase', new THREE.Float32BufferAttribute(ph, 1)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    uniforms: flameUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec2 corner; attribute float phase; uniform float uTime; varying vec2 vUv; varying float vP;
      void main() { vUv = vec2(corner.x, corner.y); vP = phase;
        float stretch = 1. + .12 * sin(uTime * 11. + phase) * sin(uTime * 4.3 + phase * 2.);
        vec4 mv = modelViewMatrix * vec4(position, 1.); mv.xy += vec2(corner.x * .09, corner.y * .22 * stretch); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying float vP;
      void main() {
        float v = vUv.y, t = uTime + vP;
        float sway = (sin(t * 7. + v * 5.) * .5 + sin(t * 13.1 + v * 9.) * .3) * v * v * .55; /* tip licks harder than the base */
        float x = vUv.x - sway;
        float w = pow(sin(3.14159 * pow(v, .65)), 1.1) * (1. - v * .35) * (.85 + .15 * sin(t * 17.)); /* teardrop half-width */
        float d = abs(x) / max(w, .001);
        float a = smoothstep(1., .2, d) * smoothstep(1., .85, v);
        float core = smoothstep(.45, 0., d) * smoothstep(.4, .05, v);
        vec3 col = mix(vec3(1., .35, .05), vec3(1., .6, .15), smoothstep(1., .3, d));
        col = mix(col, vec3(1., .95, .75), core);
        gl_FragColor = vec4(col * a * (1.1 + .15 * sin(t * 9.)), a);
      }`
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; return mesh;
}

/* The Eye of Agamotto: almond brass housing, lids, green gem, engraved rings. Faces +z (the spawn). */
export function buildEye(M) {
  const eye = new THREE.Group(), rings = [];
  const outer = new THREE.Shape(); outer.moveTo(-.42, 0); outer.quadraticCurveTo(0, .5, .42, 0); outer.quadraticCurveTo(0, -.5, -.42, 0);
  const hole = new THREE.Path(); hole.moveTo(-.33, 0); hole.quadraticCurveTo(0, .34, .33, 0); hole.quadraticCurveTo(0, -.34, -.33, 0); outer.holes.push(hole);
  const housing = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: .07, bevelEnabled: true, bevelThickness: .02, bevelSize: .018, bevelSegments: 2, curveSegments: 20 }), M.eyeRing);
  housing.position.z = -.035; /* extrude+bevel span -.02..+.09, centred on z=0 */ eye.add(housing);
  const gem = new THREE.Mesh(new THREE.SphereGeometry(.13, 22, 16), M.gem); gem.scale.z = .75; eye.add(gem);
  const core = new THREE.Mesh(new THREE.SphereGeometry(.045, 10, 8), M.core); core.position.z = .1; const core2 = core.clone(); core2.position.z = -.1; eye.add(core, core2);
  [.17, .215, .255].forEach((r, i) => {
    const parts = [new THREE.TorusGeometry(r, .007 + i * .002, 6, 48)];
    for (let k = 0; k < 18 + i * 6; k++) { const b = new THREE.BoxGeometry(.008, .026, .012), a = k / (18 + i * 6) * Math.PI * 2; b.translate(0, r, 0); b.rotateZ(a); parts.push(b); }
        const m = new THREE.Mesh(mergeBufferGeometries(parts.map(g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; })), M.eyeRing); m.position.z = .045 + i * .008; eye.add(m); rings.push(m);
    const back = m.clone(); back.position.z = -2 * m.position.z; back.rotation.y = Math.PI; m.add(back); /* mirror copy turns with its parent, so the back reads as the front's mirror image */
  });
  [-1, 1].forEach(s => { const c = new THREE.Mesh(new THREE.ConeGeometry(.045, .3, 8), M.eyeRing); c.rotation.z = -s * Math.PI / 2; c.position.x = s * .56; eye.add(c); });
  eye.userData = { gem, rings, core };
  return eye;
}
export function buildChalice(M) {
  return new THREE.Mesh(lathe([[0, 0], [.27, 0], [.3, .03], [.14, .08], [.07, .13], [.06, .22], [.15, .27], [.2, .3], [.17, .3], [.1, .27], [0, .27]], 28), M.brass);
}

/* console under the rose window, a plinth with urn, props from the glTF models, shadows and colliders */
const urnPts = [[0, 0], [.09, 0], [.11, .03], [.07, .09], [.14, .22], [.15, .34], [.09, .42], [.1, .46], [.12, .5], [.1, .5], [.07, .46]];
export function buildFurniture(arch, M, shadows, colliders) {
  let F = frameAt(ROSE.a, R - .01, 0);
  const add = (mat, g, x, y, z, f) => { g.translate(x, y, z); arch.add(mat, g, f || F); };
  add(M.walnut, rbox(2.5, .86, .48, .03), 0, .06, .26); add(M.stone, rbox(2.8, .08, .6, .02), 0, .92, .3);
  [-1.1, 1.1].forEach(x => add(M.brass, rbox(.14, .06, .4, .02), x, 0, .26));
  [-.95, .95].forEach(x => add(M.brass, lathe(urnPts, 16), x, 1.0, .3));
  add(M.brass, lathe([[0, 0], [.1, 0], [.12, .02], [.05, .06], [.04, .12], [.0, .12]], 12), 0, 1.0, .3);
  const orb = new THREE.SphereGeometry(.13, 16, 12); add(M.gem, orb, 0, 1.25, .3);
  const p = pol(ROSE.a, R - .35, 0); shadows.push([p[0], p[2], 1.6, .7, 0, 1], [p[0], p[2], 1.1, .45, 0, .8]);
  /* plinth + urn under the window opposite the relic case */
  const q = pol(30, 8.95, 0); F = frameAt(30, 8.95, 0);
  add(M.stone, rbox(.7, 1.0, .7, .03), 0, 0, 0); add(M.brass, rbox(.82, .07, .82, .02), 0, 1.0, 0);
  add(M.brass, lathe(urnPts, 16).scale(1.5, 1.5, 1.5), 0, 1.07, 0);
  shadows.push([q[0], q[2], .95, .95, 0, 1]); colliders.push({ x: q[0], z: q[2], r: .55 });
}

/* glTF props: merged by material (the four shelves would otherwise cost 28 draw calls) */
export function addProps(batch, castBatch, shadows, colliders) {
  const place = (name, deg, r, collide, cast, sh) => {
    const m = instance(name); if (!m) return false;
    const p = pol(deg, r, 0); m.position.set(p[0], 0, p[2]); if (r) m.lookAt(0, 0, 0); m.updateMatrixWorld(true);
    m.traverse(o => { if (o.isMesh && !adoptProp(o)) (cast ? castBatch : batch).add(o.material, o.geometry, o.matrixWorld); });
    /* collide: radius, or [radius, ...offsets along the wall] so long flat props get several circles */
    const [cr, ...offs] = [].concat(collide || []), tx = -Math.sin(deg * D2R), tz = Math.cos(deg * D2R);
    if (cr) (offs.length ? offs : [0]).forEach(o => colliders.push({ x: p[0] + tx * o, z: p[2] + tz * o, r: cr }));
    if (sh) shadows.push([p[0], p[2], sh[0], sh[1], r ? (deg + 90) * D2R : 0, sh[2] || 1]);
    return true;
  };
  [0, 60, 120, 180].forEach(a => place('prop_bookshelf', a, 9.25, [.9, -.8, 0, .8], false, [1.35, .6]));
  place('prop_relic_case', 150, 9.2, [.8, -.3, .3], true, [.8, .6]);
  place('prop_lectern', 40, 5.4, .75, true, [.7, .6]);
  place('prop_globe', 140, 5.4, .95, true, [.85, .85]);
  return place('prop_pedestal', 0, 0, 0, true, [1.45, 1.45, 1.1]);
}

/* oculus light shaft: stacked additive cones (window shafts removed: the room gets a soft ambient fill instead). Colour fades to black
   (additive blending) toward the far end, so the edges and the foot dissolve instead of ending in a line. */
export function shaftMesh(mat) {
  const parts = [];
  const cone = (rt, rb, k) => {
    const g = new THREE.CylinderGeometry(rt, rb, H + 4.3, 28, 1, true).toNonIndexed(); g.translate(0, (H + 4.3) / 2, 0);
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const f = p.getY(i) > 6 ? 1 : 0; c.set([.6 * k * f, .75 * k * f, 1 * k * f], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g;
  };
  [[1, 1.7, .035], [.85, 1.45, .03], [.65, 1.15, .03]].forEach(([a, b, k]) => parts.push(cone(a, b, k)));
  const mesh = new THREE.Mesh(mergeBufferGeometries(parts.map(g => { if (!g.attributes.normal) g.computeVertexNormals(); g.deleteAttribute('normal'); return g; })), mat);
  mesh.renderOrder = 2; return mesh;
}
