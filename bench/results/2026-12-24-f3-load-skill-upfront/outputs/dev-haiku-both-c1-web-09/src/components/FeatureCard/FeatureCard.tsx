import './FeatureCard.css';

export interface FeatureCardProps {
  title: string;
  description: string;
}

/**
 * A single feature summary. The heading level is fixed at h3 because cards
 * always sit inside the h2-titled features section.
 */
export function FeatureCard({ title, description }: FeatureCardProps) {
  return (
    <article className="feature-card">
      <h3 className="feature-card__title">{title}</h3>
      <p className="feature-card__body">{description}</p>
    </article>
  );
}
