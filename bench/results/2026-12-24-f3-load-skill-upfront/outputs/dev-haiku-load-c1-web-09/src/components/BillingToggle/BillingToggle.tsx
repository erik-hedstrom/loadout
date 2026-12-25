import { useId } from 'react';
import type { BillingPeriod } from '../../data/plans';
import styles from './BillingToggle.module.css';

interface BillingToggleProps {
  value: BillingPeriod;
  onChange: (value: BillingPeriod) => void;
}

const OPTIONS: readonly { value: BillingPeriod; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual (save 17%)' },
];

/**
 * Two-state billing period control. Implemented as a group of toggle buttons
 * (aria-pressed) so each option is a native button: focusable, activated with
 * Enter or Space, and announced with its pressed state.
 */
export function BillingToggle({ value, onChange }: BillingToggleProps) {
  const labelId = useId();

  return (
    <div className={styles.wrapper}>
      <span id={labelId} className={styles.label}>
        Billing period
      </span>
      <div role="group" aria-labelledby={labelId} className={styles.group}>
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={styles.option}
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
