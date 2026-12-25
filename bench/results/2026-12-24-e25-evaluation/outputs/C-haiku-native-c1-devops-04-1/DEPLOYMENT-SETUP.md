# Pull request tests and staging deploy after merge

Workflow: `.github/workflows/ci-and-staging-deploy.yml`

## What was found, and what was assumed

- The working folder (`work\none`) was empty. The second folder (`work\native`) holds skill files only. It has no `.github/` workflow, no `package.json`, no test command, no deploy config, and no git repository.
- Nothing existing was changed. The workflow, a sample Node project (`package.json`, `package-lock.json`, `test/`, `scripts/deploy-staging.js`), and this guide are new files.
- **Primary branch: assumed to be `main`.** No configuration says otherwise. If the default branch differs, change `branches: [main]` in the trigger and the `refs/heads/main` checks in the workflow.
- **Test command:** `npm test` (sample: `node --test`). **Deploy command:** `npm run deploy:staging` (sample placeholder, which uploads nothing).
- I could not read the live repository settings, so the branch rules below are a recommended configuration, not a verified current state.
- Bash was unavailable in this session. I could not run the workflow, `npm`, or `actionlint`. Verification is by reading the files and by the test plan below.

## Expected behavior

| Event | `test` job | `verify-merge` | `deploy-staging` | Staging secrets accessed? |
|---|---|---|---|---|
| Pull request opened or updated (including from forks) | Runs | Skipped | Skipped | No |
| PR merged into `main` (merge, squash, or rebase) | Runs on the merge commit | Finds a merged PR for the commit, so `merged=true` | Runs only if `test` passed | Yes, `staging` environment only |
| Direct push to `main` that the rules allow (e.g. by an admin bypass) | Runs | `merged=false`, notice "direct push", deploy skipped | Skipped | No |
| Direct push to `main` that the rules block | Rejected by GitHub, no run | No run | No run | No |
| Push to any other branch | Not triggered | Not triggered | Not triggered | No |

### Why a push trigger alone does not mean a merge

A `push` event fires whenever the commits on a watched branch change. That includes a PR merge (merge commit, squash commit, or fast-forward/rebase of the PR commits), and it also includes a direct push. The event payload does not say which happened.

The workflow handles this in two layers:

1. **Branch rules (the real control).** If `main` requires a pull request, direct pushes are rejected before any workflow runs. The only way in is a merged PR.
2. **`verify-merge` job (backup).** It asks GitHub whether the pushed commit belongs to a PR that was merged into `main`. If not, the deploy is skipped. This covers administrator bypasses and rule misconfigurations.

`pull_request_target` is deliberately not used. It would give fork PRs access to secrets.

## Required secrets and variables

Create these in **Settings > Environments > staging**. Do not put them at repository level. Then only the `deploy-staging` job can read them.

| Name | Type | Value |
|---|---|---|
| `STAGING_DEPLOY_TOKEN` | Environment secret | Credential your deploy command uses. Replace with OIDC if your cloud supports it. |
| `STAGING_URL` | Environment variable | Staging base URL |

`GITHUB_TOKEN` is provided automatically. The workflow grants it only `contents: read`, plus `pull-requests: read` in the `verify-merge` job.

## Required repository and branch settings

1. **Settings > Actions > General > Workflow permissions:** "Read repository contents and packages permissions" (the default for new repos).
2. **Settings > Actions > General > Fork pull request workflows:** "Require approval for first-time contributors" (recommended).
3. **Settings > Environments > staging:**
   - Deployment branches and tags: **Selected branches**, with only `main` allowed.
   - Optional: **Required reviewers**, if you want a manual approval gate before staging.
4. **Settings > Rules > Rulesets (or Settings > Branches), rule for `main`:**
   - Require a pull request before merging.
   - Require status checks to pass, with the check **`test`** added. This is the job name, and it must match exactly.
   - Optional: Require branches to be up to date before merging.
   - Block force pushes.
   - Restrict deletions.
   - Add the admins to the rule (**Include administrators** / no bypass). Without this, admins can push directly, and `verify-merge` is the only protection.

Check whether direct pushes are allowed: open the `main` rule and confirm that "Require a pull request before merging" is on, and that no bypass list includes people who should not push directly.

## Verification test plan

Run these in a test repository or on a throwaway branch before relying on the setup.

1. **PR with a failing test:** `test` shows red, merge is blocked by the required check. The run has no `deploy-staging` job.
2. **PR with passing tests:** `test` is green. The run has no `verify-merge` or `deploy-staging` jobs.
3. **Fork PR:** runs `test` only after approval. The run has no access to secrets.
4. **Merge a passing PR into `main`:** the push run has `test`, then `verify-merge` with `merged=true`, then `deploy-staging`. Check the run's "Environments" link and confirm it used the `staging` environment.
5. **Direct push to `main`:** if the rules block it, the push is rejected and no run starts. If an admin bypasses the rule, the run shows `verify-merge` with `merged=false` and the notice, and `deploy-staging` is skipped.
6. **Failing test on `main`:** if a bad commit reaches `main` (for example through a bypass), `test` fails, and `deploy-staging` is skipped because its `needs` failed.
7. **Missing secret:** remove `STAGING_DEPLOY_TOKEN` temporarily. The deploy step fails with "Missing required environment variables", and nothing is deployed.

## Notes

- Pin the `actions/*` versions to commit SHAs before production use.
- Deploys to staging are queued (`cancel-in-progress: false`). If several merges land quickly, GitHub keeps only the newest waiting deploy, so staging ends up on the latest merged commit.
- `verify-merge` fails closed. If the GitHub API call fails, the step fails and the deploy is skipped.
