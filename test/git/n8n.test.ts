import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeWorkflowChange, isWorkflowPath, parseWorkflow, typeName, withWorkflowChanges } from '../../src/git/n8n.ts';
import type { Commit } from '../../src/types.ts';
import { n8nWorkflow } from '../helpers.ts';

const trigger = { id: 'a', name: 'Every day', type: 'n8n-nodes-base.scheduleTrigger', parameters: { rule: { interval: [{ field: 'days' }] } } };
const http = { id: 'b', name: 'Fetch invoices', type: 'n8n-nodes-base.httpRequest', parameters: { url: 'https://erp.example.test/?key=SECRET-KEY-123', method: 'GET' } };
const wf = (...args: Parameters<typeof n8nWorkflow>) => parseWorkflow(n8nWorkflow(...args));

test('a changed workflow is described by node names, types and the names of changed settings, never their values', () => {
  const before = wf('Invoice sync', [trigger, http], [['Every day', 'Fetch invoices']]);
  const after = wf(
    'Invoice sync',
    [{ ...trigger, name: 'Every hour', parameters: { rule: { interval: [{ field: 'hours' }] } } }, { ...http, parameters: { ...http.parameters, url: 'https://erp.example.test/?key=OTHER-SECRET' } }, { id: 'c', name: 'Notify finance', type: 'n8n-nodes-base.slack' }],
    [['Every hour', 'Fetch invoices'], ['Fetch invoices', 'Notify finance']],
    { active: true, tags: [{ name: 'finance' }] },
  );
  const line = describeWorkflowChange(before, after)!;
  assert.equal(
    line,
    'n8n workflow "Invoice sync": turned on; added "Notify finance" (Slack); renamed "Every day" to "Every hour"; changed "Every hour" (Schedule Trigger: rule), "Fetch invoices" (HTTP Request: url); tagged "finance".',
  );
  assert.doesNotMatch(line, /SECRET|hours|example\.test/, 'no setting values');
});

test('new, removed and untouched workflows, and files that are no workflow', () => {
  const one = wf('Lead intake', [{ id: 'x', name: 'Form submitted', type: 'n8n-nodes-base.formTrigger' }, { id: 'y', name: 'Note', type: 'n8n-nodes-base.stickyNote' }], []);
  assert.equal(describeWorkflowChange(null, one), 'New n8n workflow "Lead intake": 1 node, "Form submitted" (Form Trigger).', 'sticky notes are no steps');
  assert.equal(describeWorkflowChange(one, null), 'Removed n8n workflow "Lead intake".');
  const moved = wf('Lead intake', [{ id: 'x', name: 'Form submitted', type: 'n8n-nodes-base.formTrigger', position: [400, 80] }], [], { versionId: 'v9' });
  assert.equal(describeWorkflowChange(one, moved), null, 'nodes moved or ids changed: nothing to tell');
  assert.equal(parseWorkflow(Buffer.from('{"name":"package","version":"1.0.0"}')), null);
  assert.equal(parseWorkflow('not json'), null);
  assert.equal(describeWorkflowChange(null, null), null);
});

test('connections between kept nodes, rewired; turning a node off; exports without node ids', () => {
  const nodes = [
    { name: 'A', type: 'n8n-nodes-base.webhook' },
    { name: 'B', type: 'n8n-nodes-base.set' },
    { name: 'C', type: 'n8n-nodes-base.code' },
  ];
  const before = wf('Flow', nodes, [['A', 'B']]);
  const after = wf('Flow', nodes.map((n) => (n.name === 'B' ? { ...n, disabled: true } : n)), [['A', 'C']]);
  assert.equal(describeWorkflowChange(before, after), 'n8n workflow "Flow": turned off "B"; connected "A" → "C"; disconnected "A" → "B".');
});

