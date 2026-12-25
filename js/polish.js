// Nails By Pich: a hand with five bare nails. Pick a polish, swipe across each nail to paint it.
// Paint only lands on the nails (it's clipped to their shapes). When a nail is fully covered it gets
// a glossy top coat. Paint all five for the payoff. Your real fingertip on camera works as a brush too.

const canvas = document.getElementById('hand');                      // the stage
const ctx = canvas.getContext('2d');                                 // its pen
const paint = document.createElement('canvas');                      // a hidden layer that holds the polish
const pctx = paint.getContext('2d', { willReadFrequently: true });   // its pen; we read it back to measure coverage
const hint = document.getElementById('hint');                        // the line that says what to do
const autoBtn = document.getElementById('auto');                     // "Paint them for me"
const handBtn = document.getElementById('hand-on');                  // "Use my finger"
const bottles = [...document.querySelectorAll('.bottle')];           // the polish rack
const still = matchMedia('(prefers-reduced-motion: reduce)').matches; // people who asked for less motion

const COLORS = { ballet: '#f2c4c0', lilac: '#b39ae0', coral: '#ff6f5e', midnight: '#2c2556', chrome: 'chrome' }; // polish colors
// The hand lives in a 500 x 640 drawing, palm down, fingers up. Each finger: base, tip, width.
const FINGERS = [
  { base: [168, 322], tip: [136, 186], w: 50 },                      // pinky
  { base: [216, 298], tip: [206, 110], w: 56 },                      // ring
  { base: [268, 292], tip: [272, 80], w: 58 },                       // middle
  { base: [320, 300], tip: [346, 120], w: 56 },                      // index
  { base: [348, 425], tip: [446, 314], w: 62 },                      // thumb
];
let W = 0, H = 0, dpr = 1, s = 1, ox = 0, oy = 0;                    // canvas size, scale, offset
let nails = [], color = 'ballet', done = false;                      // nail shapes, chosen polish, finished?
let last = null, painting = false, cursor = null;                    // the brush's last point, pressed?, where it is

const P = (x, y) => [ox + x * s, oy + y * s];                         // drawing units to CSS pixels

function size() {                                                    // fit everything to the canvas
  const r = canvas.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(devicePixelRatio || 1, 2); // CSS size, sharpness
  const old = paint.width ? pctx.getImageData(0, 0, paint.width, paint.height) : null; // keep polish if we can (only same size)
  canvas.width = paint.width = Math.round(W * dpr); canvas.height = paint.height = Math.round(H * dpr); // pixels
  s = Math.min(W / 540, H / 660); ox = (W - 500 * s) / 2; oy = (H - 640 * s) / 2; // scale the hand to fit, centered
  nails = FINGERS.map(f => {                                         // build each nail's shape along its finger
    const [bx, by] = P(...f.base), [tx, ty] = P(...f.tip), w = f.w * s; // finger in pixels
    const len = Math.hypot(tx - bx, ty - by), dx = (tx - bx) / len, dy = (ty - by) / len; // direction, base to tip
    const nl = w * 1.08, nw = w * .7;                                // nail length and width
    const ex = tx + dx * w * .32, ey = ty + dy * w * .32;            // the nail's tip end, near the fingertip
    const sx = ex - dx * nl, sy = ey - dy * nl;                      // the nail's base end (the cuticle)
    const px = -dy, py = dx;                                         // across the nail
    const path = new Path2D();                                       // the nail: flat-ish cuticle, straight sides, round tip
    path.moveTo(sx + px * nw / 2, sy + py * nw / 2);
    path.quadraticCurveTo(sx - dx * nw * .18, sy - dy * nw * .18, sx - px * nw / 2, sy - py * nw / 2); // the curved cuticle
    path.lineTo(ex - dx * nw * .45 - px * nw / 2, ey - dy * nw * .45 - py * nw / 2); // one side
    path.bezierCurveTo(ex - px * nw / 2 + dx * nw * .05, ey - py * nw / 2 + dy * nw * .05, ex + px * nw / 2 + dx * nw * .05, ey + py * nw / 2 + dy * nw * .05, ex - dx * nw * .45 + px * nw / 2, ey - dy * nw * .45 + py * nw / 2); // the rounded tip
    path.closePath();
    const samples = [];                                              // points inside the nail to check coverage
    for (let a = .12; a < .9; a += .13) for (let b = -.32; b <= .33; b += .16) samples.push([sx + dx * nl * a + px * nw * b, sy + dy * nl * a + py * nw * b]);
    return { path, samples, sx, sy, ex, ey, dx, dy, px, py, nw, nl, cover: 0, glossAt: 0 }; // everything about this nail
  });
  if (old && old.width === paint.width && old.height === paint.height) pctx.putImageData(old, 0, 0); // restore polish
}

