'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Ban, CalendarClock, Check, ChevronDown, Clock3, Crown, Download, Hourglass, Info, ListChecks, Loader2, Lock, RefreshCw, Sparkles } from 'lucide-react';

import { CredentialBlock } from '@/components/CredentialBlock';
import DownloadProgressPanel from '@/components/DownloadProgressPanel';
import { publishAllowance, setRefillOpener } from '@/lib/subscription-allowance';
import { MODAL_BUTTON, ModalActions, ModalHeader, ModalShell, ModalStatus } from '@/components/ui/Modal';
import { Callout } from '@/components/Callout';
import InstructionsModal from '@/components/InstructionsModal';
import { LibrarySectionHeading } from '@/components/library/LibrarySectionHeading';
import { StatusPill } from '@/components/StatusPill';
import { Tooltip } from '@/components/Tooltip';
import { RatingSummary } from '@/components/ui/RatingSummary';
import { fetchAllCatalogItems } from '@/lib/catalog-client';
import { categoryLabel, parseCategories } from '@/lib/categories';
import type { CatalogItem } from '@/types';
import SiteImage from '@/components/SiteImage';
import { Skeleton } from '@/components/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { useBan } from '@/context/BanContext';
import { apiFetch } from '@/lib/api';
import { downloadWithProgress, requestDownload, type DownloadProgress } from '@/lib/download';
import { sendToDownloadManager } from '@/lib/download-manager';
import { isLauncher } from '@/lib/launcher-runtime';
import LauncherAssetDownload, { LauncherDownloadTrigger } from '@/components/LauncherAssetDownload';
import { cn } from '@/lib/utils';

import { formatLongDate, type MySubscription, type SubscriptionDownloadUsage, type SubscriptionLibraryItem } from './types';

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return '';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes > 0 ? `${minutes}m ${rest.toString().padStart(2, '0')}s` : `${rest}s`;
}

/**
 * The subscription library. Deliberately looks different from the owned library: everything here is on loan for
 * as long as the subscription runs, so the plan and its end date sit on top and every card says so.
 */
export interface SubscriptionLibraryView {
  layout?: 'list' | 'grid';
  detail?: 'simple' | 'advanced';
  search?: string;
  sort?: 'recent' | 'name' | 'updates';
}

/**
 * The subscription half of /library. Drawn with the same cards and rows as the owned list (and follows the same
 * List/Grid, Simple/Advanced, search and sort controls), marked "Subscription" so it's clear these are on loan.
 */
/** What the library page's advanced summary shows about the subscription (see onSummary). */
export interface SubscriptionLibrarySummary {
  planName: string;
  daysLeft: number;
  periodEnd: string;
  usage: SubscriptionDownloadUsage;
  /** Assets in the plan that can be downloaded through it (not locked, not already owned). */
  total: number;
}

