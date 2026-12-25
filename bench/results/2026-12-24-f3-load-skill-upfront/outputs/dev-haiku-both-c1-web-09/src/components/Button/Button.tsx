import './Button.css';

export type ButtonVariant = 'primary' | 'secondary';

/**
 * Returns the class names for a button-styled element. Use on <a> or
 * react-router <Link> elements so links and buttons share one visual system.
 */
export function buttonClassName(variant: ButtonVariant = 'primary'): string {
  return `btn btn--${variant}`;
}
