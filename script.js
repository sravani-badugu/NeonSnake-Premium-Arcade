/* ================================================================
   NeonSnake — script.js
   Clean, modular JavaScript with full comments
   ================================================================ */

'use strict';

/* ----------------------------------------------------------------
   1. CONSTANTS & CONFIG
   ---------------------------------------------------------------- */
const GRID        = 20;          // cells per row/column
const BASE_SPEED  = 150;         // ms per tick at level 1
const MIN_SPEED   = 55;          // fastest tick in ms
const SPEED_STEP  = 8;           // ms reduction per level
const SCORE_PER_FOOD   = 10;
const LEVEL_UP_SCORE   = 50;     // score needed per level-up
const PARTICLE_COUNT   = 18;     // particles per food eat

/* ----------------------------------------------------------------
   2. DOM REFERENCES
   ---------------------------------------------------------------- */
const canvas        = document.getElementById('gameCanvas');
const ctx           = canvas.getContext('2d');
const bgCanvas      = document.getElementById('bgCanvas');
const bgCtx         = bgCanvas.getContext('2d');
const pContainer    = document.getElementById('particleContainer');

const scoreEl       = document.getElementById('scoreDisplay');
const highScoreEl   = document.getElementById('highScoreDisplay');
const levelEl       = document.getElementById('levelDisplay');
const startHighEl   = document.getElementById('startHighScore');

const startScreen   = document.getElementById('startScreen');
const pauseScreen   = document.getElementById('pauseScreen');
const gameOverScreen= document.getElementById('gameOverScreen');

const startBtn      = document.getElementById('startBtn');
const resumeBtn     = document.getElementById('resumeBtn');
const restartBtn    = document.getElementById('restartBtn');
const pauseRestartBtn=document.getElementById('pauseRestartBtn');
const menuBtn       = document.getElementById('menuBtn');
const pauseBtn      = document.getElementById('pauseBtn');
const muteBtn       = document.getElementById('muteBtn');

const finalScoreEl  = document.getElementById('finalScore');
const finalHighEl   = document.getElementById('finalHigh');
const finalLevelEl  = document.getElementById('finalLevel');
const finalLengthEl = document.getElementById('finalLength');
const newRecordEl   = document.getElementById('newRecord');

const touchControls = document.getElementById('touchControls');
const touchHint     = document.getElementById('touchHint');

/* ----------------------------------------------------------------
   3. GAME STATE
   ---------------------------------------------------------------- */
let snake, dir, nextDir, food, score, highScore, level,
    gameLoop, running, paused, muted, gameStarted, cellSize;

/* ----------------------------------------------------------------
   4. AUDIO ENGINE  (Web Audio API — no external files needed)
   ---------------------------------------------------------------- */
let audioCtx = null;

/** Lazily create AudioContext on first user gesture */
function getAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

/**
 * Plays a synthesised tone burst.
 * @param {number} freq  - frequency in Hz
 * @param {string} type  - oscillator waveform type
 * @param {number} dur   - duration in seconds
 * @param {number} vol   - volume 0-1
 * @param {number} [freqEnd] - optional end frequency for sweep
 */
function playTone(freq, type, dur, vol, freqEnd) {
  if (muted) return;
  try {
    const ac  = getAudio();
    const osc = ac.createOscillator();
    const gain= ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (freqEnd !== undefined)
      osc.frequency.exponentialRampToValueAtTime(freqEnd, ac.currentTime + dur);
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    osc.start(ac.currentTime);
    osc.stop(ac.currentTime + dur);
  } catch(e) {}
}

const SFX = {
  eat:    () => { playTone(440,'sine',.08,.25,880); playTone(660,'square',.06,.1); },
  die:    () => { playTone(220,'sawtooth',.4,.3,55); playTone(110,'square',.5,.2); },
  move:   () => { playTone(180,'sine',.03,.04); },
  levelUp:() => {
    [523,659,784,1047].forEach((f,i)=>
      setTimeout(()=>playTone(f,'sine',.15,.2),i*80));
  },
  pause:  () => { playTone(330,'sine',.1,.15); },
  start:  () => { playTone(440,'sine',.08,.2,880); },
};

