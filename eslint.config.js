import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    // Flat config walks dot-folders; the agent pack's folders are not ours to lint.
    ignores: [
      'dist/',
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
    // Convention 1: track logic and layout data are renderer-free.
    files: ['src/track/**', 'src/layouts/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['three', 'three/*'],
              message: 'src/track and src/layouts must not import three — keep them renderer-free.',
            },
          ],
        },
      ],
    },
  },
);
