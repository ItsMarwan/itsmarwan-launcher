'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Check, CircleCheck, Hash, Library, Loader2, LogIn, RefreshCw, Star, TriangleAlert, UserPlus } from 'lucide-react';

import Image from '@/components/SiteImage';
import { DiscordIcon } from '@/components/storefront/DiscordIcon';
import { apiFetch } from '@/lib/api';
import { LICENSES_CHANGED_EVENT } from '@/lib/checks/shared';
import { invalidateLibraryCache } from '@/lib/library-cache';
import { MODAL_BUTTON, ModalActions, ModalCard, ModalHeader, ModalShell, ModalStatus } from '@/components/ui/Modal';

/**
 * The "this free asset is in the Discord server" popup, used by the item page and the library.
 *
 * The top is always the same: "the file is in our Discord server" plus where to find it (channel + post).
 * Below that, one status block:
 *   signed out - the invite, plus "sign in" so it gets saved to the library and can be reviewed
 *   checking   - progress bar while `/api/claim/discord-free` asks Discord whether they're a member
 *   member     - "Open in Discord"; pressing it also adds the asset to their library (a normal free claim)
 *   unknown    - Discord couldn't confirm membership: offer both the invite and the post
 *   not_member - join first, then check again
 *   opened     - after "Open in Discord": confirms the library add and offers "Leave a review"
 *   error      - the server's message, with Try again
 *
 * The outbound buttons are real <a target="_blank"> links, so a browser can never popup-block them;
 * the library claim runs in the background from the same click.
 */

interface DiscordFreeResponse {
  status: 'member' | 'not_member' | 'unknown';
  itemId: string;
  channelName: string | null;
  postTitle: string | null;
  inviteUrl: string;
  /** Present for `member` and `unknown` only. */
  redirectUrl?: string;
  inLibrary?: boolean;
  licenseId?: string | null;
  reviewed?: boolean;
}

type ClaimState = { phase: 'saving' } | { phase: 'saved'; reviewed: boolean } | { phase: 'failed'; message: string };

type View =
  | { kind: 'signed_out' }
  | { kind: 'checking'; done?: boolean }
  | { kind: 'result'; data: DiscordFreeResponse }
  | { kind: 'opened'; data: DiscordFreeResponse; claim: ClaimState }
  | { kind: 'error'; message: string };

interface DiscordFreeModalProps {
  open: boolean;
  itemId: string;
  itemTitle: string;
  itemThumbnail?: string;
  /** From the catalog, so the "where is it" card is filled in before the check answers. */
  channelName?: string | null;
  postTitle?: string | null;
  /** Invite link for signed-out visitors (signed-in ones get it from the API). */
  inviteUrl: string;
  signedIn: boolean;
  onSignIn?: () => void;
  onClose: () => void;
  /** Fired when the person chooses to go to Discord (join link or the post). */
  onNavigate?: (target: 'invite' | 'post') => void;
  /** Fired once the asset has been added to their library (after "Open in Discord"). */
  onClaimed?: (licenseId: string | null) => void;
  /** "Leave a review": defaults to a link to the item page's review section. */
  onReview?: () => void;
}

// Same blue the rest of the site uses (ConfirmModal's icon badge, the primary buttons).
const BADGE_STYLE = 'border-blue/30 bg-blueDim/60 text-blueBright';
export const PRIMARY_BUTTON = 'btn-primary';

const CHECKING_MESSAGES = [
  'Checking the Discord server…',
  'Looking you up in the member list…',
  'Finding the right channel…',
  'Dusting off the free downloads shelf…',
  'Asking Discord nicely…',
  'Making sure the door is open…',
  'Locating your download…',
  'Warming up the server…',
];

const MEMBERSHIP_MESSAGES = [
  'Checking if you’re in the server…',
  'Looking you up in the member list…',
  'Asking Discord nicely…',
  'Finding the right channel…',
];

const DISCORD_BUTTON = MODAL_BUTTON.discord;
const BLUE_BUTTON = MODAL_BUTTON.primary;
const SECONDARY_BUTTON = MODAL_BUTTON.secondary;

function shuffled<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Fake-but-honest progress: eases toward ~92% while Discord is being asked, then jumps to 100% when it answers.
 *  The text rotates through a shuffled list so repeat checks don't read the same every time. */
