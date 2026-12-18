import type { ComponentType, ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Title above each list on /library ("Owned", "Subscription"). Both lists use this so they read as two halves of
 * one page: icon, title, count, optional extra info, a hairline to the edge and an optional action on the right.
 */
export function LibrarySectionHeading({
  icon: Icon,
  title,
  count,
  tone = 'neutral',
  variant = 'heading',
  action,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: ReactNode;
  count?: number;
  tone?: 'neutral' | 'blue';
  /** 'divider': a thin labelled line between the asset lists (advanced view, where the numbers sit in the summary). */
  variant?: 'heading' | 'divider';
  action?: ReactNode;
  /** Extra info next to the title (e.g. the plan name and days left). */
  children?: ReactNode;
}) {
  if (variant === 'divider') {
    return (
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <Icon className={cn('h-3.5 w-3.5 shrink-0', tone === 'blue' ? 'text-blueBright' : 'text-muted')} aria-hidden />
        <h2 className="text-sm font-semibold text-paper">{title}</h2>
        {count !== undefined ? <span className="font-mono text-xs2 text-muted2">{count}</span> : null}
        {children}
        <span aria-hidden className="h-px min-w-8 flex-1 bg-line" />
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span
        aria-hidden
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
          tone === 'blue' ? 'border-blue/30 bg-blue/[0.12] text-blueBright' : 'border-line bg-white/[0.05] text-paper',
        )}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <h2 className="font-display text-xl text-paper">{title}</h2>
      {count !== undefined ? <span className="rounded-full border border-line bg-white/[0.04] px-2 py-0.5 font-mono text-xs2 font-semibold text-muted">{count}</span> : null}
      {children}
      <span aria-hidden className="hidden h-px min-w-8 flex-1 bg-gradient-to-r from-line to-transparent sm:block" />
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
