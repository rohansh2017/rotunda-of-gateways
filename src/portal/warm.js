import * as THREE from 'three';
import { REALMS, previewTex } from '../realms/catalog.js';
import { getEnv, peekEnv } from '../realms/index.js';
import { syncMode, reserveTarget } from './live.js';
import { holdCaptures } from './capture.js';

/* Everything a dial switch or a walk through a ring needs is made here, a task per frame, while the loading veil is up
   (and again, in the background, after a quality change): realms are built, their shader programs are compiled for the exact
   state the live views use (render target encoding, tone mapping mode, shadow casting, the avatar in the scene), their
   geometry, textures and shadow maps are uploaded by one real render, and the spare render target of the crossfade is allocated.
   So no frame of a switch builds, compiles or uploads anything. */
/* same format and sample count as the live views: the GPU driver builds its pipeline state per target format, too */
const rt = new THREE.WebGLMultisampleRenderTarget(8, 8, { type: THREE.HalfFloatType, format: THREE.RGBAFormat });
const cam = new THREE.PerspectiveCamera(70, 1, .1, 900);

/* ctx: { renderer, rotScene, sunOf(scene) -> light|null, holder (avatar group), isLow() } */
export function createWarm(ctx) {
  const { renderer } = ctx;
  let tasks = [], total = 0;
  const mark = (name, t0) => performance.measure(name, { start: t0 });

  function warmScene(label, scene, sun, spawn) {
    const low = ctx.isLow(), t0 = performance.now(), home = ctx.holder.parent;
    syncMode(scene, low);
    if (rt.samples !== (low ? 0 : 4)) { rt.samples = low ? 0 : 4; rt.dispose(); }
    if (sun) sun.castShadow = !low;
    if (spawn) cam.position.set(spawn.x, 1.7, spawn.z);
    cam.updateMatrixWorld(true);
    scene.add(ctx.holder); /* the avatar's materials get their programs for this scene's lights too */
    const prevRT = renderer.getRenderTarget(), skipped = [];
    holdCaptures(true);
    try {
      for (const target of low ? [rt, null] : [rt]) { renderer.setRenderTarget(target); renderer.compile(scene, cam); }
      renderer.setRenderTarget(rt);
      scene.traverse(o => { if (o.frustumCulled) { o.frustumCulled = false; skipped.push(o); } }); /* draw everything: uploads all buffers */
      renderer.render(scene, cam);
    } finally {
      skipped.forEach(o => { o.frustumCulled = true; });
      holdCaptures(false); renderer.setRenderTarget(prevRT);
      (home || ctx.rotScene).add(ctx.holder);
    }
    mark('warm ' + label, t0);
  }

  const queue = (rebuild) => {
    tasks = [];
    REALMS.forEach((_, i) => {
      if (rebuild) tasks.push(() => { const t0 = performance.now(); getEnv(i); mark('build ' + REALMS[i].name, t0); renderer.initTexture(previewTex(i)); });
      tasks.push(() => { const e = peekEnv(i); if (e) warmScene(REALMS[i].name, e.scene, e.sun, e.spawn); });
    });
    tasks.push(() => { renderer.initTexture(previewTex(9)); warmScene('rotunda', ctx.rotScene, ctx.sunOf(ctx.rotScene), { x: 0, z: 5.5 }); reserveTarget(renderer, ctx.isLow()); });
    total = tasks.length;
  };
  queue(true);

  return {
    /* run tasks until the budget (ms) is spent; at least one */
    step(budget) {
      const t0 = performance.now();
      do { const k = tasks.shift(); if (!k) return; try { k(); } catch (err) { console.error(err); } } while (tasks.length && performance.now() - t0 < budget);
    },
    get done() { return !tasks.length; },
    get progress() { return total ? 1 - tasks.length / total : 1; },
    requeue() { queue(false); },
  };
}
