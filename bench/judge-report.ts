/** The judge's report: one summary table per setup, then the details of each pair, the decks and the input. */
import { judgedOf, type JudgedWay, type JudgeResult, type OrderVerdict, type OtherWay, type Pair } from './judge.ts';
import { deckText, SETUP_NAMES, SETUPS } from './judge-prompts.ts';
import { FIT_HEADER, fitRow } from './slide-fit.ts';

const num = (x: number | null) => (x === null ? 'n/a' : String(x));
const orderCell = (o: OrderVerdict) => (o.preferred === null ? `no answer${o.error ? ` (${o.error})` : ''}` : o.preferred);
const rememberCell = (o: OrderVerdict) => (o.remembered == null ? 'no answer' : o.remembered);

/** Wins, ties and losses of sprint-review against each way in a list of pairs. */
function tallies(pairs: Pair[], pick: (p: Pair) => Pair['outcome'] | undefined = (p) => p.outcome): string {
  const others = [...new Set(pairs.map((p) => p.other))] as OtherWay[];
  return others
    .map((other) => {
      const of = pairs.filter((p) => p.other === other).map(pick);
      return `against ${other}: **${of.filter((o) => o === 'win').length} wins, ${of.filter((o) => o === 'tie').length} ties, ${of.filter((o) => o === 'loss').length} losses** over ${of.length} repositor${of.length === 1 ? 'y' : 'ies'}`;
    })
    .join('; ');
}

/**
 * The judge's report: per setup, wins, ties and losses after both orders, unsupported lines,
 * clarity and coverage (and in `meeting`, which deck a stakeholder would better remember); then
 * each pair's reasons, the reader and the slide fit, the decks as the judge read them, and the input.
 */
