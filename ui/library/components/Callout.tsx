import type { ComponentType, ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

import { cn } from '@/lib/utils';

/* -------------------------------------------------------------------------------------------------
 * Status messaging: a tinted icon badge plus text, in one of five tones.
 *
 *   <IconBadge tone="success" />                                   just the badge
 *   <Callout tone="info">Pick an option to continue.</Callout>      a short inline message
 *   <MessageCard tone="success" title="..." actions={...}>          a titled message with next steps
 *
 * Every piece picks a sensible icon from its tone; pass `icon` to use a more specific one
 * (a gift, a search, a ticket...).
 * ---------------------------------------------------------------------------------------------- */

export type CalloutTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';
export type CalloutIcon = ComponentType<{ className?: string }>;

const TONE_ICON: Record<CalloutTone, CalloutIcon> = {
  neutral: Info,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

const BADGE_TONE: Record<CalloutTone, string> = {
  neutral: 'border-line bg-white/[0.05] text-muted',
  info: 'border-blue/30 bg-blue/[0.12] text-blueBright',
  success: 'border-green/30 bg-green/[0.12] text-green',
  warning: 'border-amber/30 bg-amber/[0.12] text-amber',
  error: 'border-red/30 bg-red/[0.12] text-red',
};

const PANEL_TONE: Record<CalloutTone, string> = {
  neutral: 'border-line bg-white/[0.03]',
  info: 'border-blue/25 bg-blue/[0.06]',
  success: 'border-green/25 bg-green/[0.06]',
  warning: 'border-amber/25 bg-amber/[0.06]',
  error: 'border-red/25 bg-red/[0.06]',
};

const BADGE_SIZE = {
  sm: { box: 'h-8 w-8 rounded-lg', icon: 'h-4 w-4' },
  md: { box: 'h-10 w-10 rounded-xl', icon: 'h-5 w-5' },
  lg: { box: 'h-14 w-14 rounded-2xl', icon: 'h-6 w-6' },
} as const;

export function IconBadge({
  tone = 'neutral',
  icon,
  size = 'md',
  className,
}: {
  tone?: CalloutTone;
  icon?: CalloutIcon;
  size?: keyof typeof BADGE_SIZE;
  className?: string;
}) {
  const Icon = icon ?? TONE_ICON[tone];
  const s = BADGE_SIZE[size];
  return (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center border', s.box, BADGE_TONE[tone], className)}>
      <Icon className={s.icon} />
    </span>
  );
}

export interface CalloutProps {
  children: ReactNode;
  tone?: CalloutTone;
  icon?: CalloutIcon;
  /** Stretch to the parent's width - for text that changes length. */
  fill?: boolean;
  /** Announce the text to screen readers when it changes (status updates). */
  live?: boolean;
  className?: string;
  contentClassName?: string;
}

/** A short message with an icon, inline with other content. */
export function Callout({ children, tone = 'neutral', icon, fill = false, live = false, className, contentClassName }: CalloutProps) {
  return (
    <div
      role={live ? 'status' : undefined}
      className={cn('flex min-w-0 max-w-full items-start gap-3 rounded-2xl border px-4 py-3', PANEL_TONE[tone], fill ? 'w-full' : 'w-fit', className)}
    >
      <IconBadge tone={tone} icon={icon} size="sm" />
      <div className={cn('min-w-0 flex-1 self-center break-words text-sm leading-snug text-paper', contentClassName)}>{children}</div>
    </div>
  );
}

export interface MessageCardProps {
  title: ReactNode;
  children?: ReactNode;
  tone?: CalloutTone;
  icon?: CalloutIcon;
  /** Buttons / links under the message. */
  actions?: ReactNode;
  /** 'row': icon beside the text (compact, inside forms). 'stack': icon centred above (empty states, full pages). */
  layout?: 'row' | 'stack';
  /** Render without the tinted panel (when already inside one). */
  bare?: boolean;
  /** Announce changes to screen readers (for outcomes that appear after an action). */
  live?: boolean;
  /** Heading level for the title, so it fits the page outline. */
  as?: 'h1' | 'h2' | 'h3' | 'p';
  className?: string;
}

/** A titled message: what happened, a line or two of detail, and what to do next. */
export function MessageCard({
  title,
  children,
  tone = 'neutral',
  icon,
  actions,
  layout = 'row',
  bare = false,
  live = false,
  as: Title = 'h3',
  className,
}: MessageCardProps) {
  const stack = layout === 'stack';

  return (
    <div
      role={live ? 'status' : undefined}
      className={cn(
        !bare && 'rounded-2xl border p-5 sm:p-6',
        !bare && PANEL_TONE[tone],
        stack ? 'flex flex-col items-center text-center' : 'flex items-start gap-4',
        className,
      )}
    >
      <IconBadge tone={tone} icon={icon} size={stack ? 'lg' : 'md'} />
      <div className={cn('min-w-0', stack ? 'mt-4 w-full max-w-md' : 'flex-1 pt-1')}>
        <Title className={cn('font-display text-paper', stack ? 'text-xl sm:text-2xl' : 'text-lg')}>{title}</Title>
        {children ? <div className={cn('mt-1.5 text-sm leading-relaxed text-muted', stack && 'mx-auto max-w-sm')}>{children}</div> : null}
        {actions ? <div className={cn('mt-4 flex flex-wrap gap-2.5', stack && 'justify-center')}>{actions}</div> : null}
      </div>
    </div>
  );
}
