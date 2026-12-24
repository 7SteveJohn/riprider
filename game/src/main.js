// RIPRIDER — Stitch the World Back Together.
// A tiny tailor rides a wooden thread spool across a giant fabric world,
// planting needle anchors on foot and stitching five tears shut gate by gate.
// Pure Canvas 2D, no libraries, no assets, no network. All art and sound are
// generated in code. Deterministic scatter from a seeded RNG.
'use strict';
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 720, MAP_X = 958;           // play field + map atlas panel
const WORLD = 4800;
const C = { denim:'#2865CD', ink:'#101B38', gold:'#FFD43B', red:'#FF493D',
            ivory:'#FFF1CF', velvet:'#703C91', mint:'#66E7CC', coral:'#FF8A6B',
            mustard:'#E8A81C', teal:'#1B7F79', wood:'#B97A3C', woodD:'#7C4A21' };
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = parseInt(params.get('seed') || '1', 10) || 1;
function rng() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;
function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L, 0, 1);
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

// ---------- world data ----------
const REGIONS = [
  { id:'denim',    name:'DENIM DIVIDE',   x:950,  y:3850, r:1250, col:'#2865CD', col2:'#1D4E9E', pat:'weave' },
  { id:'button',   name:'BUTTON BASIN',   x:3900, y:3850, r:1250, col:'#F27059', col2:'#D6533F', pat:'dots' },
  { id:'corduroy', name:'CORDUROY DESERT',x:950,  y:950,  r:1250, col:'#E8A81C', col2:'#C98A10', pat:'ribs' },
  { id:'pinwood',  name:'PINWOOD',        x:3900, y:950,  r:1250, col:'#703C91', col2:'#552C72', pat:'velvet' },
  { id:'hem',      name:'THE GRAND HEM',  x:2425, y:2425, r:1150, col:'#F3E3BC', col2:'#E2CC96', pat:'hem' },
];
// tears: segment a->b, gates alternate across it
const TEARS = [
  { region:0, name:'DENIM DIVIDE',    ax:560,  ay:3520, bx:1420, by:3980, gates:4 },
  { region:1, name:'BUTTON BASIN',    ax:3520, ay:4080, bx:4360, by:3560, gates:6 },
  { region:2, name:'CORDUROY DESERT', ax:520,  ay:1280, bx:1420, by:760,  gates:8 },
  { region:3, name:'PINWOOD',         ax:3500, ay:720,  bx:4380, by:1240, gates:10 },
  { region:4, name:'THE GRAND HEM',   ax:1960, ay:2760, bx:2920, by:2120, gates:12 },
];
for (const t of TEARS) {
  t.a = { x:t.ax, y:t.ay }; t.b = { x:t.bx, y:t.by };
  const dx = t.bx - t.ax, dy = t.by - t.ay, L = Math.hypot(dx, dy);
  t.ux = dx / L; t.uy = dy / L; t.px = -t.uy; t.py = t.ux; t.len = L;
  t.seat = { x:t.ax - t.ux * 150 + t.px * 190, y:t.ay - t.uy * 150 + t.py * 190 };
  t.gatePts = [];
  for (let i = 0; i < t.gates; i++) {
    const f = (i + 0.5) / t.gates, side = i % 2 === 0 ? 1 : -1;
    t.gatePts.push({ x:t.ax + dx * f + t.px * 230 * side, y:t.ay + dy * f + t.py * 230 * side });
  }
  t.state = 'open'; t.nextGate = 0; t.flawless = true;
}
const LANDMARKS = [
  { name:'THE GREAT SCISSORS', kind:'scissors', x:1180, y:3300, s:1.25 },
  { name:'BUTTON TOWERS',      kind:'buttons',  x:4150, y:3300, s:1.1 },
  { name:'THE TILTED THIMBLE', kind:'thimble',  x:1250, y:1250, s:1.2 },
  { name:'PEARL PIN FOREST',   kind:'pins',     x:4200, y:1300, s:1.1 },
  { name:'NEEDLE OF THE HEM',  kind:'needle',   x:2425, y:2050, s:1.3 },
  { name:'ZIPPER CLIFFS',      kind:'zipper',   x:420,  y:2400, s:1.0 },
  { name:'RIBBON RIVER',       kind:'ribbon',   x:2425, y:4250, s:1.0 },
  { name:'PATCHWORK FIELDS',   kind:'patch',    x:4400, y:2400, s:1.0 },
  { name:'SPOOL HARBOUR',      kind:'spools',   x:2425, y:520,  s:1.0 },
  { name:'VELVET ARCH',        kind:'arch',     x:3350, y:2400, s:0.95 },
];
const pickups = [], decor = [];
for (let i = 0; i < 90; i++) pickups.push({ x:300 + rng() * 4200, y:300 + rng() * 4200, taken:false, hue:[C.gold,C.red,C.mint][i % 3] });
for (let i = 0; i < 260; i++) decor.push({ x:rng() * WORLD, y:rng() * WORLD, r:14 + rng() * 46, a:rng() * 6.28, k:i % 4 });

// ---------- state ----------
const S = {
  mode:'title',            // title | play | pause | win | lose
  t:0, timeLeft:900, score:0, repaired:0, flawless:0, found:0,
  riding:true, px:700, py:4200, vx:0, vy:0, heading:-0.6, speed:0, spoolAngle:0,
  fx:700, fy:4200,         // tailor on foot position (when not riding)
  sx:700, sy:4200,         // parked spool position
  hop:0, walkPhase:0, tension:0, boost:0, banner:'', bannerT:0,
  waypoint:null, mapZoom:1, bigMap:false, trail:[], lint:[],
  camX:700, camY:4200, camScale:0.62, camOffX:0, camOffY:0, shake:0,
  fallCd:0, freeRoam:false, shotSpeed:null, shotStitches:null, shotRepaired:null,
};
for (let i = 0; i < 70; i++) S.lint.push({ x:rng() * W, y:rng() * H, r:1 + rng() * 2.6, ph:rng() * 6.28 });
const keys = {};
let audio = null, musicT = 0, noteI = 0;
function beep(freq, dur, type, vol, slide) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + dur);
  g.gain.setValueAtTime(vol || 0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur + 0.02);
}
function initAudio() { if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; } } }
function banner(txt) { S.banner = txt; S.bannerT = 3.2; }
function currentTear() { return TEARS.find(t => t.state !== 'repaired') || null; }
function playerPos() { return S.riding ? { x:S.px, y:S.py } : { x:S.fx, y:S.fy }; }
function objective() {
  const t = currentTear(); if (!t) return null;
  if (t.state === 'open') return { x:t.seat.x, y:t.seat.y, label:'PLANT NEEDLE' };
  return { x:t.gatePts[t.nextGate].x, y:t.gatePts[t.nextGate].y, label:'ANCHOR ' + (t.nextGate + 1) };
}

