import { SolidStar } from '@/components/ui/SolidStar';
import { cn } from '@/lib/utils';

/**
 * Compact "★★★★★ 4.8 (12)" line for cards. Renders nothing when there's no rating to show,
 * so callers can drop it in unconditionally. Stars are rounded to whole stars, matching the
 * item page and /reviews. Pass `onImage` when it sits on top of a photo (adds a soft shadow).
 */
export function RatingSummary({
  average,
  count,
  size = 'h-3.5 w-3.5',
  onImage = false,
  className,
}: {
  average: number | null | undefined;
  count: number;
  size?: string;
  onImage?: boolean;
  className?: string;
}) {
  if (average === null || average === undefined || count <= 0) return null;

  const rounded = Math.round(average);
  const label = `Rated ${average.toFixed(1)} out of 5 from ${count} review${count === 1 ? '' : 's'}`;

  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        'flex w-fit items-center gap-1.5 whitespace-nowrap text-xs',
        onImage && 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]',
        className,
      )}
    >
      <span className="flex items-center gap-0.5" aria-hidden>
        {Array.from({ length: 5 }).map((_, i) => (
          <SolidStar key={i} className={size} tone={i < rounded ? 'theme' : 'dim'} />
        ))}
      </span>
      <span className="font-semibold text-paper" aria-hidden>
        {average.toFixed(1)}
      </span>
      <span className={onImage ? 'text-paper/70' : 'text-muted2'} aria-hidden>
        ({count})
      </span>
    </span>
  );
}
