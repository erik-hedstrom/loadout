// Placeholder staging deploy. Replace the body with the real deploy command.
const required = ['STAGING_DEPLOY_TOKEN', 'STAGING_URL'];
const missing = required.filter((name) => !process.env[name]);

if (missing.length > 0) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

console.log(
  `Deploying ${process.env.GITHUB_SHA ?? 'local build'} to ${process.env.STAGING_URL} (placeholder: nothing was uploaded)`
);