// ---------- gameplay ----------
function startGame() {
  for (const t of TEARS) { t.state = 'open'; t.nextGate = 0; t.flawless = true; }
  for (const l of LANDMARKS) l.found = false;
  for (const p of pickups) p.taken = false;
  Object.assign(S, { mode:'play', timeLeft:900, score:0, repaired:0, flawless:0, found:0,
    riding:true, px:700, py:4250, vx:0, vy:0, heading:-0.5, speed:0, tension:0, boost:0,
    waypoint:null, trail:[], freeRoam:false, shotSpeed:null, shotStitches:null, shotRepaired:null });
  S.camX = S.px; S.camY = S.py; S.camScale = 0.62; S.camOffX = 0; S.camOffY = 0;
  banner('REPAIR THE FIVE TEARS!');
  beep(523, .18, 'triangle', .1); beep(784, .25, 'triangle', .1);
}
function repairTear(t) {
  t.state = 'repaired'; S.repaired++; S.score += 1000; S.tension = 0;
  if (t.flawless) { S.flawless++; S.score += 250; }
  banner(t.name + ' REPAIRED!  ' + S.repaired + '/5');
  [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, .3, 'triangle', .11), i * 110));
  if (S.repaired >= 5) {
    S.score += Math.max(0, Math.floor(S.timeLeft)) * 10;
    S.mode = 'win';
  }
}
function snapThread(t) {
  t.nextGate = 0; t.flawless = false; S.tension = 0; S.shake = 0.5;
  banner('THREAD SNAPPED! STITCH AGAIN');
  beep(1400, .12, 'square', .07, 200);
}
function interact() {
  const t = currentTear(), p = playerPos();
  if (!S.riding && t && t.state === 'open' && dist(p, t.seat) < 190) {
    t.state = 'stitching'; t.nextGate = 0; S.tension = 0;
    banner('NEEDLE PLANTED — RIDE THE ANCHORS!');
    beep(880, .2, 'triangle', .12, 1320); return;
  }
  if (S.riding) { S.riding = false; S.fx = S.px + 90; S.fy = S.py + 40; S.sx = S.px; S.sy = S.py; S.speed = 0; beep(330, .12, 'triangle', .07); }
  else if (Math.hypot(S.fx - S.sx, S.fy - S.sy) < 260) {
    S.riding = true; S.px = S.sx; S.py = S.sy; banner('ON THE SPOOL!');
    beep(440, .14, 'triangle', .09, 660);
  } else banner('SPOOL IS ' + Math.round(Math.hypot(S.fx - S.sx, S.fy - S.sy) / 10) + ' m AWAY — PRESS R');
}
function update(dt) {
  S.t += dt;
  if (S.bannerT > 0) S.bannerT -= dt;
  if (S.shake > 0) S.shake -= dt;
  if (S.fallCd > 0) S.fallCd -= dt;
  for (const l of S.lint) { l.x += Math.sin(S.t * .7 + l.ph) * .35; l.y -= .22; if (l.y < -4) { l.y = H + 4; l.x = rng() * MAP_X; } }
  if (S.mode !== 'play') return;
  if (!S.freeRoam) { S.timeLeft -= dt; if (S.timeLeft <= 0) { S.timeLeft = 0; S.mode = 'lose'; beep(220, .6, 'sawtooth', .08, 110); return; } }
  const t = currentTear();
  if (S.riding) {
    const boostOn = (keys.ShiftLeft || keys.ShiftRight) && S.boost > 0;
    if (boostOn) S.boost = Math.max(0, S.boost - dt * 0.5);
    const maxSp = boostOn ? 760 : 520;
    if (keys.KeyW || keys.ArrowUp) S.speed += 430 * dt;
    else if (keys.KeyS || keys.ArrowDown) S.speed -= 520 * dt;
    else S.speed -= S.speed * 0.55 * dt;
    S.speed = clamp(S.speed, -190, maxSp);
    const steer = (keys.KeyA || keys.ArrowLeft ? -1 : 0) + (keys.KeyD || keys.ArrowRight ? 1 : 0);
    const drift = keys.Space && Math.abs(S.speed) > 200;
    S.heading += steer * dt * (drift ? 2.5 : 1.65) * clamp(Math.abs(S.speed) / 260, 0.25, 1) * (S.speed < 0 ? -1 : 1);
    S.vx = Math.cos(S.heading) * S.speed; S.vy = Math.sin(S.heading) * S.speed;
    S.px = clamp(S.px + S.vx * dt, 120, WORLD - 120);
    S.py = clamp(S.py + S.vy * dt, 120, WORLD - 120);
    S.spoolAngle += S.speed * dt / 62;
    S.trail.push({ x:S.px - Math.cos(S.heading) * 70, y:S.py - Math.sin(S.heading) * 70 });
    if (S.trail.length > 90) S.trail.shift();
    if (Math.abs(S.speed) > 60 && Math.random() < dt * 6) beep(180 + Math.abs(S.speed) * .35, .05, 'square', .018);
  } else {
    let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    let my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    const L = Math.hypot(mx, my) || 1, sp = (keys.ShiftLeft || keys.ShiftRight) ? 430 : 275;
    if (mx || my) { S.fx = clamp(S.fx + mx / L * sp * dt, 100, WORLD - 100); S.fy = clamp(S.fy + my / L * sp * dt, 100, WORLD - 100);
      S.heading = Math.atan2(my, mx); S.walkPhase += dt * 11;
      if (Math.random() < dt * 5) beep(140, .06, 'sine', .03); }
    if (S.hop > 0) S.hop = Math.max(0, S.hop - dt * 2.6);
  }
  const p = playerPos();
  // gates
  if (t && t.state === 'stitching') {
    const g = t.gatePts[t.nextGate];
    if (S.riding && dist(p, g) < 165) {
      t.nextGate++; beep(520 + t.nextGate * 65, .22, 'triangle', .12);
      banner('STITCH ' + t.nextGate + '/' + t.gates);
      if (t.nextGate >= t.gates) repairTear(t);
    } else {
      const stray = segDist(p, t.a, t.b);
      if (stray > 640) { S.tension += dt * 0.16; if (S.tension >= 1) snapThread(t); }
      else S.tension = Math.max(0, S.tension - dt * 0.25);
    }
  }
  // chasm fall (safe along the stitch line while stitching)
  if (S.riding && S.fallCd <= 0) for (const tt of TEARS) {
    if (tt.state === 'repaired') continue;
    if (segDist(p, tt.a, tt.b) < 52) {
      let safe = false;
      if (tt.state === 'stitching') {
        const pts = [tt.seat, ...tt.gatePts.slice(0, tt.nextGate + 1)];
        for (let i = 0; i + 1 < pts.length; i++) if (segDist(p, pts[i], pts[i + 1]) < 150) safe = true;
      }
      if (!safe) {
        S.timeLeft = Math.max(0, S.timeLeft - 5); S.fallCd = 2.5; S.shake = 0.6; S.speed = 0;
        const side = ((p.x - tt.ax) * tt.px + (p.y - tt.ay) * tt.py) >= 0 ? 1 : -1;
        S.px += tt.px * 260 * side; S.py += tt.py * 260 * side;
        banner('INTO THE TEAR! -5 SECONDS'); beep(300, .35, 'sawtooth', .09, 90);
      }
    }
  }
  for (const l of LANDMARKS) if (!l.found && dist(p, l) < 430) {
    l.found = true; S.found++; S.score += 100; banner('DISCOVERED: ' + l.name + '  +100');
    beep(988, .25, 'triangle', .1);
  }
  for (const pk of pickups) if (!pk.taken && dist(p, pk) < 120) {
    pk.taken = true; S.boost = Math.min(1, S.boost + 0.45); S.score += 25;
    beep(1175, .16, 'sine', .09, 1568);
  }
  // gentle plucked melody, more notes as regions heal
  musicT -= dt;
  if (musicT <= 0 && audio) {
    const scale = [262, 294, 330, 392, 440, 523, 587, 659];
    beep(scale[(noteI * 2 + S.repaired) % scale.length], .5, 'triangle', .028);
    noteI++; musicT = 0.62;
  }
  // camera
  const tx = p.x + (S.riding ? Math.cos(S.heading) * 130 : 0), ty = p.y + (S.riding ? Math.sin(S.heading) * 130 : 0);
  S.camX = lerp(S.camX, tx, 1 - Math.pow(0.0015, dt));
  S.camY = lerp(S.camY, ty, 1 - Math.pow(0.0015, dt));
}

