// LEXICHAIN — every tunable number lives here.
export const CONFIG = {
  gridSize: 5,
  roundSeconds: 90,
  minWordLength: 3,
  maxWordLength: 8,
  // Scoring: letter value x length bonus x chain multiplier x tile bonus.
  chainMultiplierCap: 6,
  frenzyChain: 5, // chain length that triggers frenzy
  frenzySeconds: 10,
  frenzyMultiplier: 2,
  lengthBonus: { 3: 0, 4: 5, 5: 10, 6: 20, 7: 35, 8: 50 },
  // Letter values, Scrabble-like.
  letterValues: {
    A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1,
    M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8,
    Y: 4, Z: 10,
  },
  // Weighted letter bag for board generation (English frequency, vowels boosted).
  letterBag:
    'AAAAAAAAABBCCDDDDEEEEEEEEEEEEFFGGGHHIIIIIIIIIJKLLLLMMNNNNNNOOOOOOOOPPQRRRRRRSSSSTTTTTTUUUUVVWWXYYZ',
  // How many bonus tiles per board.
  bonusTiles: { doubleLetter: 3, tripleWord: 1 },
  // Wild tile: one per board, counts as any letter, worth 0 points itself.
  wildTiles: 1,
  // Breaking the chain (fresh start letter) costs this many points, score never below 0.
  chainBreakCost: 25,
  // Board must hold at least this many findable words or it is regenerated.
  minFindableWords: 12,
  // Particles.
  particleCap: 400,
  // Palette (ui-ux-pro-max lookup: word green + letter amber).
  colors: {
    primary: '#15803D',
    secondary: '#059669',
    accent: '#D97706',
    background: '#FFFFFF',
    ink: '#0F172A',
    muted: '#F0F7F3',
    mutedInk: '#475569',
    border: '#E2EFE7',
    danger: '#DC2626',
    tile: '#FFFFFF',
    tileSelected: '#15803D',
    tileHint: '#FEF3C7',
  },
};
