'use client';

import type { ComponentType, ReactNode } from 'react';

import { Skeleton } from '@/components/Skeleton';
import { cn } from '@/lib/utils';

/* -------------------------------------------------------------------------------------------------
 * The account page's building blocks. Every tab is made from the same few pieces - an intro
 * with the key numbers, titled sections, a segmented filter and a hairline list - so Overview,
 * Orders, Gifts, Billing and Settings read as one product. Presentational only.
 * ---------------------------------------------------------------------------------------------- */

export interface AccountStat {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'green' | 'amber' | 'blue';
  icon?: ComponentType<{ className?: string }>;
}

const STAT_TONE: Record<NonNullable<AccountStat['tone']>, string> = {
  default: 'text-paper',
  green: 'text-green',
  amber: 'text-amber',
  blue: 'text-blueBright',
};

/** Top of a tab: a line on what this tab is for (or what needs doing), then the numbers that matter. */
export function AccountHero({
  children,
  stats,
  loading,
  actions,
}: {
  children: ReactNode;
  stats?: AccountStat[];
  loading?: boolean;
  actions?: ReactNode;
}) {
  return (
    <section className="glass relative overflow-hidden p-5 sm:p-6">
      <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-blue/15 blur-3xl" />
      <div className="relative">
        <p role="status" className="max-w-2xl text-sm leading-relaxed text-muted">
          {children}
        </p>

        {stats && stats.length > 0 ? (
          <div className={cn('mt-6 grid gap-3', stats.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : stats.length === 2 ? 'grid-cols-2' : 'sm:grid-cols-3')}>
            {stats.map((stat) => (
              <StatTile key={stat.label} stat={stat} loading={loading} />
            ))}
          </div>
        ) : null}

        {actions ? <div className="mt-5 flex flex-wrap gap-2.5">{actions}</div> : null}
      </div>
    </section>
  );
}

export function StatTile({ stat, loading }: { stat: AccountStat; loading?: boolean }) {
  const Icon = stat.icon;
  return (
    <div className="glass-soft w-full min-w-0 px-4 py-3.5">
      <div className="flex items-center gap-1.5 eyebrow">
        {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
        {stat.label}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-6 w-20" />
      ) : (
        <>
          <div className={cn('mt-1 truncate font-mono text-xl font-bold', STAT_TONE[stat.tone ?? 'default'])}>{stat.value}</div>
          {stat.hint ? <div className="mt-0.5 truncate text-xs2 text-muted2">{stat.hint}</div> : null}
        </>
      )}
    </div>
  );
}

/** A titled card, styled like Overview's "Recent orders". */
export function AccountSection({
  id,
  title,
  description,
  action,
  children,
  className,
}: {
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={cn('glass w-full max-w-full scroll-mt-24 p-5 sm:p-6', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={headingId} className="font-display text-lg text-paper">
            {title}
          </h3>
          {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** One control for a filter, like the Help Center's status filter - not a row of loose chips. */
export function SegmentedFilter<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ id: T; label: string; count?: number }>;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-full border border-line bg-white/[0.03] p-0.5">
      {options.map((option) => {
        const active = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={cn(
              'flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs2 font-semibold transition-colors',
              active ? 'bg-blue text-white shadow-glow' : 'text-muted hover:text-paper',
            )}
          >
            {option.label}
            {option.count !== undefined ? <span className={cn('tabular-nums', active ? 'text-white/70' : 'text-muted2')}>{option.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** The hairline list used for orders, gifts, codes and history. */
export function AccountList({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <ul aria-label={label} className={cn('divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white/[0.03]', className)}>
      {children}
    </ul>
  );
}

/** Dashed "nothing here yet" box, with an optional next step. */
export function AccountEmpty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-4 py-8 text-center">
      <p className="text-sm text-muted">{children}</p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function AccountListSkeleton({ rows = 3 }: { rows?: number }) {
  // Same hairline list as AccountList: thumbnail, title + meta line, amount/status on the right.
  return (
    <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white/[0.03]" aria-hidden>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className={cn('h-3.5', row % 2 ? 'w-36' : 'w-48')} />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Small item thumbnail (or an icon when there's no image). */
export function ThumbBox({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-white/[0.04] text-muted2', className)}>
      {children}
    </span>
  );
}
