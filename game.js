// =====================================================================
// NYAN FLAP — game engine
// Sections: sprite · constants · state · physics/collision · render
//           · input · mixtape (random track + live equalizer)
// =====================================================================

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

const W = canvas.width;
const H = canvas.height;
const RAINBOW = ['#ff4d6d', '#ff9f4d', '#ffde59', '#59ff8f', '#4dc9ff', '#b34dff'];

// ---------------------------------------------------------------------
// Pixel-art cat sprite — drawn once on a tiny offscreen canvas per
// animation frame, then scaled up with imageSmoothingEnabled=false
// for a crisp retro look. No external image files needed.
// ---------------------------------------------------------------------
function buildCatSprite(legUp) {
  const pw = 24, ph = 16;
  const off = document.createElement('canvas');
  off.width = pw; off.height = ph;
  const octx = off.getContext('2d');
  const px = (x, y, w, h, color) => { octx.fillStyle = color; octx.fillRect(x, y, w, h); };

  // pop-tart body
  px(1, 5, 15, 7, '#f4c790');
  px(1, 5, 15, 1, '#ff8fc4');
  px(1, 11, 15, 1, '#ff8fc4');
  px(0, 6, 1, 5, '#ff8fc4');
  px(4, 7, 1, 1, RAINBOW[0]);
  px(7, 9, 1, 1, RAINBOW[2]);
  px(10, 7, 1, 1, RAINBOW[4]);
  px(6, 6, 1, 1, RAINBOW[1]);
  px(9, 10, 1, 1, RAINBOW[5]);

  // head + ears
  px(15, 3, 8, 8, '#fff6e8');
  px(15, 2, 2, 2, '#fff6e8');
  px(21, 2, 2, 2, '#fff6e8');
  px(15, 1, 1, 1, '#ffb3d9');
  px(22, 1, 1, 1, '#ffb3d9');

  // face
  px(17, 6, 1, 1, '#1a1a2e');
  px(20, 6, 1, 1, '#1a1a2e');
  px(18, 8, 2, 1, '#ff8fc4');
  px(16, 8, 1, 1, '#ffcfe6');
  px(22, 8, 1, 1, '#ffcfe6');

  // legs (two-frame walk cycle)
  if (legUp) {
    px(3, 12, 2, 3, '#fff6e8');
    px(11, 12, 2, 2, '#fff6e8');
  } else {
    px(3, 12, 2, 2, '#fff6e8');
    px(11, 12, 2, 3, '#fff6e8');
  }
  return off;
}
const CAT_FRAMES = [buildCatSprite(false), buildCatSprite(true)];

// ---------------------------------------------------------------------
// Starfield
// ---------------------------------------------------------------------
const stars = Array.from({ length: 60 }, () => ({
  x: Math.random() * W,
  y: Math.random() * H,
  r: Math.random() * 1.6 + 0.4,
  s: Math.random() * 0.4 + 0.15,
}));

// ---------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------
const GRAVITY = 1400;
const FLAP_VELOCITY = -380;
const PIPE_GAP = 165;
const PIPE_WIDTH = 56;
const PIPE_SPEED = 150;
const PIPE_INTERVAL = 1450;

// ---------------------------------------------------------------------
// State
// ---------------------------------------------------------------------
let state = 'start'; // 'start' | 'playing' | 'over'
let cat, pipes, score, best, lastTime, spawnTimer, animTimer, animFrame, trailWave;

const bestScoreStartEl = document.getElementById('bestScoreStart');
const bestScoreEl = document.getElementById('bestScore');
const finalScoreEl = document.getElementById('finalScore');
const scoreEl = document.getElementById('score');
const hud = document.getElementById('hud');
const startScreen = document.getElementById('startScreen');
const gameOverScreen = document.getElementById('gameOverScreen');

const loadBest = () => Number(localStorage.getItem('nyanFlapBest') || 0);
const saveBest = v => localStorage.setItem('nyanFlapBest', String(v));
best = loadBest();
bestScoreStartEl.textContent = best;

function resetGame() {
  cat = { x: 90, y: H / 2, vy: 0, radius: 10 };
  pipes = [];
  score = 0;
  spawnTimer = 0;
  animTimer = 0;
  animFrame = 0;
  trailWave = 0;
  scoreEl.textContent = '0';
}

function spawnPipe() {
  const margin = 70;
  const gapY = margin + Math.random() * (H - margin * 2 - PIPE_GAP);
  pipes.push({ x: W + PIPE_WIDTH, gapY, passed: false });
}

function startGame() {
  resetGame();
  state = 'playing';
  startScreen.classList.add('hidden');
  gameOverScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  cat.vy = FLAP_VELOCITY;
}