export function CheckingPanel({
  done,
  reduceMotion,
  messages,
  compact = false,
}: {
  done: boolean;
  reduceMotion: boolean;
  messages?: string[];
  compact?: boolean;
}) {
  const [order] = useState(() => shuffled(messages ?? CHECKING_MESSAGES));
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(4);

  useEffect(() => {
    if (done) {
      setProgress(100);
      return;
    }
    const id = window.setInterval(() => setProgress((p) => p + (92 - p) * 0.1), 150);
    return () => window.clearInterval(id);
  }, [done]);

  useEffect(() => {
    if (done) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % order.length), 1400);
    return () => window.clearInterval(id);
  }, [done, order.length]);

  const text = !done && progress > 86 ? 'Almost there…' : order[index];

  return (
    <div className={`flex flex-col items-center gap-4 text-center ${compact ? 'px-4 py-5' : 'py-8'}`}>
      <span className="sr-only" role="status">
        Checking the Discord server…
      </span>
      <div className="flex h-5 items-center" aria-hidden>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={text}
            className="text-sm text-muted"
            initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : -4 }}
            transition={{ duration: reduceMotion ? 0 : 0.15 }}
          >
            {text}
          </motion.div>
        </AnimatePresence>
      </div>
      <div
        className="h-1.5 w-full max-w-[18rem] overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-label="Checking the Discord server"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
      >
        <div
          className={`h-full rounded-full bg-blue ${reduceMotion ? '' : 'transition-[width] duration-200 ease-out'}`}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}

const StatusLine = ModalStatus;

