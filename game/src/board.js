// Board: a 5x5 grid of letter tiles, Boggle-style adjacency, word search and scoring.
import { CONFIG } from './config.js';
import { WORD_SET, PREFIX_SET } from './words.js';
import { pick, shuffle } from './random.js';

export const SIZE = CONFIG.gridSize;

// A tile: { letter, bonus: 'none' | 'dl' | 'tw', wild: boolean, row, col }
export function generateBoard(rng) {
  const bag = CONFIG.letterBag;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const tiles = [];
    for (let i = 0; i < SIZE * SIZE; i += 1) {
      tiles.push({
        letter: pick(rng, bag),
        bonus: 'none',
        wild: false,
        row: Math.floor(i / SIZE),
        col: i % SIZE,
      });
    }
    // One wild tile (★): counts as any letter, worth 0 points itself.
    const wildAt = Math.floor(rng() * tiles.length);
    tiles[wildAt].wild = true;
    tiles[wildAt].letter = '★';
    // Bonus tiles on distinct, non-wild cells.
    const cells = shuffle(rng, tiles.filter((t) => !t.wild));
    for (let i = 0; i < CONFIG.bonusTiles.doubleLetter && i < cells.length; i += 1) cells[i].bonus = 'dl';
    for (let i = 0; i < CONFIG.bonusTiles.tripleWord && i < cells.length; i += 1) {
      const cell = cells[CONFIG.bonusTiles.doubleLetter + i];
      if (cell) cell.bonus = 'tw';
    }
    const found = findAllWords(tiles);
    if (found.length >= CONFIG.minFindableWords) return { tiles, findable: found.length };
  }
  // Extremely unlikely fallback: last attempt's board, whatever it holds.
  const tiles = [];
  for (let i = 0; i < SIZE * SIZE; i += 1) {
    tiles.push({ letter: pick(rng, bag), bonus: 'none', wild: false, row: Math.floor(i / SIZE), col: i % SIZE });
  }
  return { tiles, findable: findAllWords(tiles).length };
}

export function indexOf(row, col) {
  return row * SIZE + col;
}

export function isAdjacent(a, b) {
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.col - b.col);
  return dr <= 1 && dc <= 1 && !(dr === 0 && dc === 0);
}

// All dictionary words findable on this board (DFS over adjacent tiles, prefix-pruned).
// Wild tiles match any letter: they are tried as every letter that keeps a prefix alive.
export function findAllWords(tiles) {
  const found = new Set();
  const visited = new Array(tiles.length).fill(false);
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  function dfs(pos, text) {
    const tile = tiles[pos];
    visited[pos] = true;
    if (tile.wild) {
      for (const ch of letters) {
        const next = text + ch;
        if (next.length >= CONFIG.minWordLength && WORD_SET.has(next)) found.add(next);
        if (PREFIX_SET.has(next) && next.length < CONFIG.maxWordLength) {
          for (let n = 0; n < tiles.length; n += 1) {
            if (!visited[n] && isAdjacent(tile, tiles[n])) dfs(n, next);
          }
        }
      }
    } else {
      const next = text + tile.letter.toLowerCase();
      if (next.length >= CONFIG.minWordLength && WORD_SET.has(next)) found.add(next);
      if (PREFIX_SET.has(next) && next.length < CONFIG.maxWordLength) {
        for (let n = 0; n < tiles.length; n += 1) {
          if (!visited[n] && isAdjacent(tile, tiles[n])) dfs(n, next);
        }
      }
    }
    visited[pos] = false;
  }
  for (let i = 0; i < tiles.length; i += 1) dfs(i, '');
  return [...found].sort();
}

// Score one submitted word: letter values x tile bonuses + length bonus, then word bonus.
// `displayWord` (the resolved word, wild tiles filled in) is shown in the result.
export function scoreWord(path, tiles, chainMultiplier, frenzyActive, displayWord = null) {
  let sum = 0;
  let wordMult = 1;
  let display = displayWord ? displayWord.toUpperCase() : '';
  for (const pos of path) {
    const tile = tiles[pos];
    if (tile.wild) continue; // worth 0 points itself; the resolved letter shows in displayWord
    let value = CONFIG.letterValues[tile.letter] || 1;
    if (tile.bonus === 'dl') value *= 2;
    if (tile.bonus === 'tw') wordMult *= 3;
    sum += value;
    if (!displayWord) display += tile.letter;
  }
  const lengthBonus = CONFIG.lengthBonus[Math.min(path.length, 8)] || 0;
  let points = (sum + lengthBonus) * wordMult * chainMultiplier;
  if (frenzyActive) points *= CONFIG.frenzyMultiplier;
  return { points, base: sum, lengthBonus, wordMult, display };
}

// One tile path that spells `word` on this board (DFS, wild tiles match any letter).
// Returns an array of tile indexes, or null when the word is not on the board.
export function findPathForWord(word, tiles) {
  const target = word.toLowerCase();
  const visited = new Array(tiles.length).fill(false);
  function dfs(pos, depth, path) {
    const tile = tiles[pos];
    if (!tile.wild && tile.letter.toLowerCase() !== target[depth]) return null;
    visited[pos] = true;
    path.push(pos);
    if (depth === target.length - 1) return [...path];
    for (let n = 0; n < tiles.length; n += 1) {
      if (!visited[n] && isAdjacent(tile, tiles[n])) {
        const found = dfs(n, depth + 1, path);
        if (found) return found;
      }
    }
    path.pop();
    visited[pos] = false;
    return null;
  }
  for (let i = 0; i < tiles.length; i += 1) {
    const found = dfs(i, 0, []);
    if (found) return found;
  }
  return null;
}

// Best first word to suggest on a fresh board (longest findable word, for the hint button).
export function suggestWord(tiles) {
  const found = findAllWords(tiles);
  if (found.length === 0) return null;
  found.sort((a, b) => b.length - a.length || b.localeCompare(a));
  return found[0];
}
