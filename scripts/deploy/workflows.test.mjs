// The safety rules of publishing, read from the workflow files as text.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');
const ci = read('.github/workflows/ci.yml');
const deploy = read('.github/workflows/deploy.yml');
const nvmrc = read('.nvmrc').trim();
const both = `${ci}\n${deploy}`;

const onMain = "github.event_name == 'push' && github.ref == 'refs/heads/main'";

/** The lines under `  <name>:` up to the next line indented as little. */
function block(text, name, indent = 2) {
  const lines = text.split('\n');
  const start = lines.indexOf(`${' '.repeat(indent)}${name}:`);
  expect(start, `no ${name} block`).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.trim() !== '' && line.search(/\S/) <= indent);
  return rest.slice(0, end < 0 ? undefined : end).join('\n');
}

/** Each step of a job, from its `      - ` line to the next one. */
const steps = (text) => text.split(/^ {6}- /m).slice(1);

/** The shell script of the step with `id: gate`. */
function gateScript() {
  const step = steps(deploy).find((text) => text.includes('id: gate'));
  const lines = step.slice(step.indexOf('run: |\n') + 'run: |\n'.length).split('\n');
  return lines.map((line) => line.slice(10)).join('\n');
}

function runGate(vars) {
  const folder = mkdtempSync(join(tmpdir(), 'deploy-gate-'));
  const output = join(folder, 'output');
  const summary = join(folder, 'summary');
  writeFileSync(output, '');
  writeFileSync(summary, '');
  const result = spawnSync('bash', ['-c', gateScript()], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary, ...vars },
  });
  const done = {
    status: result.status,
    stdout: result.stdout,
    output: readFileSync(output, 'utf8'),
    summary: readFileSync(summary, 'utf8'),
  };
  rmSync(folder, { recursive: true, force: true });
  return done;
}

describe('publishing workflows', () => {
  it('pins every outside action to a full commit', () => {
    const used = [...both.matchAll(/uses:\s*([^\s#]+)/g)].map((match) => match[1]);
    const outside = used.filter((name) => !name.startsWith('./'));
    expect(outside.length).toBeGreaterThan(0);
    for (const name of outside) expect(name).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
  });

  it('holds no stored key, no risky trigger, no moving version and no analytics key', () => {
    expect(both).not.toMatch(/secrets\.|pull_request_target|@latest|VITE_POSTHOG_KEY/);
  });

  it('can only be called, never started', () => {
    const triggers = block(deploy, 'on', 0)
      .split('\n')
      .filter((line) => /^ {2}\S/.test(line));
    expect(triggers).toEqual(['  workflow_call:']);
  });

  it('publishes only after the checks, on a push to main, with the pass given to that job alone', () => {
    const job = block(ci, 'deploy');
    expect(job).toContain('needs: quality');
    expect(job).toContain(`if: ${onMain}`);
    expect(job).toContain('uses: ./.github/workflows/deploy.yml');
    expect(job).toContain('id-token: write');
    expect(ci.match(/id-token: write/g)).toHaveLength(1);
    expect(deploy).not.toContain('actions/checkout');
    expect(deploy).not.toContain('pnpm install');
  });

  it('installs one exact version of the Vercel program', () => {
    expect(deploy.match(/vercel@\d+\.\d+\.\d+/g)).toEqual(['vercel@69.10.0']);
  });

  it('installs it before signing in, running no install script', () => {
    const all = steps(deploy);
    const install = all.findIndex((step) => step.includes('npm install'));
    const signIn = all.findIndex((step) => step.includes('vercel/authenticate-cli-action@'));
    expect(all[install]).toContain('--ignore-scripts');
    expect(install).toBeGreaterThanOrEqual(0);
    expect(signIn).toBeGreaterThan(install);
    expect(deploy.match(/npm install/g)).toHaveLength(1);
  });

  it('runs it on the same Node as the checks', () => {
    expect(deploy.match(/node-version: (\d+)/)?.[1]).toBe(nvmrc.split('.')[0]);
  });

  it('takes the page the checks of the same run built', () => {
    const upload = steps(block(ci, 'quality')).find((step) => step.startsWith('uses: actions/upload-artifact@'));
    expect(upload).toContain(`if: ${onMain}`);
    expect(upload).toContain('name: site');
    expect(upload).toContain('path: dist/');
    const download = steps(deploy).find((step) => step.includes('actions/download-artifact@'));
    expect(download).toContain('name: site');
    expect(download).toContain('path: .vercel/output/static');
    expect(download).not.toContain('run-id');
  });

  it('never cancels a run on main, and never a publish', () => {
    expect(ci).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
    expect(deploy).toContain('cancel-in-progress: false');
  });

  it('holds back every later step until the set-up is done and the commit is the newest', () => {
    const later = steps(deploy).slice(1);
    for (const step of later) expect(step).toContain("steps.gate.outputs.configured == 'true'");
    for (const step of later.slice(1)) expect(step).toContain("steps.current.outputs.stale != 'true'");
  });

  it.each([
    ['both IDs are missing', {}],
    ['only the team ID is set', { VERCEL_ORG_ID: 'team_x' }],
    ['only the project ID is set', { VERCEL_PROJECT_ID: 'prj_x' }],
  ])('says "not published" and passes when %s', (_, vars) => {
    const done = runGate({ VERCEL_ORG_ID: '', VERCEL_PROJECT_ID: '', ...vars });
    expect(done.status).toBe(0);
    expect(done.output).toBe('configured=false\n');
    expect(done.stdout).toContain('::notice');
    expect(done.stdout).toContain('Not published');
    expect(done.summary).toContain('docs/deploy.md');
  });

  it('goes ahead when both IDs are set', () => {
    const done = runGate({ VERCEL_ORG_ID: 'team_x', VERCEL_PROJECT_ID: 'prj_x' });
    expect(done.status).toBe(0);
    expect(done.output).toBe('configured=true\n');
    expect(done.summary).toBe('');
  });
});
