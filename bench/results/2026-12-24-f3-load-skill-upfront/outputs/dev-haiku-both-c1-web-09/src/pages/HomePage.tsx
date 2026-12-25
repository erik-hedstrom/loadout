import { Link } from 'react-router-dom';
import { FeatureCard } from '../components/FeatureCard/FeatureCard';
import { buttonClassName } from '../components/Button/Button';
import './HomePage.css';

const FEATURES = [
  {
    title: 'Shared calendar',
    description:
      'See every booking, shoot, and deadline across the team in one week view that works on any screen.',
  },
  {
    title: 'Client notes',
    description:
      'Keep briefs, references, and approvals attached to each project so nothing lives in someone’s inbox.',
  },
  {
    title: 'Invoices on time',
    description:
      'Turn approved hours into an invoice in a few taps, then track which ones have been paid.',
  },
];

/** Landing page: hero with primary actions, then the feature summary. */
export function HomePage() {
  return (
    <>
      <section className="hero container" aria-labelledby="hero-heading">
        <p className="hero__eyebrow">Scheduling for small studios</p>
        <h1 id="hero-heading" className="hero__title">
          Plan your studio’s week in one place
        </h1>
        <p className="hero__lead">
          Studio Week brings bookings, client notes, and invoices together so your team spends less
          time coordinating and more time making work.
        </p>
        <div className="hero__actions">
          <a className={buttonClassName('primary')} href="#features">
            See how it works
          </a>
          <Link className={buttonClassName('secondary')} to="/about">
            About the studio
          </Link>
        </div>
      </section>

      <section id="features" className="features container" aria-labelledby="features-heading">
        <h2 id="features-heading" className="features__title">
          Everything the week needs
        </h2>
        <ul className="features__grid" role="list">
          {FEATURES.map((feature) => (
            <li key={feature.title}>
              <FeatureCard title={feature.title} description={feature.description} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
