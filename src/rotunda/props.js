import * as THREE from 'three';

/* Live props: the grimoire's page texture and the spinning armillary rings.
   details.js addProps() hands us the two meshes it must not merge (adoptProp); everything else stays batched. */
export const propsGroup = new THREE.Group();
const pending = []; // attached on the first update: addProps is still traversing the parent when it calls adoptProp
let rings = null, spin = 0, lastT = null, hintEl = null;
const BASE = .15, RANGE = 2.2;

/* each spread is 1024x1024 mapped onto 0.54 x 0.33 m of page, so draw in 1024 x 626 logical px and stretch y back out */
const LW = 1024, LH = 626, STRETCH = 1024 / LH;
const LEFT = [
  ['Of the Threshold Rites', 'h'],
  ['Let the seeker stand within the ring and breathe thrice. The door is not opened; it is remembered. Every gate was a wall that forgot its own name, and a name spoken rightly reminds it.', 'p'],
  ['First Invocation', 'h'],
  ['"Ashar vel moratha, keth anu soleth. I am the hinge and the hand upon it. Where the stone is shut, let the light recall the way."', 'i'],
  ['Speak it low, toward the east. Should the air grow cold at the fourth word, cease, for something answers that was not called.', 'p'],
  ['Ward Against the Hollow Step', 'h'],
  ['Draw salt in a closed line, and above it a second line in silver. No walker of the empty halls will cross two lines laid by one hand. Renew at each dusk.', 'p'],
];
const RIGHT = [
  ['On Dimensions and the Mirror Realms', 'h'],
  ['The world is a room with more doors than walls. Each mirror realm lies a single fold from this one, near enough to hear, too far to touch, until the Eye is opened.', 'p'],
  ['Seven folds I have walked and logged: the drowned, the gilded, the frozen, the burning, the hollow, the singing, and the one that does not stay still.', 'p'],
  ['Mirror Binding', 'h'],
  ['"Enna thar, vo kesh miril." Hold the glass level. If your reflection blinks late, withdraw at once.', 'i'],
];

function wrap(c, text, w) {
  const out = []; let line = '';
  for (const word of text.split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (c.measureText(t).width > w && line) { out.push(line); line = word; } else line = t;
  }
  return out.concat(line);
}

function bookTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
  const c = cv.getContext('2d'); c.scale(1, STRETCH);
  const g = c.createLinearGradient(0, 0, LW, 0);
  g.addColorStop(0, '#e6d5ac'); g.addColorStop(.47, '#efe1bc'); g.addColorStop(.5, '#cdb98a'); g.addColorStop(.53, '#efe1bc'); g.addColorStop(1, '#e6d5ac');
  c.fillStyle = g; c.fillRect(0, 0, LW, LH);
  for (let i = 0; i < 1800; i++) { c.fillStyle = `rgba(110,80,30,${Math.random() * .05})`; c.fillRect(Math.random() * LW, Math.random() * LH, 2 + Math.random() * 4, 2); }
  const M = 40, PW = LW / 2;
  [0, PW].forEach(x0 => { // faint ruled margins
    c.strokeStyle = 'rgba(120,60,40,.35)'; c.lineWidth = 1;
    c.strokeRect(x0 + M - 8, 24, PW - 2 * M + 16, LH - 48);
  });
  const page = (items, x0, drop) => {
    let y = 62; const w = PW - 2 * M - 8;
    items.forEach(([text, kind], n) => {
      if (kind === 'h') { c.font = 'bold 25px "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif'; c.fillStyle = '#5a1a14'; y += 8; }
      else { c.font = (kind === 'i' ? 'italic ' : '') + '21px Georgia, "Times New Roman", serif'; c.fillStyle = '#0e0803'; }
      let lines = wrap(c, text, w), first = drop && n === 1;
      if (first) { // drop cap
        c.font = 'bold 66px "Palatino Linotype", Palatino, Georgia, serif'; c.fillStyle = '#7a1c14'; c.fillText(text[0], x0 + M, y + 40);
        c.font = '21px Georgia, "Times New Roman", serif'; c.fillStyle = '#0e0803'; text = text.slice(1); lines = wrap(c, text, w - 54);
      }
      lines.forEach((l, i) => { c.fillText(l, x0 + M + (first && i < 2 ? 54 : 0), y + (first && i < 2 ? 0 : 0)); y += kind === 'h' ? 32 : 27; });
      y += 8;
    });
    return y;
  };
  page(LEFT, 0, true); page(RIGHT, PW, false);
  // hand-drawn sigil: nested circles, a triangle and a fold of nine ticks
  const sx = PW + PW / 2, sy = 530; c.strokeStyle = '#3a1a10'; c.lineWidth = 2.2;
  [58, 46].forEach(r => { c.beginPath(); c.arc(sx, sy, r, 0, 7); c.stroke(); });
  c.beginPath(); for (let k = 0; k <= 3; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / 3; c.lineTo(sx + 46 * Math.cos(a), sy + 46 * Math.sin(a)); } c.stroke();
  c.beginPath(); for (let k = 0; k < 9; k++) { const a = k * 2 * Math.PI / 9; c.moveTo(sx + 58 * Math.cos(a), sy + 58 * Math.sin(a)); c.lineTo(sx + 70 * Math.cos(a), sy + 70 * Math.sin(a)); } c.stroke();
  c.beginPath(); c.arc(sx, sy, 6, 0, 7); c.fillStyle = '#7a1c14'; c.fill();
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.anisotropy = 8; t.encoding = THREE.sRGBEncoding; return t;
}

