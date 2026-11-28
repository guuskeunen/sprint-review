import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalize } from '../../src/config.ts';
import { MEMORY_FILE, memoryKey, pictureMemory } from '../../src/ai/picture-memory.ts';

const configIn = (dir: string, model?: string) => normalize({ product: { name: 'Spoke' }, ...(model ? { model: { name: model } } : {}) }, dir);

test('answers are kept in the output folder and read back by the next run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-'));
  const config = configIn(dir);
  const key = memoryKey('picture_description', config, Buffer.from('png'));
  const first = pictureMemory(config, '2026-11-01');
  assert.equal(first.get(key), undefined);
  first.set(key, { shows: 'The planner' });
  assert.equal(first.save(), null);
  const file = join(dir, config.output.dir, MEMORY_FILE);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).entries[key].used, '2026-11-01');
  assert.deepEqual(pictureMemory(config).get(key), { shows: 'The planner' });
});

test('another picture, question or model is another key', () => {
  const config = configIn('/tmp');
  const key = memoryKey('picture_description', config, Buffer.from('a'));
  assert.notEqual(key, memoryKey('picture_description', config, Buffer.from('b')));
  assert.notEqual(key, memoryKey('picture_fit', config, Buffer.from('a')));
  assert.notEqual(key, memoryKey('picture_description', configIn('/tmp', 'other-model'), Buffer.from('a')));
  assert.notEqual(memoryKey('q', config, Buffer.from('ab')), memoryKey('q', config, Buffer.from('a'), Buffer.from('b')), 'two pictures are not one');
});

test('a broken file is an empty memory, and nothing is written when nothing was added', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-'));
  const config = configIn(dir);
  mkdirSync(join(dir, config.output.dir), { recursive: true });
  const file = join(dir, config.output.dir, MEMORY_FILE);
  writeFileSync(file, '{ not json');
  const memory = pictureMemory(config);
  assert.equal(memory.get('x'), undefined);
  assert.equal(memory.save(), null);
  assert.equal(readFileSync(file, 'utf8'), '{ not json');
});

test('a folder that cannot be written says so instead of failing the run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-'));
  writeFileSync(join(dir, 'blocked'), '');
  const config = { ...configIn(dir), output: { ...configIn(dir).output, dir: 'blocked' } };
  const memory = pictureMemory(config);
  memory.set('k', { shows: 'x' });
  assert.match(memory.save() ?? '', /next run asks again/);
});
