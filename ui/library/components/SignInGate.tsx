'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { LogIn } from 'lucide-react';

import { DiscordIcon } from '@/components/BrandIcons';
import { MessageCard, type CalloutIcon } from '@/components/Callout';
import { useAuth } from '@/context/AuthContext';
import { rememberReturnTo } from '@/lib/auth-return';

interface SignInGateProps {
  title: string;
  /** One line on why signing in is needed here. */
  description: ReactNode;
  /** Where to land after signing in. Defaults to the current page. */
  returnTo?: string;
  icon?: CalloutIcon;
}

/**
 * The one "sign in to continue" screen, used by every page that needs an account (library, account,
 * contracts, gifts, redeem codes...). Same card as StatusPage and the 404 page, so the signed-out
 * state of the site looks like one product instead of a different panel per page.
 */
export function SignInGate({ title, description, returnTo, icon = LogIn }: SignInGateProps) {
  const { signInWithDiscord } = useAuth();

  return (
    <div className="mx-auto flex min-h-[45vh] w-full max-w-xl animate-rise flex-col items-center justify-center glass p-8 text-center">
      <MessageCard
        tone="info"
        icon={icon}
        title={title}
        layout="stack"
        as="h1"
        bare
        actions={
          // Same shape on every page: one main button, then one quiet link to the full sign-in page.
          <div className="flex flex-col items-center gap-3">
            <button type="button" onClick={() => void signInWithDiscord(returnTo)} className="btn-primary">
              <DiscordIcon className="h-4 w-4" />
              Sign in with Discord
            </button>
            <Link
              href="/login"
              onClick={() => rememberReturnTo(returnTo ?? (typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'))}
              className="text-xs text-muted underline underline-offset-2 hover:text-paper"
            >
              Other ways to sign in (GitHub, Patreon, code by DM)
            </Link>
          </div>
        }
      >
        {description}
      </MessageCard>
    </div>
  );
}
