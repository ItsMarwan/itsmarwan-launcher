import { forwardRef } from 'react';
import { Star, type LucideProps } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * The site's one star icon: always solid, never an outline.
 *
 * - `theme` (default): the site accent. `text-blueBright` is blue by default and is remapped to the
 *   live event colour by app/sale-events.css (Ramadan, Eid, Christmas, Halloween, Summer), so every
 *   star re-colours with the event without any per-component logic. (Don't use `fill-blueBright`
 *   instead: event CSS only remaps text/bg/border utilities, so it would stay blue.)
 * - `dim`: an "empty" slot in a rating row. Still solid, just muted, so a 3/5 rating still reads.
 * - `inherit`: take the parent's text colour (e.g. the sale banner icon, which is coloured by its campaign).
 *
 * Use this instead of importing `Star` from lucide-react directly.
 */
export type SolidStarTone = 'theme' | 'dim' | 'inherit';

const TONE_CLASS: Record<SolidStarTone, string> = {
  theme: 'text-blueBright',
  dim: 'text-muted2',
  inherit: '',
};

export function SolidStar({ tone = 'theme', className, ...props }: LucideProps & { tone?: SolidStarTone }) {
  return <Star aria-hidden {...props} className={cn('fill-current', TONE_CLASS[tone], className)} />;
}

/**
 * Drop-in for places that take a lucide icon *component* as a prop (`icon={Star}`, nav items,
 * stat tiles). Solid, and it keeps whatever colour the surrounding UI already gives its icons
 * (muted when idle, accent when active) instead of forcing one.
 */
export const SolidStarIcon = forwardRef<SVGSVGElement, LucideProps>(function SolidStarIcon({ className, ...props }, ref) {
  return <Star ref={ref} aria-hidden {...props} className={cn('fill-current', className)} />;
});
