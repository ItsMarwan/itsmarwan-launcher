'use client';

import { BadgeCheck, Crown, Handshake } from 'lucide-react';

import { Tooltip } from '@/components/Tooltip';
import type { UserBadges as UserBadgesData } from '@/lib/user-badges-shared';
import { cn } from '@/lib/utils';

/**
 * The badges that sit next to a username everywhere on the site.
 *  - `inline` (default): small icons right after the name, each with a tooltip (reviews, navbar, lists).
 *  - `labeled`: icon + text chips (account / profile header).
 * Renders nothing when the user has no badges.
 */
export function UserBadges({
  badges,
  variant = 'inline',
  size = 'sm',
  className,
}: {
  badges: UserBadgesData | null | undefined;
  variant?: 'inline' | 'labeled';
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  if (!badges || (!badges.verified && !badges.partner && !badges.plan)) return null;

  if (variant === 'labeled') {
    return (
      <span className={cn('inline-flex flex-wrap items-center gap-1.5', className)}>
        {badges.verified ? (
          <Chip className="border-blue/35 bg-blueDim/70 text-blueBright">
            <BadgeCheck className="h-3.5 w-3.5 fill-blue text-ink" strokeWidth={2.25} aria-hidden />
            Verified
          </Chip>
        ) : null}
        {badges.partner ? (
          <Chip className="border-amber/35 bg-amberDim/70 text-amber">
            <Handshake className="h-3.5 w-3.5" aria-hidden />
            Partner
          </Chip>
        ) : null}
        {badges.plan ? (
          <Chip className="border-green/30 bg-greenDim/70 text-green">
            <Crown className="h-3.5 w-3.5" aria-hidden />
            {badges.plan.name}
          </Chip>
        ) : null}
      </span>
    );
  }

  const icon = size === 'xs' ? 'h-3.5 w-3.5' : size === 'md' ? 'h-5 w-5' : 'h-4 w-4';
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 align-middle', className)}>
      {badges.verified ? (
        <Tooltip content="Verified">
          <span className="inline-flex" role="img" aria-label="Verified">
            <BadgeCheck className={cn(icon, 'fill-blue text-ink')} strokeWidth={2.25} aria-hidden />
          </span>
        </Tooltip>
      ) : null}
      {badges.partner ? (
        <Tooltip content="Partner">
          <span className="inline-flex" role="img" aria-label="Partner">
            <Handshake className={cn(icon, 'text-amber')} aria-hidden />
          </span>
        </Tooltip>
      ) : null}
      {badges.plan ? (
        <Tooltip content={`${badges.plan.name} subscriber`}>
          <span className="inline-flex" role="img" aria-label={`${badges.plan.name} subscriber`}>
            <Crown className={cn(icon, 'text-green')} aria-hidden />
          </span>
        </Tooltip>
      ) : null}
    </span>
  );
}

function Chip({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold', className)}>{children}</span>;
}