/* ----------------------------------------------------------------
   5. BACKGROUND AUDIO  (looping ambient synth)
   ---------------------------------------------------------------- */
let bgNodes = [];

function startBgMusic() {
  if (muted || bgNodes.length) return;
  try {
    const ac = getAudio();
    const notes = [65.41, 82.41, 98, 130.81]; // C2 E2 G2 C3
    notes.forEach(freq => {
      const osc  = ac.createOscillator();
      const gain = ac.createGain();
      const filt = ac.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = 400;
      osc.connect(gain); gain.connect(filt); filt.connect(ac.destination);
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.value = 0.018;
      osc.start();
      bgNodes.push(osc, gain);
    });
  } catch(e) {}
}

function stopBgMusic() {
  bgNodes.forEach(n => { try { n.stop && n.stop(); n.disconnect && n.disconnect(); } catch(e){} });
  bgNodes = [];
}

/* ----------------------------------------------------------------
   6. CANVAS SIZING — keeps canvas square & pixel-perfect
   ---------------------------------------------------------------- */
function resizeCanvas() {
  const wrapper = canvas.parentElement;
  const size    = wrapper.clientWidth;
  canvas.width  = size;
  canvas.height = size;
  cellSize      = size / GRID;

  // Background canvas matches viewport
  bgCanvas.width  = window.innerWidth;
  bgCanvas.height = window.innerHeight;
}

/* ----------------------------------------------------------------
   7. BACKGROUND CANVAS ANIMATION (floating orbs)
   ---------------------------------------------------------------- */
const orbs = Array.from({length: 6}, () => ({
  x: Math.random(), y: Math.random(),
  r: 80 + Math.random() * 120,
  vx: (Math.random() - 0.5) * 0.0003,
  vy: (Math.random() - 0.5) * 0.0003,
  hue: [160, 200, 280, 320][Math.floor(Math.random() * 4)],
}));

function animateBg() {
  const w = bgCanvas.width, h = bgCanvas.height;
  bgCtx.clearRect(0, 0, w, h);
  orbs.forEach(o => {
    o.x += o.vx; o.y += o.vy;
    if (o.x < 0 || o.x > 1) o.vx *= -1;
    if (o.y < 0 || o.y > 1) o.vy *= -1;
    const grd = bgCtx.createRadialGradient(
      o.x*w, o.y*h, 0, o.x*w, o.y*h, o.r
    );
    grd.addColorStop(0, `hsla(${o.hue},100%,60%,0.18)`);
    grd.addColorStop(1, 'transparent');
    bgCtx.fillStyle = grd;
    bgCtx.beginPath();
    bgCtx.arc(o.x*w, o.y*h, o.r, 0, Math.PI * 2);
    bgCtx.fill();
  });
  requestAnimationFrame(animateBg);
}

/* ----------------------------------------------------------------
   8. PARTICLE EFFECTS
   ---------------------------------------------------------------- */
/**
 * Spawns CSS particle divs at (px, py) canvas-relative coords.
 * Uses absolute positioning relative to #particleContainer.
 */
function spawnParticles(canvasX, canvasY) {
  const rect   = canvas.getBoundingClientRect();
  const absX   = rect.left + canvasX;
  const absY   = rect.top  + canvasY;
  const colors = ['#00ffb3','#00e5ff','#ff007a','#ffe600','#bd00ff'];

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const el  = document.createElement('div');
    el.className = 'particle';
    const angle  = (Math.PI * 2 / PARTICLE_COUNT) * i + Math.random() * 0.5;
    const dist   = 30 + Math.random() * 70;
    const size   = 4 + Math.random() * 7;
    const color  = colors[Math.floor(Math.random() * colors.length)];
    const dur    = 0.5 + Math.random() * 0.6;

    el.style.cssText = `
      left:${absX}px; top:${absY}px;
      width:${size}px; height:${size}px;
      background:${color};
      box-shadow:0 0 6px ${color};
      --tx:${Math.cos(angle)*dist}px;
      --ty:${Math.sin(angle)*dist}px;
      --dur:${dur}s;
    `;
    pContainer.appendChild(el);
    setTimeout(() => el.remove(), dur * 1000);
  }
}