export default function DiscordFreeModal({
  open,
  itemId,
  itemTitle,
  itemThumbnail,
  channelName: catalogChannel,
  postTitle: catalogPost,
  inviteUrl: fallbackInvite,
  signedIn,
  onSignIn,
  onClose,
  onNavigate,
  onClaimed,
  onReview,
}: DiscordFreeModalProps) {
  const reduceMotion = useReducedMotion();
  const [view, setView] = useState<View>(signedIn ? { kind: 'checking' } : { kind: 'signed_out' });
  const requestIdRef = useRef(0);
  // Refs, not dependencies: a motion-preference change or a new callback must not re-run the lookup.
  const reduceMotionRef = useRef(false);
  reduceMotionRef.current = Boolean(reduceMotion);
  const onClaimedRef = useRef(onClaimed);
  onClaimedRef.current = onClaimed;

  const check = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setView({ kind: 'checking' });
    const result = await apiFetch<DiscordFreeResponse>('/api/claim/discord-free', { method: 'POST', body: { itemId } });
    if (requestId !== requestIdRef.current) return; // closed or re-checked meanwhile
    if (!result.ok || !result.data) {
      setView({ kind: 'error', message: result.message ?? 'Unable to check the Discord server right now.' });
      return;
    }
    if (!reduceMotionRef.current) {
      // Let the bar visibly finish before the answer replaces it.
      setView({ kind: 'checking', done: true });
      await new Promise((resolve) => window.setTimeout(resolve, 320));
      if (requestId !== requestIdRef.current) return;
    }
    setView({ kind: 'result', data: result.data });
  }, [itemId]);

  /** "Open in Discord": the link itself opens the post; this saves the asset to the library alongside it. */
  const openPost = (data: DiscordFreeResponse) => {
    onNavigate?.('post');
    const requestId = ++requestIdRef.current;
    if (data.inLibrary) {
      setView({ kind: 'opened', data, claim: { phase: 'saved', reviewed: Boolean(data.reviewed) } });
      return;
    }
    setView({ kind: 'opened', data, claim: { phase: 'saving' } });
    void apiFetch<DiscordFreeResponse>('/api/claim/discord-free', { method: 'POST', body: { itemId, claim: true } }).then((result) => {
      if (requestId !== requestIdRef.current) return;
      if (!result.ok || !result.data?.inLibrary) {
        setView({ kind: 'opened', data, claim: { phase: 'failed', message: result.message ?? 'It couldn’t be added to your library right now.' } });
        return;
      }
      invalidateLibraryCache();
      window.dispatchEvent(new Event(LICENSES_CHANGED_EVENT));
      onClaimedRef.current?.(result.data.licenseId ?? null);
      setView({ kind: 'opened', data: { ...data, inLibrary: true }, claim: { phase: 'saved', reviewed: Boolean(result.data.reviewed) } });
    });
  };

  // Look up on open (signed-in only); invalidate in-flight lookups on close.
  useEffect(() => {
    if (!open) {
      requestIdRef.current += 1;
      return;
    }
    if (!signedIn) {
      setView({ kind: 'signed_out' });
      return;
    }
    void check();
  }, [open, signedIn, check]);

  const data = view.kind === 'result' || view.kind === 'opened' ? view.data : null;
  const channel = (data?.channelName ?? catalogChannel ?? '').replace(/^#/, '').trim();
  const post = (data?.postTitle ?? catalogPost ?? '').trim();
  const inviteUrl = data?.inviteUrl ?? fallbackInvite;
  const inLibrary = Boolean(data?.inLibrary);

  const reviewButton = (className: string) =>
    onReview ? (
      <button
        type="button"
        onClick={() => {
          onClose();
          onReview();
        }}
        className={className}
      >
        <Star className="h-4 w-4" aria-hidden />
        Leave a review
      </button>
    ) : (
      <Link href={`/item/${itemId}#reviews`} onClick={onClose} className={className}>
        <Star className="h-4 w-4" aria-hidden />
        Leave a review
      </Link>
    );

  const inviteLink = (className: string) => (
    <a href={inviteUrl} target="_blank" rel="noopener noreferrer" onClick={() => onNavigate?.('invite')} className={className}>
      <UserPlus className="h-4 w-4" aria-hidden />
      Join the server
    </a>
  );

  const postLink = (target: DiscordFreeResponse) => (
    <a href={target.redirectUrl} target="_blank" rel="noopener noreferrer" onClick={() => openPost(target)} className={DISCORD_BUTTON}>
      <DiscordIcon className="h-4 w-4" />
      Open in Discord
      <ArrowUpRight className="h-4 w-4" aria-hidden />
    </a>
  );

  const renderStatus = () => {
    if (view.kind === 'signed_out') {
      return (
        <>
          <StatusLine tone="blue" icon={<LogIn className="h-4 w-4" aria-hidden />}>
            <span className="font-semibold">Sign in to keep up with it.</span>{' '}
            <span className="text-muted">Signing in with Discord saves it to your library, so you can find it again and leave a review.</span>
          </StatusLine>
          <ModalActions>
            {inviteLink(SECONDARY_BUTTON)}
            {onSignIn ? (
              <button type="button" onClick={onSignIn} className={DISCORD_BUTTON}>
                <DiscordIcon className="h-4 w-4" />
                Sign in with Discord
              </button>
            ) : null}
          </ModalActions>
        </>
      );
    }

    if (view.kind === 'checking') {
      return (
        <div className="rounded-2xl border border-line bg-white/[0.02]">
          <CheckingPanel done={Boolean(view.done)} reduceMotion={Boolean(reduceMotion)} messages={MEMBERSHIP_MESSAGES} compact />
        </div>
      );
    }

    if (view.kind === 'error') {
      return (
        <>
          <StatusLine tone="amber" icon={<TriangleAlert className="h-4 w-4" aria-hidden />}>
            <span className="font-semibold">Couldn’t check the server.</span> <span className="text-amber/90">{view.message}</span>
          </StatusLine>
          <ModalActions>
            {inviteLink(SECONDARY_BUTTON)}
            <button type="button" onClick={() => void check()} className={DISCORD_BUTTON}>
              <RefreshCw className="h-4 w-4" aria-hidden />
              Try again
            </button>
          </ModalActions>
        </>
      );
    }

    if (view.kind === 'opened') {
      const { claim } = view;
      return (
        <>
          <StatusLine tone="green" icon={<Check className="h-4 w-4" aria-hidden />}>
            <span className="font-semibold">Opened in Discord.</span> <span className="text-green/90">Grab the file from the post in the new tab.</span>
          </StatusLine>
          <div className="mt-2.5">
            {claim.phase === 'saving' ? (
              <StatusLine tone="muted" icon={<Loader2 className="h-4 w-4 animate-spin" aria-hidden />}>
                Adding it to your library…
              </StatusLine>
            ) : claim.phase === 'failed' ? (
              <StatusLine tone="amber" icon={<TriangleAlert className="h-4 w-4" aria-hidden />}>
                {claim.message}
              </StatusLine>
            ) : (
              <StatusLine tone="blue" icon={<Library className="h-4 w-4" aria-hidden />}>
                <span className="font-semibold">It’s in your library.</span>{' '}
                <span className="text-muted">{claim.reviewed ? 'Thanks for reviewing it!' : 'Once you’ve tried it, a quick review really helps.'}</span>
              </StatusLine>
            )}
          </div>
          <ModalActions>
            <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
              Done
            </button>
            {claim.phase === 'saved' && !claim.reviewed ? reviewButton(BLUE_BUTTON) : null}
          </ModalActions>
        </>
      );
    }

    const result = view.data;

    if (result.status === 'member') {
      return (
        <>
          <StatusLine tone="green" icon={<CircleCheck className="h-4 w-4" aria-hidden />}>
            <span className="font-semibold">You’re in the server.</span>{' '}
            <span className="text-green/90">
              {inLibrary ? 'It’s already in your library too.' : 'Opening it also adds it to your library, so you can review it later.'}
            </span>
          </StatusLine>
          <ModalActions>
            {inLibrary && !result.reviewed ? (
              reviewButton(SECONDARY_BUTTON)
            ) : (
              <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
                Not now
              </button>
            )}
            {postLink(result)}
          </ModalActions>
        </>
      );
    }

    if (result.status === 'unknown') {
      return (
        <>
          <StatusLine tone="amber" icon={<TriangleAlert className="h-4 w-4" aria-hidden />}>
            <span className="font-semibold">Couldn’t confirm you’re in the server.</span>{' '}
            <span className="text-amber/90">If you’ve already joined, just open the post. If not, join first.</span>
          </StatusLine>
          <ModalActions>
            {inviteLink(SECONDARY_BUTTON)}
            {postLink(result)}
          </ModalActions>
        </>
      );
    }

    // not_member
    return (
      <>
        <StatusLine tone="amber" icon={<UserPlus className="h-4 w-4" aria-hidden />}>
          <span className="font-semibold">You’re not in the server yet.</span>{' '}
          <span className="text-amber/90">Join it (it’s free), then come back and check again.</span>
        </StatusLine>
        <ModalActions>
          <button type="button" onClick={() => void check()} className={SECONDARY_BUTTON}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            I’ve joined, check again
          </button>
          {inviteLink(DISCORD_BUTTON)}
        </ModalActions>
      </>
    );
  };

  return (
    <ModalShell open={open} onClose={onClose} label={`${itemTitle} is in the Discord server`}>
      <ModalHeader
        tone="discord"
        icon={<DiscordIcon className="h-6 w-6" />}
        title="The file is in our Discord server"
        subtitle="This free asset is shared as a post in the server."
      />

      {/* Where to find it: the asset, its channel and its post. */}
      <ModalCard className="mt-5 flex items-center gap-3">
        {itemThumbnail ? (
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-line bg-white/[0.05]">
            <Image src={itemThumbnail} alt="" fill sizes="48px" className="object-cover" />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-paper">{itemTitle}</div>
          <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted">
            {channel ? (
              <span className="inline-flex min-w-0 shrink-0 items-center gap-1 rounded-md border border-line bg-white/[0.05] px-1.5 py-0.5 font-semibold text-paper">
                <Hash className="h-3 w-3 shrink-0 text-muted" aria-hidden />
                <span className="max-w-[9rem] truncate">{channel}</span>
              </span>
            ) : (
              <span className="shrink-0">Free downloads channel</span>
            )}
            {post ? (
              <>
                <span aria-hidden>›</span>
                <span className="min-w-0 truncate">{post}</span>
              </>
            ) : null}
          </div>
        </div>
        {inLibrary ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-blue/30 bg-blueDim/60 px-2 py-0.5 text-2xs font-bold uppercase text-blueBright">
            <Library className="h-3 w-3" aria-hidden />
            In library
          </span>
        ) : null}
      </ModalCard>

      {/* One polite announcement per state change (checking -> result), not per keystroke. */}
      <div aria-live="polite" className="mt-4">
        {renderStatus()}
      </div>
    </ModalShell>
  );
}

/** Kept for older imports: the shared popup header. */
export function Header({ icon, title, subtitle, tone = 'blue' }: { icon: ReactNode; title: string; subtitle?: string; tone?: 'blue' | 'amber' }) {
  return <ModalHeader icon={icon} title={title} subtitle={subtitle} tone={tone} />;
}

export function StepNumber({ n }: { n: number }) {
  return (
    <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${BADGE_STYLE}`}>{n}</span>
  );
}
