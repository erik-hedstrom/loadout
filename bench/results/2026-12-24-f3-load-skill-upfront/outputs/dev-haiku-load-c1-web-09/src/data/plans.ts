export type BillingPeriod = 'monthly' | 'annual';

export interface Plan {
  id: string;
  name: string;
  description: string;
  /** USD per seat per month. `null` means custom pricing (contact sales). */
  monthlyPrice: number | null;
  /** USD per seat per month when billed annually. `null` means custom pricing. */
  annualPrice: number | null;
  highlighted: boolean;
  badge?: string;
  ctaLabel: string;
  features: readonly string[];
}

/** Sample content standing in for the real copy in the Figma file. */
export const PLANS: readonly Plan[] = [
  {
    id: 'starter',
    name: 'Starter',
    description: 'For individuals exploring the basics.',
    monthlyPrice: 0,
    annualPrice: 0,
    highlighted: false,
    ctaLabel: 'Start for free',
    features: ['Up to 3 projects', '1 GB of storage', 'Community support'],
  },
  {
    id: 'team',
    name: 'Team',
    description: 'For small teams shipping together.',
    monthlyPrice: 12,
    annualPrice: 10,
    highlighted: true,
    badge: 'Most popular',
    ctaLabel: 'Start free trial',
    features: ['Unlimited projects', '50 GB of storage', 'Shared workspaces', 'Priority email support'],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    description: 'For organizations with security and scale needs.',
    monthlyPrice: null,
    annualPrice: null,
    highlighted: false,
    ctaLabel: 'Contact sales',
    features: ['Single sign-on (SSO)', 'Audit logs', 'Custom data retention', 'Dedicated success manager'],
  },
];