/* ----------------------------------------------------------------
   9. SCORE UTILITIES
   ---------------------------------------------------------------- */
function loadHighScore() {
  return parseInt(localStorage.getItem('neonsnake_high') || '0', 10);
}
function saveHighScore(val) {
  localStorage.setItem('neonsnake_high', val);
}

/** Animate score digit bump */
function bumpEl(el) {
  el.classList.remove('bump');
  void el.offsetWidth; // reflow
  el.classList.add('bump');
  setTimeout(() => el.classList.remove('bump'), 300);
}

function updateHUD() {
  scoreEl.textContent    = score;
  highScoreEl.textContent= highScore;
  levelEl.textContent    = level;
}

/* ----------------------------------------------------------------
   10. FOOD GENERATION
   ---------------------------------------------------------------- */
/** Returns a random grid cell not occupied by the snake */
function randomFood() {
  let pos;
  do {
    pos = {
      x: Math.floor(Math.random() * GRID),
      y: Math.floor(Math.random() * GRID),
    };
  } while (snake.some(s => s.x === pos.x && s.y === pos.y));
  return pos;
}

/* ----------------------------------------------------------------
   11. GAME INITIALISATION
   ---------------------------------------------------------------- */
function initGame() {
  // Place snake in the center, 3 segments long, facing right
  const mid = Math.floor(GRID / 2);
  snake   = [{x:mid,y:mid},{x:mid-1,y:mid},{x:mid-2,y:mid}];
  dir     = {x:1, y:0};
  nextDir = {x:1, y:0};
  food    = randomFood();
  score   = 0;
  level   = 1;
  highScore = loadHighScore();
  running = false;
  paused  = false;
  updateHUD();
}

/* ----------------------------------------------------------------
   12. GAME TICK  (called every N ms by setInterval)
   ---------------------------------------------------------------- */
function tick() {
  if (paused || !running) return;

  // Apply buffered direction
  dir = { ...nextDir };

  // Compute new head position
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  // ---- Collision: walls ----
  if (head.x < 0 || head.x >= GRID || head.y < 0 || head.y >= GRID) {
    endGame(); return;
  }

  // ---- Collision: self (skip tail as it will move) ----
  if (snake.slice(0, -1).some(s => s.x === head.x && s.y === head.y)) {
    endGame(); return;
  }

  // Add new head
  snake.unshift(head);

  // ---- Food eaten? ----
  if (head.x === food.x && head.y === food.y) {
    score += SCORE_PER_FOOD;
    if (score > highScore) { highScore = score; saveHighScore(highScore); }

    // Particles at food canvas position
    const fx = (food.x + 0.5) * cellSize;
    const fy = (food.y + 0.5) * cellSize;
    spawnParticles(fx, fy);

    SFX.eat();
    bumpEl(scoreEl);
    updateHUD();

    // Level up every LEVEL_UP_SCORE points
    const newLevel = Math.floor(score / LEVEL_UP_SCORE) + 1;
    if (newLevel > level) {
      level = newLevel;
      SFX.levelUp();
      bumpEl(levelEl);
      updateHUD();
      // Restart loop with new speed
      restartLoop();
    }

    food = randomFood();
    // Don't remove tail (snake grows)
  } else {
    snake.pop(); // remove tail
  }

  drawFrame();
}

