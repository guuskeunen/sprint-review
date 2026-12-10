import sharp from 'sharp';
import type { Focus } from '../types.ts';

/**
 * A close-up of the part of a screenshot where a slide's change is, from the box the model gave
 * when it checked the picture. A whole page on a slide is too small to read; the part the slide is
 * about, with some room around it, reads like a close-up taken on purpose.
 */

/** A box larger than this share of the picture is most of it: the slide keeps the whole picture. */
const MAX_SHARE = 0.5;
/** Room around the box, as a share of the picture's width and height. */
const PADDING = 0.04;
/** The close-up keeps at least this much of the picture, so a lone button keeps its context. */
const MIN_W = 0.45;
const MIN_H = 0.25;
/** Slides are wide: a close-up is at least this wide for its height. */
const MIN_RATIO = 1.25;

/** The close-up as a PNG, or null when the box is most of the picture or makes no sense. */
/**
 * A picture clearly narrower than the whole pages beside it is a close-up of one element already
 * (a card, a panel): cropping it again cuts off its own edges. Whole pages are as wide as the window.
 */
export function alreadyCloseUp(width: number, pageWidth: number): boolean {
  return pageWidth > 0 && width < pageWidth * 0.9;
}

export async function closeUp(png: Buffer, area: Focus): Promise<Buffer | null> {
  if (!(area.w > 0 && area.h > 0) || area.w * area.h > MAX_SHARE) return null;
  const meta = await sharp(png).metadata();
  const W = meta.width ?? 0;
  const H = meta.height ?? 0;
  if (!W || !H) return null;
  const box = cropBox(area, W, H);
  if (box.width >= W * 0.95 && box.height >= H * 0.95) return null;
  return sharp(png).extract(box).png().toBuffer();
}

/** The box in pixels: padded, at least MIN_W by MIN_H and MIN_RATIO wide, kept on the picture. */
export function cropBox(area: Focus, W: number, H: number): { left: number; top: number; width: number; height: number } {
  let w = Math.max((area.w + 2 * PADDING) * W, MIN_W * W);
  let h = Math.max((area.h + 2 * PADDING) * H, MIN_H * H);
  if (w / h < MIN_RATIO) w = Math.min(W, h * MIN_RATIO);
  w = Math.min(W, w);
  h = Math.min(H, h);
  const cx = (area.x + area.w / 2) * W;
  const cy = (area.y + area.h / 2) * H;
  const left = Math.round(Math.min(Math.max(0, cx - w / 2), W - w));
  const top = Math.round(Math.min(Math.max(0, cy - h / 2), H - h));
  return { left, top, width: Math.round(Math.min(w, W - left)), height: Math.round(Math.min(h, H - top)) };
}
