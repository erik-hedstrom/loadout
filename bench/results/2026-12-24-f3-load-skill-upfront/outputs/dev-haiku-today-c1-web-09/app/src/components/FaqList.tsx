import { useState } from 'react';
import { FAQS } from '../data/site';
import './FaqList.css';

/**
 * Disclosure-pattern FAQ. Each question is a button with aria-expanded and aria-controls,
 * which gives screen readers and keyboard users the expanded state without ARIA accordion roles.
 */
export default function FaqList() {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

  const toggle = (id: string) => {
    setOpenIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return (
    <ul className="faq-list">
      {FAQS.map((item) => {
        const isOpen = openIds.has(item.id);
        const panelId = `faq-panel-${item.id}`;
        const buttonId = `faq-button-${item.id}`;
        return (
          <li key={item.id} className="faq-list__item">
            <h3 className="faq-list__heading">
              <button
                id={buttonId}
                type="button"
                className="faq-list__button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggle(item.id)}
              >
                <span>{item.question}</span>
                <span className="faq-list__icon" aria-hidden="true">
                  {isOpen ? '−' : '+'}
                </span>
              </button>
            </h3>
            <div id={panelId} role="region" aria-labelledby={buttonId} hidden={!isOpen} className="faq-list__panel">
              <p>{item.answer}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
