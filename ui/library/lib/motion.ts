import type { Easing, Variants } from 'framer-motion';

/** The one easing curve used across the whole site - confident, no bounce. */
export const EASE: Easing = [0.16, 1, 0.3, 1];

/** Default entrance for a single block: fades up a touch, never slides far. */
export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
};

/** Softer version for small inline elements (badges, list rows). */
export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.3, ease: EASE } },
};

/** Wrap a grid/list in this, give each child `fadeUp`, and they cascade in. */
export const staggerContainer: Variants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.06, delayChildren: 0.04 },
  },
};

/** For cards/panels that scale slightly in rather than just fading. */
export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.97 },
  show: { opacity: 1, scale: 1, transition: { duration: 0.35, ease: EASE } },
};

/** Route-level transition - used by <Layout> so page swaps never hard-cut. */
export const pageVariants: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.2, ease: EASE } },
};

/** Collapsible panels (mobile menu, accordions, dropdown reveals). */
export const collapse: Variants = {
  hidden: { opacity: 0, height: 0 },
  show: { opacity: 1, height: 'auto', transition: { duration: 0.28, ease: EASE } },
  exit: { opacity: 0, height: 0, transition: { duration: 0.2, ease: EASE } },
};
