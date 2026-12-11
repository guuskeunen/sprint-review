import type { Config } from '../config.ts';
import type { WrittenTheme } from '../types.ts';
import type { ModelClient } from './model.ts';
import { forModel, slideOf } from './pictures.ts';
import { UNTRUSTED_RULE, untrusted } from './prompt.ts';

/**
 * screenshots.generate: the model writes one Playwright script per theme without a picture. It reads
 * the project's kit (what a script imports, and an example) and the theme's changed files, and calls
 * the kit's close-up helper with the screen key it is given. A script that failed, or took a picture
 * that does not show the theme, is written again once, with the error output and the picture.
 */

/** A source file the model reads, as the repository has it now. */
export interface SourceFile {
  path: string;
  text: string;
}

export interface ScriptRequest {
  theme: WrittenTheme;
  /** The screen key the script passes to the kit's close-up helper: the picture's file name. */
  key: string;
  /** The kit file, from the repository root, and the import path a script in the scripts folder uses for it. */
  kit: SourceFile & { importPath: string };
  files: SourceFile[];
  /** Scripts that took a good close-up in earlier reviews, the closest to this theme first: how this app is opened and searched. */
  examples?: { key: string; script: string }[];
  /** The earlier try, when this is the retry: its script, what the command printed, and the picture it took. */
  retry?: { script: string; output: string; picture: Buffer | null; why: string; page?: string | null };
}

/** The kit is read whole up to this; a kit longer than this is a library, not an example. */
export const KIT_CHARS = 20_000;
/** What one try's command output adds to the retry. */
export const OUTPUT_CHARS = 4_000;
/** What the page held when the script failed (Playwright's error context): enough for its buttons and labels. */
export const PAGE_CHARS = 12_000;

/** One script, or null when the model wrote none that names the key. */
export async function writeScript(model: ModelClient, config: Config, request: ScriptRequest): Promise<string | null> {
  const { theme, key, kit, files, retry, examples = [] } = request;
  const messages = [
    untrusted(kit.text, `the kit file ${kit.path}: what a script imports, with an example`, KIT_CHARS),
    ...(examples.length ? [untrusted(examples.map((e) => `--- ${e.key}.spec.ts\n${e.script}`).join('\n\n'), 'scripts that took a good close-up in earlier reviews of this product: follow how they open screens and find elements, not what they photograph', KIT_CHARS)] : []),
    untrusted(files.map((f) => `--- ${f.path}\n${f.text}`).join('\n\n') || '(no frontend files changed)', "the theme's changed frontend files, as they are now"),
    untrusted(slideOf(theme), 'the slide the close-up goes on'),
    [
      `Write the script for this slide. Import from "${kit.importPath}" exactly, the way the kit's example does.`,
      `Call the kit's close-up helper once, with the screen key "${key}" and the element that shows the change.`,
    ].join(' '),
  ];
  if (retry) {
    messages.push(
      untrusted(retry.script, 'the script of the first try'),
      untrusted(retry.output.slice(-OUTPUT_CHARS) || '(nothing printed)', 'what the command printed'),
      ...(retry.page ? [untrusted(retry.page, 'the page when the script failed: its accessibility snapshot, with the real roles, names and labels to find elements by', PAGE_CHARS)] : []),
      `The first try did not give a good picture: ${retry.why} ${retry.picture ? 'The picture it took is attached.' : 'It took no picture.'} Fix the script.`,
    );
  }
  const answer = await model.ask({
    system: scriptSystem(config),
    tool: SCRIPT_TOOL,
    maxTokens: config.model.maxTokens,
    messages,
    ...(retry?.picture ? { images: [await forModel(retry.picture)] } : {}),
  });
  const script = typeof answer.toolInput?.script === 'string' ? unfenced(answer.toolInput.script) : '';
  return script.includes(key) ? script : null;
}

function scriptSystem(c: Config): string {
  const what = c.product.description ? `${c.product.name}: ${c.product.description}` : c.product.name;
  return [
    `You write one Playwright test script in TypeScript that opens a feature of ${what} and takes a close-up of it, for a sprint review slide.`,
    "Use what the kit gives: its test and expect, its fixtures and mocked API, its screen list and its close-up helper. Don't install or import anything else, except types from @playwright/test.",
    'Open the feature as a user would: go to its page, then click, type and wait until the part the slide is about is visible and filled in. Prefer roles, labels and visible text to CSS classes.',
    'Show the feature in use: bring it into the state the slide describes (open the panel or dialog, fill in the fields, choose an option, so results and verdicts show) before the picture.',
    'Photograph the whole section that holds the change, such as the board with its open panel or the form with its result beside it: not the smallest card or button, and not the whole page.',
    'When the feature calls an API the kit does not answer, answer it in the script with page.route and made-up data. Never use real names, email addresses or customer data.',
    'One test, no retries and no waits on time alone. Start the test with test.setTimeout(30_000) and page.setDefaultTimeout(5_000), so an element that is not there fails in seconds: the error then says which one, and the retry can fix it.',
    'Write only the script.',
    UNTRUSTED_RULE,
  ].join('\n');
}

const SCRIPT_TOOL = {
  name: 'close_up_script',
  description: 'A Playwright script that takes one close-up.',
  input_schema: {
    type: 'object',
    properties: {
      script: { type: 'string', description: 'The whole TypeScript file, without Markdown fences.' },
    },
    required: ['script'],
    additionalProperties: false,
  },
};

/** The code inside a Markdown fence, when the model wrote one anyway. */
function unfenced(text: string): string {
  const fenced = /```[a-z]*\n([\s\S]*?)```/i.exec(text);
  return (fenced?.[1] ?? text).trim();
}