// ---------- drawing helpers ----------
function w2s(x, y) {
  return { x:(x - S.camX) * S.camScale + MAP_X / 2 + S.camOffX,
           y:(y - S.camY) * S.camScale + H / 2 + S.camOffY };
}
function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.284); if (fill) { ctx.fillStyle = fill; ctx.fill(); } }
function line(a, b, col, w, dash) {
  ctx.beginPath(); ctx.setLineDash(dash || []); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]);
}
function text(str, x, y, size, col, align, weight) {
  ctx.font = (weight || 900) + ' ' + size + 'px "Arial Black", Arial, sans-serif';
  ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = C.ink; ctx.strokeText(str, x, y);
  ctx.fillStyle = col || C.ivory; ctx.fillText(str, x, y);
}
function shadow(x, y, rx, ry) {
  ctx.beginPath(); ctx.ellipse(x + rx * .35, y + ry * .5, rx, ry, 0, 0, 6.284);
  ctx.fillStyle = 'rgba(16,27,56,0.30)'; ctx.fill();
}
function stitchRect(x, y, w, h, fill) {
  ctx.fillStyle = fill; ctx.strokeStyle = C.ink; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
  ctx.setLineDash([9, 7]); ctx.strokeStyle = C.gold; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x + 7, y + 7, w - 14, h - 14, 9); ctx.stroke(); ctx.setLineDash([]);
}

// ---------- world rendering ----------
function drawGround() {
  ctx.fillStyle = '#2E7D6B'; ctx.fillRect(0, 0, MAP_X, H);
  for (const r of REGIONS) {
    const c = w2s(r.x, r.y), rad = r.r * S.camScale;
    if (c.x + rad < 0 || c.x - rad > MAP_X || c.y + rad < 0 || c.y - rad > H) continue;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = i / 28 * 6.284, wob = 1 + Math.sin(a * 3 + r.x) * 0.07 + Math.cos(a * 5 + r.y) * 0.05;
      const px = c.x + Math.cos(a) * rad * wob, py = c.y + Math.sin(a) * rad * 0.92 * wob;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fillStyle = r.col; ctx.fill(); ctx.clip();
    // fabric pattern
    ctx.globalAlpha = 0.20; ctx.strokeStyle = r.col2; ctx.fillStyle = r.col2;
    const step = r.pat === 'ribs' ? 26 : 34;
    if (r.pat === 'ribs' || r.pat === 'weave') {
      ctx.lineWidth = r.pat === 'ribs' ? 11 : 3;
      for (let x = c.x - rad; x < c.x + rad; x += step) { ctx.beginPath(); ctx.moveTo(x, c.y - rad); ctx.lineTo(x + (r.pat === 'weave' ? 0 : 60), c.y + rad); ctx.stroke(); }
    }
    if (r.pat === 'weave' || r.pat === 'hem') {
      ctx.lineWidth = 3;
      for (let y = c.y - rad; y < c.y + rad; y += step) { ctx.beginPath(); ctx.moveTo(c.x - rad, y); ctx.lineTo(c.x + rad, y); ctx.stroke(); }
    }
    if (r.pat === 'dots' || r.pat === 'velvet') {
      for (let x = c.x - rad; x < c.x + rad; x += 52) for (let y = c.y - rad; y < c.y + rad; y += 52) {
        ctx.beginPath(); ctx.arc(x + ((y / 52) % 2) * 26, y, r.pat === 'dots' ? 9 : 5, 0, 6.284); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // warm light wash
    const g = ctx.createRadialGradient(c.x - rad * .4, c.y - rad * .5, rad * .1, c.x, c.y, rad * 1.25);
    g.addColorStop(0, 'rgba(255,214,120,0.20)'); g.addColorStop(1, 'rgba(16,27,56,0.16)');
    ctx.fillStyle = g; ctx.fillRect(c.x - rad, c.y - rad, rad * 2, rad * 2);
    ctx.restore();
    // stitched border
    ctx.save(); ctx.setLineDash([16, 11]); ctx.strokeStyle = 'rgba(255,241,207,0.85)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, rad * 0.985, rad * 0.905, 0, 0, 6.284); ctx.stroke(); ctx.restore();
  }
  // decor patches / buttons / tufts
  for (const d of decor) {
    const p = w2s(d.x, d.y); if (p.x < -80 || p.x > MAP_X + 80 || p.y < -80 || p.y > H + 80) continue;
    const r = d.r * S.camScale;
    if (d.k === 0) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(d.a);
      ctx.fillStyle = 'rgba(255,241,207,0.35)'; ctx.fillRect(-r, -r * .7, r * 2, r * 1.4);
      ctx.setLineDash([7, 6]); ctx.strokeStyle = 'rgba(16,27,56,0.5)'; ctx.lineWidth = 2.5;
      ctx.strokeRect(-r, -r * .7, r * 2, r * 1.4); ctx.restore(); }
    else if (d.k === 1) { circle(p.x, p.y, r * .55, 'rgba(255,241,207,0.5)');
      circle(p.x - r * .18, p.y - r * .18, r * .1, C.ink); circle(p.x + r * .18, p.y + r * .18, r * .1, C.ink); }
    else if (d.k === 2) { ctx.strokeStyle = 'rgba(255,241,207,0.55)'; ctx.lineWidth = 3;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(p.x + i * r * .3, p.y + r * .5);
        ctx.quadraticCurveTo(p.x + i * r * .45, p.y - r * .2, p.x + i * r * .6, p.y - r * .7); ctx.stroke(); } }
    else { circle(p.x, p.y, r * .3, 'rgba(102,231,204,0.45)'); }
  }
}
function jaggedTear(t) {
  const pts = [], n = 16;
  for (let i = 0; i <= n; i++) {
    const f = i / n, wob = Math.sin(i * 2.7 + t.ax) * 24;
    pts.push({ x:t.ax + (t.bx - t.ax) * f + t.px * wob, y:t.ay + (t.by - t.ay) * f + t.py * wob });
  }
  return pts;
}
function drawTears() {
  for (const t of TEARS) {
    const pts = jaggedTear(t).map(p => w2s(p.x, p.y));
    const mid = pts[8]; if (mid.x < -900 || mid.x > MAP_X + 900 || mid.y < -700 || mid.y > H + 700) continue;
    if (t.state !== 'repaired') {
      // chasm: layered dark jagged band with frayed ivory edges
      for (const [wdt, col] of [[82, '#0B1230'], [60, '#16265C'], [30, '#060A1E']]) {
        ctx.beginPath(); pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
        ctx.strokeStyle = col; ctx.lineWidth = wdt * S.camScale + 8; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
      }
      ctx.save(); ctx.setLineDash([13, 10]); ctx.strokeStyle = 'rgba(255,241,207,0.9)'; ctx.lineWidth = 4;
      for (const off of [-46, 46]) {
        ctx.beginPath();
        pts.forEach((p, i) => { const x = p.x + t.px * off * S.camScale, y = p.y + t.py * off * S.camScale;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); });
        ctx.stroke();
      }
      ctx.restore();
      // fray threads
      ctx.strokeStyle = 'rgba(255,212,59,0.75)'; ctx.lineWidth = 2.5;
      for (let i = 1; i < pts.length - 1; i += 2) {
        const p = pts[i], s = (i % 4 === 1 ? 1 : -1) * 52 * S.camScale;
        ctx.beginPath(); ctx.moveTo(p.x, p.y);
        ctx.quadraticCurveTo(p.x + t.px * s, p.y + t.py * s - 14, p.x + t.px * s * 1.5, p.y + t.py * s * 1.4 + 10); ctx.stroke();
      }
    } else {
      // golden stitch bridge
      ctx.beginPath(); pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.strokeStyle = '#8A5A12'; ctx.lineWidth = 52 * S.camScale + 6; ctx.lineCap = 'round'; ctx.stroke();
      ctx.strokeStyle = C.gold; ctx.lineWidth = 40 * S.camScale + 4; ctx.stroke();
      ctx.strokeStyle = C.ink; ctx.lineWidth = 5;
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i], o = 34 * S.camScale;
        line({ x:p.x - t.px * o, y:p.y - t.py * o }, { x:p.x + t.px * o, y:p.y + t.py * o }, C.red, 6);
      }
    }
    // stitch seat
    if (t.state === 'open') {
      const s = w2s(t.seat.x, t.seat.y), pulse = 1 + Math.sin(S.t * 4) * 0.12;
      shadow(s.x, s.y, 52, 16);
      circle(s.x, s.y, 54 * pulse, 'rgba(255,212,59,0.35)');
      circle(s.x, s.y, 40, C.gold); circle(s.x, s.y, 30, C.ivory);
      ctx.strokeStyle = C.red; ctx.lineWidth = 6; ctx.beginPath();
      ctx.moveTo(s.x - 18, s.y + 18); ctx.lineTo(s.x + 20, s.y - 26); ctx.stroke();
      circle(s.x + 22, s.y - 30, 9, '#D9E4F2');
      text('STITCH SEAT', s.x, s.y + 72, 21, C.ivory, 'center');
    }
    // gates + stitch line
    if (t.state === 'stitching') {
      const done = [w2s(t.seat.x, t.seat.y), ...t.gatePts.slice(0, t.nextGate).map(g => w2s(g.x, g.y))];
      if (done.length > 1) {
        ctx.beginPath(); done.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
        ctx.strokeStyle = C.gold; ctx.lineWidth = 9; ctx.lineJoin = 'round';
        ctx.shadowColor = C.gold; ctx.shadowBlur = 16; ctx.stroke(); ctx.shadowBlur = 0;
      }
      t.gatePts.forEach((g, i) => {
        const p = w2s(g.x, g.y); if (p.x < -90 || p.x > MAP_X + 90 || p.y < -90 || p.y > H + 90) return;
        const isNext = i === t.nextGate, passed = i < t.nextGate;
        const gs = clamp(S.camScale / 0.62, 0.48, 1);
        ctx.save(); ctx.translate(p.x, p.y); ctx.scale(gs, gs); ctx.translate(-p.x, -p.y);
        shadow(p.x, p.y, 34, 11);
        ctx.strokeStyle = C.ink; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(p.x, p.y + 46); ctx.lineTo(p.x, p.y - 58); ctx.stroke();
        circle(p.x, p.y - 72, isNext ? 34 + Math.sin(S.t * 5) * 4 : 27, passed ? C.mint : isNext ? C.gold : '#D9E4F2');
        ctx.strokeStyle = C.ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p.x, p.y - 72, isNext ? 34 : 27, 0, 6.284); ctx.stroke();
        text(String(i + 1), p.x, p.y - 70, 30, C.ink, 'center');
        if (isNext) text('▼', p.x, p.y - 128 + Math.sin(S.t * 5) * 6, 34, C.gold, 'center');
        ctx.restore();
      });
    }
  }
}