test('long lists are cut, names are kept to one short line', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, name: `Step ${i}`, type: 'n8n-nodes-base.noOp' }));
  assert.match(describeWorkflowChange(wf('Big', [], []), wf('Big', many, []))!, /"Step 7" \(No Op\) and 4 more\.$/);
  const odd = wf('Line one\nline "two"' + 'x'.repeat(80), [], []);
  assert.match(describeWorkflowChange(null, odd)!, /^New n8n workflow "Line one line 'two'x+…": 0 nodes/);
  assert.equal(typeName('@n8n/n8n-nodes-langchain.lmChatOpenAi'), 'Lm Chat Open AI');
});

test('commits get a summary for each workflow file under the folders, after their own description', async () => {
  const before = n8nWorkflow('Invoice sync', [trigger], []);
  const after = n8nWorkflow('Invoice sync', [trigger, http], [['Every day', 'Fetch invoices']]);
  const files = {
    show: (rev: string, path: string) => (path === 'n8n/invoice.json' ? Buffer.from(after) : path === 'package.json' ? Buffer.from('{}') : null),
    before: (rev: string, path: string) => (path === 'n8n/invoice.json' ? Buffer.from(before) : null),
  };
  const commit = (body: string, paths: string[]): Commit => ({ hash: 'abc1234', date: '2026-11-04', subject: 'Updated 1 workflow', body, files: paths, product: true });
  const [a, b, c] = await withWorkflowChanges([commit('Asked by finance.', ['n8n/invoice.json', 'package.json']), commit('', ['src/x.ts']), commit('', ['n8n/invoice.json'])], ['n8n/'], files);
  assert.equal(a!.body, 'Asked by finance.\n\nn8n workflow "Invoice sync": added "Fetch invoices" (HTTP Request).');
  assert.equal(b!.body, '', 'no workflow, no change');
  assert.equal(c!.body, 'n8n workflow "Invoice sync": added "Fetch invoices" (HTTP Request).');
  const capped = await withWorkflowChanges([commit('', ['n8n/invoice.json']), commit('', ['n8n/invoice.json'])], ['n8n/'], files, 1);
  assert.deepEqual(capped.map((x) => x.body === ''), [false, true], 'at most max files are read');
  assert.equal(isWorkflowPath('n8n/sub/x.JSON', ['n8n/']), true);
  assert.equal(isWorkflowPath('src/x.json', ['n8n/']), false);
});

test('a commit that only moved nodes around is left out; one with other changes too keeps them, without the layout', async () => {
  const flow = n8nWorkflow('Invoice sync', [trigger], []);
  const moved = n8nWorkflow('Invoice sync', [{ ...trigger, position: [300, 120] }], [], { versionId: 'v2' });
  const grown = n8nWorkflow('Invoice sync', [trigger, http], []);
  const after: Record<string, string> = { 'n8n/a.json': moved, 'n8n/b.json': grown, 'n8n/c.json': moved };
  const files = { show: (_: string, path: string) => (after[path] ? Buffer.from(after[path]) : null), before: () => Buffer.from(flow) };
  const commit = (subject: string, paths: string[]): Commit => ({ hash: 'abc1234', date: '2026-11-04', subject, body: '', files: paths, product: true });
  const out = await withWorkflowChanges([commit('layout', ['n8n/a.json', 'n8n/c.json']), commit('mixed', ['n8n/a.json', 'n8n/b.json']), commit('layout and code', ['n8n/a.json', 'src/x.ts'])], ['n8n/'], files);
  assert.deepEqual(out.map((c) => c.subject), ['mixed', 'layout and code']);
  assert.equal(out[0]!.body, 'n8n workflow "Invoice sync": added "Fetch invoices" (HTTP Request).');
  assert.equal(out[1]!.body, '', 'other files changed: the commit stays, as it was');
  const capped = await withWorkflowChanges([commit('layout', ['n8n/a.json'])], ['n8n/'], files, 0);
  assert.equal(capped.length, 1, 'a file that was not read leaves the commit in');
});

test('isWorkflowPath', () => {
  assert.equal(isWorkflowPath('n8n/sub/x.JSON', ['n8n/']), true);
  assert.equal(isWorkflowPath('src/x.json', ['n8n/']), false);
});
