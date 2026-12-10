import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { alreadyCloseUp, closeUp, cropBox } from '../../src/screens/close-ups.ts';

const png = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#ffffff' } }).png().toBuffer();

test('a small box becomes a wide close-up with room around it, kept on the picture', () => {
  const box = cropBox({ x: 0.6, y: 0.1, w: 0.2, h: 0.1 }, 1000, 2000);
  assert.ok(box.width >= 450, 'at least 45% of the width, for context');
  assert.ok(box.width / box.height >= 1.25 - 0.01 || box.height === 500, 'wide like a slide');
  assert.ok(box.left + box.width <= 1000 && box.top + box.height <= 2000 && box.left >= 0 && box.top >= 0);
  const corner = cropBox({ x: 0.95, y: 0.95, w: 0.05, h: 0.05 }, 1000, 1000);
  assert.equal(corner.left + corner.width, 1000, 'a box at the edge shifts inward');
  assert.equal(corner.top + corner.height, 1000);
});

test('a box that is most of the picture keeps the whole picture', async () => {
  const picture = await png(1280, 800);
  assert.equal(await closeUp(picture, { x: 0, y: 0, w: 0.9, h: 0.9 }), null);
  assert.equal(await closeUp(picture, { x: 0, y: 0, w: 0, h: 0.2 }), null);
  const part = await closeUp(picture, { x: 0.1, y: 0.1, w: 0.2, h: 0.2 });
  const meta = await sharp(part!).metadata();
  assert.ok(meta.width! < 1280 && meta.height! < 800);
});

test('a picture clearly narrower than the whole pages beside it is already a close-up of one element', () => {
  assert.equal(alreadyCloseUp(1136, 1440), true, 'a calculator card beside pages 1440 wide');
  assert.equal(alreadyCloseUp(1440, 1440), false, 'a whole page');
  assert.equal(alreadyCloseUp(1400, 1440), false, 'a page a scrollbar narrower');
  assert.equal(alreadyCloseUp(800, 800), false, 'the only width there is: a page');
});