function drawLandmark(l) {
  const p = w2s(l.x, l.y), s = l.s * S.camScale * 1.22;
  if (p.x < -420 || p.x > MAP_X + 420 || p.y < -460 || p.y > H + 300) return;
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
  shadow(0, 30, 120, 26);
  const chrome = '#D9E4F2', chromeD = '#8FA6C4';
  if (l.kind === 'scissors') {
    ctx.rotate(-0.12);
    for (const dir of [-1, 1]) {
      ctx.save(); ctx.rotate(dir * 0.30);
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(dir * 20, -176); ctx.lineTo(dir * 44, -168); ctx.lineTo(20, 6); ctx.closePath();
      ctx.fillStyle = chrome; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 6; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(dir * 36, 64, 32, 46, dir * 0.3, 0, 6.284);
      ctx.strokeStyle = C.red; ctx.lineWidth = 17; ctx.stroke();
      ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    }
    circle(0, -6, 17, C.gold); ctx.strokeStyle = C.ink; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, -6, 17, 0, 6.284); ctx.stroke();
  } else if (l.kind === 'thimble') {
    ctx.rotate(0.42);
    ctx.beginPath(); ctx.moveTo(-105, 60); ctx.quadraticCurveTo(-100, -150, 0, -165);
    ctx.quadraticCurveTo(100, -150, 105, 60); ctx.closePath();
    ctx.fillStyle = chrome; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 6; ctx.stroke();
    ctx.fillStyle = chromeD;
    for (let y = -120; y < 40; y += 34) for (let x = -72; x <= 72; x += 34) circle(x + ((y / 34) % 2) * 15, y, 8, chromeD);
    ctx.fillStyle = C.red; ctx.fillRect(-108, 42, 216, 26);
    ctx.strokeStyle = C.ink; ctx.lineWidth = 4; ctx.strokeRect(-108, 42, 216, 26);
  } else if (l.kind === 'needle') {
    ctx.rotate(0.10);
    ctx.beginPath(); ctx.moveTo(-16, 70); ctx.quadraticCurveTo(-12, -210, 0, -330);
    ctx.quadraticCurveTo(12, -210, 16, 70); ctx.closePath();
    ctx.fillStyle = chrome; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 6; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, -238, 9, 42, 0, 0, 6.284); ctx.fillStyle = C.ink; ctx.fill();
    ctx.strokeStyle = C.red; ctx.lineWidth = 10; ctx.beginPath();
    ctx.moveTo(0, -268); ctx.bezierCurveTo(120, -220, 150, -90, 70, 30); ctx.stroke();
    ctx.strokeStyle = C.gold; ctx.lineWidth = 5; ctx.beginPath();
    ctx.moveTo(0, -238); ctx.bezierCurveTo(-110, -180, -130, -60, -60, 46); ctx.stroke();
  } else if (l.kind === 'buttons' || l.kind === 'spools') {
    const cols = [C.red, C.mint, C.gold];
    [[-95, 20, 78], [30, -70, 105], [115, 42, 62]].forEach((b, i) => {
      if (l.kind === 'buttons') {
        circle(b[0], b[1], b[2], cols[i]); ctx.strokeStyle = C.ink; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(b[0], b[1], b[2], 0, 6.284); ctx.stroke();
        ctx.beginPath(); ctx.arc(b[0], b[1], b[2] * .68, 0, 6.284);
        ctx.setLineDash([10, 8]); ctx.strokeStyle = C.ivory; ctx.lineWidth = 4; ctx.stroke(); ctx.setLineDash([]);
        for (const [hx, hy] of [[-1,-1],[1,-1],[-1,1],[1,1]]) circle(b[0] + hx * b[2] * .26, b[1] + hy * b[2] * .26, 9, C.ink);
      } else {
        ctx.fillStyle = C.wood; ctx.strokeStyle = C.ink; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.ellipse(b[0], b[1] - b[2] * .8, b[2] * .8, b[2] * .3, 0, 0, 6.284); ctx.fill(); ctx.stroke();
        ctx.fillRect(b[0] - b[2] * .62, b[1] - b[2] * .8, b[2] * 1.24, b[2] * 1.5);
        ctx.fillStyle = cols[i]; ctx.fillRect(b[0] - b[2] * .62, b[1] - b[2] * .45, b[2] * 1.24, b[2] * .8);
        ctx.strokeRect(b[0] - b[2] * .62, b[1] - b[2] * .8, b[2] * 1.24, b[2] * 1.5);
        ctx.fillStyle = C.wood; ctx.beginPath(); ctx.ellipse(b[0], b[1] + b[2] * .7, b[2] * .8, b[2] * .3, 0, 0, 6.284); ctx.fill(); ctx.stroke();
      }
    });
  } else if (l.kind === 'pins') {
    const cols = ['#FF8FB2', C.ivory, C.mint, C.gold, '#B9A7FF'];
    [[-130, 30, -0.2], [-60, -30, 0.12], [10, 10, -0.06], [80, -44, 0.2], [140, 36, -0.14]].forEach((pn, i) => {
      ctx.save(); ctx.translate(pn[0], pn[1]); ctx.rotate(pn[2]);
      ctx.strokeStyle = chromeD; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(0, 60); ctx.lineTo(0, -190); ctx.stroke();
      circle(0, -222, 40, cols[i]); ctx.strokeStyle = C.ink; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, -222, 40, 0, 6.284); ctx.stroke();
      circle(-13, -238, 11, 'rgba(255,255,255,0.85)');
      ctx.restore();
    });
  } else if (l.kind === 'zipper') {
    ctx.fillStyle = '#3A4A73'; ctx.fillRect(-34, -230, 68, 300);
    ctx.strokeStyle = C.ink; ctx.lineWidth = 5; ctx.strokeRect(-34, -230, 68, 300);
    for (let y = -215; y < 60; y += 30) { ctx.fillStyle = C.gold;
      ctx.fillRect(-26, y, 22, 15); ctx.fillRect(4, y + 14, 22, 15); }
    circle(0, 92, 30, chrome); ctx.strokeStyle = C.ink; ctx.stroke();
    ctx.strokeStyle = C.red; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(0, 140, 26, 0, 6.284); ctx.stroke();
  } else if (l.kind === 'ribbon') {
    ctx.strokeStyle = C.red; ctx.lineWidth = 44; ctx.lineCap = 'round'; ctx.beginPath();
    ctx.moveTo(-230, 40); ctx.bezierCurveTo(-110, -90, 60, 90, 230, -50); ctx.stroke();
    ctx.strokeStyle = C.gold; ctx.lineWidth = 7; ctx.setLineDash([16, 12]); ctx.beginPath();
    ctx.moveTo(-230, 40); ctx.bezierCurveTo(-110, -90, 60, 90, 230, -50); ctx.stroke(); ctx.setLineDash([]);
  } else if (l.kind === 'patch') {
    const cols = [C.denim, C.coral, C.mustard, C.velvet, C.mint, C.ivory];
    for (let i = 0; i < 6; i++) { const x = -150 + (i % 3) * 105, y = -95 + Math.floor(i / 3) * 105;
      ctx.fillStyle = cols[i]; ctx.fillRect(x, y, 96, 96);
      ctx.setLineDash([9, 7]); ctx.strokeStyle = C.ivory; ctx.lineWidth = 4; ctx.strokeRect(x + 7, y + 7, 82, 82); ctx.setLineDash([]); }
  } else if (l.kind === 'arch') {
    ctx.strokeStyle = C.velvet; ctx.lineWidth = 52; ctx.beginPath(); ctx.arc(0, 60, 150, Math.PI, 0); ctx.stroke();
    ctx.strokeStyle = C.gold; ctx.lineWidth = 6; ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.arc(0, 60, 150, Math.PI, 0); ctx.stroke(); ctx.setLineDash([]);
    circle(0, -96, 26, C.red);
  }
  ctx.restore();
  if (S.camScale > 0.3) text(l.name, p.x, p.y + 118 * s + 26, Math.max(17, 21 * S.camScale + 8), C.ivory, 'center');
}
function drawPickups() {
  for (const pk of pickups) {
    if (pk.taken) continue;
    const p = w2s(pk.x, pk.y); if (p.x < -50 || p.x > MAP_X + 50 || p.y < -50 || p.y > H + 50) continue;
    const bob = Math.sin(S.t * 3 + pk.x) * 5, ps2 = clamp(S.camScale / 0.62, 0.42, 1); ctx.save(); ctx.translate(p.x, p.y); ctx.scale(ps2, ps2); ctx.translate(-p.x, -p.y);
    shadow(p.x, p.y + 16, 24, 8);
    ctx.fillStyle = C.wood; ctx.strokeStyle = C.ink; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(p.x, p.y - 16 + bob, 21, 8, 0, 0, 6.284); ctx.fill(); ctx.stroke();
    ctx.fillStyle = pk.hue; ctx.fillRect(p.x - 16, p.y - 16 + bob, 32, 30);
    ctx.strokeRect(p.x - 16, p.y - 16 + bob, 32, 30);
    ctx.fillStyle = C.wood; ctx.beginPath(); ctx.ellipse(p.x, p.y + 14 + bob, 21, 8, 0, 0, 6.284); ctx.fill(); ctx.stroke(); ctx.restore();
  }
}
// tailor drawn in screen space, big and readable; (x,y) = feet, h = height px, face = 1 right / -1 left
function drawTailor(x, y, h, face, opts) {
  opts = opts || {};
  const u = h / 100, run = opts.run || 0, ph = S.walkPhase;
  ctx.save(); ctx.translate(x, y); ctx.scale(face * u, u);
  // scarf flowing behind
  ctx.fillStyle = C.red; ctx.beginPath();
  const fl = Math.sin(S.t * 7) * 6;
  ctx.moveTo(-6, -80); ctx.quadraticCurveTo(-46, -88 + fl, -80, -74 + fl * 1.6);
  ctx.quadraticCurveTo(-50, -70, -46, -58 + fl); ctx.quadraticCurveTo(-24, -66, -4, -66);
  ctx.closePath(); ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 3 / u * 2; ctx.stroke();
  // legs
  ctx.strokeStyle = '#24365E'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  const l1 = run ? Math.sin(ph) * 22 : 9, l2 = run ? Math.sin(ph + Math.PI) * 22 : -9;
  ctx.beginPath(); ctx.moveTo(-4, -42); ctx.lineTo(-6 + l1, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6, -42); ctx.lineTo(8 + l2, -4); ctx.stroke();
  // boots
  ctx.fillStyle = C.ink;
  ctx.fillRect(-14 + l1, -8, 22, 8); ctx.fillRect(0 + l2, -8, 22, 8);
  // coat
  ctx.beginPath(); ctx.moveTo(-20, -44); ctx.quadraticCurveTo(-24, -82, -8, -88);
  ctx.lineTo(16, -88); ctx.quadraticCurveTo(26, -70, 20, -40);
  ctx.quadraticCurveTo(0, -32, -20, -44); ctx.closePath();
  ctx.fillStyle = '#1B7F79'; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.strokeStyle = C.gold; ctx.lineWidth = 3; ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.moveTo(2, -86); ctx.lineTo(2, -40); ctx.stroke(); ctx.setLineDash([]);
  circle(-8, -66, 4.5, C.gold); circle(-8, -54, 4.5, C.red);
  // arms
  ctx.strokeStyle = '#1B7F79'; ctx.lineWidth = 10;
  const armSwing = run ? Math.sin(ph + Math.PI) * 14 : 0;
  ctx.beginPath(); ctx.moveTo(-12, -80); ctx.lineTo(-24 + armSwing, -52); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(14, -80); ctx.lineTo(opts.needle ? 40 : 28 - armSwing, opts.needle ? -66 : -54); ctx.stroke();
  circle(opts.needle ? 42 : 28 - armSwing, opts.needle ? -67 : -54, 6.5, '#F2B183');
  if (opts.needle) { // silver needle held up
    ctx.strokeStyle = '#E8F0FA'; ctx.lineWidth = 5; ctx.beginPath();
    ctx.moveTo(40, -64); ctx.lineTo(74, -104); ctx.stroke();
    ctx.strokeStyle = C.gold; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(66, -96); ctx.quadraticCurveTo(92, -70, 70, -40); ctx.stroke();
  }
  // head + hair + cap
  circle(4, -102, 17, '#F2B183'); ctx.strokeStyle = C.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(4, -102, 17, 0, 6.284); ctx.stroke();
  ctx.fillStyle = '#4A2C17'; ctx.beginPath(); ctx.arc(0, -108, 16, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.fillStyle = C.red; ctx.beginPath(); ctx.ellipse(4, -116, 21, 8, -0.08, 0, 6.284); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = 2.6; ctx.stroke();
  circle(11, -101, 2.6, C.ink);
  ctx.strokeStyle = C.ink; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(10, -94, 6, 0.2, 2.2); ctx.stroke();
  circle(16, -95, 4, 'rgba(255,120,110,0.65)');
  // scarf knot
  circle(-2, -84, 8, C.red); ctx.strokeStyle = C.ink; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(-2, -84, 8, 0, 6.284); ctx.stroke();
  ctx.restore();
}
function drawSpool(x, y, r, angle, withTailor, face) {
  shadow(x, y + r * 0.92, r * 1.05, r * 0.26);
  ctx.save(); ctx.translate(x, y);
  // far flange
  ctx.beginPath(); ctx.ellipse(-r * .34, -r * .14, r * .92, r * .98, 0, 0, 6.284);
  ctx.fillStyle = C.woodD; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 5; ctx.stroke();
  // wound golden thread barrel
  ctx.beginPath(); ctx.ellipse(0, 0, r * .86, r * .94, 0, 0, 6.284);
  ctx.fillStyle = '#D99A16'; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = C.gold; ctx.lineWidth = r * .13;
  for (let i = -6; i <= 6; i++) { ctx.beginPath();
    ctx.moveTo(-r, i * r * .24 + Math.sin(angle) * 4); ctx.lineTo(r, i * r * .24 - r * .3); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(255,73,61,0.8)'; ctx.lineWidth = r * .07;
  for (let i = -5; i <= 5; i += 2) { ctx.beginPath();
    ctx.moveTo(-r, i * r * .24); ctx.lineTo(r, i * r * .24 - r * .3); ctx.stroke(); }
  ctx.restore();
  // near flange with spokes
  ctx.beginPath(); ctx.ellipse(r * .30, r * .10, r * .94, r, 0, 0, 6.284);
  ctx.fillStyle = C.wood; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 5; ctx.stroke();
  ctx.save(); ctx.translate(r * .30, r * .10); ctx.rotate(angle);
  ctx.strokeStyle = C.woodD; ctx.lineWidth = r * .13; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.284;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * .82, Math.sin(a) * r * .88); ctx.stroke(); }
  ctx.restore();
  circle(r * .30, r * .10, r * .22, C.red);
  ctx.strokeStyle = C.ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(r * .30, r * .10, r * .22, 0, 6.284); ctx.stroke();
  circle(r * .30, r * .10, r * .09, C.ivory);
  ctx.restore();
  if (withTailor) drawTailor(x - r * .1, y - r * .78, r * 1.72, face, { run:0 });
}

