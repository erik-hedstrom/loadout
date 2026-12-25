# CI and staging deploy setup

Workflow: `.github/workflows/ci-and-deploy.yml`

## What the workflow does

| Event | `test` job | `deploy-staging` job | Secrets available |
|---|---|---|---|
| Pull request (same repo or fork) | Runs | Skipped (no `push` event) | None. The workflow references no secrets on this path. |
| Merge of a PR into the default branch | Runs on the merge commit | Runs only if `test` passes and the commit belongs to a merged PR | `staging` environment only, in the deploy job |
| Direct push to the default branch | Runs | Refuses (no merged PR behind the commit) | Not exposed to the deploy step |
| Push to any other branch | Not triggered | Not triggered | None |

## Why a push trigger alone is not enough

A `push` event fires whenever the default branch moves. That includes:

- a merge of a pull request (merge commit, squash, or rebase), and
- a direct `git push` to the branch, if the repository allows it.

A `push: branches: [main]` trigger therefore cannot tell a merge from a direct push. Two controls close that gap:

1. **Branch rules block direct pushes.** The ruleset that requires pull requests is what makes "reached the default branch" mean "was merged". This lives in repository settings, not the workflow file (step 2 below).
2. **The deploy job checks the commit.** The `Confirm commit came from a merged pull request` step calls `GET /repos/{repo}/commits/{sha}/pulls` and requires a merged PR into the default branch. If someone bypasses the rules and pushes directly, the deploy stops.

Neither control works alone. Without (1), direct pushes reach `main` and the workflow only catches them at deploy time. Without (2), a bypass (for example an admin bypass) could deploy unreviewed code.

## Repository settings to apply

### 1. Secrets and variables (environment `staging`)

Create the environment at **Settings → Environments → New environment → `staging`**.

| Kind | Name | Value |
|---|---|---|
| Environment secret | `STAGING_DEPLOY_TOKEN` | Credential for the staging deploy API. Use the least-privileged token that can deploy. |
| Environment variable | `STAGING_URL` | Base URL of staging, e.g. `https://staging.example.com` (placeholder) |

Do **not** add these as repository-level secrets. Repository-level secrets are visible to every job in the repo. Environment-level secrets are released only to jobs that reference the environment.

Environment protection rules for `staging`:

- **Deployment branches and tags:** "Selected branches" → add only the default branch (`main`). This blocks the environment from being used by any other branch.
- **Required reviewers:** optional. Add them if a human must approve each staging deploy.

The repository needs no other secrets for this workflow. `GITHUB_TOKEN` is provided automatically.

### 2. Branch ruleset for the default branch

**Settings → Rules → Rulesets → New branch ruleset**, target: default branch.

- [x] Restrict deletions
- [x] Block force pushes
- [x] Require a pull request before merging
  - Required approvals: at least 1 (your team's policy)
  - Dismiss stale approvals when new commits are pushed (recommended)
- [x] Require status checks to pass
  - Add the check **`test`** (the job name in the workflow). Do not add `deploy-staging`.
  - Enable "Require branches to be up to date before merging" (recommended)
- [x] Require conversation resolution before merging (recommended)
- **Bypass list:** leave empty, or limit it to an emergency role. Do not let every admin bypass silently.

With "Require a pull request before merging" enabled, a direct `git push` to the default branch is rejected for everyone not on the bypass list.

### 3. Repository Actions settings

**Settings → Actions → General**

- Workflow permissions: **Read repository contents permission** (the workflow sets per-job permissions explicitly).
- Fork pull request workflows: keep the default ("Require approval for first-time contributors" or stricter). PR runs from forks already get no secrets, so this is defense in depth.

### 4. Make the default branch name match the config

`deploy/staging.config.json` has `deployBranch: null`, which means staging follows the default branch. The workflow's trigger is hardcoded to `main`, and its deploy `if:` uses `github.event.repository.default_branch`. If the default branch is ever renamed, update the `push.branches` list in the workflow to match.

## Verification checklist

Run these after applying the settings. Each one has an expected result.

**Pull request (no secrets, no deploy)**

1. Open a PR with a failing test (e.g. change `assert.equal(add(2, 3), 5)` to `6`).
   - Expected: `test` fails, the PR cannot merge, `deploy-staging` does not appear.
2. Fix the test and push.
   - Expected: `test` passes and `deploy-staging` still does not appear. The run log shows no `staging` environment.
3. Open a PR from a fork.
   - Expected: `test` runs. No secrets are available to it.

**Merge (deploy after tests)**

4. Merge the green PR into `main`.
   - Expected: a `push` run starts. `test` passes, then `deploy-staging` waits for the `staging` environment (or runs immediately, if no reviewers are set), runs the merged-PR check, and deploys. The deploy log shows `Deployed <sha> to staging`.
5. Re-run the same push run after deleting the merged PR's head branch.
   - Expected: the merged-PR check still passes, since it uses the commit-to-PR association rather than the branch.

**Direct push (should be blocked)**

6. Try `git push origin main` with a new commit, with no PR.
   - Expected with the ruleset active: rejected by GitHub (`protected branch` error). No workflow run.
7. Confirm the defense-in-depth path by temporarily adding yourself to the bypass list, then push a commit directly to `main`.
   - Expected: `test` runs and passes, then `deploy-staging` fails at the "Confirm commit came from a merged pull request" step with `Refusing to deploy a direct push`. Nothing is deployed. Remove yourself from the bypass list afterward.

**Test gating**

8. Merge a PR whose tests pass locally but fail on CI (e.g. a test depending on an environment variable).
   - Expected: `test` fails on the push run, and `deploy-staging` is shown as skipped because its `needs: test` did not succeed.

## Not verified here

This folder had no existing repository to inspect, so these were created as sample inputs:

- `package.json`, `src/`, `test/` (sample Node project, dependency-free)
- `scripts/deploy-staging.js` (placeholder deploy request; replace with the real deploy process)
- `deploy/staging.config.json` (sample config; assumes staging follows the default branch)

The workflow has not been run on GitHub, and the sample tests were not executed in this session (no shell was available). Before relying on it, run the checklist above in a real repository.

## Notes on actions versions

The workflow uses `actions/checkout@v4` and `actions/setup-node@v4`, which are first-party actions on version tags. Pinning to commit SHAs is recommended if your policy requires it; SHAs were not looked up here. The workflow has no third-party actions.

## Adding dependencies later

The sample has no dependencies, so `package-lock.json` is not present and the workflow uses `npm test` without `npm ci`. Once you add dependencies, commit `package-lock.json`, then change the `test` job to use `npm ci` and set `cache: npm` on `setup-node`.
