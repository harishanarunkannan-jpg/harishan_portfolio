// Turns spoken numbers into digits: "twenty three" -> 23, "number five" -> 5.
const UNITS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19,
};
const TENS = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
};
const ORDINALS = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7,
  eighth: 8, ninth: 9, tenth: 10,
};
// Speech recognisers often return these when a bare digit was spoken.
const SOUNDALIKES = { won: 1, to: 2, too: 2, for: 4, fore: 4, ate: 8, tree: 3 };

/**
 * Returns a whole number from 0 to 999, or null if the text is not a number.
 * With strict, words like "to" and "for" are not taken as numbers.
 */
export function parseNumber(text, { strict = false } = {}) {
  const words = text.toLowerCase().replace(/^number\s+/, '').replace(/-/g, ' ')
    .split(/\s+/).filter((w) => w && w !== 'and');
  if (words.length === 0) return null;
  if (words.length === 1) {
    const [w] = words;
    if (/^\d{1,3}$/.test(w)) return Number(w);
    return UNITS[w] ?? TENS[w] ?? ORDINALS[w] ?? (strict ? null : SOUNDALIKES[w] ?? null);
  }
  let total = 0;
  let last = 'start';
  for (const w of words) {
    if (w === 'hundred' && (last === 'unit' || last === 'start')) {
      total = (total || 1) * 100;
      last = 'hundred';
    } else if (w in TENS && (last === 'start' || last === 'hundred')) {
      total += TENS[w];
      last = 'tens';
    } else if (w in UNITS && UNITS[w] < 10 && last === 'tens') {
      total += UNITS[w];
      last = 'done';
    } else if (w in UNITS && (last === 'start' || last === 'hundred')) {
      total += UNITS[w];
      last = 'unit';
    } else {
      return null;
    }
  }
  return total <= 999 ? total : null;
}
