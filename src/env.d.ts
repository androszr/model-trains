/// <reference types="vite/client" />

/** `package.json`'s version, put in by `vite.config.ts`'s `define`. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** PostHog's public project key (`phc_…`), set at build time; empty or absent turns analytics off. */
  readonly VITE_POSTHOG_KEY?: string;
  /** PostHog's ingestion host; `https://eu.i.posthog.com` when absent. */
  readonly VITE_POSTHOG_HOST?: string;
}
