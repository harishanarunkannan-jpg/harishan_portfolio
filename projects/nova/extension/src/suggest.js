// When Nova does not understand, it offers the closest command it knows.
import { COMMANDS } from './commands.js';

const pairs = (s) => {
  const t = s.toLowerCase().replace(/[^a-z0-9 ]/g, '');
  return Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2));
};

/** Dice similarity of letter pairs: 0 is nothing alike, 1 is identical. */
export function similarity(a, b) {
  const left = pairs(a);
  const right = pairs(b);
  if (left.length + right.length === 0) return 0;
  const total = left.length + right.length;
  let shared = 0;
  for (const p of left) {
    const at = right.indexOf(p);
    if (at !== -1) { shared += 1; right.splice(at, 1); }
  }
  return (2 * shared) / total;
}

/** Returns the example phrase of the closest command, or null if none is close. */
export function suggest(spoken, threshold = 0.55) {
  let best = null;
  for (const { say } of COMMANDS) {
    const score = similarity(spoken, say);
    if (score >= threshold && score > (best?.score ?? 0)) best = { say, score };
  }
  return best?.say ?? null;
}
