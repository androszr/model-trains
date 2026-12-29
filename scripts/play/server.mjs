/** Building the play copy of the game, serving it, and preparing a browser profile. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

export const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const PLAY_DIR = join(ROOT, 'build', 'play');
const OUT_DIR = 'build/play/site';

/** The play copy: the only build that carries the read-out, and one that sends no analytics. */
export async function buildSite({ outDir = OUT_DIR, minify } = {}) {
  process.env.VITE_POSTHOG_KEY = '';
  // So the same commit builds the same bytes in every folder, with or without a `.env.local`.
  process.env.VITE_POSTHOG_HOST = '';
  await build({ root: ROOT, mode: 'play', logLevel: 'warn', build: { outDir, emptyOutDir: true, ...(minify === undefined ? {} : { minify }) } });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/**
 * A browser profile and the port its pages are served on. A named profile keeps both, because saved
 * data belongs to the address including the port; an unnamed one is new and empty, and is removed.
 */
export async function prepareProfile({ profile, clear }) {
  const profiles = join(PLAY_DIR, 'profiles');
  mkdirSync(profiles, { recursive: true });
  if (!profile) {
    const dir = mkdtempSync(join(profiles, 'tmp-'));
    return { dir, port: await freePort(), remove: () => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) };
  }
  const dir = join(profiles, profile);
  if (clear) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const portFile = join(dir, 'port.txt');
  let port;
  try {
    port = Number(readFileSync(portFile, 'utf8'));
  } catch {
    port = 0;
  }
  if (!port) {
    port = await freePort();
    writeFileSync(portFile, String(port));
  }
  return { dir, port, remove: () => {} };
}

/** Serves the play copy, or another built folder (`outDir`, from the root). */
export async function serve(port, outDir = OUT_DIR) {
  const ours = process.listeners('SIGTERM');
  let server;
  try {
    server = await preview({ root: ROOT, mode: 'play', logLevel: 'silent', build: { outDir }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
  } catch (error) {
    throw new Error(`could not serve the game on port ${port} (is another run of this profile still open?): ${error.message}`, { cause: error });
  }
  // Vite exits the process on SIGTERM by itself, before the caller can put its browser and folder away.
  for (const listener of process.listeners('SIGTERM')) if (!ours.includes(listener)) process.off('SIGTERM', listener);
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => {
      server.httpServer.closeAllConnections?.();
      return new Promise((resolve) => server.httpServer.close(() => resolve()));
    },
  };
}
