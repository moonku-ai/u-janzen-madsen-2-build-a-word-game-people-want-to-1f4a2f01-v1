// ui.js — renders the Game into the DOM. One job: show the state, nothing else.
// All game rules live in game.js; all input wiring lives in main.js.
import { CONFIG } from './config.js';
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSE, SCREEN_OVER } from './game.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(game, particles) {
    this.game = game;
    this.particles = particles;
    this.tileEls = [];
    this.lastRendered = { score: -1, chain: -1, time: -1, pathLen: -1, msg: '' };
  }

  buildBoard() {
    const board = $('board');
    board.innerHTML = '';
    this.tileEls = [];
    this.game.tiles.forEach((tile, pos) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'tile' + (tile.wild ? ' wild' : '');
      el.dataset.pos = String(pos);
      el.setAttribute('role', 'gridcell');
      el.setAttribute('aria-label', tile.wild ? 'Wild tile' : `Letter ${tile.letter}`);
      el.textContent = tile.letter;
      if (tile.bonus === 'dl') {
        const b = document.createElement('span');
        b.className = 'bonus';
        b.textContent = '2x';
        el.appendChild(b);
      } else if (tile.bonus === 'tw') {
        const b = document.createElement('span');
        b.className = 'bonus';
        b.textContent = '3x';
        el.appendChild(b);
      }
      if (!tile.wild) {
        const v = document.createElement('span');
        v.className = 'val';
        v.textContent = String(CONFIG.letterValues[tile.letter] || 1);
        el.appendChild(v);
      }
      board.appendChild(el);
      this.tileEls.push(el);
    });
    this.particles.resize();
  }

  tileCenter(pos) {
    const el = this.tileEls[pos];
    if (!el) return { x: 0, y: 0 };
    const wrap = $('board-wrap').getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    return { x: rect.left - wrap.left + rect.width / 2, y: rect.top - wrap.top + rect.height / 2 };
  }

  render() {
    const g = this.game;
    // HUD (only touch the DOM when a value changed).
    const time = Math.ceil(g.timeLeft);
    if (time !== this.lastRendered.time) {
      this.lastRendered.time = time;
      $('timer').textContent = `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`;
      $('timer-fill').style.width = `${(g.timeLeft / CONFIG.roundSeconds) * 100}%`;
      $('timer-card').classList.toggle('low', time <= 10);
    }
    if (g.score !== this.lastRendered.score) {
      this.lastRendered.score = g.score;
      $('score').textContent = String(g.score);
      $('score-sub').textContent = `${g.foundWords.length} word${g.foundWords.length === 1 ? '' : 's'} found`;
    }
    if (g.chain !== this.lastRendered.chain) {
      this.lastRendered.chain = g.chain;
      const mult = Math.min(Math.max(g.chain, 1), CONFIG.chainMultiplierCap);
      $('chain').textContent = `${g.chain} · x${mult}`;
      $('chain-sub').textContent = g.chain === 0
        ? 'First word: any start'
        : g.chain >= CONFIG.frenzyChain
          ? 'Frenzy unlocked'
          : `${CONFIG.frenzyChain - g.chain} more to Frenzy`;
      const req = $('required');
      if (g.requiredLetter === null) {
        req.textContent = 'ANY';
        req.classList.add('any');
      } else {
        req.textContent = g.requiredLetter.toUpperCase();
        req.classList.remove('any');
      }
    }
    $('frenzy').classList.toggle('on', g.frenzyActive);
    if (g.frenzyActive) $('frenzy-time').textContent = String(Math.ceil(g.frenzyLeft));

    // Word preview bar.
    const preview = $('word-preview');
    const points = $('points-preview');
    if (g.path.length !== this.lastRendered.pathLen) {
      this.lastRendered.pathLen = g.path.length;
      this.renderPath();
    }
    if (g.path.length === 0) {
      preview.textContent = 'Drag letters to spell a word';
      preview.className = 'empty';
      points.textContent = '';
    } else {
      const pv = g.preview;
      // Show the resolved word (wild tiles filled in) when the path is a word,
      // so the player sees exactly what submitting will play.
      preview.textContent = pv ? pv.word.toUpperCase() : g.currentWord;
      preview.className = pv ? 'valid' : 'invalid';
      points.textContent = pv ? `+${pv.points}` : 'not a word yet';
    }

    // Message line.
    if (g.message !== this.lastRendered.msg) {
      this.lastRendered.msg = g.message;
      const m = $('message');
      m.textContent = g.message;
      m.className = g.messageKind || '';
    }

    // Found-words list.
    const list = $('found-list');
    if (list.dataset.count !== String(g.foundWords.length)) {
      list.dataset.count = String(g.foundWords.length);
      list.innerHTML = '';
      if (g.foundWords.length === 0) {
        const li = document.createElement('li');
        li.className = 'empty';
        li.textContent = 'No words yet. Your first word can start with any letter.';
        list.appendChild(li);
      } else {
        for (const entry of g.foundWords) {
          const li = document.createElement('li');
          const w = document.createElement('span');
          w.textContent = `${entry.word.toUpperCase()}${entry.chain > 1 ? ` (chain ${entry.chain})` : ''}`;
          const p = document.createElement('span');
          p.className = 'pts';
          p.textContent = `+${entry.points}`;
          li.appendChild(w);
          li.appendChild(p);
          list.appendChild(li);
        }
      }
    }

    // Break-chain is only meaningful once a chain exists.
    const breakBtn = $('btn-break');
    if (breakBtn) breakBtn.disabled = g.requiredLetter === null || g.screen !== SCREEN_PLAY;

    // Best score in the header.
    const best = g.loadBest();
    $('best-score').textContent = String(best.score);
    $('best-chain').textContent = String(best.chain);
  }

  renderPath() {
    const path = this.game.path;
    this.tileEls.forEach((el, pos) => {
      const at = path.indexOf(pos);
      el.classList.toggle('selected', at >= 0);
      el.classList.toggle('last', at === path.length - 1 && path.length > 0);
    });
  }

  showScreen(screen) {
    $('screen-title').classList.toggle('open', screen === SCREEN_TITLE);
    $('screen-pause').classList.toggle('open', screen === SCREEN_PAUSE);
    $('screen-over').classList.toggle('open', screen === SCREEN_OVER);
    document.body.style.overflow = screen === SCREEN_PLAY ? '' : '';
    if (screen === SCREEN_OVER) this.renderOver();
  }

  renderOver() {
    const s = this.game.summary();
    $('over-score').textContent = String(s.score);
    $('over-best-word').textContent = s.bestWord ? `${s.bestWord.word.toUpperCase()} (+${s.bestWord.points})` : '—';
    $('over-words-count').textContent = String(s.words);
    $('over-chain').textContent = String(s.bestChain);
    $('over-tagline').textContent = s.newBest
      ? 'New best score! The chain held together.'
      : s.bestChain >= CONFIG.frenzyChain
        ? 'Frenzy reached. The chain held together.'
        : 'Round over. Chain your words to raise the multiplier.';
    const list = $('over-words');
    list.innerHTML = '';
    if (s.foundWords.length === 0) {
      const li = document.createElement('li');
      li.textContent = 'No words this round.';
      list.appendChild(li);
    } else {
      for (const entry of s.foundWords) {
        const li = document.createElement('li');
        li.textContent = `${entry.word.toUpperCase()} +${entry.points}`;
        list.appendChild(li);
      }
    }
  }

  // A tile flash for the hint: light up the first tile of the hinted word's path.
  glowTiles(positions) {
    for (const pos of positions) {
      const el = this.tileEls[pos];
      if (!el) continue;
      el.classList.remove('hint-glow');
      void el.offsetWidth; // restart the animation
      el.classList.add('hint-glow');
    }
  }
}