/** Calculates interval from current level */
function getSpeed() {
  return Math.max(MIN_SPEED, BASE_SPEED - (level - 1) * SPEED_STEP);
}

function restartLoop() {
  clearInterval(gameLoop);
  gameLoop = setInterval(tick, getSpeed());
}

/* ----------------------------------------------------------------
   13. RENDERER
   ---------------------------------------------------------------- */

/** Main draw function — called every tick */
function drawFrame() {
  const W = canvas.width;
  ctx.clearRect(0, 0, W, W);

  drawGrid();
  drawFood();
  drawSnake();
}

/** Subtle grid lines */
function drawGrid() {
  ctx.strokeStyle = 'rgba(0,255,179,0.05)';
  ctx.lineWidth   = 0.5;
  for (let i = 0; i <= GRID; i++) {
    const p = i * cellSize;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, canvas.height); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(canvas.width, p); ctx.stroke();
  }
}

/** Draws the food orb with pulsing glow */
function drawFood() {
  const t   = Date.now() / 600;
  const pulse = 0.08 * Math.sin(t * Math.PI * 2);
  const cx  = (food.x + 0.5) * cellSize;
  const cy  = (food.y + 0.5) * cellSize;
  const r   = cellSize * (0.35 + pulse);

  // Outer glow
  const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.5);
  grd.addColorStop(0, 'rgba(255,0,122,0.55)');
  grd.addColorStop(1, 'transparent');
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Core orb
  const core = ctx.createRadialGradient(cx - r*0.3, cy - r*0.3, 0, cx, cy, r);
  core.addColorStop(0, '#ff80c0');
  core.addColorStop(0.6, '#ff007a');
  core.addColorStop(1, '#7a003c');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Draws snake segments with neon glow */
function drawSnake() {
  const pad = cellSize * 0.08;

  snake.forEach((seg, i) => {
    const x = seg.x * cellSize + pad;
    const y = seg.y * cellSize + pad;
    const s = cellSize - pad * 2;
    const r = cellSize * 0.22;

    // Glow
    const alpha = i === 0 ? 0.5 : Math.max(0.08, 0.3 - i * 0.01);
    ctx.shadowColor = i === 0 ? '#00ffb3' : '#00c89a';
    ctx.shadowBlur  = i === 0 ? 18 : 8;

    // Gradient fill: head is brighter
    const grad = ctx.createLinearGradient(x, y, x + s, y + s);
    if (i === 0) {
      grad.addColorStop(0, '#00ffb3');
      grad.addColorStop(1, '#00c6e0');
    } else {
      const bright = Math.max(0.35, 1 - i * 0.03);
      grad.addColorStop(0, `rgba(0,${Math.floor(200*bright)},${Math.floor(150*bright)},0.95)`);
      grad.addColorStop(1, `rgba(0,${Math.floor(160*bright)},${Math.floor(180*bright)},0.95)`);
    }

    ctx.fillStyle = grad;
    roundRect(ctx, x, y, s, s, r);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Eyes on head
    if (i === 0) drawEyes(seg);
  });
}

/** Draws two glowing eyes on the snake head based on direction */
function drawEyes(head) {
  const cx = head.x * cellSize + cellSize / 2;
  const cy = head.y * cellSize + cellSize / 2;
  const offset = cellSize * 0.18;
  const eyeR   = cellSize * 0.1;

  let positions = [];
  if (dir.x === 1)       positions = [{x:cx+offset,y:cy-offset},{x:cx+offset,y:cy+offset}];
  else if (dir.x === -1) positions = [{x:cx-offset,y:cy-offset},{x:cx-offset,y:cy+offset}];
  else if (dir.y === -1) positions = [{x:cx-offset,y:cy-offset},{x:cx+offset,y:cy-offset}];
  else                   positions = [{x:cx-offset,y:cy+offset},{x:cx+offset,y:cy+offset}];

  positions.forEach(p => {
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.arc(p.x, p.y, eyeR, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#050510';
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(p.x + dir.x*eyeR*0.3, p.y + dir.y*eyeR*0.3, eyeR*0.5, 0, Math.PI*2); ctx.fill();
  });
  ctx.shadowBlur = 0;
}

/** Polyfill-safe rounded rectangle */
function roundRect(c, x, y, w, h, r) {
  if (c.roundRect) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  else {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y); c.arcTo(x+w, y, x+w, y+r, r);
    c.lineTo(x + w, y + h - r); c.arcTo(x+w, y+h, x+w-r, y+h, r);
    c.lineTo(x + r, y + h); c.arcTo(x, y+h, x, y+h-r, r);
    c.lineTo(x, y + r); c.arcTo(x, y, x+r, y, r);
    c.closePath();
  }
}

