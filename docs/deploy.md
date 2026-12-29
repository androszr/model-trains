# Publishing Model Trains

The public address is <https://model-trains.vercel.app> (the Vercel project's
production address).

A push to `main` on GitHub runs the checks (`ci.yml`). When they pass, the same
run calls `deploy.yml`, which publishes exactly the page those checks built.
Nothing is published from a pull request. No key is stored on GitHub or in the
project: the publish job proves who it is with a pass that lasts ten minutes and
may only deploy this one project.

## Set-up, once

Do these in order.

### 1. The project and the first deployment

Who: Lead Agents or the person, on this Mac, signed in to Vercel. Already done
on 29 December 2026: the project `model-trains` exists in the team `sawa12` and
the game was uploaded by hand. Do not create it again. For the record:

```bash
vercel project add model-trains --scope <team slug>
```

`vercel link` writes a `.env.local` file holding a short-lived token. Never
upload it and never commit it. The `.vercel` folder stays on this Mac too.

### 2. The policy that lets GitHub publish

Who: the person, or whoever the Chief Agent names.

```bash
vercel oidc-policies create --name model-trains-github-deploy \
  --issuer https://token.actions.githubusercontent.com \
  --claim aud=https://github.com/androszr \
  --claim repository=androszr/model-trains \
  --claim ref=refs/heads/main \
  --claim event_name=push \
  --command deploy \
  --project model-trains
vercel oidc-policies inspect <the pol_... id it printed>
```

It is not known whether Vercel's plan allows this kind of policy; this command
is the first real proof. If it is refused for the plan, the other way is a
team token with an end date, stored with `gh secret set VERCEL_TOKEN`. That is
not built. It takes a code change: in `deploy.yml` remove the sign-in step and
give the publish step `VERCEL_TOKEN: ${{ secrets.VERCEL_TOKEN }}` and
`VERCEL_ORG_ID: ${{ vars.VERCEL_ORG_ID }}` in its `env`; add `secrets: inherit`
to the `deploy` job in `ci.yml`; and change the tests in
`scripts/deploy/workflows.test.mjs` about the stored key and the sign-in step.

Optional hardening, not set up: one more claim, `job_workflow_ref`, would tie
the policy to the file `deploy.yml` on `main`.

### 3. The two IDs

Who: the same. They are not secrets, so they are GitHub variables. They are
`orgId` and `projectId` in `.vercel/project.json` after a hand deployment, or on
the dashboard's team General and project General pages.

```bash
gh variable set VERCEL_ORG_ID --repo androszr/model-trains --body team_...
gh variable set VERCEL_PROJECT_ID --repo androszr/model-trains --body prj_...
```

Until both are set, a push shows "Not published" on the run, with the reason,
and the run still passes.

### 4. Send a finished step to GitHub

Who: a Lead Agent, after each finished step that is merged and has passed its
checks. The autopilot never does this.

Local `main` is never sent as it is: its commits carry a private email address.
Instead one new commit is made, holding local `main`'s files, with the public
`main` as its only parent and GitHub's hidden address
(`<number>+androszr@users.noreply.github.com`) as author and committer.

```bash
git fetch origin
node scripts/deploy/public-commit.mjs
```

The script sends nothing. It prints the new commit's id, or refuses and says
why, naming the file and line but never the found value. A file whose own name
is the finding is called `changed file N`, its place in
`git diff --name-only --no-renames --diff-filter=AMT origin/main main`. The
author is taken from the public `main`; `GIT_AUTHOR_*` and `GIT_COMMITTER_*`
override it.

Before sending, look once for what a script cannot know: work material and
anything about other people. Read the commit's author, committer, message and
file list:

```bash
git show --stat --format=fuller <id>
git diff --stat origin/main <id>
```

Any finding means nothing is sent; report what and where. Otherwise send that
one commit, once, never forced and with no tags:

```bash
git push --no-follow-tags origin <id>:main
```

If that commit reached GitHub before the set-up was finished, publish it
afterwards by opening its run under Actions and choosing "Re-run all jobs". The
built page is kept for one day, so re-running only the failed job may not find
it.

## What you see afterwards

- On GitHub, under Actions, the run shows the checks and then "Publish". Its
  summary says "Published" and the commit, with a link to that one deployment,
  which may ask for a Vercel sign-in. The public address above does not.
- If a newer commit arrived while the checks ran, the older run says
  "Not published: a newer commit is queued".
- A sign-in step that fails (the log shows only a `curl` 4xx error) means the
  policy is missing or does not match, or a second one matches too: check the
  claims, or give the sign-in step its `policy` input.
- Safari may still ask once for `/favicon.ico`; the page carries its own icon.

## Notes

- Only the built page is uploaded, already built. Vercel builds nothing, so its
  build-time system variables are not available; the game needs none.
- The public build sets no `VITE_POSTHOG_KEY`, so analytics are off there.
- The actions and the Vercel program are pinned to exact versions. They stay on
  them until somebody moves them.

## Switching it off

Remove the two variables (`gh variable delete VERCEL_ORG_ID --repo
androszr/model-trains`, and the same for `VERCEL_PROJECT_ID`). This is the quiet
off switch: the runs pass and say "Not published".

Deleting only the policy (`vercel oidc-policies`) also stops publishing, but the
publish job then fails red on every push to `main`.
