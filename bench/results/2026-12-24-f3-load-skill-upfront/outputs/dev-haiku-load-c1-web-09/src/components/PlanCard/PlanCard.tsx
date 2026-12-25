import type { BillingPeriod, Plan } from '../../data/plans';
import styles from './PlanCard.module.css';

interface PlanCardProps {
  plan: Plan;
  billing: BillingPeriod;
  onSelect: (plan: Plan) => void;
}

interface FormattedPrice {
  amount: string;
  unit: string;
}

/** Formats the price for the active billing period. */
function formatPrice(plan: Plan, billing: BillingPeriod): FormattedPrice {
  const price = billing === 'annual' ? plan.annualPrice : plan.monthlyPrice;
  if (price === null) {
    return { amount: 'Custom', unit: 'Tailored to your organization' };
  }
  if (price === 0) {
    return { amount: 'Free', unit: 'Forever' };
  }
  return {
    amount: `$${price}`,
    unit: billing === 'annual' ? 'per seat, per month, billed yearly' : 'per seat, per month',
  };
}

/**
 * A single pricing plan. The heading is h2 (page has one h1). The CTA includes
 * the plan name in a visually hidden span so repeated "Start free trial" style
 * labels are distinguishable in a list of buttons.
 */
export function PlanCard({ plan, billing, onSelect }: PlanCardProps) {
  const headingId = `plan-${plan.id}-title`;
  const price = formatPrice(plan, billing);

  const cardClass = plan.highlighted ? `${styles.card} ${styles.highlighted}` : styles.card;
  const ctaClass = plan.highlighted ? `${styles.cta} ${styles.ctaPrimary}` : styles.cta;

  return (
    <article className={cardClass} aria-labelledby={headingId}>
      <header className={styles.header}>
        <h2 id={headingId} className={styles.name}>
          {plan.name}
        </h2>
        {plan.badge ? <span className={styles.badge}>{plan.badge}</span> : null}
      </header>

      <p className={styles.description}>{plan.description}</p>

      <p className={styles.price}>
        <span className={styles.amount}>{price.amount}</span>
        <span className={styles.unit}>{price.unit}</span>
      </p>

      <button type="button" className={ctaClass} onClick={() => onSelect(plan)}>
        {plan.ctaLabel}
        <span className="visually-hidden"> for the {plan.name} plan</span>
      </button>

      <h3 className={styles.featuresTitle}>What's included</h3>
      <ul className={styles.features} role="list">
        {plan.features.map((feature) => (
          <li key={feature} className={styles.feature}>
            <span className={styles.check} aria-hidden="true">
              ✓
            </span>
            <span>{feature}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
