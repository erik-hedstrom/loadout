'use strict';

// Placeholder staging deploy. Replace the body with the real deployment command.
// It only runs from the `deploy-staging` job, which has `environment: staging`,
// so STAGING_DEPLOY_TOKEN and STAGING_URL are available only there.

const token = process.env.STAGING_DEPLOY_TOKEN;
const url = process.env.STAGING_URL;

if (!token || !url) {
  console.error('STAGING_DEPLOY_TOKEN and STAGING_URL must be set (staging environment secrets/variables).');
  process.exit(1);
}

console.log(`Deploying ${process.env.GITHUB_SHA ?? 'local'} to ${url} (placeholder, nothing uploaded)`);
