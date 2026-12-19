/** Rank with ties sharing a place (1, 2, 2, 4): 1 + how many dug strictly deeper. */
export function rankOf(players: { score: number }[], score: number): number {
  return 1 + players.filter((p) => p.score > score).length;
}
