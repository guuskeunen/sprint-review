/** The readers that check each field of a config file, with the error a wrong one gives. */

export class ConfigError extends Error {}

export function obj(v: unknown, at: string): Record<string, unknown> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new ConfigError(`${at} must be an object.`);
  return v as Record<string, unknown>;
}
export function str(v: unknown, at: string): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new ConfigError(`${at} must be text.`);
  return v.trim() === '' ? null : v.trim();
}
export function bool(v: unknown, at: string): boolean {
  if (typeof v !== 'boolean') throw new ConfigError(`${at} must be true or false.`);
  return v;
}
export function int(v: unknown, at: string, fallback: number, min: number, max: number): number {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new ConfigError(`${at} must be a whole number from ${min} to ${max}.`);
  return v;
}
export function strList(v: unknown, at: string): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw new ConfigError(`${at} must be a list of text.`);
  return (v as string[]).map((x) => x.trim()).filter(Boolean);
}
export function strMap(v: unknown, at: string): Record<string, string> {
  if (v === undefined || v === null) return {};
  const o = obj(v, at);
  for (const [k, x] of Object.entries(o)) if (typeof x !== 'string') throw new ConfigError(`${at}.${k} must be text.`);
  return o as Record<string, string>;
}