function polishStyle(c) {                                            // the paint for a color (chrome is a gradient)
  if (COLORS[c] !== 'chrome') return COLORS[c];
  const g = pctx.createLinearGradient(0, 0, W * .3, H);              // silver bands
  g.addColorStop(0, '#f4f5f8'); g.addColorStop(.35, '#8f96a3'); g.addColorStop(.5, '#eef0f4'); g.addColorStop(.7, '#7c8390'); g.addColorStop(1, '#e2e5eb');
  return g;
}

// ---------- painting ----------
function stroke(a, b) {                                              // paint from point a to point b (CSS pixels), only on nails
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);                           // CSS pixels
  pctx.save(); const clip = new Path2D(); nails.forEach(n => clip.addPath(n.path)); pctx.clip(clip); // only the nails take paint
  pctx.strokeStyle = polishStyle(color); pctx.lineCap = 'round'; pctx.lineWidth = 26 * s; // a nail-polish brush
  pctx.beginPath(); pctx.moveTo(...a); pctx.lineTo(...b); pctx.stroke(); pctx.restore();
}
function measure() {                                                 // how much of each nail is painted
  const data = pctx.getImageData(0, 0, paint.width, paint.height).data; // the polish layer's pixels
  let all = true;
  nails.forEach(n => {
    let hit = 0;
    for (const [x, y] of n.samples) { const i = (Math.round(y * dpr) * paint.width + Math.round(x * dpr)) * 4 + 3; if (data[i] > 200) hit++; } // painted here?
    const was = n.cover; n.cover = hit / n.samples.length;           // share covered
    if (was < .95 && n.cover >= .95) n.glossAt = performance.now();  // just finished: top coat shine
    if (n.cover < .95) all = false;
  });
  if (all && !done) { done = true; hint.textContent = 'Nailed it. Now let Maria, Joanna or Pich do yours for real.'; } // the payoff
  else if (!done) { const n = nails.filter(n => n.cover >= .95).length; const msg = `${n} of 5. Keep swiping.`; if (n && hint.textContent !== msg) hint.textContent = msg; } // progress
}
function local(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; } // event to CSS pixels
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); painting = true; last = local(e); stroke(last, last); }); // brush down
canvas.addEventListener('pointermove', e => { cursor = local(e); if (painting) { stroke(last, cursor); last = cursor; } }); // brushing
canvas.addEventListener('pointerup', () => { painting = false; measure(); }); // brush up: check coverage
canvas.addEventListener('pointerleave', () => { if (!painting) cursor = null; }); // off the hand

bottles.forEach(b => b.addEventListener('click', () => {             // pick a polish
  bottles.forEach(x => x.setAttribute('aria-checked', String(x === b))); // mark it
  color = b.dataset.color;                                           // use it
  if (done) { pctx.setTransform(1, 0, 0, 1, 0, 0); pctx.clearRect(0, 0, paint.width, paint.height); done = false; nails.forEach(n => { n.cover = 0; n.glossAt = 0; }); } // after a full set, a new color starts fresh
  hint.textContent = `${b.textContent.trim()}. Swipe across each nail.`; // say which
}));
const setStop = () => bottles.forEach(b => { b.tabIndex = b.getAttribute('aria-checked') === 'true' ? 0 : -1; }); // Tab lands on the chosen color only
bottles.forEach((b, i) => { b.addEventListener('click', setStop); b.addEventListener('keydown', e => { // arrow keys move through the colors, like any radio group
  const go = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!go) return; // only arrows
  e.preventDefault(); const next = bottles[(i + go + bottles.length) % bottles.length]; next.click(); next.focus(); // pick it and move there
}); });
setStop();                                                           // set it up

