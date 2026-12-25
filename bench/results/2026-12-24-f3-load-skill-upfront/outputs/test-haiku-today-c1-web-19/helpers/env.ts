function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. See .env.example and README.md.`);
  }
  return value;
}

export const env = {
  baseURL: () => required('E2E_BASE_URL').replace(/\/+$/, ''),
  mailApiUrl: () => required('E2E_MAIL_API_URL').replace(/\/+$/, ''),
  emailDomain: () => process.env.E2E_EMAIL_DOMAIN ?? 'e2e.example.test',
  adminToken: () => process.env.E2E_ADMIN_TOKEN || undefined,
};

// Routes and test IDs for the auth UI. Adjust here if the app differs.
export const routes = {
  signup: '/signup',
  login: '/login',
  dashboard: '/dashboard',
  verifyLinkPattern: /https?:\/\/[^\s"'<>]*verify-email[^\s"'<>]*/,
};
