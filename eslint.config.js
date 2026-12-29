import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    // Flat config walks dot-folders; the agent pack's folders are not ours to lint.
    ignores: [
      'dist/',
      'build/',
      'coverage/',
      'node_modules/',
      '.claude/',
      '.agents/',
      '.codex/',
      '.grok/',
      '.dark-army/',
      '.worktrees/',
      'security-audit/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
  {
    files: ['eslint.config.js', 'vite.config.ts'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    // The play command drives a browser from Node, and hands it snippets to run in the page.
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
  },
  {
    // Convention 1: track logic, layout data and driving logic are renderer-free.
    files: ['src/track/**', 'src/layouts/**', 'src/drive/**', 'src/sound/**', 'src/edit/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['three', 'three/*'],
              message: 'src/track, src/layouts, src/drive, src/sound and src/edit must not import three — keep them renderer-free.',
            },
            {
              group: ['**/render/*', '**/render/**'],
              message: 'src/track, src/layouts, src/drive, src/sound and src/edit must not import src/render — they take numbers, not meshes.',
            },
          ],
        },
      ],
    },
  },
);