/* ----------------------------------------------------------------
   14. GAME FLOW CONTROLS
   ---------------------------------------------------------------- */
function startGame() {
  initGame();
  showScreen(null);
  running = true;
  pauseBtn.disabled = false;
  startBgMusic();
  SFX.start();
  drawFrame();
  restartLoop();
  gameStarted = true;
}

function pauseGame() {
  if (!running || !gameStarted) return;
  paused = !paused;
  if (paused) {
    SFX.pause();
    pauseBtn.textContent = '▶';
    pauseBtn.setAttribute('aria-label','Resume game');
    showScreen('pause');
    stopBgMusic();
  } else {
    pauseBtn.textContent = '⏸';
    pauseBtn.setAttribute('aria-label','Pause game');
    showScreen(null);
    startBgMusic();
    SFX.start();
    drawFrame();
  }
}

function endGame() {
  running = false;
  paused  = false;
  clearInterval(gameLoop);
  stopBgMusic();
  SFX.die();
  pauseBtn.disabled = true;
  pauseBtn.textContent = '⏸';

  // Fill result screen
  finalScoreEl.textContent  = score;
  finalHighEl.textContent   = highScore;
  finalLevelEl.textContent  = level;
  finalLengthEl.textContent = snake.length;
  newRecordEl.classList.toggle('hidden', score < highScore || score === 0);

  // Flash canvas red briefly
  flashCanvas();
  setTimeout(() => showScreen('gameover'), 600);
}

function showScreen(name) {
  startScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  gameOverScreen.classList.add('hidden');
  if (name === 'start')    startScreen.classList.remove('hidden');
  if (name === 'pause')    pauseScreen.classList.remove('hidden');
  if (name === 'gameover') gameOverScreen.classList.remove('hidden');
}

