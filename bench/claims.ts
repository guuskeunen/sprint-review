/**
 * Invented numbers: a size of an effect on the front slides ("3x faster", "40% fewer clicks",
 * "loads in 2 seconds", "cut by half") that appears in no text the sprint came with. The sources
 * are every commit message, pull request, issue and changelog of the case, and numbers the case
 * says its screens show. Read both ways: a number from the sources is fine, one from nowhere is
 * an invented claim.
 *
 * Only numbers with a unit, a percentage, a multiplier or an amount count. A bare number ("groups
 * of 8", "Node 22") is a count or a version that is usually copied, not an effect, so it is left
 * alone. A number counts as found when it appears anywhere in the sources, whatever its unit:
 * lenient on purpose, so this undercounts rather than overcounts.
 */

/** A number with a unit: 40%, 3x, 2 seconds, 300 ms, 10k, €60. */
const UNIT = String.raw`(?:%|\s?percent\b|\s?per cent\b|\s?x\b|\s?×|\s?times\b|\s?ms\b|\s?milliseconds?\b|s\b|\s?secs?\b|\s?seconds?\b|\s?mins?\b|\s?minutes?\b|h\b|\s?hrs?\b|\s?hours?\b|\s?days?\b|\s?weeks?\b|\s?months?\b|k\b|\s?[kmg]b\b)`;
const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const CLAIM = new RegExp(String.raw`[$€£]\s?${NUMBER}|(?<![\w.])${NUMBER}${UNIT}`, 'giu');
/** Multipliers in words, each with the number it stands for. */
const WORDS: [RegExp, string][] = [
  [/\b(twice|double[ds]?|two-?fold)\b/i, '2'],
  [/\b(halved|halves|by half|in half)\b/i, 'half'],
  [/\b(triple[ds]?|three-?fold|three times)\b/i, '3'],
  [/\b(ten-?fold|ten times)\b/i, '10'],
];

const num = (s: string) => s.replace(',', '.').replace(/^0+(?=\d)/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');

/** The numbers in the sources: everything but issue and PR references, commit hashes, dates and digits inside words. */
export function sourceNumbers(sources: string[]): Set<string> {
  const text = sources
    .join('\n')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/#\d+/g, ' ')
    .replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/g, ' ');
  // Not a digit inside a word: the 2 of "e2e" or "v2" is no figure.
  const out = new Set((text.match(new RegExp(`(?<![a-z])${NUMBER}`, 'gi')) ?? []).map(num));
  for (const [re, n] of WORDS) if (re.test(text)) out.add(n);
  return out;
}

/** The claims on the slides whose number is in none of the sources, as written on the slide. */
export function inventedClaims(front: string, sources: string[]): string[] {
  const known = sourceNumbers(sources);
  const out: string[] = [];
  for (const m of front.matchAll(CLAIM)) {
    const n = num(/\d+(?:[.,]\d+)?/.exec(m[0])![0]);
    if (!known.has(n)) out.push(m[0].trim());
  }
  for (const [re, n] of WORDS) {
    const m = re.exec(front);
    if (m && !known.has(n)) out.push(m[0]);
  }
  return [...new Set(out)];
}