// ---------- "Paint them for me": three strokes a nail, the way they're taught ----------
let auto = null;                                                     // the automatic brush, when running
autoBtn.addEventListener('click', () => { auto = { nail: 0, pass: 0, t: 0 }; last = null; }); // start
function runAuto(dt) {
  if (!auto) return;
  const n = nails[auto.nail], off = [0, -.28, .28][auto.pass];      // middle stroke, then each side
  auto.t += dt * (still ? 30 : 3.2);                                 // speed
  const t = Math.min(1, auto.t);                                     // along this stroke
  const pt = [n.sx + n.dx * n.nl * (.05 + .95 * t) + n.px * n.nw * off, n.sy + n.dy * n.nl * (.05 + .95 * t) + n.py * n.nw * off]; // cuticle to tip
  stroke(last || pt, pt); last = pt; cursor = pt;                    // paint
  if (auto.t >= 1) { auto.t = 0; last = null; auto.pass++; if (auto.pass > 2) { auto.pass = 0; auto.nail++; measure(); if (auto.nail >= nails.length) { auto = null; cursor = null; } } } // next stroke, next nail, done
}

// ---------- drawing ----------
function drawHand() {                                                // the hand, simple and soft
  const skin = '#d9a27f', edge = '#a8724f';                          // skin and its outline
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const palm = new Path2D();                                         // the back of the hand down to the wrist
  palm.moveTo(...P(142, 330)); palm.quadraticCurveTo(...P(160, 272), ...P(244, 272)); palm.quadraticCurveTo(...P(334, 272), ...P(352, 318));
  palm.quadraticCurveTo(...P(380, 380), ...P(372, 450)); palm.quadraticCurveTo(...P(362, 540), ...P(352, 640)); palm.lineTo(...P(178, 640)); palm.quadraticCurveTo(...P(154, 470), ...P(142, 330)); palm.closePath(); // a fuller back of the hand
  for (const pass of [0, 1]) {                                       // outline first, then skin on top
    ctx.strokeStyle = pass ? skin : edge; ctx.fillStyle = skin;
    FINGERS.forEach(f => { ctx.lineWidth = f.w * s + (pass ? 0 : 3); ctx.beginPath(); ctx.moveTo(...P(...f.base)); ctx.lineTo(...P(...f.tip)); ctx.stroke(); }); // fingers
    if (pass) ctx.fill(palm); else { ctx.lineWidth = 3; ctx.stroke(palm); } // palm
  }
  const shade = ctx.createLinearGradient(...P(140, 0), ...P(380, 0)); shade.addColorStop(0, 'rgba(120,60,30,.18)'); shade.addColorStop(.45, 'rgba(255,230,210,.12)'); shade.addColorStop(1, 'rgba(120,60,30,.22)'); // soft light across the hand
  ctx.fillStyle = shade; ctx.fill(palm);                             // on the palm
  ctx.strokeStyle = 'rgba(255,232,214,.22)'; FINGERS.forEach(f => { ctx.lineWidth = f.w * s * .32; const [bx, by] = P(...f.base), [tx, ty] = P(...f.tip); const mx = bx + (tx - bx) * .38, my = by + (ty - by) * .38; ctx.beginPath(); ctx.moveTo(mx - f.w * s * .1, my); ctx.lineTo(tx - f.w * s * .1, ty); ctx.stroke(); }); // a highlight down each finger, kept off the palm
  ctx.strokeStyle = 'rgba(120,70,45,.35)'; ctx.lineWidth = 1.5;       // knuckle creases
  FINGERS.forEach(f => { const mx = f.base[0] + (f.tip[0] - f.base[0]) * .55, my = f.base[1] + (f.tip[1] - f.base[1]) * .55; const [x, y] = P(mx, my); ctx.beginPath(); ctx.moveTo(x - f.w * s * .22, y); ctx.lineTo(x + f.w * s * .22, y); ctx.stroke(); });
}
function draw(t) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); // fresh
  drawHand();                                                        // the hand
  nails.forEach(n => { ctx.fillStyle = '#f3d6cf'; ctx.fill(n.path); ctx.strokeStyle = 'rgba(140,80,60,.5)'; ctx.lineWidth = 1.2; ctx.stroke(n.path); }); // bare nails
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(paint, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // the polish
  nails.forEach(n => {                                               // top coat shine on finished nails
    if (n.cover < .95) return;
    ctx.save(); ctx.clip(n.path);
    const a = n.sx + n.px * n.nw * .18 + n.dx * n.nl * .2, b = n.sy + n.py * n.nw * .18 + n.dy * n.nl * .2; // a streak along one side
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = n.nw * .16; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a + n.dx * n.nl * .55, b + n.dy * n.nl * .55); ctx.stroke();
    const age = (performance.now() - n.glossAt) / 700;               // a sweep of light right after it's done
    if (age < 1 && !still) { const k = age * 1.4 - .2, cx = n.sx + n.dx * n.nl * k, cy = n.sy + n.dy * n.nl * k; const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, n.nw * .8); g.addColorStop(0, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(cx - n.nw, cy - n.nw, n.nw * 2, n.nw * 2); }
    ctx.restore();
  });
  if (cursor) { ctx.fillStyle = COLORS[color] === 'chrome' ? '#d9dce3' : COLORS[color]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(...cursor, 9, 0, 7); ctx.fill(); ctx.stroke(); } // the brush tip, in the chosen color
}

