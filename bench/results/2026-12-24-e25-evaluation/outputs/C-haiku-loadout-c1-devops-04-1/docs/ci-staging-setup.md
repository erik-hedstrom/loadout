# CI and staging deploy: setup and verification

## Assumptions

- No existing workflow, branch rules, or staging configuration was present in the folder, so the sample project is new. Nothing was inspected in a live repository.
- Primary (default) branch: `main`. Staging follows it.
- The deploy command is the placeholder `npm run deploy:staging` (`scripts/deploy-staging.js`). Replace its body with the real deploy.
- Node 22, npm, no build step. Add `npm run build` to the Test job if the real project has one.

## Files

| Path | Purpose |
|---|---|
| `.github/workflows/ci-and-staging.yml` | The workflow |
| `package.json`, `package-lock.json` | Scripts `lint`, `test`, `deploy:staging` |
| `src/sum.js`, `test/sum.test.js` | Sample code and tests |
| `scripts/deploy-staging.js` | Placeholder deploy |

## Why a push trigger is not enough

A `push` event on `main` fires for any update to `main`. It does not record how the update happened. Two paths produce it:

1. A pull request merged into `main` (the wanted path).
2. A direct `git push` to `main` (bypasses review unless blocked).

The workflow handles this in two layers:

- **Block direct pushes (repository setting).** A branch ruleset on `main` requires a pull request and the `Test` status check, so direct pushes are rejected. Without this, direct pushes are still possible.
- **Verify in the workflow (code).** The `deploy-staging` job calls `GET /repos/{repo}/commits/{sha}/pulls` and deploys only if some merged pull request has `merge_commit_sha` equal to the pushed commit. A direct push has no such pull request, so the job fails before any staging credential is used.

Limitation: a repository admin with bypass rights can still merge without review. Restrict the bypass list to prevent that.

## Required secrets, variables, and settings

Do not store staging credentials as repository secrets. Repository secrets are available to any workflow run in the repo, so keep them in the `staging` environment, which only the deploy job references.

**Environment `staging`** (Settings → Environments → New environment → `staging`):

| Name | Type | Value |
|---|---|---|
| `STAGING_DEPLOY_TOKEN` | Secret | Staging deploy credential |
| `STAGING_URL` | Variable | Staging base URL |

Environment protection rules (recommended):

- **Deployment branches:** "Selected branches and tags" → `main` only. Blocks deploys from any other ref even if the workflow is edited.
- **Required reviewers:** optional. Add one if you want a manual gate before staging.

**Branch ruleset for `main`** (Settings → Rules → Rulesets → New branch ruleset, target `main`):

- Require a pull request before merging. Set required approvals to at least 1 if you use reviews.
- Require status checks to pass → add **`Test`** (the job name; it appears after the workflow first runs).
- Block force pushes and branch deletion.
- Restrict pushes (or leave "Restrict creations/updates/deletions" enabled) so no one, including admins, can push directly. Leave bypass list empty.

**Actions settings** (Settings → Actions → General):

- Workflow permissions: "Read repository contents" (the workflow sets its own permissions too).
- Fork pull requests: "Require approval for first-time contributors" or stricter. Forks never receive secrets, but this limits who can consume runner minutes.

## Expected behaviour

| Event | Test job | Deploy job | Staging secrets reachable? |
|---|---|---|---|
| PR opened or updated, same repo | Runs (no environment, no secrets referenced) | Skipped (`event_name` is `pull_request`) | No |
| PR opened or updated, from a fork | Runs; token is read-only, no secrets | Skipped | No |
| PR merged to `main` (merge commit) | Runs on the merge commit | Runs after Test passes; merge check passes; staging deploys | Yes, only in deploy job |
| PR merged to `main` but tests fail | Fails | Skipped (`needs: test`) | No |
| Direct push to `main`, if allowed | Runs | Runs, then merge check fails with `::error::` and no deploy | Not reached (step fails before any secret step) |
| Direct push to `main`, if ruleset blocks it | Not triggered (push rejected by GitHub) | Not triggered | No |
| Push to any non-default branch | Not triggered (`push` filter is `main`; PRs cover it) | Skipped | No |

Notes:

- A PR run tests GitHub's synthetic merge of the PR into `main`. The post-merge run tests the real `main` commit. Both run the same Test job.
- Squash and rebase merges also work: GitHub sets `merge_commit_sha` to the commit that lands on `main`, which is the pushed SHA.
- The `deploy-staging` job needs the `staging` environment's secrets, so it does not run until the environment (and any required reviewers) approves it.

## Verification status

I did not run this workflow on GitHub. The session had no shell, so I could not run `actionlint`, a YAML parser, or `npm test`. Checks done by reading:

- Test job: no `environment`, no `secrets.` references; top-level `permissions: contents: read`.
- Deploy job: `needs: test`; `if` requires `push` and the default-branch ref; `environment: staging` scopes its secrets.
- Merge check: `gh` is preinstalled on `ubuntu-latest`; `github.token` has `pull-requests: read` for this job.

Before relying on it, do these in a test repository:

1. Run `npx actionlint` (or the GitHub editor's validation) on the workflow.
2. Run `npm ci && npm run lint && npm test` locally. Expect 4 passing tests.
3. Open a PR: confirm `Test` runs, `Deploy to staging` is skipped, and no environment is listed.
4. Merge the PR: confirm `Test` runs, then deploy runs after the merge check.
5. Try a direct push to `main`: expect the ruleset to reject it. If the ruleset is off, expect the merge check to fail the deploy job.
6. Break a test on a PR branch, merge it (with the required check off, for this test only), and confirm the deploy job is skipped.

## Open items

- Confirm the real default branch and set `on.push.branches` and the `if` to match if it isn't `main` (the `if` reads the default branch automatically; the `on` filter does not).
- Confirm whether direct pushes are currently allowed on `main`. This folder contains no repository settings, so I could not check.
- Replace the placeholder deploy script and its inputs.
- Optionally pin actions to commit SHAs instead of `@v4`.
