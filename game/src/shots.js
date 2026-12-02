// The screenshot scenes behind ?shot=howto|play|end&seed=N.
// Each one plays the real rules forward from a fresh seeded board, steered by a
// simple autopilot (best-scoring chained word it can find), so the frame is what a
// short game really looks like and the same seed always gives the same frame.
import { CONFIG } from './config.js';
import { findAllWords, findPathForWord, scoreWord } from './board.js';
import { chainMultiplier, SCREEN_TITLE, SCREEN_PLAY, SCREEN_OVER } from './game.js';

const PLAY_SECONDS = 35; // seconds of game time the play scene has already used
const THINK_SECONDS = 4; // game seconds the autopilot "thinks" between words

// Best chained word available right now, by points (ties: longer, then alphabetical).
function bestChainedWord(game) {
  const candidates = findAllWords(game.tiles).filter(
    (w) => !game.usedWords.has(w) && (game.requiredLetter === null || w[0] === game.requiredLetter),
  );
  if (candidates.length === 0) return null;
  let best = null;
  let bestPoints = -1;
  for (const word of candidates) {
    const path = findPathForWord(word, game.tiles);
    if (!path) continue;
    const mult = chainMultiplier(game.requiredLetter === null ? 1 : game.chain + 1);
    const { points } = scoreWord(path, game.tiles, mult, game.frenzyActive);
    if (points > bestPoints || (points === bestPoints && (word.length > best.word.length || (word.length === best.word.length && word < best.word)))) {
      best = { word, path };
      bestPoints = points;
    }
  }
  return best;
}

function autopilotWord(game) {
  const pick = bestChainedWord(game);
  if (!pick) {
    // Dead letter: no word continues the chain. Break it and start fresh.
    if (game.requiredLetter !== null) return game.breakChain();
    return false;
  }
  for (const pos of pick.path) game.addTile(pos);
  const result = game.submitPath();
  return result.ok;
}

/**
 * Set `game` to the named scene and return the screen to show.
 * The clock is frozen afterwards (main.js skips ticking while staged) so the
 * screenshot is stable.
 */
export function stageShot(name, game, seed) {
  game.newRound(seed);
  game.staged = true;
  if (name === 'howto') {
    game.screen = SCREEN_TITLE;
    return { screen: SCREEN_TITLE };
  }
  if (name === 'end') {
    // Play to the end of the round: the autopilot keeps chaining until the clock
    // runs out or no chained word is left.
    let guard = 0;
    while (game.screen === SCREEN_PLAY && guard < 400) {
      guard += 1;
      const played = autopilotWord(game);
      game.tick(THINK_SECONDS);
      if (!played) game.tick(THINK_SECONDS * 3);
    }
    if (game.screen === SCREEN_PLAY) game.endRound();
    return { screen: SCREEN_OVER };
  }
  // play: use PLAY_SECONDS of game time, then freeze mid-round.
  let used = 0;
  let guard = 0;
  while (used < PLAY_SECONDS && game.screen === SCREEN_PLAY && guard < 200) {
    guard += 1;
    autopilotWord(game);
    game.tick(THINK_SECONDS);
    used += THINK_SECONDS;
  }
  return { screen: SCREEN_PLAY };
}