export function judgeReport(results: JudgeResult[], label: string, cost?: string, judgeName?: string): string {
  const all = results.flatMap((r) => r.pairs.map((p) => ({ r, p })));
  const setups = SETUP_NAMES.filter((s) => all.some((x) => x.p.setup === s));
  const lines = [
    `# Blind judge: ${label}`,
    '',
    `Setups: ${setups.join(', ') || 'none judged'}. Each was fixed before running, and all chosen setups are reported. A win needs both orders.${judgeName ? ` Judged by ${judgeName}.` : ''}`,
    '',
  ];
  for (const setup of setups) {
    const pairs = all.filter((x) => x.p.setup === setup);
    const remember = SETUPS[setup].remember;
    lines.push(
      `## Setup \`${setup}\``,
      '',
      `${SETUPS[setup].why[0]!.toUpperCase()}${SETUPS[setup].why.slice(1)}.`,
      '',
      `sprint-review ${tallies(pairs.map((x) => x.p)) || 'was not judged'}.${remember ? ` Better remembered: ${tallies(pairs.map((x) => x.p), (p) => p.remembered)}.` : ''}`,
      '',
      `| Repository | Against | A/B (sprint-review is A) | B/A (sprint-review is B) | Result | Unsupported lines (sprint-review / other) | Clarity | Coverage |${remember ? ' Remembered (A/B, B/A) | Remembered |' : ''}`,
      `|---|---|---|---|---|---|---|---|${remember ? '---|---|' : ''}`,
      ...pairs.map(({ r, p }) => {
        const sr = judgedOf(p.orders, 'sprint-review');
        const ot = judgedOf(p.orders, p.other);
        const row = `| ${r.rc.name} | ${p.other} | ${orderCell(p.orders[0]!)} | ${orderCell(p.orders[1]!)} | **${p.outcome}** | ${num(sr.unsupported)} / ${num(ot.unsupported)} | ${num(sr.clarity)} / ${num(ot.clarity)} | ${num(sr.coverage)} / ${num(ot.coverage)} |`;
        return remember ? `${row} ${rememberCell(p.orders[0]!)}, ${rememberCell(p.orders[1]!)} | **${p.remembered ?? 'tie'}** |` : row;
      }),
      ...results.filter((r) => r.error).map((r) => `| ${r.rc.name} | | failed: ${r.error} | | | | | |${remember ? ' | |' : ''}`),
      '',
    );
  }
  for (const { r, p } of all) {
    const notes = [
      ...p.orders.map((o, i) => `- ${i === 0 ? 'A/B' : 'B/A'} (Deck A is ${o.a}): ${o.preferred === null ? 'no answer' : `preferred ${o.preferred}`}${o.why ? `: "${o.why}"` : ''}`),
      ...p.orders.filter((o) => o.remembered !== undefined).map((o, i) => `- ${i === 0 ? 'A/B' : 'B/A'}: ${o.remembered === null ? 'no answer on remembering' : `better remembered: ${o.remembered}`}${o.rememberWhy ? `: "${o.rememberWhy}"` : ''}`),
      ...(['sprint-review', p.other] as JudgedWay[]).flatMap((w) => judgedOf(p.orders, w).quoted.map((q) => `- Not supported in ${w}: "${q}"`)),
    ];
    lines.push(`### ${r.rc.name}: sprint-review against ${p.other} (${p.setup})`, '', ...notes, '');
  }
  lines.push('## The same reader and the slide fit, on these decks', '', 'Not judged: the same second reader and the same fit measures as `--compare`, on the decks the judge read.', '', '| Repository | Way | Reader stumbles |', '|---|---|---|');
  for (const r of results) for (const [w, x] of Object.entries(r.ways)) lines.push(`| ${r.rc.name} | ${w} | ${x!.read.stumbles.length}${x!.read.failed ? ' (no answer)' : ''} |`);
  lines.push('', ...FIT_HEADER);
  for (const r of results) for (const [w, x] of Object.entries(r.ways)) lines.push(fitRow(r.rc.name, w, x!.fit));
  // The decks as the judge read them, and what sprint-review's checks did: a result can be explained without running again.
  lines.push('', '## The decks the judge read', '');
  for (const r of results) {
    for (const [w, x] of Object.entries(r.ways)) lines.push(`### ${r.rc.name}: ${w}`, '', '```text', deckText(x!.review), '```', '');
    const checks = r.ways['sprint-review']?.review.checks ?? [];
    if (checks.length) lines.push(`sprint-review's checks on ${r.rc.name}:`, '', ...checks.map((c) => `- ${c.kind}: ${c.text} (${c.reason})`), '');
  }
  lines.push('', '## The input', '', '| Repository | Range | Read on | Commits | Pull requests | Same as pinned |', '|---|---|---|---|---|---|');
  for (const r of results) lines.push(`| ${r.rc.repo.replace('https://github.com/', '')} | ${r.rc.range.from} to ${r.rc.range.until} | ${r.rc.range.at.slice(0, 7)} | ${r.commits} (${r.fullHashes[0]?.slice(0, 7) ?? '-'} to ${r.fullHashes.at(-1)?.slice(0, 7) ?? '-'}) | ${r.prs} | ${r.drift ? `no: ${r.drift}` : 'yes'} |`);
  for (const r of results) if (r.cut) lines.push(`- ${r.rc.name}: the pasted log was cut after ${r.cut.shown} of ${r.cut.total} commits to fit the input.`);
  lines.push(
    '',
    `Both ways read the same commits through sprint-review's GitHub reader. sprint-review ran its real pipeline (pull requests on; issues, releases, the changelog and screenshots off). The direct ask got the commits as a \`git log --stat\`-style paste and the same request as in \`--compare\` (in \`budget\`, with sprint-review's limits and an "also shipped" list). The judge, ${judgeName ?? 'the same model'} told it is an independent reviewer, got the commit log and the pull requests as evidence and the two decks as plain text under neutral names, and was asked twice with the decks swapped. See docs/benchmark.md for the prompts and their limits.`,
    ...(cost ? ['', cost] : []),
  );
  return lines.join('\n') + '\n';
}
