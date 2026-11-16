/** FNV-1a 32-bit offset basis and prime, in decimal (hex is reserved for the palette). */
const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

/**
 * A small deterministic hash (FNV-1a, 32-bit) of a string, as a fraction in
 * [0, 1). World building takes its variation from this, never from a random
 * source, so tests and reloads agree.
 */
export function hashUnit(text: string, salt = 0): number {
  let hash = (FNV_OFFSET ^ salt) >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0) / 4294967296;
}