// ---------- finger tracking ----------
let landmarker = null, camOn = false, lastMeasure = 0;              // hand model and camera state
handBtn.addEventListener('click', async () => {                      // "Use my finger"
  if (camOn) { stopCam(); return; }                                  // pressing again turns it off
  handBtn.textContent = 'Starting camera…';                          // working on it
  try {
    const video = document.getElementById('cam');                    // hidden video
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 } }); // front camera
    await video.play();                                              // start the feed
    if (!landmarker) {                                               // load the hand model once
      const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs'); // MediaPipe
      const files = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'); // its engine
      landmarker = await vision.HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 1 }); // one hand
    }
    camOn = true; handBtn.textContent = 'Turn camera off'; // on
    hint.textContent = 'Your fingertip is the brush. Sweep it over the nails.'; // new instruction
    watch(video);                                                    // start watching
  } catch (err) { handBtn.textContent = 'Camera unavailable'; hint.textContent = 'No camera here. The mouse, a finger or the buttons all work.'; }      // no camera or no permission
});
function watch(video) {                                              // follow the index fingertip
  if (!camOn) return;
  const res = landmarker.detectForVideo(video, performance.now());   // find the hand
  const h = res.landmarks && res.landmarks[0];                       // first hand
  if (h) { const pt = [(1 - h[8].x) * W, h[8].y * H]; stroke(last || pt, pt); last = pt; cursor = pt; if (performance.now() - lastMeasure > 300) { measure(); lastMeasure = performance.now(); } } // paint as it moves, check now and then
  else { last = null; }                                              // hand gone: lift the brush
  requestAnimationFrame(() => watch(video));                         // next frame
}
function stopCam() {                                                 // camera off
  camOn = false; last = null; cursor = null; const v = document.getElementById('cam');
  if (v.srcObject) v.srcObject.getTracks().forEach(t => t.stop());   // release the camera
  v.srcObject = null; handBtn.textContent = 'Use my finger'; // back to start
}

// ---------- loop ----------
let prev = performance.now();                                        // frame timing
function frame(t) { const dt = Math.min(.05, (t - prev) / 1000); prev = t; runAuto(dt); draw(t); requestAnimationFrame(frame); } // one frame
size(); addEventListener('resize', () => { if (canvas.getBoundingClientRect().width !== W) size(); }); // fit, refit when the width changes
requestAnimationFrame(frame);                                        // go

// ---------- open now, and today's row ----------
(function openState() {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })); // salon time
  const d = now.getDay(), m = now.getHours() * 60 + now.getMinutes(); // weekday, minutes since midnight
  const HOURS = { 1: [540, 1140], 2: [540, 1140], 3: [540, 1140], 4: [540, 1140], 5: [540, 1140], 6: [540, 1080] }; // Mon to Fri 9 to 7, Sat 9 to 6, Sunday closed
  const badge = document.getElementById('open-badge'), h = HOURS[d];
  if (h && m >= h[0] && m < h[1]) { badge.classList.add('is-open'); badge.textContent = 'Open now'; } else badge.textContent = 'Closed now'; // open or not
  document.querySelectorAll('.week tr').forEach(r => { if (r.dataset.days === String(d)) r.classList.add('is-today'); }); // today
})();