/** Brief red flash on death */
function flashCanvas() {
  let frames = 0;
  const flash = () => {
    if (frames++ > 10) return;
    ctx.fillStyle = `rgba(255,0,60,${0.3 - frames*0.025})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    requestAnimationFrame(flash);
  };
  flash();
}

/* ----------------------------------------------------------------
   15. INPUT HANDLING
   ---------------------------------------------------------------- */
const KEY_MAP = {
  ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right',
  w:'up', s:'down', a:'left', d:'right',
  W:'up', S:'down', A:'left', D:'right',
};
const DIR_MAP = {
  up:   {x:0, y:-1}, down: {x:0, y:1},
  left: {x:-1,y:0},  right:{x:1, y:0},
};

document.addEventListener('keydown', e => {
  const mapped = KEY_MAP[e.key];
  if (mapped) {
    e.preventDefault();
    if (!running && !gameStarted) { startGame(); return; }
    if (!running) return;
    const d = DIR_MAP[mapped];
    // Prevent reversing into self
    if (d.x !== -dir.x || d.y !== -dir.y) nextDir = d;
    return;
  }
  if (e.key === 'p' || e.key === 'P') { pauseGame(); return; }
  if (e.key === 'm' || e.key === 'M') { toggleMute(); }
  if (e.key === 'Escape' && paused)   { pauseGame(); }
});

/* ----------------------------------------------------------------
   16. TOUCH / SWIPE SUPPORT
   ---------------------------------------------------------------- */
let touchStartX = 0, touchStartY = 0;

canvas.addEventListener('touchstart', e => {
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  e.preventDefault();
}, { passive: false });

canvas.addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  const threshold = 15;
  if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
  let d;
  if (Math.abs(dx) > Math.abs(dy)) d = dx > 0 ? DIR_MAP.right : DIR_MAP.left;
  else                               d = dy > 0 ? DIR_MAP.down  : DIR_MAP.up;
  if (!running && !gameStarted) { startGame(); return; }
  if (!running) return;
  if (d.x !== -dir.x || d.y !== -dir.y) nextDir = d;
  e.preventDefault();
}, { passive: false });

/* D-Pad buttons */
function bindDpad(id, direction) {
  const btn = document.getElementById(id);
  ['touchstart','mousedown'].forEach(ev =>
    btn.addEventListener(ev, e => {
      e.preventDefault();
      if (!running) return;
      const d = DIR_MAP[direction];
      if (d.x !== -dir.x || d.y !== -dir.y) nextDir = d;
    }, { passive: false })
  );
}
bindDpad('dpadUp',    'up');
bindDpad('dpadDown',  'down');
bindDpad('dpadLeft',  'left');
bindDpad('dpadRight', 'right');

/* Detect touch device — show D-pad & touch hint */
function detectTouch() {
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouch) {
    touchControls.classList.add('visible');
    if (touchHint) touchHint.style.display = 'block';
  }
}

/* ----------------------------------------------------------------
   17. UI BUTTON EVENTS
   ---------------------------------------------------------------- */
startBtn.addEventListener('click', startGame);

resumeBtn.addEventListener('click', () => {
  if (paused) pauseGame();
});

pauseBtn.addEventListener('click', pauseGame);

[restartBtn, pauseRestartBtn].forEach(btn =>
  btn.addEventListener('click', startGame)
);

menuBtn.addEventListener('click', () => {
  clearInterval(gameLoop);
  stopBgMusic();
  running = false; paused = false; gameStarted = false;
  pauseBtn.disabled = true;
  highScore = loadHighScore();
  startHighEl.textContent = highScore;
  highScoreEl.textContent = highScore;
  showScreen('start');
});

muteBtn.addEventListener('click', toggleMute);

function toggleMute() {
  muted = !muted;
  muteBtn.textContent = muted ? '🔇' : '🔊';
  muteBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  if (muted) stopBgMusic();
  else if (running && !paused) startBgMusic();
}

/* ----------------------------------------------------------------
   18. RESIZE HANDLER
   ---------------------------------------------------------------- */
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    resizeCanvas();
    if (!running) drawStartFrame();
    else drawFrame();
  }, 100);
});

/* ----------------------------------------------------------------
   19. IDLE DRAW (shows a static frame before game starts)
   ---------------------------------------------------------------- */
function drawStartFrame() {
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();
  // Subtle ghost snake in the background
  const mid = Math.floor(GRID / 2);
  const ghost = [{x:mid,y:mid},{x:mid-1,y:mid},{x:mid-2,y:mid}];
  ghost.forEach((seg, i) => {
    ctx.globalAlpha = 0.15 - i * 0.04;
    ctx.fillStyle = '#00ffb3';
    roundRect(ctx, seg.x*cellSize+2, seg.y*cellSize+2, cellSize-4, cellSize-4, 4);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

/* ----------------------------------------------------------------
   20. INIT ON LOAD
   ---------------------------------------------------------------- */
function boot() {
  resizeCanvas();
  detectTouch();
  animateBg();

  // Load persisted high score
  highScore = loadHighScore();
  startHighEl.textContent = highScore;
  highScoreEl.textContent = highScore;

  muted       = false;
  gameStarted = false;

  drawStartFrame();
  showScreen('start');
}

boot();
