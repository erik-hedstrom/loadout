'use strict';

// Sample staging deploy command. Replace the request below with the real
// deployment process. It reads everything from the environment so no
// credentials are stored in the repository.

const { STAGING_URL, STAGING_DEPLOY_TOKEN, DEPLOY_SHA } = process.env;

const required = { STAGING_URL, STAGING_DEPLOY_TOKEN, DEPLOY_SHA };
for (const [name, value] of Object.entries(required)) {
  if (!value) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
}

async function main() {
  const res = await fetch(new URL('/deploy', STAGING_URL), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${STAGING_DEPLOY_TOKEN}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ sha: DEPLOY_SHA }),
  });

  if (!res.ok) {
    console.error(`Deploy failed: HTTP ${res.status} ${await res.text()}`);
    process.exit(1);
  }

  console.log(`Deployed ${DEPLOY_SHA} to staging`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