function endGame() {
  state = 'over';
  hud.classList.add('hidden');
  if (score > best) {
    best = score;
    saveBest(best);
  }
  finalScoreEl.textContent = score;
  bestScoreEl.textContent = best;
  gameOverScreen.classList.remove('hidden');
  resetMixtape();
  playRandomTrack();
}

function flap() {
  ensureAudioGraph();
  if (state === 'start') { startGame(); return; }
  if (state === 'playing') cat.vy = FLAP_VELOCITY;
}

// ---------------------------------------------------------------------
// Physics / collision
// ---------------------------------------------------------------------
function update(dt) {
  if (state !== 'playing') return;

  cat.vy += GRAVITY * dt;
  cat.y += cat.vy * dt;

  animTimer += dt;
  if (animTimer > 0.12) { animTimer = 0; animFrame = 1 - animFrame; }
  trailWave += dt;

  spawnTimer += dt * 1000;
  if (spawnTimer >= PIPE_INTERVAL) { spawnTimer = 0; spawnPipe(); }

  for (const p of pipes) {
    p.x -= PIPE_SPEED * dt;
    if (!p.passed && p.x + PIPE_WIDTH < cat.x) {
      p.passed = true;
      score++;
      scoreEl.textContent = score;
    }
  }
  pipes = pipes.filter(p => p.x > -PIPE_WIDTH);

  if (cat.y - cat.radius < 0 || cat.y + cat.radius > H) { endGame(); return; }

  for (const p of pipes) {
    const withinX = cat.x + cat.radius > p.x && cat.x - cat.radius < p.x + PIPE_WIDTH;
    if (withinX) {
      const inGap = cat.y - cat.radius > p.gapY && cat.y + cat.radius < p.gapY + PIPE_GAP;
      if (!inGap) { endGame(); return; }
    }
  }
}

// ---------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------
function draw() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0a0e27');
  grad.addColorStop(1, '#171b3a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  for (const s of stars) {
    const twinkle = 0.5 + 0.5 * Math.sin(trailWave * 2 + s.x);
    ctx.fillStyle = `rgba(253,253,240,${0.3 + twinkle * 0.5})`;
    ctx.fillRect(s.x, s.y, s.r, s.r);
    if (state === 'playing') {
      s.x -= s.s * 30 * (1 / 60);
      if (s.x < 0) s.x = W;
    }
  }

  if (state !== 'start') {
    drawRainbowTrail();
    for (const p of pipes) drawPipe(p);
    drawCat();
  } else {
    const bob = Math.sin(trailWave * 2) * 6;
    ctx.drawImage(CAT_FRAMES[0], W / 2 - 48, H / 2 - 32 + bob, 96, 64);
  }
}

function drawRainbowTrail() {
  const bands = RAINBOW.length;
  const bandH = 26 / bands;
  const trailStartX = Math.max(0, cat.x - 240);
  for (let i = 0; i < bands; i++) {
    const wobble = Math.sin(trailWave * 6 + i) * 2;
    ctx.fillStyle = RAINBOW[i];
    ctx.fillRect(trailStartX, cat.y - 13 + i * bandH + wobble, cat.x - trailStartX, bandH + 1);
  }
}

