import * as THREE from 'three';
import { instance } from '../models.js';
import { REALMS } from '../realms/catalog.js';
import { srgb } from '../materials.js';
import { registerInteractable } from '../rotunda/props.js';
import { getEnv } from '../realms/index.js';

/* One realm dial beside each door. E turns the disc a third of a turn (clockwise) and the door's realm sweeps over to the next
   one in step with it: dial progress -> gate.setProgress (see the dial sweep in portal/shader.js). */
const DUR = .9, STEP = 2 * Math.PI / 3, ease = u => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
const AX = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();

export function placeDials(doors, rotunda, colliders) {
  doors.forEach(d => {
    const m = instance('portal_dial'); if (!m) return;
    const disc = m.getObjectByName('dial_disc'); if (!disc) return;
    const { half, front } = d.def.frame;
    m.position.copy(d.gate.group.localToWorld(new THREE.Vector3(half + .65, 0, front + .4)));
    m.quaternion.copy(d.gate.group.quaternion); rotunda.add(m);
    m.traverse(o => {
      if (!o.isMesh) return; o.castShadow = o.receiveShadow = true;
      const swap = mt => { const k = /^Gem(\d)/.exec(mt.name); if (!k) return mt;
        const c = srgb(REALMS[d.realms[+k[1] % d.realms.length]].accent);
        return new THREE.MeshStandardMaterial({ color: 0x120a07, roughness: .25, emissive: c, emissiveIntensity: .9 }); };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    colliders.push({ x: m.position.x, z: m.position.z, r: .42 });
    const base = disc.quaternion.clone(), n = d.realms.length;
    let turns = 0, anim = null;
    const setAngle = a => disc.quaternion.copy(base).multiply(q.setFromAxisAngle(AX, a));
    const finish = () => { if (!anim) return; turns++; setAngle(-turns * STEP); d.gate.endSwitch(); anim = null; };
    d.settle = finish; /* entering the realm mid-switch: the dial only updates in the rotunda, so end it now */
    registerInteractable({
      pos: m.position, range: 1.8, hint: 'Press E to turn the dial', ready: () => !anim,
      act() {
        const next = (d.choice + 1) % n;
        getEnv(d.realms[next]); /* already built, compiled and uploaded behind the loading veil (warm.js); builds only if that timed out */
        d.choice = next; d.gate.setAccent(REALMS[d.realms[next]].accent); d.gate.beginSwitch(d.realms[next], 1); anim = { t: 0, go: true };
      },
      update(dt) {
        if (!anim || !anim.go) return;
        anim.t += dt / DUR; const p = Math.min(1, anim.t), e = ease(p);
        setAngle(-(turns + e) * STEP); d.gate.setProgress(e);
        if (p >= 1) finish();
      },
    });
  });
}
