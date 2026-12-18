'use client';

import type { ReactNode } from 'react';
import { Lock, Zap } from 'lucide-react';

import { DiscordIcon } from '@/components/BrandIcons';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

/** Must match FULL_LOGIN_FEATURES in src/lib/session-strength.ts (server-only, so the labels live here too). */
export const FULL_LOGIN_FEATURE_LABELS = {
  gifts: 'Sending and receiving gifts',
  wallet: 'Your wallet, adding funds and wallet codes',
  plans: 'Plans and subscriptions',
  api: 'The developer API',
  linking: 'Linking other accounts',
} as const;
export type FullLoginFeatureKey = keyof typeof FULL_LOGIN_FEATURE_LABELS;

/** True when signed in with a Discord DM code (src/lib/session-strength.ts). False while unknown or signed out. */
export function useIsLimitedSession(): boolean {
  const { profile } = useAuth();
  return profile?.sessionStrength === 'limited';
}

/**
 * The lock notice for a feature a Discord DM code sign-in can't use: says what's locked and why, and offers a full
 * Discord sign-in (same account, everything kept). `compact` is a one-row version for tight spots.
 */
export function FullLoginNotice({ feature, compact = false, className }: { feature: FullLoginFeatureKey; compact?: boolean; className?: string }) {
  const { signInWithProvider } = useAuth();
  const signIn = () =>
    void signInWithProvider('discord', typeof window !== 'undefined' ? window.location.pathname + window.location.search : undefined);

  if (compact) {
    return (
      <div className={cn('flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white/[0.03] px-4 py-3', className)}>
        <Lock className="h-4 w-4 shrink-0 text-muted" aria-hidden />
        <p className="min-w-0 flex-1 text-sm text-muted">
          <span className="font-medium text-paper">{FULL_LOGIN_FEATURE_LABELS[feature]}</span> needs a full Discord sign-in.
        </p>
        <button type="button" onClick={signIn} className="btn-glass btn-sm">
          <DiscordIcon className="h-3.5 w-3.5" />
          Sign in with Discord
        </button>
      </div>
    );
  }

  return (
    <div className={cn('glass p-5 sm:p-6', className)}>
      <div className="flex items-start gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-white/[0.05] text-muted">
          <Lock className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-lg text-paper">{FULL_LOGIN_FEATURE_LABELS[feature]} needs a full Discord sign-in</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            You&apos;re using quick login (a code sent to your Discord DMs). That&apos;s quick and safe for buying assets and getting their licenses, but
            it doesn&apos;t unlock the whole site. Sign in with Discord to use this. It&apos;s the same account, and everything
            you own stays.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={signIn}
        className="mt-5 inline-flex items-center justify-center gap-2 rounded-full bg-discord px-5 py-3 text-sm font-semibold text-white shadow-lift transition-[filter] hover:brightness-110"
      >
        <DiscordIcon className="h-4 w-4" color="#FFFFFF" />
        Sign in with Discord
      </button>
    </div>
  );
}

/**
 * Account-page banner for a Discord DM code ("quick login") session: says what's locked and offers a full Discord
 * sign-in. Renders nothing for a full sign-in, while signed out, or while the session strength is still unknown.
 */
export function FullLoginBanner({ className }: { className?: string }) {
  const limited = useIsLimitedSession();
  const { signInWithProvider } = useAuth();
  if (!limited) return null;

  const signIn = () =>
    void signInWithProvider('discord', typeof window !== 'undefined' ? window.location.pathname + window.location.search : undefined);

  return (
    <div className={cn('glass relative overflow-hidden border-blue/30 p-5 sm:p-6', className)} role="status">
      <div className="pointer-events-none absolute -left-16 -top-20 h-48 w-48 rounded-full bg-blue/15 blur-3xl" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue/30 bg-blueDim/60 text-blueBright">
          <Zap className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg text-paper">You&apos;re using quick login</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            You signed in with a code sent to your Discord DMs, which covers buying and downloading. Sign in fully with Discord to unlock
            gifts, your wallet, plans, the developer API and linked accounts. It&apos;s the same account, and everything you
            own stays.
          </p>
        </div>
        <button
          type="button"
          onClick={signIn}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-discord px-5 py-2.5 text-sm font-semibold text-white shadow-lift transition-[filter] hover:brightness-110"
        >
          <DiscordIcon className="h-4 w-4" color="#FFFFFF" />
          Sign in fully
        </button>
      </div>
    </div>
  );
}

/** Renders `children` for a full sign-in, the lock notice for a Discord DM code sign-in. */
export function FullLoginGate({
  feature,
  compact,
  className,
  children,
}: {
  feature: FullLoginFeatureKey;
  compact?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const limited = useIsLimitedSession();
  return limited ? <FullLoginNotice feature={feature} compact={compact} className={className} /> : <>{children}</>;
}
