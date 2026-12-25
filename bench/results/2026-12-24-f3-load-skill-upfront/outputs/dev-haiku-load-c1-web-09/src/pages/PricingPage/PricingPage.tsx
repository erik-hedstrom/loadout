import { useId, useState } from 'react';
import { BillingToggle } from '../../components/BillingToggle/BillingToggle';
import { PlanCard } from '../../components/PlanCard/PlanCard';
import { PLANS, type BillingPeriod, type Plan } from '../../data/plans';
import styles from './PricingPage.module.css';

/** Pricing page: intro, billing toggle, and plan cards. */
export function PricingPage() {
  const [billing, setBilling] = useState<BillingPeriod>('annual');
  const [statusMessage, setStatusMessage] = useState('');
  const headingId = useId();

  function handleSelect(plan: Plan) {
    // Placeholder: the sign-up flow is not part of this page yet.
    setStatusMessage(`${plan.name} plan selected. Sign-up is not connected yet.`);
  }

  return (
    <section className={styles.page} aria-labelledby={headingId}>
      <div className={styles.intro}>
        <p className={styles.eyebrow}>Pricing</p>
        <h1 id={headingId} className={styles.title}>
          Simple plans for every team
        </h1>
        <p className={styles.lead}>
          Start free, then upgrade when your projects need more room. Annual billing saves two months.
        </p>
      </div>

      <BillingToggle value={billing} onChange={setBilling} />

      <ul className={styles.grid} role="list">
        {PLANS.map((plan) => (
          <li key={plan.id} className={styles.gridItem}>
            <PlanCard plan={plan} billing={billing} onSelect={handleSelect} />
          </li>
        ))}
      </ul>

      <p className={styles.status} role="status">
        {statusMessage}
      </p>

      <p className={styles.footnote}>Prices in USD. Annual plans are billed once per year.</p>
    </section>
  );
}
