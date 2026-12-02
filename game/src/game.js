// LEXICHAIN rules: chain words, beat the clock.
// State machine: TITLE -> PLAY <-> PAUSE -> OVER. One object owns the round's truth;
// ui.js renders it, main.js feeds it input.
import { CONFIG } from './config.js';
import { generateBoard, scoreWord, findAllWords, isAdjacent } from './board.js';
import { isWord } from './words.js';
import { mulberry32, dailySeed } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSE = 'pause';
export const SCREEN_OVER = 'over';

// Resolve the word a dragged path spells. A wild tile (★) fills in whatever letter
// makes a real word. When a chain letter is required, a completion that starts
// with it wins over any other completion: the wild fills the letter the chain
// needs, never a letter that breaks it. Without a required letter the first
// alphabetical completion wins (deterministic).
export function resolvePathWord(path, tiles, requiredLetter = null) {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const wilds = path.filter((pos) => tiles[pos].wild);
  if (wilds.length === 0) {
    const word = path.map((pos) => tiles[pos].letter.toLowerCase()).join('');
    return isWord(word) ? word : null;
  }
  if (wilds.length > 2) return null;
  const base = path.map((pos) => (tiles[pos].wild ? null : tiles[pos].letter.toLowerCase()));
  const completions = [];
  function attempt(slot, current) {
    if (slot === wilds.length) {
      const word = current.join('');
      if (isWord(word)) completions.push(word);
      return;
    }
    for (const ch of letters) {
      const next = [...current];
      let seen = 0;
      for (let i = 0; i < next.length; i += 1) {
        if (next[i] === null) {
          if (seen === slot) next[i] = ch;
          seen += 1;
        }
      }
      attempt(slot + 1, next);
    }
  }
  attempt(0, base);
  if (completions.length === 0) return null;
  if (requiredLetter) {
    const chained = completions.find((w) => w[0] === requiredLetter);
    if (chained) return chained;
  }
  return completions[0];
}

export function chainMultiplier(chain) {
  return Math.min(Math.max(chain, 1), CONFIG.chainMultiplierCap);
}

export class Game {
  constructor() {
    this.screen = SCREEN_TITLE;
    this.seed = dailySeed();
    this.tiles = [];
    this.findable = 0;
    this.path = []; // tile indexes, in drag order
    this.usedWords = new Set();
    this.foundWords = []; // { word, points, chain }
    this.score = 0;
    this.chain = 0; // consecutive chained words
    this.bestChain = 0;
    this.requiredLetter = null; // next word must start with this (null = any)
    this.timeLeft = CONFIG.roundSeconds;
    this.frenzyLeft = 0;
    this.bestWord = null;
    this.message = '';
    this.messageKind = '';
    this.hintWord = null;
    this.listeners = new Map();
    this.newBest = false;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(fn);
  }

  emit(event, data) {
    for (const fn of this.listeners.get(event) || []) fn(data);
  }

  newRound(seed = dailySeed()) {
    this.seed = seed;
    const rng = mulberry32(seed);
    const { tiles, findable } = generateBoard(rng);
    this.tiles = tiles;
    this.findable = findable;
    this.path = [];
    this.usedWords = new Set();
    this.foundWords = [];
    this.score = 0;
    this.chain = 0;
    this.bestChain = 0;
    this.requiredLetter = null;
    this.timeLeft = CONFIG.roundSeconds;
    this.frenzyLeft = 0;
    this.bestWord = null;
    this.message = '';
    this.messageKind = '';
    this.hintWord = null;
    this.screen = SCREEN_PLAY;
    this.emit('round-start');
  }

  get frenzyActive() {
    return this.frenzyLeft > 0;
  }

  get currentWord() {
    if (this.path.length === 0) return '';
    return this.path.map((pos) => (this.tiles[pos].wild ? '★' : this.tiles[pos].letter)).join('');
  }

  // Current path's live score preview (null when the path spells no word yet).
  get preview() {
    if (this.path.length < CONFIG.minWordLength) return null;
    const word = resolvePathWord(this.path, this.tiles, this.requiredLetter);
    if (!word) return null;
    const scored = scoreWord(this.path, this.tiles, chainMultiplier(this.chain + 1), this.frenzyActive, word);
    return { word, points: scored.points };
  }

  canAddTile(pos) {
    if (this.screen !== SCREEN_PLAY) return false;
    if (this.path.includes(pos)) return false;
    if (this.path.length === 0) return true;
    const last = this.tiles[this.path[this.path.length - 1]];
    return isAdjacent(last, this.tiles[pos]);
  }

  addTile(pos) {
    if (!this.canAddTile(pos)) return false;
    this.path.push(pos);
    this.emit('tile', pos);
    return true;
  }

  // Dragging back over the previous tile undoes the last step (Boggle-style backtrack).
  backtrack(pos) {
    if (this.path.length >= 2 && this.path[this.path.length - 2] === pos) {
      this.path.pop();
      this.emit('tile', pos);
      return true;
    }
    return false;
  }

  clearPath() {
    this.path = [];
  }

  // Chain rule: after the first word, the next word must start with the previous
  // word's last letter. Returns the reason a word cannot be submitted, or null.
  chainBlock(word) {
    if (this.requiredLetter === null) return null;
    if (word[0] !== this.requiredLetter) {
      return `Chain broken: the next word must start with ${this.requiredLetter.toUpperCase()}`;
    }
    return null;
  }

