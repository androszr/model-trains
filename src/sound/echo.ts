/**
 * How far inside the tunnel the engine is, as a level for the echo's send:
 * 0 outside, 1 deep inside, blending over `ECHO_FADE` either side of a mouth.
 * Pure arithmetic over the bore the smoke already uses; imports nothing from
 * three or the renderer.
 */
import { nearestMouth, type TunnelBore } from '../track/tunnelBore';

/** Board units either side of a mouth over which the level blends: 0 this far outside, 0.5 at the mouth, 1 this far inside. */
export const ECHO_FADE = 0.5;
/** Time constant of the glide the audio graph applies to the send gain. */
export const ECHO_GLIDE_SECONDS = 0.08;

function smoothstep(a: number, b: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - a) / Math.max(b - a, 1e-9)));
  return t * t * (3 - 2 * t);
}

/** 0 to 1: how far inside the bore the point is; 0 without a tunnel, beside it or for a bad coordinate. */
export function tunnelEcho(bore: TunnelBore | null, x: number, z: number): number {
  if (!bore || !Number.isFinite(x) || !Number.isFinite(z)) return 0;
  const near = nearestMouth(bore, x, z);
  if (Math.abs(near.across) > bore.halfWidth) return 0;
  return 1 - smoothstep(-ECHO_FADE, ECHO_FADE, near.beyond);
}

/** True on the frame the echo starts: the level was 0 and is now above it (the engine has reached a mouth). */
export function echoStarted(previous: number, next: number): boolean {
  return !(previous > 0) && next > 0;
}
