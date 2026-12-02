// main.js — boot, input, and the fixed-timestep loop. One rAF loop, nothing else.
import { CONFIG } from './config.js';
import { Game, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSE, SCREEN_OVER } from './game.js';
import { UI } from './ui.js';
import { Particles } from './particles.js';
import { AudioEngine } from './audio.js';
import { stageShot } from './shots.js';
import { dailySeed } from './random.js';

const game = new Game();
const particles = new Particles(document.getElementById('fx'));
const ui = new UI(game, particles);
const audio = new AudioEngine();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const shotSeed = Number.parseInt(params.get('seed') || '', 10) || 20261203;

// ---- screens ---------------------------------------------------------------
function show(screen) {
  game.screen = screen;
  ui.showScreen(screen);
  if (screen === SCREEN_PLAY) audio.startMusic();
  else audio.stopMusic();
  ui.render();
}

function startRound(seed) {
  audio.unlock();
  game.newRound(seed);
  ui.buildBoard();
  show(SCREEN_PLAY);
  audio.play('valid');
}

// ---- game events -> juice --------------------------------------------------
game.on('tile', () => {
  audio.play('tap');
  ui.renderPath();
  ui.render();
});
game.on('word', ({ word, points, path, chain, frenzyStarted }) => {
  audio.play(chain >= 3 ? 'chain' : 'valid');
  const first = ui.tileCenter(path[0]);
  const last = ui.tileCenter(path[path.length - 1]);
  particles.burst(last.x, last.y, chain >= CONFIG.frenzyChain ? '#D97706' : '#15803D', 22);
  particles.floatText(first.x, first.y - 10, `+${points}`, '#D97706');
  if (frenzyStarted) audio.play('chain');
  ui.render();
});
game.on('invalid', () => {
  audio.play('invalid');
  ui.render();
});
game.on('message', () => ui.render());
game.on('hint', (word) => {
  // Light up the hinted word's tiles so the player can trace it.
  import('./board.js').then(({ findPathForWord }) => {
    const path = findPathForWord(word, game.tiles);
    if (path) ui.glowTiles(path);
  });
  ui.render();
});
game.on('round-over', () => {
  audio.play('win');
  show(SCREEN_OVER);
  ui.render();
});

// ---- input: drag across tiles ----------------------------------------------
const boardEl = document.getElementById('board');
let dragging = false;

function tileFromEvent(event) {
  const el = event.target.closest ? event.target.closest('.tile') : null;
  if (!el) return -1;
  return Number.parseInt(el.dataset.pos, 10);
}

function pointerDown(event) {
  if (game.screen !== SCREEN_PLAY) return;
  audio.unlock();
  const pos = tileFromEvent(event);
  if (pos < 0) return;
  dragging = true;
  game.clearPath();
  game.addTile(pos);
  event.preventDefault();
}

function pointerMove(event) {
  if (!dragging || game.screen !== SCREEN_PLAY) return;
  const el = document.elementFromPoint(event.clientX, event.clientY);
  const tile = el && el.closest ? el.closest('.tile') : null;
  if (!tile) return;
  const pos = Number.parseInt(tile.dataset.pos, 10);
  if (game.path[game.path.length - 1] === pos) return;
  if (!game.backtrack(pos)) game.addTile(pos);
}

function pointerUp() {
  if (!dragging) return;
  dragging = false;
  if (game.screen === SCREEN_PLAY && game.path.length >= CONFIG.minWordLength) {
    game.submitPath();
  } else if (game.screen === SCREEN_PLAY) {
    game.clearPath();
    ui.render();
  }
}

boardEl.addEventListener('pointerdown', pointerDown);
window.addEventListener('pointermove', pointerMove);
window.addEventListener('pointerup', pointerUp);
boardEl.addEventListener('pointercancel', () => { dragging = false; });

// ---- input: keyboard --------------------------------------------------------
window.addEventListener('keydown', (event) => {
  if (event.key === 'p' || event.key === 'P') {
    if (game.screen === SCREEN_PLAY) show(SCREEN_PAUSE);
    else if (game.screen === SCREEN_PAUSE) show(SCREEN_PLAY);
    return;
  }
  if (game.screen !== SCREEN_PLAY) {
    if (event.key === 'Enter' && game.screen === SCREEN_TITLE) startRound(dailySeed());
    return;
  }
  if (event.key === 'Enter') {
    game.submitPath();
    ui.render();
    return;
  }
  if (event.key === 'Backspace' || event.key === 'Escape') {
    game.clearPath();
    ui.render();
    return;
  }
  if (/^[a-zA-Z]$/.test(event.key)) {
    // Type a letter: pick a matching touching tile (first match, top-left first).
    const letter = event.key.toLowerCase();
    const last = game.path.length === 0 ? null : game.tiles[game.path[game.path.length - 1]];
    for (let pos = 0; pos < game.tiles.length; pos += 1) {
      const tile = game.tiles[pos];
      if (game.path.includes(pos)) continue;
      if (tile.wild) continue; // wild tiles are picked by dragging, not by typing
      if (tile.letter.toLowerCase() !== letter) continue;
      if (last && !isAdjacentTile(last, tile)) continue;
      game.addTile(pos);
      break;
    }
  }
});

function isAdjacentTile(a, b) {
  return Math.abs(a.row - b.row) <= 1 && Math.abs(a.col - b.col) <= 1 && !(a.row === b.row && a.col === b.col);
}

// ---- buttons ----------------------------------------------------------------
document.getElementById('btn-play').addEventListener('click', () => startRound(dailySeed()));
document.getElementById('btn-howto-close').addEventListener('click', () => startRound(20261203));
document.getElementById('btn-resume').addEventListener('click', () => show(SCREEN_PLAY));
document.getElementById('btn-quit').addEventListener('click', () => show(SCREEN_TITLE));
document.getElementById('btn-again').addEventListener('click', () => startRound(dailySeed()));
document.getElementById('btn-title').addEventListener('click', () => show(SCREEN_TITLE));
document.getElementById('btn-submit').addEventListener('click', () => { audio.unlock(); game.submitPath(); ui.render(); });
document.getElementById('btn-clear').addEventListener('click', () => { game.clearPath(); ui.render(); });
document.getElementById('btn-hint').addEventListener('click', () => { audio.unlock(); game.hint(); });
document.getElementById('btn-break').addEventListener('click', () => { audio.unlock(); game.breakChain(); ui.render(); });

// ---- fixed-timestep loop ------------------------------------------------------
let lastTime = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.25);
  lastTime = now;
  accumulator += dt;
  while (accumulator >= STEP) {
    accumulator -= STEP;
    // The staged ?shot= scenes freeze the clock so the screenshot is stable.
    if (game.screen === SCREEN_PLAY && !game.staged) game.tick(STEP);
    particles.update(STEP);
  }
  ui.render();
  particles.render();
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => particles.resize());

// ---- boot -------------------------------------------------------------------
if (shotName) {
  // Deterministic screenshot scene: build the board FIRST so the word events
  // the autopilot fires during staging can light up real tiles, then play the
  // real rules forward from the same seeded board.
  game.newRound(shotSeed);
  ui.buildBoard();
  const { screen } = stageShot(shotName, game, shotSeed);
  ui.buildBoard();
  ui.showScreen(screen);
  ui.render();
} else {
  // Normal play: a board sits behind the title screen so the first frame is alive.
  game.newRound(dailySeed());
  game.screen = SCREEN_TITLE;
  ui.buildBoard();
  ui.showScreen(SCREEN_TITLE);
}
ui.render();
requestAnimationFrame(frame);