  submitPath() {
    if (this.screen !== SCREEN_PLAY) return { ok: false };
    if (this.path.length < CONFIG.minWordLength) {
      this.setMessage(`Words need at least ${CONFIG.minWordLength} letters`, 'bad');
      this.emit('invalid', { reason: 'short' });
      this.clearPath();
      return { ok: false, reason: 'short' };
    }
    const word = resolvePathWord(this.path, this.tiles, this.requiredLetter);
    if (!word) {
      this.setMessage(`"${this.currentWord}" is not a word`, 'bad');
      this.emit('invalid', { reason: 'not-word' });
      this.clearPath();
      return { ok: false, reason: 'not-word' };
    }
    const block = this.chainBlock(word);
    if (block) {
      this.setMessage(block, 'bad');
      this.emit('invalid', { reason: 'chain' });
      this.clearPath();
      return { ok: false, reason: 'chain' };
    }
    if (this.usedWords.has(word)) {
      this.setMessage(`"${word.toUpperCase()}" already used`, 'bad');
      this.emit('invalid', { reason: 'used' });
      this.clearPath();
      return { ok: false, reason: 'used' };
    }
    const wasFirst = this.requiredLetter === null;
    const nextChain = wasFirst ? 1 : this.chain + 1;
    const mult = chainMultiplier(nextChain);
    const scored = scoreWord(this.path, this.tiles, mult, this.frenzyActive, word);
    this.score += scored.points;
    this.chain = nextChain;
    this.bestChain = Math.max(this.bestChain, this.chain);
    this.usedWords.add(word);
    this.foundWords.unshift({ word, points: scored.points, chain: this.chain });
    if (!this.bestWord || scored.points > this.bestWord.points) {
      this.bestWord = { word, points: scored.points };
    }
    const lastLetter = word[word.length - 1];
    this.requiredLetter = lastLetter;
    const frenzyStarted = !this.frenzyActive && this.chain >= CONFIG.frenzyChain;
    if (frenzyStarted) this.frenzyLeft = CONFIG.frenzySeconds;
    this.setMessage(
      `+${scored.points} ${word.toUpperCase()}${mult > 1 ? `  x${mult} chain` : ''}${this.frenzyActive ? '  FRENZY x2' : ''}`,
      'good',
    );
    this.emit('word', { word, points: scored.points, path: [...this.path], chain: this.chain, frenzyStarted });
    this.clearPath();
    return { ok: true, word, points: scored.points };
  }

  setMessage(text, kind) {
    this.message = text;
    this.messageKind = kind;
    this.emit('message', { text, kind });
  }

  // Is there any unused word that continues the current chain?
  hasChainedWord() {
    if (this.requiredLetter === null) return true;
    return findAllWords(this.tiles).some(
      (w) => !this.usedWords.has(w) && w[0] === this.requiredLetter,
    );
  }

  // Break the chain on purpose: fresh start letter, multiplier back to x1,
  // costs points. The escape hatch when the required letter has no word left.
  breakChain() {
    if (this.screen !== SCREEN_PLAY || this.requiredLetter === null) return false;
    const cost = Math.min(CONFIG.chainBreakCost, this.score);
    this.score -= cost;
    this.chain = 0;
    this.requiredLetter = null;
    this.clearPath();
    this.setMessage(`Chain broken (−${cost}). Fresh start, any letter.`, 'info');
    this.emit('chain-break', { cost });
    return true;
  }

  hint() {
    const remaining = findAllWords(this.tiles).filter(
      (w) => !this.usedWords.has(w) && (this.requiredLetter === null || w[0] === this.requiredLetter),
    );
    if (remaining.length === 0) {
      this.setMessage('No word fits the chain. Break the chain to start fresh.', 'bad');
      return null;
    }
    remaining.sort((a, b) => b.length - a.length);
    this.hintWord = remaining[0];
    this.setMessage(`Hint: a ${remaining[0].length}-letter word starts with ${remaining[0][0].toUpperCase()}`, 'info');
    this.emit('hint', this.hintWord);
    return this.hintWord;
  }

  // Fixed-step update: dt in seconds. Returns true when the round just ended.
  tick(dt) {
    if (this.screen !== SCREEN_PLAY) return false;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.frenzyLeft > 0) this.frenzyLeft = Math.max(0, this.frenzyLeft - dt);
    if (this.timeLeft <= 0) {
      this.endRound();
      return true;
    }
    return false;
  }

  endRound() {
    this.screen = SCREEN_OVER;
    this.clearPath();
    this.newBest = this.saveBest();
    this.emit('round-over', this.summary());
  }

  summary() {
    return {
      score: this.score,
      words: this.foundWords.length,
      bestChain: this.bestChain,
      bestWord: this.bestWord,
      foundWords: this.foundWords.slice(0, 12),
      newBest: this.newBest,
    };
  }

  loadBest() {
    try {
      const raw = localStorage.getItem('lexichain-best');
      if (!raw) return { score: 0, chain: 0 };
      return JSON.parse(raw);
    } catch {
      return { score: 0, chain: 0 };
    }
  }

  saveBest() {
    try {
      const best = this.loadBest();
      const beaten = this.score > best.score;
      if (beaten || this.bestChain > best.chain) {
        localStorage.setItem(
          'lexichain-best',
          JSON.stringify({ score: Math.max(this.score, best.score), chain: Math.max(this.bestChain, best.chain) }),
        );
      }
      return beaten;
    } catch {
      return false;
    }
  }
}