/* called by addProps for every prop mesh; returns true when we keep it as its own mesh */
export function adoptProp(o) {
  if (o.material.name === 'Pages') { o.material = new THREE.MeshStandardMaterial({ map: bookTexture(), roughness: .9, color: 0xc9bca0 }); o.receiveShadow = true; pending.push(o); return true; }
  const g = o.name === 'globe_rings' ? o : o.parent && o.parent.name === 'globe_rings' ? o.parent : null; // two materials -> a group of meshes
  if (!g) return false;
  rings = g; g.traverse(m => { m.castShadow = true; }); if (!pending.includes(g)) pending.push(g);
  return true;
}

let G = null; /* { player, state } from main.js */
export const bindGame = g => { G = g; };
const player = () => G && G.player;
const idle = () => G && G.state.loc === 'rotunda' && !G.state.busy;

/* interactables: { pos: Vector3 (world), range, hint, act() }. E acts on the nearest one in range; a tie goes to the one the player faces. */
const ringPos = new THREE.Vector3();
const things = [{ get pos() { return rings && rings.getWorldPosition(ringPos); }, range: RANGE, hint: 'Press E to spin', act() { spin = Math.min(spin + 3.2, 6); } }];
export const registerInteractable = o => things.push(o);
function nearest(p) {
  const f = player(), fx = f ? -Math.sin(f.yaw) : 0, fz = f ? -Math.cos(f.yaw) : -1;
  let best = null, bs = 1e9;
  for (const o of things) {
    if (!o.pos) continue;
    const dx = o.pos.x - p.x, dz = o.pos.z - p.z, d = Math.hypot(dx, dz);
    if (d >= o.range || (o.ready && !o.ready())) continue;
    const s = Math.round(d * 4) / 4 - .01 * (dx * fx + dz * fz) / (d || 1); // near ties (0.25 m) broken by facing
    if (s < bs) { bs = s; best = o; }
  }
  return best;
}

export function updateProps(t) {
  const dt = lastT === null ? 0 : Math.min(t - lastT, .1); lastT = t;
  while (pending.length) propsGroup.attach(pending.pop());
  things.forEach(o => o.update && o.update(dt));
  if (rings) {
    spin += (0 - spin) * (1 - Math.exp(-dt * 1.1)); // impulse decays smoothly back to the gentle speed
    rings.rotateY((BASE + spin) * dt);
  }
  if (!hintEl) { hintEl = document.createElement('div'); hintEl.id = 'spinHint'; document.body.appendChild(hintEl); }
  const p = player(), n = p && idle() ? nearest(p.pos) : null;
  const txt = n ? n.hint : '', op = n ? '1' : '0';
  if (n && hintEl.textContent !== txt) hintEl.textContent = txt;
  if (hintEl.style.opacity !== op) hintEl.style.opacity = op;
}

export function interact(pos) { if (!idle()) return; const n = nearest(pos); if (n) n.act(); }
