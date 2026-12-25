import { useState } from 'react';
import { PLANS, type Plan } from '../data/site';
import FaqList from '../components/FaqList';
import './PricingPage.css';

/**
 * Pricing page: hero, plan selector, feature checklist for the selected plan, and FAQ.
 * The plan selector is a native radio group, so arrow keys, Space and tab order work without custom key handling.
 */
export default function PricingPage() {
  const [selectedId, setSelectedId] = useState<string>('team');
  const selectedPlan: Plan = PLANS.find((plan) => plan.id === selectedId) ?? PLANS[0];

  return (
    <main id="main" className="page-main">
      <section className="pricing-hero" aria-labelledby="pricing-title">
        <p className="pricing-eyebrow">Pricing</p>
        <h1 id="pricing-title" className="pricing-hero__title">
          Plans that grow with your team
        </h1>
        <p className="pricing-hero__lead">
          Start free, then move up when you need more storage, collaboration, or controls.
        </p>
      </section>

      <section id="plans" className="pricing-section" aria-labelledby="plans-title">
        <h2 id="plans-title" className="visually-hidden">
          Choose a plan
        </h2>
        <fieldset className="plan-fieldset">
          <legend className="plan-fieldset__legend">Choose a plan</legend>
          <div className="plan-grid">
            {PLANS.map((plan) => {
              const inputId = `plan-${plan.id}`;
              const isSelected = plan.id === selectedPlan.id;
              return (
                <label
                  key={plan.id}
                  htmlFor={inputId}
                  className={`plan-card${isSelected ? ' is-selected' : ''}`}
                >
                  <input
                    id={inputId}
                    type="radio"
                    name="plan"
                    value={plan.id}
                    checked={isSelected}
                    onChange={() => setSelectedId(plan.id)}
                    className="plan-card__input"
                  />
                  <span className="plan-card__name">{plan.name}</span>
                  <span className="plan-card__price">{plan.price}</span>
                  <span className="plan-card__summary">{plan.summary}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </section>

      <section id="features" className="pricing-section pricing-features" aria-labelledby="features-title">
        <h2 id="features-title" className="pricing-features__title">
          What&apos;s included in {selectedPlan.name}
        </h2>
        <ul className="feature-list">
          {selectedPlan.features.map((feature) => (
            <li key={feature} className="feature-list__item">
              <span className="feature-list__check" aria-hidden="true">
                ✓
              </span>
              {feature}
            </li>
          ))}
        </ul>
      </section>

      <section className="pricing-section pricing-faq" aria-labelledby="faq-title">
        <h2 id="faq-title" className="pricing-faq__title">
          Frequently asked questions
        </h2>
        <FaqList />
      </section>
    </main>
  );
}
