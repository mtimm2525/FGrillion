/**
 * Points for one answer: the surprisal of the answer among everyone who
 * answered the prompt, scaled to whole points.
 *
 *   points = round(100 * log2(total / count))
 *
 * A unique answer among 12 players is worth about 358; an answer everyone
 * gave is worth 0. Surprisal adds up across prompts, which is what makes the
 * running total work as a "depth".
 */
export function rarityPoints(total: number, count: number): number {
  if (!Number.isInteger(total) || !Number.isInteger(count)) {
    throw new RangeError('total and count must be integers');
  }
  if (total < 1 || count < 1 || count > total) {
    throw new RangeError(`need 1 <= count <= total, got count=${count}, total=${total}`);
  }
  return Math.round(100 * Math.log2(total / count));
}
