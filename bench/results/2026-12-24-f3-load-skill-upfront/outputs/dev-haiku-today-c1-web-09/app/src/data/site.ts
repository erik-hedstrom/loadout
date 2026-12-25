/** Sample content. Replace with the project's real content source (CMS, API, or constants). */

export interface NavLink {
  label: string;
  href: string;
}

export const NAV_LINKS: NavLink[] = [
  { label: 'Product', href: '#features' },
  { label: 'Pricing', href: '#plans' },
  { label: 'Docs', href: '#docs' },
  { label: 'Contact', href: '#contact' },
];

export interface Plan {
  id: string;
  name: string;
  price: string;
  summary: string;
  features: string[];
}

export const PLANS: Plan[] = [
  {
    id: 'starter',
    name: 'Starter',
    price: '$0',
    summary: 'For individuals trying things out.',
    features: ['Up to 3 projects', 'Community support', '1 GB storage'],
  },
  {
    id: 'team',
    name: 'Team',
    price: '$24',
    summary: 'For small teams shipping together.',
    features: ['Unlimited projects', 'Email support', '50 GB storage', 'Shared workspaces'],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    price: 'Custom',
    summary: 'For organisations with compliance needs.',
    features: ['SSO and audit logs', 'Dedicated success manager', 'Custom data retention'],
  },
];

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const FAQS: FaqItem[] = [
  {
    id: 'billing',
    question: 'Can I change plans later?',
    answer: 'Yes. Upgrades take effect immediately and downgrades apply at the next billing date.',
  },
  {
    id: 'trial',
    question: 'Is there a free trial for Team?',
    answer: 'Team includes a 14-day trial with no card required.',
  },
  {
    id: 'cancel',
    question: 'How do I cancel?',
    answer: 'Open Billing settings and choose Cancel plan. Your data stays available for 30 days.',
  },
];