export function SubscriptionLibrary({
  layout = 'grid',
  detail = 'simple',
  search = '',
  sort = 'recent',
  summaryInParent = false,
  onSummary,
}: SubscriptionLibraryView & {
  /** Advanced view on /library: the usage numbers go in the page's shared summary (via onSummary) and this list
   *  only gets a thin divider instead of its own heading and usage card. */
  summaryInParent?: boolean;
  onSummary?: (summary: SubscriptionLibrarySummary | null) => void;
} = {}) {
  const { user } = useAuth();
  const ban = useBan();
  const [subscription, setSubscription] = useState<MySubscription | null>(null);
  const [items, setItems] = useState<SubscriptionLibraryItem[] | null>(null);
  const [usage, setUsage] = useState<SubscriptionDownloadUsage | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [managerLinks, setManagerLinks] = useState<Record<string, { url: string; expiresAt: number }>>({});
  // Absolute time each cooldown ends, so the countdown stays right while the tab is open.
  const [cooldownUntil, setCooldownUntil] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  // ?highlight=<itemId> (e.g. from a store card's "Download"): scroll to that card and outline it briefly.
  const highlightParam = useSearchParams().get('highlight');
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const handledHighlight = useRef<string | null>(null);
  // Catalog data (stars, tags, setup steps) - the same cached read the owned list uses, so no extra request.
  const [catalogById, setCatalogById] = useState<Record<string, CatalogItem>>({});
  const [openRows, setOpenRows] = useState<Record<string, boolean>>({});
  const [instructionsFor, setInstructionsFor] = useState<{ title: string; steps: string[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchAllCatalogItems()
      .then((all) => {
        if (!cancelled) setCatalogById(Object.fromEntries(all.map((entry) => [entry.id, entry])));
      })
      .catch(() => {
        // Non-fatal: the cards still show without stars and tags.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    const result = await apiFetch<{ subscription: MySubscription | null; items: SubscriptionLibraryItem[]; usage?: SubscriptionDownloadUsage | null }>('/api/subscriptions/library');
    if (!result.ok || !result.data) {
      setError(result.message ?? 'Unable to load your subscription library right now.');
      setItems([]);
      return;
    }
    setSubscription(result.data.subscription);
    setItems(result.data.items);
    setUsage(result.data.usage ?? null);
    const loadedAt = Date.now();
    setCooldownUntil(Object.fromEntries(result.data.items.filter((item) => item.cooldownSeconds > 0).map((item) => [item.id, loadedAt + item.cooldownSeconds * 1000])));
    setPasswords((current) => ({ ...Object.fromEntries(result.data!.items.filter((item) => item.zipPassword).map((item) => [item.id, item.zipPassword as string])), ...current }));
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  useEffect(() => {
    if (!highlightParam || !items || handledHighlight.current === highlightParam) return;
    if (!items.some((item) => item.id === highlightParam)) return;
    handledHighlight.current = highlightParam;
    setHighlightedId(highlightParam);
  }, [highlightParam, items]);

  useEffect(() => {
    if (!highlightedId) return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`sub-item-${highlightedId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    const timeout = window.setTimeout(() => setHighlightedId(null), 8000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [highlightedId]);

  // The allowance goes in one tab under the navbar (AllowanceTab) rather than on every Download button.
  useEffect(() => {
    const usable = subscription && subscription.active && !subscription.disabled && !ban && usage;
    if (!usable) {
      publishAllowance(null);
      return;
    }
    if (usage.monthlyLimit != null) {
      const limit = usage.monthlyLimit + (usage.refillBonus ?? 0);
      const remaining = usage.remainingThisMonth ?? Math.max(0, limit - (usage.assetsThisMonth ?? 0));
      publishAllowance({ kind: 'period', remaining, limit, resetsAt: usage.monthResetsAt ?? null, refill: usage.refill?.status ?? null });
    } else if (usage.dailyLimit != null) {
      publishAllowance({ kind: 'daily', remaining: usage.remainingToday ?? 0, limit: usage.dailyLimit, resetsAt: usage.resetsAt ?? null, refill: null });
    } else {
      publishAllowance(null);
    }
  }, [subscription, usage, ban]);
  useEffect(() => {
    setRefillOpener(() => setRefillOpen(true));
    return () => {
      publishAllowance(null);
      setRefillOpener(null);
    };
  }, []);

  // "Request a refill" (from the allowance tab): sends an optional note, then the tab shows it as waiting.
  const [refillOpen, setRefillOpen] = useState(false);
  const [refillNote, setRefillNote] = useState('');
  const [refillSending, setRefillSending] = useState(false);
  const [refillError, setRefillError] = useState('');
  const sendRefillRequest = async () => {
    setRefillSending(true);
    setRefillError('');
    const result = await apiFetch<{ refill: NonNullable<SubscriptionDownloadUsage['refill']> }>('/api/subscriptions/refill', {
      method: 'POST',
      body: { reason: refillNote.trim() },
    });
    setRefillSending(false);
    // Sent now, or one was already waiting: either way the tab shows it as waiting for review.
    const refill = result.ok ? result.data?.refill : result.code === 'already_requested' ? { id: '', status: 'pending' as const, extra: 0, createdAt: new Date().toISOString() } : null;
    if (refill) {
      setUsage((current) => (current ? { ...current, refill } : current));
      setRefillOpen(false);
      setRefillNote('');
      return;
    }
    setRefillError(result.message ?? 'Unable to send your request right now.');
  };

  // Report the numbers to the page's shared summary (advanced view). Only while the plan gives access.
  useEffect(() => {
    if (!onSummary) return;
    const usable = subscription && subscription.active && !subscription.disabled && !ban && usage && items;
    onSummary(
      usable
        ? {
            planName: subscription.planName,
            daysLeft: subscription.daysLeft,
            periodEnd: subscription.currentPeriodEnd,
            usage,
            total: items.filter((item) => !item.locked && !item.owned).length,
          }
        : null,
    );
  }, [onSummary, subscription, usage, items, ban]);

  const hasCooldown = Object.values(cooldownUntil).some((until) => until > now);
  useEffect(() => {
    if (!hasCooldown) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasCooldown]);

  const download = async (item: SubscriptionLibraryItem, toManager = false) => {
    if (toManager) {
      const ready = managerLinks[item.id];
      if (ready && ready.expiresAt > Date.now()) {
        sendToDownloadManager(ready.url, item.title, item.id);
        return;
      }
    }
    if (busyId) return;
    setBusyId(item.id);
    setErrors((current) => ({ ...current, [item.id]: '' }));

    const requested = await requestDownload(item.id);
    if (!requested.ok || !requested.downloadUrl) {
      setErrors((current) => ({ ...current, [item.id]: requested.message ?? 'Unable to prepare this download.' }));
      if (requested.code === 'subscription_daily_limit') setUsage((current) => (current ? { ...current, remainingToday: 0 } : current));
      if (requested.code === 'subscription_monthly_limit') setUsage((current) => (current ? { ...current, remainingThisMonth: 0 } : current));
      setBusyId(null);
      return;
    }
    if (requested.encryptedZipPassword) setPasswords((current) => ({ ...current, [item.id]: requested.encryptedZipPassword as string }));

    const fileName = `${item.title.replace(/[^\w.-]+/g, '_')}${item.version ? `_v${item.version}` : ''}.zip`;
    if (toManager) {
      setManagerLinks((current) => ({ ...current, [item.id]: { url: requested.downloadUrl!, expiresAt: Date.now() + (requested.expiresInSeconds ?? 300) * 1000 } }));
      setBusyId(null);
      return;
    }
    const outcome = await downloadWithProgress(requested.downloadUrl, {
      fileName,
      onProgress: (next) => setProgress((current) => ({ ...current, [item.id]: next })),
    });
    if (!outcome.ok) setErrors((current) => ({ ...current, [item.id]: outcome.message ?? 'Download failed.' }));
    else {
      const minutes = subscription?.plan.downloadCooldownMinutes ?? 0;
      if (minutes > 0) setCooldownUntil((current) => ({ ...current, [item.id]: Date.now() + minutes * 60_000 }));
      const firstTime = !item.lastDownloadedAt;
      setItems((current) => current?.map((entry) => (entry.id === item.id ? { ...entry, lastDownloadedAt: new Date().toISOString() } : entry)) ?? current);
      setUsage((current) => {
        if (!current) return current;
        // A new asset uses one of this 2-week period's allowance; downloading it again doesn't.
        const newThisMonth = !(current.itemsTaken ?? []).includes(item.id);
        return {
              ...current,
              itemsTaken: newThisMonth ? [...(current.itemsTaken ?? []), item.id] : current.itemsTaken,
              assetsThisMonth: (current.assetsThisMonth ?? 0) + (newThisMonth ? 1 : 0),
              remainingThisMonth:
                current.remainingThisMonth == null ? current.remainingThisMonth : Math.max(0, current.remainingThisMonth - (newThisMonth ? 1 : 0)),
              downloadsToday: current.downloadsToday + 1,
              remainingToday: current.remainingToday == null ? null : Math.max(0, current.remainingToday - 1),
              downloadedCount: current.downloadedCount + (firstTime ? 1 : 0),
        };
      });
    }
    setBusyId(null);
    window.setTimeout(() => setProgress((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    }), outcome.ok ? 6000 : 0);
  };

  // Assets you own are already in the Owned list above, so they're not repeated here.
  const visibleItems = (items ?? [])
    .filter((item) => !item.owned)
    .filter((item) => !search.trim() || item.title.toLowerCase().includes(search.trim().toLowerCase()));
  if (sort === 'name') visibleItems.sort((a, b) => a.title.localeCompare(b.title));
  const ownedElsewhere = (items ?? []).filter((item) => item.owned).length;
  const advanced = detail === 'advanced';

  const heading = (extra?: ReactNode, action?: ReactNode) => (
    <LibrarySectionHeading
      icon={Crown}
      tone="blue"
      title="Subscription"
      variant={summaryInParent ? 'divider' : 'heading'}
      count={items && subscription ? visibleItems.length : undefined}
      action={action}
    >
      {extra}
    </LibrarySectionHeading>
  );

  if (items === null) {
    return (
      <section className="space-y-4" aria-busy="true">
        <span className="sr-only">Loading your subscription…</span>
        {heading()}
        {layout === 'grid' ? (
          <div data-library-grid className="grid gap-5 md:grid-cols-2 xl:grid-cols-3" aria-hidden>
            {[0, 1, 2].map((key) => (
              <div key={key} className="glass flex flex-col overflow-hidden">
                <Skeleton className="aspect-[16/9] w-full rounded-none" />
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-3 w-full" />
                  <div className="mt-auto flex gap-2 border-t border-line pt-4">
                    <Skeleton className="h-8 flex-1 rounded-full" />
                    <Skeleton className="h-8 flex-1 rounded-full" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4" aria-hidden>
            {[0, 1].map((key) => (
              <div key={key} className="glass flex flex-col overflow-hidden sm:flex-row">
                <Skeleton className="aspect-[16/9] w-full shrink-0 rounded-none sm:aspect-auto sm:min-h-[11rem] sm:w-64 lg:w-80" />
                <div className="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-3 w-full max-w-md" />
                  <div className="mt-auto flex gap-2 pt-2">
                    <Skeleton className="h-8 w-36 rounded-full" />
                    <Skeleton className="h-8 w-24 rounded-full" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  if (!subscription) {
    return (
      <section className="space-y-4">
        {heading()}
        {error ? (
          <Callout tone="error" fill>
            {error}
          </Callout>
        ) : (
          <div className="flex flex-col gap-4 rounded-3xl border border-dashed border-line p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">With a plan, everything it includes shows up here in the same list, ready to download while it runs.</p>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link href="/subscribe" className="btn-primary btn-sm">
                See the plans
              </Link>
              <Link href="/subscribe/claim" className="btn-glass btn-sm">
                I&apos;m a member
              </Link>
            </div>
          </div>
        )}
      </section>
    );
  }

  // Banned: shown as disabled (not "ended"), nothing can be downloaded or renewed.
  const disabled = Boolean(subscription.disabled || ban);
  const ended = !subscription.active && !disabled;
  const endingSoon = subscription.active && subscription.daysLeft <= 3;
  const renewIsExternal = /^https?:\/\//.test(subscription.renewUrl) && !subscription.renewUrl.includes('/subscribe');
  const renewLabel = ended ? 'Renew' : 'Renew or extend';
  const renewClass = cn('btn-sm', ended || endingSoon ? 'btn-primary' : 'btn-glass');
  const renewButton = disabled ? null : renewIsExternal ? (
    <a href={subscription.renewUrl} target="_blank" rel="noopener noreferrer" className={renewClass}>
      <RefreshCw className="h-3.5 w-3.5" aria-hidden />
      {renewLabel}
    </a>
  ) : (
    <Link href="/subscribe" className={renewClass}>
      <RefreshCw className="h-3.5 w-3.5" aria-hidden />
      {renewLabel}
    </Link>
  );

  const planChip = (
    <>
      <span className="inline-flex items-center gap-1 rounded-full border border-blue/30 bg-blue/[0.1] px-2.5 py-1 text-xs2 font-semibold text-blueBright">
        {subscription.planName}
      </span>
      <span className={cn('inline-flex items-center gap-1.5 text-xs', disabled ? 'text-red' : ended ? 'text-amber' : endingSoon ? 'text-amber' : 'text-muted')}>
        <CalendarClock className="h-3.5 w-3.5" aria-hidden />
        {disabled
          ? 'Disabled'
          : ended
            ? `Ended ${formatLongDate(subscription.currentPeriodEnd)}`
            : `${subscription.daysLeft} day${subscription.daysLeft === 1 ? '' : 's'} left · until ${formatLongDate(subscription.currentPeriodEnd)}`}
      </span>
    </>
  );

  /* ---- Download button: what each click costs, or why it can't happen right now ---------------- */

  const downloadButton = (item: SubscriptionLibraryItem, className: string) => {
    if (disabled) {
      return (
        <span className={cn('inline-flex cursor-not-allowed items-center justify-center gap-1.5 rounded-full border border-red/50 bg-redDim/40 px-4 py-2 text-xs font-semibold text-red', className)}>
          <Ban className="h-3.5 w-3.5" aria-hidden />
          Disabled
        </span>
      );
    }
    if (item.locked) {
      return (
        <span className={cn('inline-flex items-center justify-center gap-1.5 rounded-full border border-line px-4 py-2 text-xs font-semibold text-muted', className)}>
          <Lock className="h-3.5 w-3.5" aria-hidden />
          {item.lockReason === 'not_released' ? `Unlocks ${item.publicReleaseAt ? formatLongDate(item.publicReleaseAt) : 'on release'}` : 'Renew to unlock'}
        </span>
      );
    }
    const until = cooldownUntil[item.id] ?? 0;
    const cooldownLeft = Math.max(0, Math.ceil((until - now) / 1000));
    const busy = busyId === item.id;
    // New-assets cap (per 2-week period): say what each click costs. Assets already taken are free to download
    // again; new ones use one of what's left, and are locked until the next period once it's used up.
    const capped = usage?.monthlyLimit != null;
    const takenThisMonth = (usage?.itemsTaken ?? []).includes(item.id);
    const left = usage?.remainingThisMonth ?? null;
    const allowanceUsed = capped && !takenThisMonth && left === 0;
    const resets = usage?.monthResetsAt ? new Date(usage.monthResetsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : null;
    const label = item.outOfStock
      ? 'Temporarily unavailable'
      : cooldownLeft > 0
        ? `Again in ${formatCountdown(cooldownLeft)}`
        : allowanceUsed
          ? `Unlocks ${resets ?? 'in the next 2 weeks'}`
          : item.lastDownloadedAt || (capped && takenThisMonth)
            ? 'Download again'
            : 'Download';
    return (
      <LauncherDownloadTrigger itemId={item.id}><div className="flex min-w-0 gap-2">
        <button
          type="button"
          onClick={() => void download(item)}
          disabled={busy || busyId !== null || cooldownLeft > 0 || item.outOfStock || allowanceUsed}
          className={cn(allowanceUsed ? 'btn-glass btn-sm' : 'btn-primary btn-sm', className)}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : cooldownLeft > 0 || allowanceUsed ? <Clock3 className="h-3.5 w-3.5" aria-hidden /> : <Download className="h-3.5 w-3.5" aria-hidden />}
          {isLauncher() ? 'Download' : label}
        </button>
        {!isLauncher() && <button type="button" onClick={() => void download(item, true)} disabled={busy || busyId !== null || cooldownLeft > 0 || item.outOfStock || allowanceUsed} className="btn-glass btn-sm" title="Send to Download Manager" aria-label={`Send ${item.title} to Download Manager`}>{managerLinks[item.id]?.expiresAt > Date.now() ? 'Open app' : 'App'}</button>}
      </div></LauncherDownloadTrigger>
    );
  };

  /* ---- Pieces matching the owned list ------------------------------------------------------------ */

  const catalogOf = (item: SubscriptionLibraryItem) => catalogById[item.id];

  const cover = (item: SubscriptionLibraryItem, sizes: string) => (
    <>
      {item.thumbnail ? (
        <SiteImage
          src={item.thumbnail}
          alt=""
          fill
          quality={90}
          sizes={sizes}
          className={cn('object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]', (item.locked || disabled) && 'grayscale-[0.7]')}
        />
      ) : null}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/10 to-transparent" />
      <div className="absolute left-3 top-3">
        <span className="inline-flex items-center gap-1 rounded-full border border-blue/40 bg-blueDim/90 px-2.5 py-1 text-2xs font-bold uppercase text-blueBright backdrop-blur-md">
          <Crown className="h-3 w-3" aria-hidden />
          Subscription
        </span>
      </div>
      <div className="absolute right-3 top-3">
        {item.locked || disabled ? <StatusPill tone="warn">Locked</StatusPill> : <StatusPill tone="instant">Included</StatusPill>}
      </div>
      <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-1.5">
        {item.upcoming ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-blue/40 bg-blueDim/90 px-2.5 py-1 text-2xs font-bold uppercase text-blueBright backdrop-blur-md">
            <Sparkles className="h-3 w-3" aria-hidden />
            Early access
          </span>
        ) : null}
      </div>
      {item.locked ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/60 backdrop-blur-md">
            <Lock className="h-5 w-5 text-paper" aria-hidden />
          </span>
        </span>
      ) : null}
    </>
  );

  const ratingLine = (item: SubscriptionLibraryItem) => {
    const stats = catalogOf(item)?.reviewStats;
    return (
      <div className="flex min-h-[1.25rem] items-center">
        {stats && stats.count > 0 ? (
          <Link href={`/item/${encodeURIComponent(item.id)}#reviews`} prefetch={false} className="transition-opacity hover:opacity-80">
            <RatingSummary average={stats.average} count={stats.count} />
          </Link>
        ) : (
          <span className="text-xs text-muted2">No reviews yet</span>
        )}
      </div>
    );
  };

  const chips = (item: SubscriptionLibraryItem, max: number) => {
    const catalog = catalogOf(item);
    const list: string[] = [];
    if (item.subscriptionOnly) list.push('Subscribers only');
    if (catalog) {
      const ids = catalog.categories?.length ? catalog.categories : parseCategories(catalog.category ?? '');
      list.push(...ids.map((id) => categoryLabel(id)));
      const size = catalog.spec?.size;
      if (size !== undefined && size !== null && String(size).trim() !== '') list.push(/^\d+(\.\d+)?$/.test(String(size).trim()) ? `${size} MB` : String(size));
    }
    if (list.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1.5">
        {list.slice(0, max).map((chip) => (
          <span key={chip} className="rounded-full border border-line bg-white/[0.04] px-2 py-0.5 text-2xs font-semibold text-muted">
            {chip}
          </span>
        ))}
        {list.length > max ? <span className="px-1 py-0.5 text-2xs font-semibold text-muted2">+{list.length - max}</span> : null}
      </div>
    );
  };

  const meta = (item: SubscriptionLibraryItem) => {
    const parts: ReactNode[] = [<span key="plan">In {subscription.planName}</span>];
    if (item.versionLabel || item.version) parts.push(<span key="v" className="font-mono text-paper">{item.versionLabel ?? item.version}</span>);
    if (item.upcoming && item.publicReleaseAt) parts.push(<span key="pub">Public {formatLongDate(item.publicReleaseAt)}</span>);
    if (advanced) parts.push(<span key="dl">{item.lastDownloadedAt ? `Downloaded ${timeAgo(item.lastDownloadedAt)}` : 'Not downloaded yet'}</span>);
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        {parts.map((part, index) => (
          <span key={index} className="contents">
            {index > 0 ? (
              <span aria-hidden className="text-muted2">
                ·
              </span>
            ) : null}
            {part}
          </span>
        ))}
      </div>
    );
  };

  // Password + progress + error: only while there's something to show, right under the button.
  const flow = (item: SubscriptionLibraryItem) => {
    if (isLauncher()) return null;
    const password = passwords[item.id];
    const showPassword = Boolean(password) && !item.locked;
    if (!showPassword && !progress[item.id] && !errors[item.id]) return null;
    return (
      <div className="space-y-3">
        {showPassword ? <CredentialBlock label="Zip password" value={password} compact /> : null}
        {progress[item.id] ? <DownloadProgressPanel progress={progress[item.id]} /> : null}
        {errors[item.id] ? (
          <Callout tone="error" fill contentClassName="text-xs">
            {errors[item.id]}
          </Callout>
        ) : null}
      </div>
    );
  };

  const stepsButton = (item: SubscriptionLibraryItem, variant: 'icon' | 'full') => {
    const steps = catalogOf(item)?.spec?.instructions?.filter((step) => step.trim()) ?? [];
    if (steps.length === 0) return null;
    const open = () => setInstructionsFor({ title: item.title, steps });
    if (variant === 'full') {
      return (
        <button type="button" onClick={open} className="btn-glass btn-sm">
          <ListChecks className="h-3.5 w-3.5" aria-hidden />
          Setup steps ({steps.length})
        </button>
      );
    }
    return (
      <Tooltip content="Setup steps" placement="top">
        <button
          type="button"
          onClick={open}
          aria-label={`Setup steps for ${item.title}`}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.04] text-muted transition-colors hover:border-lineBright hover:text-paper"
        >
          <ListChecks className="h-3.5 w-3.5" />
        </button>
      </Tooltip>
    );
  };

  const itemHref = (item: SubscriptionLibraryItem) => `/item/${encodeURIComponent(item.id)}`;

  const gridCard = (item: SubscriptionLibraryItem, index: number) => (
    <article
      key={item.id}
      id={`sub-item-${item.id}`}
      className={cn('glass glass-hover animate-rise flex h-full min-w-0 flex-col overflow-hidden transition-shadow duration-500', highlightedId === item.id && 'border-blue ring-2 ring-blue/50')}
      style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
    >
      <Link href={itemHref(item)} prefetch={false} aria-label={`View ${item.title}`} className="group relative block aspect-[16/9] shrink-0 overflow-hidden bg-white/[0.04]">
        {cover(item, '(min-width: 1280px) 520px, (min-width: 768px) 50vw, 100vw')}
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0 space-y-1.5">
          <h3 className="truncate font-display text-lg leading-tight text-paper" title={item.title}>
            {item.title}
          </h3>
          {ratingLine(item)}
        </div>
        <p className="line-clamp-2 min-h-[2.5rem] text-xs leading-5 text-muted">{item.shortDescription || 'No description for this asset.'}</p>
        {advanced ? chips(item, 3) : null}
        {meta(item)}
        {flow(item)}
        {/* One wide action plus small icon buttons, so the row never wraps or overflows. */}
        <div className="mt-auto flex items-center gap-2 border-t border-line pt-4">
          {downloadButton(item, 'min-w-0 flex-1')}
          <Tooltip content="View item page" placement="top">
            <Link href={itemHref(item)} prefetch={false} aria-label={`View ${item.title}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.04] text-muted transition-colors hover:border-lineBright hover:text-paper">
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </Tooltip>
          {stepsButton(item, 'icon')}
        </div>
        <LauncherAssetDownload itemId={item.id} discordUrl={catalogOf(item)?.discordFree?.enabled ? catalogOf(item)?.discordFree?.postUrl : undefined}/>
      </div>
    </article>
  );

  const listRow = (item: SubscriptionLibraryItem, index: number) => {
    const open = openRows[item.id] ?? false;
    const panelId = `sub-panel-${item.id}`;
    const catalog = catalogOf(item);
    const formats = (catalog?.spec?.formats ?? []).filter((entry) => entry.trim());
    const included = (catalog?.spec?.includedAssets ?? []).filter((entry) => entry.trim());
    return (
      <article
        key={item.id}
        id={`sub-item-${item.id}`}
        className={cn('glass animate-rise overflow-hidden transition-shadow duration-500', highlightedId === item.id && 'border-blue ring-2 ring-blue/50')}
        style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
      >
        <div className="flex flex-col sm:flex-row">
          <Link
            href={itemHref(item)}
            prefetch={false}
            aria-label={`View ${item.title}`}
            className="group relative block aspect-[16/9] shrink-0 overflow-hidden bg-white/[0.04] sm:aspect-auto sm:min-h-[11rem] sm:w-64 lg:w-80"
          >
            {cover(item, '(min-width: 640px) 480px, 100vw')}
          </Link>
          <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-4 sm:p-5">
            <div className="min-w-0 space-y-1">
              <h3 className="truncate font-display text-xl leading-tight text-paper" title={item.title}>
                {item.title}
              </h3>
              {meta(item)}
            </div>
            {ratingLine(item)}
            <p className="line-clamp-2 text-sm leading-relaxed text-muted">{item.shortDescription || 'No description for this asset.'}</p>
            {chips(item, advanced ? 6 : 3)}
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
              {downloadButton(item, 'min-w-[9rem]')}
              <button
                type="button"
                onClick={() => setOpenRows((current) => ({ ...current, [item.id]: !open }))}
                aria-expanded={open}
                aria-controls={panelId}
                className="btn-glass btn-sm"
              >
                {open ? 'Hide details' : 'Details'}
                <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
              </button>
              <Tooltip content="View item page" placement="top">
                <Link
                  href={itemHref(item)}
                  aria-label={`View ${item.title}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.04] text-muted transition-colors hover:border-lineBright hover:text-paper"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </Tooltip>
              {stepsButton(item, 'icon')}
            </div>
            {flow(item) ? <div className="pt-1">{flow(item)}</div> : null}
            <LauncherAssetDownload itemId={item.id} discordUrl={catalogOf(item)?.discordFree?.enabled ? catalogOf(item)?.discordFree?.postUrl : undefined}/>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {open ? (
            <motion.div
              key="details"
              id={panelId}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <div className="grid gap-5 border-t border-line p-4 sm:p-5 md:grid-cols-2">
                <section className="min-w-0 space-y-3" aria-label="Your access">
                  <h4 className="flex items-center gap-1.5 eyebrow">
                    <Crown className="h-3.5 w-3.5" aria-hidden />
                    Your access
                  </h4>
                  <div className="glass-soft divide-y divide-line">
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <span className="text-muted">Plan</span>
                      <span className="font-semibold text-paper">{subscription.planName}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <span className="text-muted">{ended ? 'Ended' : 'Access until'}</span>
                      <span className="text-paper">{formatLongDate(subscription.currentPeriodEnd)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <span className="text-muted">Last downloaded</span>
                      <span className="text-paper">{item.lastDownloadedAt ? timeAgo(item.lastDownloadedAt) : 'Not yet'}</span>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-muted2">This asset is part of your plan, not your owned library: it locks again when the plan ends. Buy it to keep it forever.</p>
                </section>
                <section className="min-w-0 space-y-3" aria-label="About this asset">
                  <h4 className="flex items-center gap-1.5 eyebrow">
                    <Info className="h-3.5 w-3.5" aria-hidden />
                    About this asset
                  </h4>
                  <div className="glass-soft divide-y divide-line">
                    {item.versionLabel || item.version ? (
                      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                        <span className="text-muted">Version you get</span>
                        <span className="font-mono font-semibold text-paper">{item.versionLabel ?? item.version}</span>
                      </div>
                    ) : null}
                    {formats.length > 0 ? (
                      <div className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs">
                        <span className="shrink-0 text-muted">Formats</span>
                        <span className="text-right text-paper">{formats.join(', ')}</span>
                      </div>
                    ) : null}
                    {included.length > 0 ? (
                      <div className="px-3.5 py-2.5 text-xs">
                        <div className="text-muted">What&apos;s included</div>
                        <ul className="mt-1.5 space-y-1 text-paper">
                          {included.slice(0, 6).map((entry) => (
                            <li key={entry} className="flex items-start gap-1.5">
                              <Check className="mt-0.5 h-3 w-3 shrink-0 text-green" strokeWidth={3} aria-hidden />
                              <span className="min-w-0">{entry}</span>
                            </li>
                          ))}
                          {included.length > 6 ? <li className="text-muted2">+{included.length - 6} more on the item page</li> : null}
                        </ul>
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <span className="text-muted">Reviews</span>
                      <Link href={`${itemHref(item)}#reviews`} prefetch={false} className="inline-flex items-center gap-1 font-semibold text-blueBright hover:text-paper">
                        {catalog?.reviewStats?.count ? `Read ${catalog.reviewStats.count} review${catalog.reviewStats.count === 1 ? '' : 's'}` : 'See reviews'}
                        <ArrowUpRight className="h-3 w-3" aria-hidden />
                      </Link>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">{stepsButton(item, 'full')}</div>
                </section>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </article>
    );
  };

  // Simple mode: one line about the plan's limits instead of the full usage strip.
  const limitLine =
    !advanced && usage && !ended && !disabled
      ? usage.monthlyLimit != null
        ? `${usage.remainingThisMonth ?? 0} of ${usage.monthlyLimit + (usage.refillBonus ?? 0)} new downloads left for these 2 weeks. Downloading one you already took is free.`
        : usage.dailyLimit != null
          ? `${usage.remainingToday ?? 0} of ${usage.dailyLimit} downloads left today.`
          : null
      : null;

  return (
    <section className="space-y-4">
      {heading(planChip, renewButton)}
      {!ended && !disabled && !isLauncher() ? <a href="/launcher" className="inline-block text-xs text-blueBright underline-offset-2 hover:underline">Get the Windows launcher</a> : null}

      {disabled ? (
        <Callout tone="error" icon={Ban} fill>
          Your account is banned, so this subscription gives no access. You can still see what&apos;s in the plan, but nothing can be downloaded and it can&apos;t be renewed.
        </Callout>
      ) : ended ? (
        <Callout tone="warning" fill>
          Your subscription ended, so these are locked until you renew. Nothing was charged when it ended.
        </Callout>
      ) : null}

      {advanced && !summaryInParent && usage && !ended && !disabled ? <DownloadUsage usage={usage} total={items.filter((item) => !item.locked && !item.owned).length} /> : null}
      {limitLine ? (
        <Callout tone="info" icon={Hourglass} fill>
          {limitLine}
        </Callout>
      ) : null}

      {error ? (
        <Callout tone="error" fill>
          {error}
        </Callout>
      ) : null}

      {items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">Nothing in this plan yet. New assets show up here as soon as they&apos;re added.</div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
          {search.trim() ? <>Nothing in your plan matches &ldquo;{search.trim()}&rdquo;.</> : 'You already own everything in this plan. It is all in Owned above.'}
        </div>
      ) : layout === 'grid' ? (
        <div data-library-grid className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{visibleItems.map((item, index) => gridCard(item, index))}</div>
      ) : (
        <div className="space-y-4">{visibleItems.map((item, index) => listRow(item, index))}</div>
      )}

      {ownedElsewhere > 0 && visibleItems.length > 0 ? (
        <p className="text-center text-xs text-muted2">
          {ownedElsewhere} more {ownedElsewhere === 1 ? 'asset' : 'assets'} in your plan {ownedElsewhere === 1 ? 'is' : 'are'} already in Owned, so {ownedElsewhere === 1 ? "it isn't" : "they aren't"} repeated here.
        </p>
      ) : null}

      <InstructionsModal open={Boolean(instructionsFor)} title={instructionsFor?.title ?? ''} steps={instructionsFor?.steps ?? []} onClose={() => setInstructionsFor(null)} />

      <ModalShell open={refillOpen} onClose={() => setRefillOpen(false)} dismissible={!refillSending} labelledBy="refill-modal-title">
        <ModalHeader
          id="refill-modal-title"
          icon={<RefreshCw className="h-5 w-5" aria-hidden />}
          title="Request a refill"
          subtitle={
            usage?.monthResetsAt
              ? `You've used all your new downloads. They refill on their own on ${formatLongDate(usage.monthResetsAt)}.`
              : "You've used all your new downloads for these 2 weeks."
          }
        />
        <label className="mt-5 block">
          <span className="text-sm text-muted">Anything I should know? (optional)</span>
          <textarea
            value={refillNote}
            onChange={(event) => setRefillNote(event.target.value.slice(0, 500))}
            rows={3}
            placeholder="e.g. what you're working on and what you still need"
            className="glass-field mt-2 resize-none"
          />
        </label>
        <p className="mt-3 text-xs text-muted2">I review requests by hand. If it&apos;s approved, the extra downloads show up here right away. Assets you already took can always be downloaded again.</p>
        {refillError ? (
          <div className="mt-4">
            <ModalStatus tone="red" icon={<Info className="h-4 w-4" aria-hidden />}>
              {refillError}
            </ModalStatus>
          </div>
        ) : null}
        <ModalActions>
          <button type="button" onClick={() => setRefillOpen(false)} disabled={refillSending} className={MODAL_BUTTON.secondary}>
            Cancel
          </button>
          <button type="button" onClick={() => void sendRefillRequest()} disabled={refillSending} className={MODAL_BUTTON.primary}>
            {refillSending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
            {refillSending ? 'Sending…' : 'Send request'}
          </button>
        </ModalActions>
      </ModalShell>
    </section>
  );
}

/** "just now", "5 min ago", "3 days ago", then a plain date past a month. */
function timeAgo(iso: string): string {
  const seconds = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(seconds) || seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return formatLongDate(iso);
}

/** Today's downloads against the plan's daily limit, when it resets, the per-asset cooldown, and progress through the plan. */
function DownloadUsage({ usage, total }: { usage: SubscriptionDownloadUsage; total: number }) {
  if (usage.monthlyLimit != null) return <MonthlyDownloadUsage usage={usage} total={total} />;
  const limited = usage.dailyLimit != null;
  const usedUp = limited && usage.remainingToday === 0;
  const resets = new Date(usage.resetsAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const percent = limited && usage.dailyLimit ? Math.min(100, Math.round((usage.downloadsToday / usage.dailyLimit) * 100)) : 0;
  return (
    <section className="glass grid gap-px overflow-hidden p-0 sm:grid-cols-3" aria-label="Your downloads">
      <div className="p-5">
        <div className="text-xs font-medium text-muted">Downloads today</div>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className={cn('font-display text-2xl font-semibold tabular-nums', usedUp ? 'text-amber' : 'text-paper')}>
            {limited ? usage.remainingToday : usage.downloadsToday}
          </span>
          <span className="text-sm text-muted">{limited ? `of ${usage.dailyLimit} left` : usage.downloadsToday === 1 ? 'download' : 'downloads'}</span>
        </div>
        {limited ? (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div className={cn('h-full rounded-full', usedUp ? 'bg-amber' : 'bg-blue')} style={{ width: `${percent}%` }} />
          </div>
        ) : null}
        <p className="mt-2 text-xs text-muted2">
          {limited ? (usedUp ? `Limit reached. More at ${resets}.` : `${usage.downloadsToday} used · resets at ${resets}`) : 'No daily limit on your plan.'}
        </p>
      </div>
      <div className="border-t border-line p-5 sm:border-l sm:border-t-0">
        <div className="text-xs font-medium text-muted">Re-download cooldown</div>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="font-display text-2xl font-semibold tabular-nums text-paper">{usage.cooldownMinutes > 0 ? usage.cooldownMinutes : 'None'}</span>
          {usage.cooldownMinutes > 0 ? <span className="text-sm text-muted">min per asset</span> : null}
        </div>
        <p className="mt-2 text-xs text-muted2">How long before you can download the same asset again.</p>
      </div>
      <div className="border-t border-line p-5 sm:border-l sm:border-t-0">
        <div className="text-xs font-medium text-muted">Downloaded from your plan</div>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="font-display text-2xl font-semibold tabular-nums text-paper">{usage.downloadedCount}</span>
          <span className="text-sm text-muted">of {total} asset{total === 1 ? '' : 's'}</span>
        </div>
        <p className="mt-2 text-xs text-muted2">Assets you&apos;ve downloaded at least once.</p>
      </div>
    </section>
  );
}

/** Same card as DownloadUsage, for plans with a cap on new assets per 2-week period (the first tile shows it). */
function MonthlyDownloadUsage({ usage, total }: { usage: SubscriptionDownloadUsage; total: number }) {
  const limit = (usage.monthlyLimit ?? 0) + (usage.refillBonus ?? 0);
  const used = usage.assetsThisMonth ?? 0;
  const remaining = usage.remainingThisMonth ?? Math.max(0, limit - used);
  const usedUp = remaining === 0;
  const resets = usage.monthResetsAt
    ? new Date(usage.monthResetsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
    : null;
  const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <section className="glass grid gap-px overflow-hidden p-0 sm:grid-cols-3" aria-label="Your downloads">
      <div className="p-5">
        <div className="text-xs font-medium text-muted">New downloads, these 2 weeks</div>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className={cn('font-display text-2xl font-semibold tabular-nums', usedUp ? 'text-amber' : 'text-paper')}>{remaining}</span>
          <span className="text-sm text-muted">of {limit} left</span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div className={cn('h-full rounded-full', usedUp ? 'bg-amber' : 'bg-blue')} style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted2">
          {usedUp ? `All used. More on ${resets ?? 'the start of your next 2 weeks'}.` : `${used} taken${resets ? ` · refills ${resets}` : ''}.`} Downloading an asset you already took is always free.
        </p>
      </div>
      <div className="border-t border-line p-5 sm:border-l sm:border-t-0">
        <div className="text-xs font-medium text-muted">Re-download cooldown</div>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="font-display text-2xl font-semibold tabular-nums text-paper">{usage.cooldownMinutes > 0 ? usage.cooldownMinutes : 'None'}</span>
          {usage.cooldownMinutes > 0 ? <span className="text-sm text-muted">min per asset</span> : null}
        </div>
        <p className="mt-2 text-xs text-muted2">How long before you can download the same asset again.</p>
      </div>
      <div className="border-t border-line p-5 sm:border-l sm:border-t-0">
        <div className="text-xs font-medium text-muted">Downloaded from your plan</div>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="font-display text-2xl font-semibold tabular-nums text-paper">{usage.downloadedCount}</span>
          <span className="text-sm text-muted">of {total} asset{total === 1 ? '' : 's'}</span>
        </div>
        <p className="mt-2 text-xs text-muted2">Assets you&apos;ve downloaded at least once.</p>
      </div>
    </section>
  );
}