function drawCat() {
  const frame = CAT_FRAMES[animFrame];
  const drawW = 72, drawH = 48;
  ctx.save();
  const tilt = Math.max(-0.5, Math.min(0.9, cat.vy / 600));
  ctx.translate(cat.x, cat.y);
  ctx.rotate(tilt * 0.4);
  ctx.drawImage(frame, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function drawPipe(p) {
  const topH = p.gapY;
  const botY = p.gapY + PIPE_GAP;
  const botH = H - botY;
  drawPipeSegment(p.x, 0, PIPE_WIDTH, topH, true);
  drawPipeSegment(p.x, botY, PIPE_WIDTH, botH, false);
}

function drawPipeSegment(x, y, w, h, capAtBottom) {
  const bodyGrad = ctx.createLinearGradient(x, 0, x + w, 0);
  bodyGrad.addColorStop(0, '#2e2470');
  bodyGrad.addColorStop(0.5, '#4a3aad');
  bodyGrad.addColorStop(1, '#2e2470');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(x, y, w, h);

  const capH = 14;
  const capY = capAtBottom ? y + h - capH : y;
  const stripeW = w / RAINBOW.length;
  for (let i = 0; i < RAINBOW.length; i++) {
    ctx.fillStyle = RAINBOW[i];
    ctx.fillRect(x + i * stripeW, capY, stripeW + 1, capH);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
}

// ---------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------
function loop(t) {
  if (!lastTime) lastTime = t;
  const dt = Math.min(0.033, (t - lastTime) / 1000);
  lastTime = t;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------
function handleKeydown(e) {
  if (e.code !== 'Space') return;
  e.preventDefault();
  flap();
}
document.getElementById('startBtn').addEventListener('click', flap);
canvas.addEventListener('pointerdown', flap);
window.addEventListener('keydown', handleKeydown);
document.getElementById('restartBtn').addEventListener('click', () => {
  gameOverScreen.classList.add('hidden');
  resetMixtape();
  startGame();
});

// =====================================================================
// MIXTAPE — random track on game-over + live audio-reactive equalizer
// =====================================================================
const bgm = document.getElementById('bgm');
const playBtn = document.getElementById('playBtn');
const shuffleBtn = document.getElementById('shuffleBtn');
const nowPlayingTrack = document.getElementById('nowPlayingTrack');
const nowPlayingArtist = document.getElementById('nowPlayingArtist');
const progressFill = document.getElementById('progressFill');
const reelL = document.getElementById('reelL');
const reelR = document.getElementById('reelR');
const eqWindow = document.getElementById('eqWindow');

const BAR_COUNT = 28;
for (let i = 0; i < BAR_COUNT; i++) {
  const bar = document.createElement('div');
  bar.className = 'eq-bar';
  bar.style.height = '3px';
  eqWindow.appendChild(bar);
}
const eqBars = eqWindow.querySelectorAll('.eq-bar');

let lastTrackIndex = -1;
let audioCtx = null;
let analyser = null;
let freqData = null;
let eqRAF = null;

// Must be created from a real user gesture (the first flap) to satisfy
// browser autoplay/audio policies.
function ensureAudioGraph() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const source = audioCtx.createMediaElementSource(bgm);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 64;
  freqData = new Uint8Array(analyser.frequencyBinCount);
  source.connect(analyser);
  analyser.connect(audioCtx.destination);
}

function pickRandomTrack() {
  if (!TRACKS.length) return null;
  let idx = Math.floor(Math.random() * TRACKS.length);
  if (TRACKS.length > 1) {
    while (idx === lastTrackIndex) idx = Math.floor(Math.random() * TRACKS.length);
  }
  lastTrackIndex = idx;
  return TRACKS[idx];
}

function playRandomTrack() {
  const track = pickRandomTrack();
  if (!track) return;
  nowPlayingTrack.textContent = track.title;
  nowPlayingArtist.textContent = track.artist;
  bgm.src = track.src;
  bgm.currentTime = 0;

  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();

  bgm.play().then(() => {
    playBtn.textContent = '⏸ PAUSE';
    reelL.classList.add('spin');
    reelR.classList.add('spin');
    runEqualizer();
  }).catch(() => {
    playBtn.textContent = '▶ PLAY';
    nowPlayingArtist.textContent = 'tap play — add mp3s to assets/audio/';
  });
}

function runEqualizer() {
  if (eqRAF) cancelAnimationFrame(eqRAF);
  const step = () => {
    if (analyser) {
      analyser.getByteFrequencyData(freqData);
      const chunk = Math.floor(freqData.length / BAR_COUNT) || 1;
      eqBars.forEach((bar, i) => {
        const v = freqData[i * chunk] || 0;
        bar.style.height = `${Math.max(3, (v / 255) * 66)}px`;
      });
    }
    if (bgm.duration) {
      progressFill.style.width = `${Math.min(100, (bgm.currentTime / bgm.duration) * 100)}%`;
    }
    if (!bgm.paused) eqRAF = requestAnimationFrame(step);
  };
  step();
}

function resetMixtape() {
  bgm.pause();
  playBtn.textContent = '▶ PLAY';
  reelL.classList.remove('spin');
  reelR.classList.remove('spin');
  progressFill.style.width = '0%';
  nowPlayingTrack.textContent = '—';
  nowPlayingArtist.textContent = '—';
  eqBars.forEach(bar => (bar.style.height = '3px'));
  if (eqRAF) cancelAnimationFrame(eqRAF);
}

playBtn.addEventListener('click', () => {
  ensureAudioGraph();
  if (bgm.paused) {
    if (!bgm.src) { playRandomTrack(); return; }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    bgm.play();
    playBtn.textContent = '⏸ PAUSE';
    reelL.classList.add('spin');
    reelR.classList.add('spin');
    runEqualizer();
  } else {
    bgm.pause();
    playBtn.textContent = '▶ PLAY';
    reelL.classList.remove('spin');
    reelR.classList.remove('spin');
  }
});

shuffleBtn.addEventListener('click', () => {
  ensureAudioGraph();
  playRandomTrack();
});

bgm.addEventListener('ended', () => {
  playBtn.textContent = '▶ PLAY';
  reelL.classList.remove('spin');
  reelR.classList.remove('spin');
});

// ---------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------
resetGame();
requestAnimationFrame(loop);