function drawRoute() {
  const p = playerPos(), ps = w2s(p.x, p.y), obj = S.waypoint || objective();
  if (!obj || S.mode === 'title') return;
  const os = w2s(obj.x, obj.y);
  ctx.save(); ctx.setLineDash([18, 14]); ctx.lineDashOffset = -S.t * 60;
  ctx.strokeStyle = 'rgba(255,212,59,0.95)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ps.x, ps.y);
  ctx.quadraticCurveTo((ps.x + os.x) / 2, Math.min(ps.y, os.y) - 60, os.x, os.y); ctx.stroke();
  ctx.restore();
  if (os.x > -60 && os.x < MAP_X + 60 && os.y > -60 && os.y < H + 60) {
    circle(os.x, os.y, 17 + Math.sin(S.t * 5) * 3, C.red);
    ctx.strokeStyle = C.ivory; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(os.x, os.y, 17, 0, 6.284); ctx.stroke();
    text('★', os.x, os.y + 1, 22, C.ivory, 'center');
  } else {
    const a = Math.atan2(os.y - ps.y, os.x - ps.x);
    const ex = clamp(ps.x + Math.cos(a) * 330, 60, MAP_X - 60), ey = clamp(ps.y + Math.sin(a) * 250, 110, H - 90);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
    ctx.fillStyle = C.gold; ctx.strokeStyle = C.ink; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(34, 0); ctx.lineTo(-18, -22); ctx.lineTo(-8, 0); ctx.lineTo(-18, 22); ctx.closePath();
    ctx.fill(); ctx.stroke(); ctx.restore();
    text(Math.round(dist(p, obj) / 10) + ' m', ex, ey + 42, 22, C.gold, 'center');
  }
}
function drawPlayer() {
  const face = Math.cos(S.heading) >= 0 ? 1 : -1;
  if (S.riding) {
    // golden thread trail
    if (S.trail.length > 2) {
      ctx.beginPath();
      S.trail.forEach((tp, i) => { const s = w2s(tp.x, tp.y); i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y); });
      ctx.strokeStyle = 'rgba(255,212,59,0.9)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.shadowColor = C.gold; ctx.shadowBlur = 12; ctx.stroke(); ctx.shadowBlur = 0;
    }
    const p = w2s(S.px, S.py), r = SHOT === 'hem' ? 62 : 96;
    if (Math.abs(S.speed) > 330 || SHOT === 'desert') { // speed streaks + dust
      ctx.strokeStyle = 'rgba(255,241,207,0.75)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      for (let i = 0; i < 7; i++) { const yy = p.y - 90 + i * 34, xx = p.x - face * (130 + (i % 3) * 46);
        ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx - face * 86, yy); ctx.stroke(); }
      for (let i = 0; i < 6; i++) circle(p.x - face * (90 + i * 30), p.y + 66 - (i % 3) * 18, 15 + i * 4, 'rgba(255,241,207,0.35)');
    }
    drawSpool(p.x, p.y, r, S.spoolAngle, true, face);
  } else {
    const sp = w2s(S.sx, S.sy);
    drawSpool(sp.x, sp.y, SHOT === 'pinwood' ? 88 : 80, S.spoolAngle, false, face);
    const p = w2s(S.fx, S.fy), hopY = Math.sin(S.hop * Math.PI) * 42;
    shadow(p.x, p.y + 6, 52, 14);
    const moving = keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD;
    drawTailor(p.x, p.y - hopY, SHOT === 'pinwood' ? 248 : 205, face, { run:moving ? 1 : 0, needle:true });
  }
}
function drawMap(big) {
  const x0 = big ? 190 : MAP_X, y0 = big ? 60 : 0, wdt = big ? 900 : W - MAP_X, hgt = big ? 600 : H;
  ctx.fillStyle = '#F3E3BC'; ctx.fillRect(x0, y0, wdt, hgt);
  ctx.strokeStyle = C.ink; ctx.lineWidth = 5; ctx.strokeRect(x0 + 2, y0 + 2, wdt - 4, hgt - 4);
  ctx.save(); ctx.setLineDash([10, 8]); ctx.strokeStyle = C.red; ctx.lineWidth = 3;
  ctx.strokeRect(x0 + 12, y0 + 12, wdt - 24, hgt - 24); ctx.restore();
  text('FABRIC ATLAS', x0 + wdt / 2, y0 + 42, big ? 40 : 30, C.ink, 'center');
  const mx = x0 + 30, my = y0 + 78, mw = wdt - 60, mh = hgt - (big ? 150 : 238);
  const zoom = S.mapZoom, cxw = big ? WORLD / 2 : clamp(playerPos().x, WORLD / zoom / 2, WORLD - WORLD / zoom / 2);
  const cyw = big ? WORLD / 2 : clamp(playerPos().y, WORLD / zoom / 2, WORLD - WORLD / zoom / 2);
  const m2s = (x, y) => ({ x:mx + ((x - cxw) * zoom / WORLD + 0.5) * mw,
                           y:my + ((y - cyw) * zoom / WORLD + 0.5) * mh });
  ctx.save(); ctx.beginPath(); ctx.rect(mx, my, mw, mh); ctx.clip();
  ctx.fillStyle = '#2E7D6B'; ctx.fillRect(mx, my, mw, mh);
  for (const r of REGIONS) {
    const c = m2s(r.x, r.y), rad = r.r / WORLD * mw * zoom;
    circle(c.x, c.y, rad, r.col);
    ctx.save(); ctx.setLineDash([8, 6]); ctx.strokeStyle = C.ivory; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(c.x, c.y, rad * .96, 0, 6.284); ctx.stroke(); ctx.restore();
    if (big || zoom > 1.2) text(r.name, c.x, c.y + rad * .55, big ? 21 : 15, C.ivory, 'center');
  }
  for (const t of TEARS) {
    const a = m2s(t.ax, t.ay), b = m2s(t.bx, t.by);
    line(a, b, t.state === 'repaired' ? C.gold : C.ink, t.state === 'repaired' ? 7 : 6, t.state === 'repaired' ? null : [7, 6]);
    const s = m2s(t.seat.x, t.seat.y);
    if (t.state !== 'repaired') { circle(s.x, s.y, 11, C.red); text('!', s.x, s.y + 1, 17, C.ivory, 'center'); }
    else text('✓', s.x, s.y, 20, C.gold, 'center');
  }
  for (const l of LANDMARKS) { const p = m2s(l.x, l.y); text(l.found ? '★' : '☆', p.x, p.y, big ? 24 : 19, l.found ? C.gold : C.ivory, 'center'); }
  const obj = S.waypoint || objective(), pp = playerPos(), ps = m2s(pp.x, pp.y);
  if (obj) { const os = m2s(obj.x, obj.y); line(ps, os, C.gold, 5, [11, 9]);
    circle(os.x, os.y, 10, C.red); }
  if (S.waypoint) { const os = m2s(S.waypoint.x, S.waypoint.y); text('⚑', os.x, os.y - 16, 26, C.red, 'center'); }
  // player arrow
  ctx.save(); ctx.translate(ps.x, ps.y); ctx.rotate(S.heading);
  ctx.fillStyle = C.ivory; ctx.strokeStyle = C.ink; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(19, 0); ctx.lineTo(-13, -12); ctx.lineTo(-7, 0); ctx.lineTo(-13, 12); ctx.closePath();
  ctx.fill(); ctx.stroke(); ctx.restore();
  circle(ps.x, ps.y, 5, C.red);
  ctx.restore();
  ctx.strokeStyle = C.ink; ctx.lineWidth = 3.5; ctx.strokeRect(mx, my, mw, mh);
  if (!big) {
    const t = currentTear();
    text('TEARS  ' + (S.shotRepaired !== null ? S.shotRepaired : S.repaired) + '/5', x0 + wdt / 2, y0 + hgt - 128, 30, C.ink, 'center');
    text(t ? t.name : 'WORLD WHOLE!', x0 + wdt / 2, y0 + hgt - 92, 19, '#8A3B12', 'center');
    text('M MAP · CLICK = ROUTE', x0 + wdt / 2, y0 + hgt - 58, 16, C.ink, 'center');
    text('WHEEL = ZOOM', x0 + wdt / 2, y0 + hgt - 32, 16, C.ink, 'center');
  }
  return { mx, my, mw, mh, cxw, cyw, zoom };
}
let mapGeom = null;
function drawHUD() {
  const t = currentTear();
  // objective banner
  stitchRect(18, 16, 560, 96, 'rgba(16,27,56,0.88)');
  if (t) {
    text('REPAIR ' + t.name, 42, 50, 37, C.ivory);
    const st = S.shotStitches !== null ? S.shotStitches : t.nextGate;
    text(t.state === 'open' ? 'FIND THE SEAT · [E] PLANT NEEDLE'
         : st + '/' + t.gates + ' STITCHES', 42, 88, 25, C.gold);
  } else text('THE WORLD IS WHOLE!', 42, 62, 36, C.gold);
  // timer + score
  stitchRect(MAP_X - 252, 16, 234, 96, 'rgba(16,27,56,0.88)');
  const mm = Math.floor(S.timeLeft / 60), ss = Math.floor(S.timeLeft % 60);
  text(S.freeRoam ? 'FREE ROAM' : mm + ':' + String(ss).padStart(2, '0'), MAP_X - 135, 50, 40,
       S.timeLeft < 120 && !S.freeRoam ? C.red : C.ivory, 'center');
  text('SCORE ' + S.score, MAP_X - 135, 88, 24, C.mint, 'center');
  // controls hint
  stitchRect(18, H - 58, 620, 44, 'rgba(16,27,56,0.72)');
  text(S.riding ? 'W RIDE · A/D STEER · SPACE DRIFT · SHIFT BOOST · E GET OFF'
                : 'WASD WALK · SHIFT RUN · SPACE HOP · E MOUNT / PLANT · R SPOOL',
       36, H - 35, 19, C.ivory);
  // speed + boost
  if (S.riding) {
    const spd = S.shotSpeed !== null ? S.shotSpeed : Math.round(Math.abs(S.speed) / 6);
    text(String(spd), MAP_X - 92, H - 108, 84, C.ivory, 'center');
    text('SPEED', MAP_X - 92, H - 58, 20, C.gold, 'center');
    stitchRect(MAP_X - 212, H - 44, 196, 26, 'rgba(16,27,56,0.8)');
    ctx.fillStyle = C.gold; ctx.fillRect(MAP_X - 204, H - 38, 180 * clamp(S.boost, 0, 1), 14);
    text('BOOST', MAP_X - 198, H - 30, 15, C.ivory);
  }
  // tension
  if (t && t.state === 'stitching') {
    stitchRect(MAP_X / 2 - 190, H - 118, 380, 46, 'rgba(16,27,56,0.85)');
    text('TENSION', MAP_X / 2 - 172, H - 94, 20, C.ivory);
    ctx.fillStyle = '#3A4A73'; ctx.fillRect(MAP_X / 2 - 52, H - 104, 210, 20);
    ctx.fillStyle = S.tension > 0.7 ? C.red : C.gold;
    ctx.fillRect(MAP_X / 2 - 52, H - 104, 210 * clamp(S.tension, 0, 1), 20);
  }
  // context prompt
  const p = playerPos();
  if (!S.riding && t && t.state === 'open' && dist(p, t.seat) < 230)
    text('[E] PLANT NEEDLE', MAP_X / 2, H - 170, 54, C.gold, 'center');
  else if (SHOT === 'desert')
    text('NEXT ANCHOR · 46 m', MAP_X / 2, 150, 46, C.gold, 'center');
  else if (t && t.state === 'stitching') {
    const g = t.gatePts[t.nextGate];
    text('NEXT ANCHOR · ' + Math.round(dist(p, g) / 10) + ' m', MAP_X / 2, 150, 34, C.gold, 'center');
  }
  if (S.bannerT > 0 && S.banner) {
    ctx.globalAlpha = clamp(S.bannerT, 0, 1);
    text(S.banner, MAP_X / 2, 208, 40, C.ivory, 'center');
    ctx.globalAlpha = 1;
  }
}
function drawWorld() {
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - .5) * 18 * S.shake, (Math.random() - .5) * 14 * S.shake);
  drawGround(); drawTears(); drawPickups();
  const sorted = [...LANDMARKS].sort((a, b) => a.y - b.y);
  for (const l of sorted) drawLandmark(l);
  drawRoute(); drawPlayer();
  ctx.restore();
  // drifting lint
  ctx.fillStyle = 'rgba(255,241,207,0.55)';
  for (const l of S.lint) if (l.x < MAP_X) circle(l.x, l.y, l.r, 'rgba(255,241,207,0.5)');
  // warm vignette
  const g = ctx.createRadialGradient(MAP_X / 2, H / 2, 320, MAP_X / 2, H / 2, 780);
  g.addColorStop(0, 'rgba(255,190,90,0)'); g.addColorStop(1, 'rgba(16,27,56,0.28)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, MAP_X, H);
}
function drawTitle() {
  drawWorld();
  ctx.fillStyle = 'rgba(16,27,56,0.45)'; ctx.fillRect(0, 0, MAP_X, H);
  text('RIPRIDER', MAP_X / 2, 168, 118, C.gold, 'center');
  text('STITCH THE WORLD BACK TOGETHER', MAP_X / 2, 248, 34, C.ivory, 'center');
  stitchRect(MAP_X / 2 - 330, 300, 660, 218, 'rgba(255,241,207,0.94)');
  const lines = ['Ride your thread spool across five fabric lands.',
    'Get off, plant a needle, then stitch each tear',
    'shut through its numbered anchor gates.',
    '', 'WASD + MOUSE · E MOUNT / PLANT · M MAP',
    'Repair all 5 tears before the clock runs out!'];
  lines.forEach((ln, i) => text(ln, MAP_X / 2, 340 + i * 32, 23, C.ink, 'center', 700));
  const pulse = 1 + Math.sin(S.t * 4) * 0.04;
  ctx.save(); ctx.translate(MAP_X / 2, 596); ctx.scale(pulse, pulse);
  stitchRect(-190, -40, 380, 80, C.red);
  text('▶  START STITCHING', 0, 2, 34, C.ivory, 'center');
  ctx.restore();
}
function drawEnd(win) {
  drawWorld();
  ctx.fillStyle = 'rgba(16,27,56,0.55)'; ctx.fillRect(0, 0, MAP_X, H);
  text(win ? 'THE WORLD IS WHOLE!' : 'OUT OF TIME!', MAP_X / 2, 190, 72, win ? C.gold : C.red, 'center');
  stitchRect(MAP_X / 2 - 300, 262, 600, 252, 'rgba(255,241,207,0.95)');
  const rows = [['TEARS REPAIRED', S.repaired + '/5'], ['FLAWLESS STITCHES', String(S.flawless)],
    ['LANDMARKS FOUND', S.found + '/' + LANDMARKS.length],
    ['TIME LEFT', Math.floor(S.timeLeft / 60) + ':' + String(Math.floor(S.timeLeft % 60)).padStart(2, '0')],
    ['FINAL SCORE', String(S.score)]];
  rows.forEach((r, i) => { text(r[0], MAP_X / 2 - 262, 306 + i * 44, 27, C.ink, 'left', 800);
    text(r[1], MAP_X / 2 + 262, 306 + i * 44, 30, '#8A3B12', 'right'); });
  text(win ? 'ENTER: PLAY AGAIN · F: FREE ROAM' : 'ENTER: TRY AGAIN', MAP_X / 2, 592, 32, C.ivory, 'center');
}
function render() {
  ctx.clearRect(0, 0, W, H);
  if (S.mode === 'title') drawTitle();
  else if (S.mode === 'win') drawEnd(true);
  else if (S.mode === 'lose') drawEnd(false);
  else { drawWorld(); drawHUD();
    if (S.mode === 'pause') { ctx.fillStyle = 'rgba(16,27,56,0.55)'; ctx.fillRect(0, 0, MAP_X, H);
      text('PAUSED', MAP_X / 2, 320, 76, C.ivory, 'center');
      text('ESC / P TO RESUME', MAP_X / 2, 396, 30, C.gold, 'center'); } }
  mapGeom = drawMap(S.bigMap && S.mode === 'play');
}

// ---------- input ----------
addEventListener('keydown', e => {
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  if (keys[e.code]) return; keys[e.code] = true; initAudio();
  if (S.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) startGame();
  else if ((S.mode === 'win' || S.mode === 'lose') && e.code === 'Enter') startGame();
  else if (S.mode === 'win' && e.code === 'KeyF') { S.mode = 'play'; S.freeRoam = true; banner('FREE ROAM — THE FABRIC IS YOURS'); }
  else if (e.code === 'Escape' || e.code === 'KeyP') {
    if (S.mode === 'play') S.mode = 'pause'; else if (S.mode === 'pause') S.mode = 'play';
  }
  else if (S.mode === 'play' && e.code === 'KeyE') interact();
  else if (S.mode === 'play' && e.code === 'KeyM') S.bigMap = !S.bigMap;
  else if (S.mode === 'play' && e.code === 'KeyR' && !S.riding) {
    S.sx = S.fx + 120; S.sy = S.fy; banner('SPOOL ROLLED TO YOU'); beep(392, .15, 'triangle', .09);
  }
  else if (S.mode === 'play' && e.code === 'Space' && !S.riding && S.hop <= 0) { S.hop = 1; beep(520, .12, 'sine', .06, 780); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x:(e.clientX - r.left) / r.width * W, y:(e.clientY - r.top) / r.height * H };
}
cv.addEventListener('click', e => {
  initAudio(); const m = canvasPos(e);
  if (S.mode === 'title') { startGame(); return; }
  if (S.mode !== 'play' || !mapGeom) return;
  const g = mapGeom;
  if (m.x >= g.mx && m.x <= g.mx + g.mw && m.y >= g.my && m.y <= g.my + g.mh) {
    const wx = g.cxw + ((m.x - g.mx) / g.mw - 0.5) * WORLD / g.zoom;
    const wy = g.cyw + ((m.y - g.my) / g.mh - 0.5) * WORLD / g.zoom;
    S.waypoint = { x:clamp(wx, 100, WORLD - 100), y:clamp(wy, 100, WORLD - 100) };
    banner('ROUTE SET — FOLLOW THE GOLD DASHES'); beep(740, .14, 'triangle', .09);
  } else if (m.x < MAP_X) S.waypoint = null;
});
cv.addEventListener('wheel', e => {
  e.preventDefault();
  S.mapZoom = clamp(S.mapZoom * (e.deltaY < 0 ? 1.18 : 0.85), 1, 3.2);
}, { passive:false });

// ---------- screenshot staging ----------
function stageShot(name) {
  startGame(); S.mode = 'play'; S.bannerT = 0; S.boost = 0.72;
  const denim = TEARS[0], desert = TEARS[2], pin = TEARS[3], hem = TEARS[4];
  if (name === 'denim') {
    denim.state = 'stitching'; denim.nextGate = 2; S.shotStitches = 2; S.shotSpeed = 41;
    S.riding = true; S.px = 760; S.py = 3820; S.heading = -0.35; S.speed = 250; S.spoolAngle = 1.2;
    S.trail = Array.from({ length: 40 }, (_, i) => ({ x:S.px - i * 26, y:S.py + i * 13 + Math.sin(i * .5) * 16 }));
    S.camX = 1020; S.camY = 3720; S.camScale = 0.58; S.camOffX = -30; S.camOffY = 95;
    LANDMARKS[0].found = true;
  } else if (name === 'desert') {
    TEARS[0].state = 'repaired'; TEARS[1].state = 'repaired'; S.repaired = 2; S.shotRepaired = 2;
    desert.state = 'stitching'; desert.nextGate = 5; S.shotStitches = 5; S.shotSpeed = 84;
    S.riding = true; S.px = 820; S.py = 1120; S.heading = -0.28; S.speed = 505; S.spoolAngle = 2.4;
    S.trail = Array.from({ length: 46 }, (_, i) => ({ x:S.px - i * 28, y:S.py + i * 10 + Math.sin(i * .45) * 22 }));
    S.camX = 980; S.camY = 1060; S.camScale = 0.58; S.camOffX = -10; S.camOffY = 95;
    LANDMARKS[2].found = true;
  } else if (name === 'pinwood') {
    TEARS[0].state = 'repaired'; TEARS[1].state = 'repaired'; TEARS[2].state = 'repaired';
    S.repaired = 3; S.shotRepaired = 3;
    pin.state = 'open'; S.riding = false;
    S.fx = pin.seat.x - 130; S.fy = pin.seat.y + 60;
    S.sx = S.fx - 330; S.sy = S.fy + 150; S.heading = 0.15; S.spoolAngle = 0.7;
    S.camX = pin.seat.x - 40; S.camY = pin.seat.y - 40; S.camScale = 0.60; S.camOffX = -10; S.camOffY = 70;
    LANDMARKS[3].found = true;
  } else if (name === 'hem') {
    for (let i = 0; i < 4; i++) TEARS[i].state = 'repaired';
    S.repaired = 4; S.shotRepaired = 4;
    hem.state = 'stitching'; hem.nextGate = 7; S.shotStitches = 7; S.shotSpeed = 56;
    S.riding = true; S.px = 2050; S.py = 2780; S.heading = -0.5; S.speed = 340; S.spoolAngle = 1.8;
    S.trail = Array.from({ length: 40 }, (_, i) => ({ x:S.px - i * 24, y:S.py + i * 15 }));
    S.camX = 2425; S.camY = 2425; S.camScale = 0.25; S.camOffX = 0; S.camOffY = 20;
    for (const l of LANDMARKS) l.found = true;
  }
  S.timeLeft = name === 'hem' ? 372 : 754;
  S.score = 1000 * S.repaired + 475;
}
if (SHOT) stageShot(SHOT);

// debug/test hooks (also handy for players in the console)
window.RIPRIDER = { S, TEARS, LANDMARKS, startGame, interact, repairTear, currentTear, objective, update };

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!SHOT) update(dt); else { S.t += dt; }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
