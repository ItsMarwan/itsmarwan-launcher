'use client';

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FullLoginGate } from '@/components/FullLoginGate';
import Image from '@/components/SiteImage';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ArrowDownAZ, CalendarClock, Crown, Hourglass, PackageOpen, ArrowDownUp, ArrowUpRight, Ban, CalendarDays, Check, ChevronDown, Clock3, Download, EyeOff, Gift, Info, LayoutGrid, Library as LibraryIcon, ListChecks, Loader2, LockOpen, MessageSquareText, Package, Receipt, Rows3, Search, Sparkles, Star, Trash2, X, XCircle } from 'lucide-react';

import { SegmentedFilter } from '@/components/account/account-ui';
import { Callout } from '@/components/Callout';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import ConfirmModal from '@/components/ConfirmModal';
import DiscordFreeModal from '@/components/DiscordFreeModal';
import { DiscordIcon } from '@/components/storefront/DiscordIcon';
import { DISCORD_SERVER_URL } from '@/lib/config';
import { REVOKE_NOTICE, purchaseChannelLabel } from '@/lib/license-info';
import { CredentialBlock } from '@/components/CredentialBlock';
import { EmptyState } from '@/components/EmptyState';
import InstructionsModal from '@/components/InstructionsModal';
import { RatingSummary } from '@/components/ui/RatingSummary';
import { categoryLabel, parseCategories } from '@/lib/categories';
import { StatusPill } from '@/components/StatusPill';
import { Tooltip } from '@/components/Tooltip';
import { useAuth } from '@/context/AuthContext';
import { useBan } from '@/context/BanContext';
import { apiFetch } from '@/lib/api';
import { getBundleConfig } from '@/lib/bundles';
import { fetchAllCatalogItems } from '@/lib/catalog-client';
import { LICENSES_CHANGED_EVENT } from '@/lib/checks/shared';
import DownloadLinkReady from './DownloadLinkReady';
import { claimFirstDownloadNotice, ExtractToolsBanner } from './ExtractToolsBanner';
import DownloadProgressPanel from './DownloadProgressPanel';
import ExtraDownloadPanel from './ExtraDownloadPanel';
import VersionHistory from './VersionHistory';
import { formatVersion, getCurrentVersion, isUpdateAvailable } from '@/lib/versions';
import { downloadWithProgress, requestDownload, type DownloadProgress } from '@/lib/download';
import { sendToDownloadManager } from '@/lib/download-manager';
import { isLauncher } from '@/lib/launcher-runtime';
import LauncherAssetDownload, { LauncherDownloadTrigger } from '@/components/LauncherAssetDownload';
import { fetchLibrary, getCachedLibrary, invalidateLibraryCache, patchCachedLicense } from '@/lib/library-cache';
import { LIBRARY_BADGE_EVENT, markExtraSeen } from '@/lib/library-badge';
import { canShowReviewStrip, useReviewStripDismissals } from '@/lib/review-strip';
import { getStockCache, ITEM_PAGE_CACHE_TTL_MS, setStockCacheBulk } from '@/lib/stock-cache';
import { formatDate, formatPrice } from '@/lib/utils';
import type { CatalogItem, LicenseRecord } from '@/types';
import { SignInGate } from '@/components/SignInGate';
import { LibrarySectionHeading } from '@/components/library/LibrarySectionHeading';
import { SubscriptionLibrary, type SubscriptionLibrarySummary } from '@/components/subscriptions/SubscriptionLibrary';

interface GeneratedLink {
  url: string;
  expiresAt: number;
  /** Lifetime the server gave the link, used to draw the countdown bar. */
  totalSeconds: number;
}

type AssetDownloadState = { phase: 'requesting' | 'preparing' | 'downloading' | 'done' | 'error'; percent?: number | null; message?: string; detail?: string };

/** One-line progress for a bundle asset row: "3.4 of 28.0 MB · 2.1 MB/s · about 15 s left". */
function compactProgressDetail(progress: DownloadProgress): string | undefined {
  const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);
  if (progress.phase === 'downloading') {
    if (progress.resuming) return `Reconnecting at ${mb(progress.loaded)} MB…`;
    const parts = [progress.total ? `${mb(progress.loaded)} of ${mb(progress.total)} MB` : `${mb(progress.loaded)} MB`];
    if (progress.bytesPerSecond) parts.push(progress.bytesPerSecond < 1024 * 1024 ? `${Math.max(1, Math.round(progress.bytesPerSecond / 1024))} KB/s` : `${mb(progress.bytesPerSecond)} MB/s`);
    if (progress.secondsLeft != null && progress.total) parts.push(progress.secondsLeft < 60 ? `${Math.max(1, Math.ceil(progress.secondsLeft))} s left` : `${Math.ceil(progress.secondsLeft / 60)} min left`);
    return parts.join(' · ');
  }
  if (progress.phase === 'done') {
    if (progress.viaBrowser) return 'Downloading in your browser';
    if (progress.fromLocalCopy) return 'Saved (from this device)';
  }
  return undefined;
}

/** A bundle shows as ONE card: its assets' images as a grid (up to 4) filling the cover. */
function BundleCover({ images, dimmed }: { images: string[]; dimmed?: boolean }) {
  const shown = images.slice(0, 4);
  return (
    <div className={['absolute inset-0 grid gap-px bg-line transition-transform duration-700 ease-out group-hover:scale-[1.03]', shown.length === 1 ? 'grid-cols-1' : shown.length === 2 ? 'grid-cols-2' : 'grid-cols-2 grid-rows-2', dimmed ? 'grayscale-[0.7]' : ''].join(' ')}>
      {shown.map((src, index) => (
        <div key={`${src}-${index}`} className={['relative overflow-hidden bg-surface2', shown.length === 3 && index === 0 ? 'row-span-2' : ''].join(' ')}>
          <Image src={src} alt="" fill quality={90} sizes="(min-width: 768px) 320px, 50vw" className="object-cover" />
        </div>
      ))}
    </div>
  );
}

/**
 * Small dropdown on a bundle card: every included asset with its own download button. The buttons stay
 * locked until the full bundle zip has been downloaded once (the server enforces the same rule).
 */
function BundleContents({
  assets,
  open,
  unlocked,
  disabled,
  statuses,
  onToggle,
  onDownload,
}: {
  assets: CatalogItem[];
  open: boolean;
  unlocked: boolean;
  disabled: boolean;
  statuses: Record<string, AssetDownloadState | undefined>;
  onToggle: () => void;
  onDownload: (asset: CatalogItem) => void;
}) {
  return (
    <div className="rounded-2xl border border-line bg-white/[0.03]">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left">
        <span className="flex items-center gap-2 eyebrow">
          <Package className="h-3.5 w-3.5" />
          Included assets ({assets.length})
        </span>
        <ChevronDown className={['h-4 w-4 text-muted transition-transform duration-200', open ? 'rotate-180' : ''].join(' ')} />
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="contents"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="overflow-hidden"
          >
            <div className="space-y-1 border-t border-line p-2">
              {!unlocked ? (
                <p className="px-1.5 pb-1.5 pt-1 text-xs leading-relaxed text-muted">Download the full bundle first - after that you can also download each asset on its own.</p>
              ) : null}
              {assets.map((asset) => {
                const status = statuses[asset.id];
                const busy = status?.phase === 'requesting' || status?.phase === 'preparing' || status?.phase === 'downloading';
                return (
                  <div key={asset.id} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 hover:bg-white/[0.04]">
                    <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-line bg-white/[0.05]">
                      {asset.thumbnail ? <Image src={asset.thumbnail} alt="" fill quality={90} sizes="64px" className="object-cover" /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-paper">{asset.title}</div>
                      {status ? (
                        <div className={['truncate text-xs2', status.phase === 'error' ? 'text-red' : status.phase === 'done' ? 'text-green' : 'text-muted'].join(' ')}>
                          {status.phase === 'requesting' || status.phase === 'preparing'
                            ? 'Preparing...'
                            : status.phase === 'downloading'
                              ? [status.percent != null ? `Downloading ${status.percent}%` : 'Downloading...', status.detail].filter(Boolean).join(' · ')
                              : status.phase === 'done'
                                ? (status.detail ?? 'Saved')
                                : (status.message ?? 'Download failed')}
                        </div>
                      ) : null}
                    </div>
                    <Tooltip content={unlocked ? `Download ${asset.title}` : 'Download the full bundle first'} placement="top">
                      <button
                        type="button"
                        disabled={!unlocked || disabled || busy}
                        onClick={() => onDownload(asset)}
                        aria-label={`Download ${asset.title}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.05] text-paper transition-colors hover:border-lineBright hover:text-blueBright disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-paper"
                      >
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : status?.phase === 'done' ? <Check className="h-3.5 w-3.5 text-green" /> : <Download className="h-3.5 w-3.5" />}
                      </button>
                    </Tooltip>
                  </div>
                );
              })}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function getLicenseSourceLabel(license: LicenseRecord) {
  if (license.acquisition === 'free_claim') return 'Free claim';
  if (license.purchaseChannel) return purchaseChannelLabel(license.purchaseChannel);
  if (license.source === 'manual') return 'Manual grant';
  if (license.source === 'bmc') return 'Buy Me a Coffee';
  return license.source;
}

type LibraryFilter = 'all' | 'updates' | 'bundles' | 'free';
type LibrarySort = 'recent' | 'name' | 'updates';
type LibraryLayout = 'list' | 'grid';
type LibraryDetail = 'simple' | 'advanced';

/** Remembers the buyer's List/Grid and Simple/Advanced choice on this device. v2: the default became Grid + Simple,
 *  and v1 also stored the layout when only Simple/Advanced was clicked, so old values are not carried over. */
const VIEW_PREFS_KEY = 'library-view-v2';

/** `embedded`: rendered inside LibraryTabs, which draws the shared page heading above the tabs. */
export function LibraryPageClient({ embedded = false, withSubscription = false, subscriptionTarget }: { embedded?: boolean; withSubscription?: boolean; subscriptionTarget?: HTMLElement | null } = {}) {
  const placeSubscription = (content: ReactNode) => subscriptionTarget ? createPortal(content, subscriptionTarget) : content;
  const { user, profile } = useAuth();
  const ban = useBan();
  const searchParams = useSearchParams();
  const highlightParam = searchParams.get('highlight');
  // ?download=1 with ?highlight=: start that license's download as soon as it's found. For a Discord-shared asset
  // (sent by its item page's "Get for free") it opens the inline "download here or in Discord" step instead.
  const autoDownload = searchParams.get('download') === '1';
  // Seeded synchronously from whatever's already cached (e.g. the Store page fetched the same
  // licenses moments ago to mark owned items) so a warm cache paints the real cards on the
  // very first render instead of a skeleton, while the effect below still confirms/refreshes
  // it in the background.
  const [ownedLicenses, setOwnedLicenses] = useState<LicenseRecord[]>(() => (user ? getCachedLibrary(user.uid) ?? [] : []));
  const [itemsById, setItemsById] = useState<Record<string, CatalogItem>>({});
  const [loading, setLoading] = useState(() => !!user && !getCachedLibrary(user.uid));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [downloadErrors, setDownloadErrors] = useState<Record<string, string>>({});
  // Links are generated on demand rather than downloaded immediately, so the password and
  // the ready-to-use link can sit side by side before the buyer actually clicks download.
  const [generatedLinks, setGeneratedLinks] = useState<Record<string, GeneratedLink>>({});
  const [now, setNow] = useState(() => Date.now());
  // `undefined` = not checked yet, `null` = check failed/unknown (treated the same as
  // "available" so a broken check never wrongly blocks a real download), `false` = confirmed
  // missing from storage - this is what disables "Generate link" and swaps in the notice.
  const [stockByItemId, setStockByItemId] = useState<Record<string, boolean | null>>({});
  // Bumped when something (the instant-purchase popup) just granted a license, to refetch the
  // list quietly - without the skeleton - so a page that was already open isn't stale.
  const [reloadTick, setReloadTick] = useState(0);
  // The license card to spotlight after arriving from the popup's Download button
  // (/library?highlight=<licenseId>). Resolved once the list has loaded, cleared after a few seconds.
  const [highlightedLicenseId, setHighlightedLicenseId] = useState<string | null>(null);
  // Locked free claim awaiting the "remove this asset?" confirmation, and the request state.
  const [licenseToRemove, setLicenseToRemove] = useState<LicenseRecord | null>(null);
  const [removingLicense, setRemovingLicense] = useState(false);
  const handledHighlight = useRef<string | null>(null);
  // Discord-delivered free asset whose "Open in Discord" popup is showing.
  const [discordItem, setDiscordItem] = useState<CatalogItem | null>(null);
  // Discord-shared assets that can also be downloaded here: Download first shows the two ways to get it, inline in
  // the download panel (this license id), instead of minting a link straight away.
  const [discordChoiceId, setDiscordChoiceId] = useState<string | null>(null);
  // Toolbar: quick filter and title search (client-side only, the list is already loaded).
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<LibrarySort>('recent');
  // View: the card grid (default) or the list, and how much each asset shows. Read from storage after mount so the
  // server render and the first client render agree.
  const [layout, setLayout] = useState<LibraryLayout>('grid');
  const [detail, setDetail] = useState<LibraryDetail>('simple');
  // Advanced view: the subscription's numbers, reported by SubscriptionLibrary, shown in the shared summary.
  const [subSummary, setSubSummary] = useState<SubscriptionLibrarySummary | null>(null);
  // List rows the buyer opened or closed by hand (otherwise a row opens itself while a download is in progress).
  const [openRows, setOpenRows] = useState<Record<string, boolean>>({});
  // The item's setup steps, shown in the same popup as on the item page.
  const [instructionsFor, setInstructionsFor] = useState<{ title: string; steps: string[] } | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(VIEW_PREFS_KEY) ?? '{}') as { layout?: string; detail?: string };
      if (saved.layout === 'list' || saved.layout === 'grid') setLayout(saved.layout);
      if (saved.detail === 'simple' || saved.detail === 'advanced') setDetail(saved.detail);
    } catch {
      // Private mode / bad JSON: keep the defaults.
    }
  }, []);

  const savePrefs = (next: { layout?: LibraryLayout; detail?: LibraryDetail }) => {
    const merged = { layout: next.layout ?? layout, detail: next.detail ?? detail };
    setLayout(merged.layout);
    setDetail(merged.detail);
    try {
      window.localStorage.setItem(VIEW_PREFS_KEY, JSON.stringify(merged));
    } catch {
      // Storage full or blocked: the choice still applies for this visit.
    }
  };

  useEffect(() => {
    let cancelled = false;
    void fetchAllCatalogItems()
      .then((items) => {
        if (cancelled) return;
        setItemsById(Object.fromEntries(items.map((item) => [item.id, item])));
      })
      .catch(() => {
        // Non-fatal: license rows already carry itemTitle, so the page still renders
        // correctly without thumbnails if the catalog fetch fails.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setOwnedLicenses([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const isReload = reloadTick > 0;
    const cached = !isReload ? getCachedLibrary(user.uid) : null;
    // Already seeded synchronously on first mount, but re-apply here too in case `user`
    // changed (a different account signed in) after this component was already mounted.
    if (cached) {
      setOwnedLicenses(cached);
      setLoading(false);
    } else if (!isReload) {
      setLoading(true);
    }

    // A manual reload (something changed the buyer's licenses) forces past the cache;
    // otherwise this resolves instantly from it when fresh, or de-dupes with any other
    // page's in-flight request for the same data.
    void fetchLibrary(user.uid, { force: isReload }).then((result) => {
      if (cancelled) return;
      setLoading(false);
      if (!result.ok) {
        // A failed quiet refresh keeps showing the list we already have.
        if (!isReload && !cached) setLoadError(result.message ?? 'Unable to load your library right now.');
        return;
      }
      setOwnedLicenses(result.licenses);
    });

    return () => {
      cancelled = true;
    };
  }, [user, reloadTick]);

  useEffect(() => {
    const onLicensesChanged = () => setReloadTick((tick) => tick + 1);
    window.addEventListener(LICENSES_CHANGED_EVENT, onLicensesChanged);
    return () => window.removeEventListener(LICENSES_CHANGED_EVENT, onLicensesChanged);
  }, []);

  useEffect(() => {
    if (!isLauncher()) return;
    let timer = 0;
    const reveal = (event: Event) => {
      const itemId = String((event as CustomEvent).detail);
      setFilter('all'); setSearch('');
      window.clearTimeout(timer);
      timer = window.setTimeout(()=>Array.from(document.querySelectorAll('[data-launcher-download]')).find(node=>node.getAttribute('data-launcher-download')===itemId)?.scrollIntoView({behavior:'smooth',block:'center'}),200);
    };
    window.addEventListener('launcher-reveal-asset', reveal);
    return ()=>{window.clearTimeout(timer);window.removeEventListener('launcher-reveal-asset',reveal);};
  }, []);

  // Resolve ?highlight= to a license once the list contains it. Accepts a license id (what the
  // popup sends) or an item id. If the list predates the purchase, the refetch above brings it
  // in and this runs again.
  useEffect(() => {
    if (!highlightParam || loading || handledHighlight.current === highlightParam) return;
    const match = ownedLicenses.find((license) => license.id === highlightParam || license.itemId === highlightParam);
    if (!match) return;
    setHighlightedLicenseId(match.id);
    if (autoDownload && match.status === 'active') {
      const matchItem = itemsById[match.itemId];
      if (matchItem?.discordFree?.enabled && matchItem.discordFree.messageUrl) setDiscordChoiceId(match.id);
      else if (matchItem) void handleGenerateLinkRef.current(match);
      else return; // catalog not loaded yet: try again when it is
    }
    handledHighlight.current = highlightParam;
  }, [highlightParam, loading, ownedLicenses, autoDownload, itemsById]);

  useEffect(() => {
    if (!highlightedLicenseId) return undefined;
    // Wait a frame so the card has rendered with its new id before scrolling to it.
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`license-${highlightedLicenseId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    const timeout = window.setTimeout(() => setHighlightedLicenseId(null), 8000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [highlightedLicenseId]);

  // Checks each owned item's file is actually present in storage, so a missing zip is caught
  // and surfaced up front (button disabled, clear message) instead of only after the buyer
  // clicks "Generate link" -> "Download now" and lands on a raw error. Revoked licenses are
  // skipped since they can't download anyway. Uses the same cache the storefront/item page
  // already write to, so a recent check there is reused here instead of re-hitting the API.
  useEffect(() => {
    const activeItemIds = Array.from(
      new Set(ownedLicenses.filter((license) => license.status === 'active').map((license) => license.itemId))
    );
    if (activeItemIds.length === 0) return undefined;

    let cancelled = false;

    void (async () => {
      const toFetch: string[] = [];
      const fromCache: Record<string, boolean | null> = {};

      for (const itemId of activeItemIds) {
        // 'owner' is its own cache namespace: the storefront caches "can I BUY this" (false when the
        // slots are gone) and that must never leak into "can I DOWNLOAD what I own".
        const cached = getStockCache(itemId, 'owner', ITEM_PAGE_CACHE_TTL_MS);
        if (cached) {
          fromCache[itemId] = cached.available;
        } else {
          toFetch.push(itemId);
        }
      }

      if (Object.keys(fromCache).length > 0 && !cancelled) {
        setStockByItemId((current) => ({ ...current, ...fromCache }));
      }

      if (toFetch.length === 0) return;

      const fetched = await Promise.all(
        toFetch.map(async (itemId) => {
          const result = await apiFetch<{ available: boolean | null }>(`/api/item-availability/${encodeURIComponent(itemId)}?owner=1`);
          const available = result.ok ? (result.data?.available ?? null) : null;
          return { id: itemId, available };
        })
      );

      if (cancelled) return;
      setStockCacheBulk(fetched.map((entry) => ({ ...entry, variant: 'owner' })));
      setStockByItemId((current) => {
        const next = { ...current };
        for (const entry of fetched) next[entry.id] = entry.available;
        return next;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [ownedLicenses]);

  // Ticks once a second only while at least one link is live, to drive the expiry countdown.
  useEffect(() => {
    if (Object.keys(generatedLinks).length === 0) return undefined;
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, [generatedLinks]);

  // The ?download=1 effect above is declared before this function; it calls the latest one through a ref.
  const handleGenerateLinkRef = useRef<(license: LicenseRecord) => Promise<unknown>>(async () => undefined);
  const handleGenerateLink = async (license: LicenseRecord) => {
    setPendingId(license.id);
    setDownloadErrors((current) => ({ ...current, [license.id]: '' }));

    const result = await requestDownload(license.itemId);

    setPendingId(null);
    if (!result.ok || !result.downloadUrl) {
      setDownloadErrors((current) => ({ ...current, [license.id]: result.message ?? 'Unable to generate a download link.' }));
      return;
    }

    const totalSeconds = result.expiresInSeconds ?? 300;
    const expiresAt = Date.now() + totalSeconds * 1000;
    setGeneratedLinks((current) => ({ ...current, [license.id]: { url: result.downloadUrl!, expiresAt, totalSeconds } }));
    if (claimFirstDownloadNotice()) setExtractNoticeId(license.id);
    // If the server returned a per-download password, update the license in-state
    // so the UI shows it immediately (CredentialBlock reads from `license.encryptedZipPassword`).
    if (result.encryptedZipPassword) {
      setOwnedLicenses((current) => current.map((l) => (l.id === license.id ? { ...l, encryptedZipPassword: result.encryptedZipPassword! } : l)));
    }
  };

  handleGenerateLinkRef.current = handleGenerateLink;

  // Dismissing the seller's message: which license is awaiting the "are you sure?" popup, and the request state.
  const [noteToHide, setNoteToHide] = useState<LicenseRecord | null>(null);
  const [hidingNote, setHidingNote] = useState(false);

  const confirmHideNote = async () => {
    if (!noteToHide || hidingNote) return;
    const target = noteToHide;
    setHidingNote(true);
    const result = await apiFetch('/api/library/hide-note', { method: 'POST', body: { licenseId: target.id } });
    setHidingNote(false);
    setNoteToHide(null);

    if (!result.ok) {
      setDownloadErrors((current) => ({ ...current, [target.id]: result.message ?? 'Unable to hide this message right now.' }));
      return;
    }
    setOwnedLicenses((current) => current.map((l) => (l.id === target.id ? { ...l, redeemNote: null } : l)));
    invalidateLibraryCache();
  };

  const confirmRemoveLicense = async () => {
    if (!licenseToRemove || removingLicense) return;
    const target = licenseToRemove;
    setRemovingLicense(true);
    const result = await apiFetch('/api/library/remove-free-claim', { method: 'POST', body: { licenseId: target.id } });
    setRemovingLicense(false);
    setLicenseToRemove(null);

    if (!result.ok) {
      setDownloadErrors((current) => ({ ...current, [target.id]: result.message ?? 'Unable to remove this asset right now.' }));
      return;
    }
    setOwnedLicenses((current) => current.filter((l) => l.id !== target.id));
    invalidateLibraryCache();
    // Other screens (item page "owned" state, store badges) refresh from this.
    window.dispatchEvent(new Event(LICENSES_CHANGED_EVENT));
  };

  // The card that shows the one-time "you need WinRAR / 7-Zip" banner (first generated link on this device).
  const [extractNoticeId, setExtractNoticeId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, DownloadProgress>>({});
  // Bundle cards: which dropdown is open, and the state of each single-asset download (key: `${licenseId}:${assetId}`).
  const [openBundleId, setOpenBundleId] = useState<string | null>(null);
  const [assetDownloads, setAssetDownloads] = useState<Record<string, AssetDownloadState | undefined>>({});

  const handleDownloadBundleAsset = async (license: LicenseRecord, asset: CatalogItem) => {
    const key = `${license.id}:${asset.id}`;
    const current = assetDownloads[key];
    if (current && (current.phase === 'requesting' || current.phase === 'preparing' || current.phase === 'downloading')) return;

    const setState = (state: AssetDownloadState | undefined) =>
      setAssetDownloads((all) => {
        const next = { ...all };
        if (state) next[key] = state;
        else delete next[key];
        return next;
      });

    setState({ phase: 'requesting' });
    const result = await requestDownload(license.itemId, false, { assetId: asset.id });
    if (!result.ok || !result.downloadUrl) {
      setState({ phase: 'error', message: result.message ?? 'Unable to prepare this download.' });
      return;
    }
    if (result.encryptedZipPassword) {
      setOwnedLicenses((all) => all.map((l) => (l.id === license.id ? { ...l, encryptedZipPassword: result.encryptedZipPassword! } : l)));
    }

    const outcome = await downloadWithProgress(result.downloadUrl, {
      fileName: `${asset.title.replace(/[^\w.-]+/g, '_')}.zip`,
      onProgress: (progress) =>
        setState({
          phase: progress.phase === 'error' ? 'error' : progress.phase === 'done' ? 'done' : progress.phase,
          percent: progress.total ? Math.min(100, Math.floor((progress.loaded / progress.total) * 100)) : null,
          message: progress.message,
          detail: compactProgressDetail(progress),
        }),
    });
    if (!outcome.ok) {
      setState({ phase: 'error', message: outcome.message ?? 'Download failed.' });
      return;
    }
    // Keep the "done" detail (e.g. "Downloading in your browser") that the last progress update set.
    setAssetDownloads((all) => ({ ...all, [key]: { phase: 'done', detail: all[key]?.detail } }));
    window.setTimeout(() => setState(undefined), 6000);
  };

  const handleDownloadNow = async (license: LicenseRecord, link: GeneratedLink) => {
    if (downloadingId === license.id) return; // already in flight, ignore extra clicks
    setDownloadingId(license.id);
    setDownloadErrors((current) => ({ ...current, [license.id]: '' }));
    const itemTitle = itemsById[license.itemId]?.title;
    const downloadedVersion = getCurrentVersion(itemsById[license.itemId])?.version ?? null;
    const fileName = `${(itemTitle ?? 'download').replace(/[^\w.-]+/g, '_')}${downloadedVersion ? `_v${downloadedVersion}` : ''}.zip`;

    // The link is one-time, so drop it right away - a failed attempt needs a fresh link.
    setGeneratedLinks((current) => {
      const next = { ...current };
      delete next[license.id];
      return next;
    });

    const result = await downloadWithProgress(link.url, {
      fileName,
      onProgress: (progress) => setDownloadProgress((current) => ({ ...current, [license.id]: progress })),
    });

    const isBundleDownload = Boolean(getBundleConfig(itemsById[license.itemId] ?? ({} as CatalogItem)));
    if (result.ok && (downloadedVersion || isBundleDownload)) {
      // The server records this when the link is consumed; mirror it locally so the card updates now.
      const downloadedAt = new Date().toISOString();
      setOwnedLicenses((current) => current.map((l) => (l.id === license.id ? { ...l, lastDownloadedVersion: downloadedVersion ?? l.lastDownloadedVersion ?? null, lastDownloadedAt: downloadedAt } : l)));
      // Keep the shared cache in step and let the navbar's Library dot re-check (the update is now downloaded).
      if (user) patchCachedLicense(user.uid, license.id, { ...(downloadedVersion ? { lastDownloadedVersion: downloadedVersion } : {}), lastDownloadedAt: downloadedAt });
      window.dispatchEvent(new Event(LIBRARY_BADGE_EVENT));
    }
    if (!result.ok && result.message) {
      setDownloadErrors((current) => ({ ...current, [license.id]: result.message! }));
    }
    setDownloadingId(null);
    // Leave the finished state visible briefly, then clear it (clear immediately on failure).
    window.setTimeout(() => {
      setDownloadProgress((current) => {
        const next = { ...current };
        delete next[license.id];
        return next;
      });
    }, result.ok ? 6000 : 0);
  };

  if (!user) {
    return (
      <SignInGate title="Your library is waiting" description="Sign in to see everything you own, ready to download." returnTo="/library" />
    );
  }

  // The header is identical across every state below (loading/error/empty/loaded) so the
  // page doesn't reflow/shift height as data resolves - that layout shift was the trigger
  // behind a "Cannot read properties of undefined (reading 'startTime')" console error coming
  // from the browser/host's Core Web Vitals (CLS) instrumentation, not from this app's code.
  // Inside the Owned/Subscription tabs the shared header is drawn by LibraryTabs instead.
  const header = embedded ? null : <LibraryHeader />;
  const advanced = detail === 'advanced';

  const archiveToolsBanner = (
    <Callout tone="warning" fill>
      <span className="font-semibold">Paid downloads are password-protected zips.</span>{' '}
      <span className="text-muted">
        Open them with{' '}
        <a href="https://www.7-zip.org/download.html" target="_blank" rel="noreferrer" className="text-blueBright underline underline-offset-2 hover:text-blue">
          7-Zip
        </a>{' '}
        or{' '}
        <a href="https://www.win-rar.com/download.html" target="_blank" rel="noreferrer" className="text-blueBright underline underline-offset-2 hover:text-blue">
          WinRAR
        </a>
        , then paste the password shown with the item.
      </span>
    </Callout>
  );

  if (loading) {
    return (
      <div className="space-y-6">
        {header}
        {layout === 'grid' ? <LibrarySkeleton /> : <LibraryListSkeleton />}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        {header}
        <Callout tone="error" fill>
          {loadError}
        </Callout>
      </div>
    );
  }

  // Licenses currently out on a pending gift aren't really "in your library" any more - they
  // live in the Gifts tab on your profile instead, where they can be edited or cancelled.
  const visibleLicenses = ownedLicenses.filter((license) => !license.gifted);
  const giftedAwayCount = ownedLicenses.length - visibleLicenses.length;
  const ownedCount = visibleLicenses.length;

  if (ownedCount === 0 && giftedAwayCount === 0) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          icon={LibraryIcon}
          title="Nothing here yet"
          description="Anything you buy, claim or redeem lands here, ready to download any time."
          actions={
            <>
              <Link href="/" className="btn-primary btn-sm">
                Browse the store
              </Link>
              <Link href="/redeem" prefetch={false} className="btn-glass btn-sm">
                Redeem a code
              </Link>
            </>
          }
        />
        {withSubscription ? (
          placeSubscription(<div id="subscription" className="scroll-mt-24 pt-6">
            <FullLoginGate feature="plans" compact>
              <SubscriptionLibrary layout={layout} detail={detail} />
            </FullLoginGate>
          </div>)
        ) : null}
      </div>
    );
  }

  // Per-license facts the stats, filter, cards and rows all share.
  const facts = visibleLicenses.map((license) => {
    const item = itemsById[license.itemId];
    const bundleConfig = item ? getBundleConfig(item) : undefined;
    const bundleAssets = bundleConfig ? bundleConfig.assetIds.map((id) => itemsById[id]).filter((asset): asset is CatalogItem => Boolean(asset)) : [];
    const isBundle = bundleAssets.length > 0;
    const currentVersion = getCurrentVersion(item)?.version ?? null;
    const isLocked = Boolean(license.locked);
    const usable = license.status === 'active' && !isLocked;
    const link = generatedLinks[license.id];
    const secondsLeft = link ? Math.max(0, Math.round((link.expiresAt - now) / 1000)) : 0;
    return {
      license,
      item,
      bundleAssets,
      bundleImages: bundleAssets.map((asset) => asset.thumbnail).filter((src): src is string => Boolean(src)),
      isBundle,
      currentVersion,
      isLocked,
      usable,
      hasUpdate: usable && isUpdateAvailable(license.lastDownloadedVersion, currentVersion),
      isFreeClaim: license.acquisition === 'free_claim' || Boolean(item?.isFree),
      // Free asset delivered through the Discord server: no zip here, "download" opens the post instead.
      isDiscordDelivered: Boolean(item?.discordFree?.enabled) && !isBundle && !isLauncher(),
      title: license.itemTitle ?? item?.title ?? 'Protected item',
      itemHref: item ? `${isBundle ? '/bundle' : '/item'}/${item.id}` : '/',
      link,
      secondsLeft,
      isExpired: Boolean(link) && secondsLeft <= 0,
      // Only `false` (confirmed missing) blocks anything - `undefined`/`null` fail open
      // so a not-yet-checked or broken check never wrongly disables a real download.
      assetMissing: stockByItemId[license.itemId] === false,
      isHighlighted: license.id === highlightedLicenseId,
    };
  });
  type Fact = (typeof facts)[number];

  const readyCount = facts.filter((fact) => fact.usable).length;
  const updateCount = facts.filter((fact) => fact.hasUpdate).length;
  const bundleCount = facts.filter((fact) => fact.isBundle).length;
  const freeCount = facts.filter((fact) => fact.isFreeClaim).length;
  const latestAdded = visibleLicenses.reduce<string | null>((latest, license) => (!latest || license.createdAt > latest ? license.createdAt : latest), null);

  const filterOptions: Array<{ id: LibraryFilter; label: string; count?: number }> = [
    { id: 'all', label: 'Owned', count: ownedCount },
    ...(updateCount > 0 ? [{ id: 'updates' as const, label: 'Updates', count: updateCount }] : []),
    ...(bundleCount > 0 ? [{ id: 'bundles' as const, label: 'Bundles', count: bundleCount }] : []),
    ...(freeCount > 0 && freeCount < ownedCount ? [{ id: 'free' as const, label: 'Free', count: freeCount }] : []),
  ];
  // A filter whose option vanished (e.g. the last update got downloaded) falls back to All.
  const activeFilter = filterOptions.some((option) => option.id === filter) ? filter : 'all';
  const query = search.trim().toLowerCase();
  const shown = facts
    .filter((fact) => {
      if (activeFilter === 'updates' && !fact.hasUpdate) return false;
      if (activeFilter === 'bundles' && !fact.isBundle) return false;
      if (activeFilter === 'free' && !fact.isFreeClaim) return false;
      if (query && !fact.title.toLowerCase().includes(query)) return false;
      return true;
    })
    .sort((a, b) => {
      if (sort === 'name') return a.title.localeCompare(b.title);
      if (sort === 'updates' && a.hasUpdate !== b.hasUpdate) return a.hasUpdate ? -1 : 1;
      return b.license.createdAt.localeCompare(a.license.createdAt);
    });

  // Only when something here is a password-protected zip (paid licenses); free and Discord-delivered
  // items are plain files, so the 7-Zip/WinRAR note would just be noise.
  const hasProtectedZip = facts.some(({ item, license }) => item && !item.isFree && license.acquisition !== 'free_claim' && !item.discordFree?.enabled);

  /* ---- Pieces shared by the grid cards and the list rows ---------------------------------- */

  const statusBadges = (fact: Fact) => (
    <>
      {fact.isHighlighted ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue px-2.5 py-1 text-2xs font-bold uppercase text-white shadow-glow">
          <LockOpen className="h-3 w-3" aria-hidden />
          Just unlocked
        </span>
      ) : null}
      {fact.hasUpdate ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-blue/40 bg-blueDim/90 px-2.5 py-1 text-2xs font-bold uppercase text-blueBright backdrop-blur-md">
          <Sparkles className="h-3 w-3" aria-hidden />
          Update{advanced && fact.currentVersion ? ` · ${formatVersion(fact.currentVersion)}` : ''}
        </span>
      ) : null}
    </>
  );

  const metaLine = (fact: Fact) => {
    const { license } = fact;
    const downloaded = license.lastDownloadedAt ? timeAgo(license.lastDownloadedAt) : null;
    const parts: ReactNode[] = [
      <span key="price" className={['font-mono font-semibold', license.amount > 0 ? 'text-paper' : 'text-green'].join(' ')}>
        {license.amount > 0 ? formatPrice(license.amount, license.currency) : 'Free'}
      </span>,
      <span key="added">Added {formatDate(license.createdAt)}</span>,
    ];
    if (advanced) {
      if (!fact.isBundle) parts.push(<span key="source">{getLicenseSourceLabel(license)}</span>);
      if (fact.isBundle) parts.push(<span key="assets">{fact.bundleAssets.length} assets</span>);
      parts.push(<span key="dl">{downloaded ? `Downloaded ${downloaded}` : 'Not downloaded yet'}</span>);
    }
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

  const lockedNotice = (fact: Fact) =>
    fact.isLocked ? (
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber/25 bg-amberDim/40 px-3.5 py-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber" aria-hidden />
        <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted">
          <span className="font-semibold text-amber">Free period ended.</span> Buy it to download again or get the latest version.
        </p>
        <Tooltip content="Remove from your library" placement="top">
          <button
            type="button"
            aria-label="Remove this asset from your library"
            onClick={() => setLicenseToRemove(fact.license)}
            className="-mr-1 -mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-amber/80 transition-colors hover:bg-amber/10 hover:text-amber"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>
        </Tooltip>
      </div>
    ) : null;

  // Everything below the title: version, password, bundle contents, seller note and the download flow.
  // Simple mode keeps what's needed to download; Advanced adds the version history and per-asset bundle downloads.
  // The live download: first-time extract tip, the one-time link, the progress panel and any error.
  const downloadFlow = (fact: Fact) => {
    if (isLauncher()) return null;
    const { license, link, isExpired, assetMissing, isBundle, bundleAssets } = fact;
    return (
      <>
        {/* First link ever generated on this device: WinRAR / 7-Zip heads-up, stays until closed. */}
        <ExtractToolsBanner open={extractNoticeId === license.id} onClose={() => setExtractNoticeId(null)} />

        {/* Discord-shared asset: the extra step, right here in the panel. */}
        {discordChoiceId === license.id && fact.item?.discordFree ? (
          <div className="rounded-2xl border border-line bg-white/[0.03] p-3">
            <p className="text-xs leading-relaxed text-muted">This one is shared in our Discord server. Download it here, or grab it from the post in Discord.</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pendingId === license.id}
                onClick={() => {
                  setDiscordChoiceId(null);
                  void handleGenerateLink(license);
                }}
                className="btn-primary btn-sm"
              >
                {pendingId === license.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                Download here
              </button>
              <a
                href={fact.item.discordFree.postUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setDiscordChoiceId(null)}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-discord px-4 py-2 text-xs font-semibold text-white transition-[filter] hover:brightness-110"
              >
                <DiscordIcon className="h-3.5 w-3.5" />
                Get it in Discord
              </a>
            </div>
          </div>
        ) : null}

        {/* Link-ready panel - shown inline once a one-time link has been generated. */}
        {license.status === 'active' && link && !isExpired && !assetMissing ? (
          <DownloadLinkReady
            secondsLeft={fact.secondsLeft}
            downloading={downloadingId === license.id}
            onDownload={() => handleDownloadNow(license, link)}
            onSendToManager={() => {
              const title = fact.item?.title ?? license.itemId;
              sendToDownloadManager(link.url, title, license.itemId);
            }}
            password={!fact.item?.isFree ? license.encryptedZipPassword : ''}
            showSteps
          />
        ) : null}

        {downloadProgress[license.id] && downloadProgress[license.id].phase !== 'error' ? (
          <DownloadProgressPanel key={`dl-${license.id}`} progress={downloadProgress[license.id]} bundleAssets={isBundle ? bundleAssets.map((asset) => asset.title) : undefined} />
        ) : null}

        {downloadErrors[license.id] ? (
          <Callout tone="error" fill contentClassName="text-xs">
            {downloadErrors[license.id]}
          </Callout>
        ) : null}

      </>
    );
  };
  const flowActive = (fact: Fact) =>
    discordChoiceId === fact.license.id ||
    Boolean(fact.link && !fact.isExpired) ||
    Boolean(downloadProgress[fact.license.id]) ||
    Boolean(downloadErrors[fact.license.id]) ||
    extractNoticeId === fact.license.id;

  const detailPanels = (
    fact: Fact,
    { withVersion = true, withFlow = true, withPassword = true }: { withVersion?: boolean; withFlow?: boolean; withPassword?: boolean } = {},
  ) => {
    const { license, item, isBundle, bundleAssets, currentVersion, hasUpdate, isLocked } = fact;
    return (
      <>
        {advanced && withVersion && currentVersion ? (
          <details className="vk-details-anim group/versions glass-soft">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1 text-xs text-muted">
                {license.lastDownloadedVersion ? (
                  <>
                    You have <span className="font-mono font-semibold text-paper">{formatVersion(license.lastDownloadedVersion)}</span>
                    {hasUpdate ? (
                      <>
                        {' '}
                        · latest <span className="font-mono font-semibold text-blueBright">{formatVersion(currentVersion)}</span>
                      </>
                    ) : (
                      <span className="text-green"> · up to date</span>
                    )}
                  </>
                ) : (
                  <>
                    Latest <span className="font-mono font-semibold text-paper">{formatVersion(currentVersion)}</span>
                    <span> · not downloaded yet</span>
                  </>
                )}
              </span>
              <span className="flex items-center gap-1 text-xs2 font-semibold text-muted2 transition-colors group-hover/versions:text-paper">
                Changelog
                <ChevronDown className="h-3.5 w-3.5 transition-transform group-open/versions:rotate-180" aria-hidden />
              </span>
            </summary>
            <div className="border-t border-line px-3.5 py-3">
              <VersionHistory versions={item?.versions} ownedVersion={license.lastDownloadedVersion} compact />
            </div>
          </details>
        ) : null}

        {fact.isDiscordDelivered ? (
          <div className="flex items-start gap-2.5 rounded-2xl border border-discord/30 bg-discord/[0.08] p-3 text-xs leading-relaxed text-muted">
            <DiscordIcon className="mt-0.5 h-4 w-4 shrink-0 text-discord" />
            <span>
              {item?.discordFree?.messageUrl ? (
                <>
                  <span className="font-semibold text-paper">Shared in our Discord server.</span> Download it here, or grab it from the post in Discord.
                </>
              ) : (
                <>
                  <span className="font-semibold text-paper">The file is in our Discord server.</span> Open it to grab the download from the post.
                </>
              )}
            </span>
          </div>
        ) : withPassword && !item?.isFree ? (
          <CredentialBlock label="Encrypted zip password" value={license.encryptedZipPassword} compact />
        ) : null}

        {advanced && isBundle && license.status === 'active' && !isLocked ? (
          <BundleContents
            assets={bundleAssets}
            open={openBundleId === license.id}
            unlocked={Boolean(license.lastDownloadedAt)}
            disabled={downloadingId === license.id || Boolean(ban)}
            statuses={Object.fromEntries(bundleAssets.map((asset) => [asset.id, assetDownloads[`${license.id}:${asset.id}`]]))}
            onToggle={() => setOpenBundleId((current) => (current === license.id ? null : license.id))}
            onDownload={(asset) => void handleDownloadBundleAsset(license, asset)}
          />
        ) : null}

        {license.redeemNote ? (
          <div className="rounded-2xl border border-blue/25 bg-blue/[0.06] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs2 font-semibold text-blueBright">
                <MessageSquareText className="h-3.5 w-3.5" />
                Message from the seller
              </div>
              <button
                type="button"
                onClick={() => setNoteToHide(license)}
                aria-label="Hide this message"
                title="Hide this message"
                className="-mr-1 -mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted2 transition-colors hover:bg-white/[0.08] hover:text-paper"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-paper">{license.redeemNote}</p>
          </div>
        ) : null}

        {withFlow ? downloadFlow(fact) : null}

        {license.hasExtraDownload && license.status === 'active' && !isLocked && !ban ? (
          <ExtraDownloadPanel
            itemId={license.itemId}
            itemTitle={fact.title}
            label={license.extraDownloadLabel ?? null}
            onSeen={() => {
              if (user) markExtraSeen(user.uid, license.id);
            }}
            onPassword={(password) => setOwnedLicenses((current) => current.map((l) => (l.id === license.id ? { ...l, encryptedZipPassword: password } : l)))}
          />
        ) : null}
      </>
    );
  };

  // The main button: Download / Get the update / New link, or what's stopping it.
  const primaryAction = (fact: Fact, className = 'flex-1') => {
    const { license, item, link, isExpired, assetMissing, isLocked, hasUpdate } = fact;
    if (ban) {
      return (
        <span className={['inline-flex cursor-not-allowed items-center justify-center gap-1.5 rounded-full border border-red/50 bg-redDim/40 px-4 py-2 text-xs font-semibold text-red', className].join(' ')}>
          <Ban className="h-3.5 w-3.5" />
          Disabled
        </span>
      );
    }
    if (license.status === 'active' && fact.isDiscordDelivered && item && !isLocked && item.discordFree?.messageUrl) {
      // Shared in Discord, but downloadable here too: a normal Download button, with one extra step that shows up in
      // the download panel below it (download here, or get it from the post in Discord).
      if (link && !isExpired) return null;
      return (
        <button
          type="button"
          disabled={pendingId === license.id}
          aria-expanded={discordChoiceId === license.id}
          onClick={() => {
            setDownloadErrors((current) => ({ ...current, [license.id]: '' }));
            setDiscordChoiceId((current) => (current === license.id ? null : license.id));
          }}
          className={['btn-primary btn-sm', className].join(' ')}
        >
          {pendingId === license.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          {isExpired ? 'Link expired: get a new one' : 'Download'}
        </button>
      );
    }
    if (license.status === 'active' && fact.isDiscordDelivered && item && !isLocked) {
      return (
        <button
          type="button"
          onClick={() => setDiscordItem(item)}
          className={['inline-flex items-center justify-center gap-1.5 rounded-full bg-discord px-4 py-2 text-xs font-semibold text-white transition-[filter] hover:brightness-110', className].join(' ')}
        >
          <DiscordIcon className="h-3.5 w-3.5" />
          Open in Discord
        </button>
      );
    }
    if (isLocked) {
      return (
        <Link href={fact.itemHref} className={['btn-primary btn-sm', className].join(' ')}>
          Buy to unlock
        </Link>
      );
    }
    if (license.status !== 'active') {
      const badge = (
        <span className={['inline-flex items-center justify-center gap-1.5 rounded-full border border-red/50 px-4 py-2 text-xs font-semibold text-red', className].join(' ')}>
          <XCircle className="h-3.5 w-3.5" />
          Revoked
        </span>
      );
      if (!license.revokeReason) return badge;
      return (
        <Tooltip content={`Reason: ${license.revokeReason} ${REVOKE_NOTICE}`} placement="top">
          {badge}
        </Tooltip>
      );
    }
    if (assetMissing) {
      return (
        <Tooltip content="The download file for this item hasn't been uploaded to the server yet. This is on us, not something you need to fix." placement="top">
          <span className={['inline-flex cursor-not-allowed items-center justify-center gap-1.5 rounded-full border border-line bg-white/[0.04] px-4 py-2 text-center text-xs font-semibold text-muted2', className].join(' ')}>
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            File not on the server yet
          </span>
        </Tooltip>
      );
    }
    // A live link shows its own "Download now" button in the panel, so there's nothing to add here.
    if (link && !isExpired) return null;
    return (
      <LauncherDownloadTrigger itemId={license.itemId}>
      <button type="button" disabled={pendingId === license.id} onClick={() => handleGenerateLink(license)} className={['btn-primary btn-sm', className].join(' ')}>
        {pendingId === license.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : hasUpdate ? <Sparkles className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
        {isLauncher() ? 'Download' : isExpired ? 'Link expired: get a new one' : hasUpdate ? 'Get the update' : 'Download'}
      </button>
      </LauncherDownloadTrigger>
    );
  };

  /* ---- Asset details: stars, your review, description, tags --------------------------------- */

  const categoryChips = (fact: Fact) => {
    const { item } = fact;
    if (!item) return [];
    const ids = item.categories?.length ? item.categories : parseCategories(item.category ?? '');
    const chips = ids.map((id) => categoryLabel(id));
    const size = item.spec?.size;
    if (size !== undefined && size !== null && String(size).trim() !== '') chips.push(/^\d+(\.\d+)?$/.test(String(size).trim()) ? `${size} MB` : String(size));
    if (fact.isBundle) chips.unshift(`${fact.bundleAssets.length} assets`);
    return chips;
  };

  const chipRow = (fact: Fact, max: number) => {
    const chips = categoryChips(fact);
    if (chips.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1.5">
        {chips.slice(0, max).map((chip) => (
          <span key={chip} className="rounded-full border border-line bg-white/[0.04] px-2 py-0.5 text-2xs font-semibold text-muted">
            {chip}
          </span>
        ))}
        {chips.length > max ? <span className="px-1 py-0.5 text-2xs font-semibold text-muted2">+{chips.length - max}</span> : null}
      </div>
    );
  };

  // Stars from approved reviews, then whether you've reviewed it (or a nudge to).
  const ratingRow = (fact: Fact) => {
    const { item, license } = fact;
    const stats = item?.reviewStats;
    const reviewsHref = item ? `/item/${item.id}#reviews` : '/';
    return (
      <div className="flex min-h-[1.25rem] flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {stats && stats.count > 0 ? (
          <Link href={reviewsHref} prefetch={false} className="transition-opacity hover:opacity-80">
            <RatingSummary average={stats.average} count={stats.count} />
          </Link>
        ) : (
          <span className="text-xs text-muted2">No reviews yet</span>
        )}
        {license.hasReviewed ? (
          <span className="inline-flex items-center gap-1 text-xs2 font-semibold text-green">
            <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
            You reviewed it
          </span>
        ) : null}
      </div>
    );
  };

  const setupStepsButton = (fact: Fact, variant: 'icon' | 'full') => {
    const steps = fact.item?.spec?.instructions?.filter((step) => step.trim()) ?? [];
    if (steps.length === 0 || !fact.item) return null;
    const open = () => setInstructionsFor({ title: fact.title, steps });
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
          aria-label={`Setup steps for ${fact.title}`}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.04] text-muted transition-colors hover:border-lineBright hover:text-paper"
        >
          <ListChecks className="h-3.5 w-3.5" />
        </button>
      </Tooltip>
    );
  };

  const coverImage = (fact: Fact, sizes: string) => {
    const { item, isBundle, license, isLocked } = fact;
    const dimmed = isLocked || license.status !== 'active';
    if (isBundle && fact.bundleImages.length > 0) return <BundleCover images={fact.bundleImages} dimmed={dimmed} />;
    if (item?.thumbnail) {
      return (
        <Image
          src={item.thumbnail}
          alt=""
          fill
          sizes={sizes}
          quality={90}
          className={['object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]', dimmed ? 'grayscale-[0.7]' : ''].join(' ')}
        />
      );
    }
    return (
      <span className="absolute inset-0 flex items-center justify-center text-muted2">
        {isBundle ? <Package className="h-8 w-8" /> : <LibraryIcon className="h-8 w-8" />}
      </span>
    );
  };

  const coverBadges = (fact: Fact) => {
    const { license, isBundle, isLocked } = fact;
    return (
      <>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/10 to-transparent" />
        <div className="absolute left-3 top-3">
          <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/60 px-2.5 py-1 text-2xs font-bold uppercase text-white/90 backdrop-blur-md">
            {isBundle ? <Package className="h-3 w-3" aria-hidden /> : null}
            {isBundle ? 'Bundle' : getLicenseSourceLabel(license)}
          </span>
        </div>
        <div className="absolute right-3 top-3">
          <StatusPill tone={isLocked ? 'warn' : license.status === 'active' ? 'active' : 'revoked'}>{isLocked ? 'Unavailable' : license.status}</StatusPill>
        </div>
        <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-1.5">{statusBadges(fact)}</div>
      </>
    );
  };

  /* ---- Grid: one card per asset, every card in a row the same height ------------------------- */

  const gridCard = (fact: Fact, index: number) => {
    const { license, item, isLocked, title } = fact;
    return (
      <article
        key={license.id}
        id={`license-${license.id}`}
        data-event-card=""
        data-event-state={fact.isHighlighted ? 'highlight' : isLocked ? 'locked' : undefined}
        className={[
          'glass glass-hover animate-rise flex h-full min-w-0 flex-col overflow-hidden transition-shadow duration-500',
          fact.isHighlighted ? 'border-blue ring-2 ring-blue/50' : isLocked ? 'border-amber/40' : '',
        ].join(' ')}
        style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
      >
        <Link href={fact.itemHref} prefetch={false} className="group relative block aspect-[16/9] shrink-0 overflow-hidden bg-white/[0.04]" aria-label={`View ${title}`}>
          {coverImage(fact, '(min-width: 1280px) 520px, (min-width: 768px) 50vw, 100vw')}
          {coverBadges(fact)}
        </Link>

        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="min-w-0 space-y-1.5">
            <h2 className="truncate font-display text-lg leading-tight text-paper" title={title}>
              {title}
            </h2>
            {ratingRow(fact)}
          </div>
          {/* Always two lines tall (even when short or missing) so cards line up. */}
          <p className="line-clamp-2 min-h-[2.5rem] text-xs leading-5 text-muted">{item?.shortDescription || 'No description for this asset.'}</p>
          {advanced ? chipRow(fact, 3) : null}
          {!isLauncher() && canShowReviewStrip(item, license) ? <ReviewNudge itemId={license.itemId} title={title} compact /> : null}
          {metaLine(fact)}
          {lockedNotice(fact)}
          {detailPanels(fact)}
          {/* One wide action plus small icon buttons, so the row never wraps or overflows (e.g. when the item also
              has setup steps). The cover image links to the item page too. */}
          <div className="mt-auto flex items-center gap-2 border-t border-line pt-4">
            {primaryAction(fact, 'min-w-0 flex-1')}
            {isLocked ? null : (
              <Tooltip content="View item page" placement="top">
                <Link href={fact.itemHref} prefetch={false} aria-label={`View ${title}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.04] text-muted transition-colors hover:border-lineBright hover:text-paper">
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </Tooltip>
            )}
            {setupStepsButton(fact, 'icon')}
          </div>
          <LauncherAssetDownload itemId={license.itemId} discordUrl={item?.discordFree?.enabled ? item.discordFree.postUrl : undefined}/>
        </div>
      </article>
    );
  };

  /* ---- Rows: a wide card per asset - picture left, details right, more opens underneath ----- */

  const listRow = (fact: Fact, index: number) => {
    const { license, item, isLocked, title, currentVersion } = fact;
    // Opens by itself while something in it needs attention (a live link, a download, an error, a fresh unlock),
    // unless the buyer closed it by hand.
    const open = openRows[license.id] ?? fact.isHighlighted;
    const toggle = () => setOpenRows((current) => ({ ...current, [license.id]: !open }));
    const panelId = `license-panel-${license.id}`;
    const included = fact.isBundle ? fact.bundleAssets.map((asset) => asset.title) : (item?.spec?.includedAssets ?? []).filter((entry) => entry.trim());
    const formats = (item?.spec?.formats ?? []).filter((entry) => entry.trim());

    return (
      <article
        key={license.id}
        id={`license-${license.id}`}
        data-event-card=""
        data-event-state={fact.isHighlighted ? 'highlight' : isLocked ? 'locked' : undefined}
        className={[
          'glass animate-rise overflow-hidden transition-shadow duration-500',
          fact.isHighlighted ? 'border-blue ring-2 ring-blue/50' : isLocked ? 'border-amber/40' : '',
        ].join(' ')}
        style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
      >
        <div className="flex flex-col sm:flex-row">
          <Link
            href={fact.itemHref}
            prefetch={false}
            aria-label={`View ${title}`}
            className="group relative block aspect-[16/9] shrink-0 overflow-hidden bg-white/[0.04] sm:aspect-auto sm:min-h-[11rem] sm:w-64 lg:w-80"
          >
            {coverImage(fact, '(min-width: 640px) 480px, 100vw')}
            {coverBadges(fact)}
          </Link>

          <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-4 sm:p-5">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h2 className="truncate font-display text-xl leading-tight text-paper" title={title}>
                  {title}
                </h2>
                {metaLine(fact)}
              </div>
            </div>
            {ratingRow(fact)}
            <p className="line-clamp-2 text-sm leading-relaxed text-muted">{item?.shortDescription || 'No description for this asset.'}</p>
            {chipRow(fact, advanced ? 6 : 3)}
            {!isLauncher() && canShowReviewStrip(item, license) ? <ReviewNudge itemId={license.itemId} title={title} /> : null}

            <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
              {primaryAction(fact, 'min-w-[9rem]')}
              <button type="button" onClick={toggle} aria-expanded={open} aria-controls={panelId} className="btn-glass btn-sm">
                {open ? 'Hide details' : 'Details'}
                <ChevronDown className={['h-3.5 w-3.5 transition-transform duration-200', open ? 'rotate-180' : ''].join(' ')} aria-hidden />
              </button>
              <Tooltip content="View item page" placement="top">
                <Link
                  href={fact.itemHref}
                  aria-label={`View ${title}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.04] text-muted transition-colors hover:border-lineBright hover:text-paper"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </Tooltip>
              {setupStepsButton(fact, 'icon')}
            </div>

            {/* The download happens right here, under the button - no need to open Details to see it.
                The password sits with it, since that's what the zip asks for next. */}
            {flowActive(fact) ? (
              <div className="space-y-3 pt-1">
                {/* Free assets ship as the original zip, without a password. */}
                {!fact.item?.isFree ? <CredentialBlock label="Encrypted zip password" value={license.encryptedZipPassword} compact /> : null}
                {downloadFlow(fact)}
              </div>
            ) : null}
            <LauncherAssetDownload itemId={license.itemId} discordUrl={item?.discordFree?.enabled ? item.discordFree.postUrl : undefined}/>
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
                <section className="min-w-0 space-y-3" aria-label="Download">
                  <h3 className="flex items-center gap-1.5 eyebrow">
                    <Download className="h-3.5 w-3.5" aria-hidden />
                    Download
                  </h3>
                  {lockedNotice(fact)}
                  {detailPanels(fact, { withVersion: false, withFlow: false, withPassword: !flowActive(fact) })}
                </section>

                <section className="min-w-0 space-y-3" aria-label="About this asset">
                  <h3 className="flex items-center gap-1.5 eyebrow">
                    <Info className="h-3.5 w-3.5" aria-hidden />
                    About this asset
                  </h3>
                  <div className="glass-soft divide-y divide-line">
                    {currentVersion ? (
                      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                        <span className="text-muted">Latest version</span>
                        <span className="font-mono font-semibold text-paper">{formatVersion(currentVersion)}</span>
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
                        <div className="text-muted">{fact.isBundle ? 'In this bundle' : "What's included"}</div>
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
                      <Link href={item ? `/item/${item.id}#reviews` : '/'} prefetch={false} className="inline-flex items-center gap-1 font-semibold text-blueBright hover:text-paper">
                        {item?.reviewStats?.count ? `Read ${item.reviewStats.count} review${item.reviewStats.count === 1 ? '' : 's'}` : license.hasReviewed ? 'See your review' : 'Be the first to review'}
                        <ArrowUpRight className="h-3 w-3" aria-hidden />
                      </Link>
                    </div>
                  </div>
                  {advanced && currentVersion ? (
                    <div className="glass-soft px-3.5 py-3">
                      <div className="mb-2 text-xs text-muted">Changelog</div>
                      <VersionHistory versions={item?.versions} ownedVersion={license.lastDownloadedVersion} compact />
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-2">{setupStepsButton(fact, 'full')}</div>
                </section>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {header}

      {advanced && ownedCount > 0 ? (
        <section className="glass grid grid-cols-2 gap-px overflow-hidden bg-line p-0 sm:grid-cols-4" aria-label="Library summary">
          <LibraryStat icon={Package} label="In your library" value={ownedCount} hint={giftedAwayCount > 0 ? `+${giftedAwayCount} out as gifts` : ownedCount === 1 ? 'asset' : 'assets'} />
          <LibraryStat icon={Download} label="Ready to download" value={readyCount} tone={readyCount > 0 ? 'green' : 'default'} hint={readyCount === ownedCount ? 'everything' : `${ownedCount - readyCount} unavailable`} />
          <LibraryStat icon={Sparkles} label="Updates" value={updateCount} tone={updateCount > 0 ? 'blue' : 'default'} hint={updateCount > 0 ? 'new versions to grab' : 'all up to date'} />
          <LibraryStat icon={CalendarDays} label="Last added" value={latestAdded ? formatDate(latestAdded) : '-'} small />
          {/* Subscription numbers in the same panel (second row) rather than a separate card further down. */}
          {withSubscription && subSummary ? <SubscriptionStats summary={subSummary} /> : null}
        </section>
      ) : null}

      {/* Simple mode: one friendly line instead of the numbers. */}
      {!advanced && updateCount > 0 ? (
        <Callout tone="info" icon={Sparkles} fill>
          {updateCount === 1 ? 'One of your assets has' : `${updateCount} of your assets have`} a new version.{' '}
          <button type="button" onClick={() => setFilter('updates')} className="text-blueBright underline underline-offset-2 hover:text-paper">
            Show {updateCount === 1 ? 'it' : 'them'}
          </button>
        </Callout>
      ) : null}

      {giftedAwayCount > 0 ? (
        <Callout tone="info" icon={Gift} fill>
          {giftedAwayCount} {giftedAwayCount === 1 ? 'license is' : 'licenses are'} out as pending {giftedAwayCount === 1 ? 'gift' : 'gifts'}, waiting to be claimed.{' '}
          <Link href="/account" className="text-blueBright underline underline-offset-2 hover:text-paper">
            Manage them from your profile
          </Link>
          .
        </Callout>
      ) : null}

      {/* Signed up with GitHub or Patreon: Discord adds DMs, roles and the Discord-delivered free items. */}
      {profile?.hasDiscord === false && !isLauncher() ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-discord/30 bg-discord/[0.08] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-discord/30 bg-discord/[0.15]">
              <DiscordIcon className="h-4 w-4 text-discord" />
            </span>
            <p className="text-sm leading-snug text-paper">
              <span className="font-semibold">Connect Discord</span>
              <span className="text-muted"> for update and order messages from the store bot, subscriber roles and the free items shared in the server.</span>
            </p>
          </div>
          <Link href="/account?tab=connections" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-discord px-4 py-2 text-xs font-semibold text-white transition-[filter] hover:brightness-110">
            Connect Discord
          </Link>
        </div>
      ) : null}

      {hasProtectedZip && !isLauncher() ? archiveToolsBanner : null}

      {ownedCount > 0 ? (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <SegmentedFilter label="Filter your library" value={activeFilter} onChange={setFilter} options={filterOptions} />
            {ownedCount > 3 ? (
              <label className="relative block w-full min-w-0 sm:w-56">
                <span className="sr-only">Search your library</span>
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted2" aria-hidden />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search your assets" className="glass-input py-1.5 pl-9 text-xs" />
              </label>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {advanced ? (
              <SortMenu value={sort} onChange={setSort} />
            ) : null}
            <ViewToggle
              label="Layout"
              value={layout}
              onChange={(next) => savePrefs({ layout: next })}
              options={[
                { id: 'list', label: 'List', icon: Rows3 },
                { id: 'grid', label: 'Grid', icon: LayoutGrid },
              ]}
            />
            <SegmentedFilter
              label="Detail"
              value={detail}
              onChange={(next) => savePrefs({ detail: next })}
              options={[
                { id: 'simple', label: 'Simple' },
                { id: 'advanced', label: 'Advanced' },
              ]}
            />
            <Tooltip content="Order history" placement="top">
              <Link href="/account?tab=orders" aria-label="Order history" className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-white/[0.03] text-muted transition-colors hover:border-lineBright hover:text-paper">
                <Receipt className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </Tooltip>
          </div>
        </div>
      ) : null}

      {withSubscription ? <LibrarySectionHeading icon={LibraryIcon} title={subscriptionTarget ? 'Licenses' : 'Owned'} count={shown.length} variant={advanced ? 'divider' : 'heading'} /> : null}

      {ownedCount > 0 && shown.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line px-4 py-10 text-center">
          <p className="text-sm text-muted">{query ? <>Nothing in your library matches &ldquo;{search.trim()}&rdquo;.</> : 'Nothing here for this filter.'}</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFilter('all');
            }}
            className="btn-glass btn-sm mt-4"
          >
            Show everything
          </button>
        </div>
      ) : shown.length > 0 ? (
        layout === 'grid' ? (
          <div data-library-grid className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{shown.map((fact, index) => gridCard(fact, index))}</div>
        ) : (
          <div className="space-y-4">{shown.map((fact, index) => listRow(fact, index))}</div>
        )
      ) : null}

      {/* The subscription list: same cards/rows and the same toolbar as Owned above, just marked "Subscription". */}
      {withSubscription ? (
        placeSubscription(<div id="subscription" className={['scroll-mt-24', advanced ? 'pt-2' : 'pt-6'].join(' ')}>
          <SubscriptionLibrary layout={layout} detail={detail} search={search} sort={sort} summaryInParent={advanced} onSummary={setSubSummary} />
        </div>)
      ) : null}

      <InstructionsModal open={Boolean(instructionsFor)} title={instructionsFor?.title ?? ''} steps={instructionsFor?.steps ?? []} onClose={() => setInstructionsFor(null)} />

      {discordItem ? (
        <DiscordFreeModal
          open
          itemId={discordItem.id}
          itemTitle={discordItem.title}
          itemThumbnail={discordItem.thumbnail}
          channelName={discordItem.discordFree?.channelName ?? null}
          postTitle={discordItem.discordFree?.postTitle ?? null}
          inviteUrl={DISCORD_SERVER_URL}
          signedIn
          onClose={() => setDiscordItem(null)}
        />
      ) : null}



      <ConfirmModal
        open={Boolean(noteToHide)}
        title="Hide this message?"
        description="This message from the seller will be hidden forever and you won't be able to see it again. Copy anything you need from it first."
        cancelLabel="Keep it"
        confirmLabel={hidingNote ? 'Hiding...' : 'Hide forever'}
        icon={<EyeOff className="h-5 w-5" />}
        onCancel={() => (hidingNote ? undefined : setNoteToHide(null))}
        onConfirm={() => void confirmHideNote()}
      />

      <ConfirmModal
        open={Boolean(licenseToRemove)}
        title="Remove this asset?"
        description={`This removes ${licenseToRemove?.itemTitle ?? itemsById[licenseToRemove?.itemId ?? '']?.title ?? 'this asset'} from your library and revokes your free-claim license. You'll lose access to the files. You can still buy it any time from its item page.`}
        cancelLabel="Keep it"
        confirmLabel={removingLicense ? 'Removing...' : 'Remove asset'}
        icon={<Trash2 className="h-5 w-5" />}
        onCancel={() => (removingLicense ? undefined : setLicenseToRemove(null))}
        onConfirm={() => void confirmRemoveLicense()}
      />
    </div>
  );
}

/**
 * "How's it going?" card for owned assets that haven't been reviewed yet. Tapping a star opens the item's review
 * form with that rating already picked (?rate=N). The X hides it for this asset (shared with the shop cards'
 * reminder, see lib/review-strip.ts).
 */
function ReviewNudge({ itemId, title, compact = false }: { itemId: string; title: string; compact?: boolean }) {
  const { isHidden, dismiss } = useReviewStripDismissals();
  const [hovered, setHovered] = useState(0);
  if (isHidden(itemId)) return null;

  const labels = ['Not for me', 'Could be better', "It's okay", 'Really good', 'Love it'];
  const stars = (
    <div className="flex items-center gap-0.5" onMouseLeave={() => setHovered(0)}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Link
          key={value}
          href={`/item/${itemId}?rate=${value}#reviews`}
          prefetch={false}
          aria-label={`Rate ${value} out of 5`}
          onMouseEnter={() => setHovered(value)}
          onFocus={() => setHovered(value)}
          onBlur={() => setHovered(0)}
          // Only the icon grows on hover - scaling the link itself would grow its hit area over the next star and make
          // the hover jump back and forth between them.
          className="group/star rounded-md p-0.5 text-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        >
          <Star
            className={[
              'pointer-events-none h-5 w-5 transition-[transform,fill] duration-150 group-hover/star:scale-125 group-focus-visible/star:scale-125',
              value <= hovered ? 'fill-amber' : 'fill-transparent',
            ].join(' ')}
            strokeWidth={1.75}
          />
        </Link>
      ))}
    </div>
  );

  return (
    <div className="relative overflow-hidden rounded-2xl border border-amber/25 bg-gradient-to-r from-amber/[0.12] via-amber/[0.05] to-transparent">
      <div aria-hidden className="pointer-events-none absolute -left-6 -top-8 h-20 w-20 rounded-full bg-amber/20 blur-2xl" />
      <button
        type="button"
        onClick={() => dismiss(itemId)}
        aria-label="Hide this review reminder"
        title="Not now"
        className="absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full text-muted2 transition-colors hover:bg-white/[0.08] hover:text-paper"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
      <div className={['relative flex gap-2.5 py-3 pl-3.5 pr-9', compact ? 'flex-col' : 'flex-col sm:flex-row sm:items-center sm:gap-4'].join(' ')}>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber/30 bg-amber/[0.15] text-amber">
            <MessageSquareText className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-paper">How&apos;s {title}?</p>
            {/* Both lines share one grid cell, so the box keeps the height of the longer one. Swapping the text used
                to change the height, which moved the stars out from under the mouse and made the hover flicker. */}
            <p className="grid text-xs2">
              <span className={['[grid-area:1/1] text-muted transition-opacity duration-150', hovered ? 'opacity-0' : 'opacity-100'].join(' ')} aria-hidden={hovered ? true : undefined}>
                Tap a star to review it. It helps other creators choose.
              </span>
              <span className={['[grid-area:1/1] font-semibold text-amber transition-opacity duration-150', hovered ? 'opacity-100' : 'opacity-0'].join(' ')} aria-live="polite">
                {hovered ? labels[hovered - 1] : ''}
              </span>
            </p>
          </div>
        </div>
        <div className={compact ? 'pl-12' : 'pl-12 sm:pl-0'}>{stars}</div>
      </div>
    </div>
  );
}

/** "just now", "5 min ago", "3 days ago", then a plain date past a month. */
function timeAgo(iso: string): string | null {
  const seconds = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(seconds)) return null;
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return formatDate(iso);
}

const SORT_OPTIONS: Array<{ id: LibrarySort; label: string; icon: ComponentType<{ className?: string }> }> = [
  { id: 'recent', label: 'Newest first', icon: Clock3 },
  { id: 'name', label: 'A to Z', icon: ArrowDownAZ },
  { id: 'updates', label: 'Updates first', icon: Sparkles },
];

/** Sort picker: a pill that opens a small glass menu (closes on pick, outside click or Escape). */
function SortMenu({ value, onChange }: { value: LibrarySort; onChange: (value: LibrarySort) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const current = SORT_OPTIONS.find((option) => option.id === value) ?? SORT_OPTIONS[0];

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Sort: ${current.label}`}
        onClick={() => setOpen((isOpen) => !isOpen)}
        className={[
          'flex h-8 items-center gap-1.5 rounded-full border bg-white/[0.03] pl-3 pr-2.5 text-xs2 font-semibold text-paper transition-colors',
          open ? 'border-lineBright' : 'border-line hover:border-lineBright',
        ].join(' ')}
      >
        <ArrowDownUp className="h-3.5 w-3.5 text-muted" aria-hidden />
        {current.label}
        <ChevronDown className={['h-3.5 w-3.5 text-muted2 transition-transform duration-200', open ? 'rotate-180' : ''].join(' ')} aria-hidden />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            role="listbox"
            aria-label="Sort your library"
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className="glass-modal absolute right-0 z-[60] mt-2 w-48 origin-top-right p-1.5"
          >
            {SORT_OPTIONS.map(({ id, label, icon: Icon }) => {
              const active = id === value;
              return (
                <button
                  key={id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(id);
                    setOpen(false);
                  }}
                  className={[
                    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors',
                    active ? 'bg-blue/15 text-paper' : 'text-muted hover:bg-white/[0.06] hover:text-paper',
                  ].join(' ')}
                >
                  <Icon className={['h-3.5 w-3.5', active ? 'text-blueBright' : ''].join(' ')} />
                  <span className="flex-1">{label}</span>
                  {active ? <Check className="h-3.5 w-3.5 text-blueBright" strokeWidth={3} /> : null}
                </button>
              );
            })}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Icon-only segmented switch (List / Grid), same pill as SegmentedFilter. */
function ViewToggle<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ id: T; label: string; icon: ComponentType<{ className?: string }> }>;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-full border border-line bg-white/[0.03] p-0.5">
      {options.map(({ id, label: optionLabel, icon: Icon }) => {
        const active = value === id;
        return (
          <Tooltip key={id} content={`${optionLabel} view`} placement="top">
            <button
              type="button"
              aria-pressed={active}
              aria-label={`${optionLabel} view`}
              onClick={() => onChange(id)}
              className={['flex h-7 w-7 items-center justify-center rounded-full transition-colors', active ? 'bg-blue text-white shadow-glow' : 'text-muted hover:text-paper'].join(' ')}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** The page heading, shared with LibraryTabs so the Owned and Subscription tabs sit under the same title. */
export function LibraryHeader({ children }: { children?: ReactNode }) {
  return (
    <PageHeader eyebrow="Library" title="Your library" description={isLauncher() ? 'Everything you own, ready to export or add to your UEFN projects.' : 'Everything you own, ready to download whenever you need it. Each download link is made for you and works once.'}>
      {children}
    </PageHeader>
  );
}

const STAT_TONE = { default: 'text-paper', green: 'text-green', blue: 'text-blueBright', amber: 'text-amber' } as const;

/** Second row of the advanced summary: the subscription's plan, download allowance, cooldown and progress. */
function SubscriptionStats({ summary }: { summary: SubscriptionLibrarySummary }) {
  const { usage } = summary;
  const capped = usage.monthlyLimit != null;
  const dailyCapped = usage.dailyLimit != null;
  const refills = usage.monthResetsAt ? new Date(usage.monthResetsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : null;
  const allowance = capped
    ? { label: 'New downloads (2 weeks)', value: `${usage.remainingThisMonth ?? 0} / ${(usage.monthlyLimit ?? 0) + (usage.refillBonus ?? 0)}`, hint: refills ? `left · refills ${refills}` : 'left', empty: usage.remainingThisMonth === 0 }
    : dailyCapped
      ? { label: 'Downloads today', value: `${usage.remainingToday ?? 0} / ${usage.dailyLimit}`, hint: 'left · resets 00:00 UTC', empty: usage.remainingToday === 0 }
      : { label: 'New downloads', value: 'Unlimited', hint: 'no limit on your plan', empty: false };
  return (
    <>
      <LibraryStat
        icon={Crown}
        label="Subscription"
        value={summary.planName}
        hint={`${summary.daysLeft} day${summary.daysLeft === 1 ? '' : 's'} left`}
        tone="blue"
        small
      />
      <LibraryStat icon={PackageOpen} label={allowance.label} value={allowance.value} hint={allowance.hint} tone={allowance.empty ? 'amber' : 'default'} small={!capped && !dailyCapped} />
      <LibraryStat icon={Hourglass} label="Re-download cooldown" value={usage.cooldownMinutes > 0 ? `${usage.cooldownMinutes} min` : 'None'} hint="per asset" small />
      <LibraryStat icon={CalendarClock} label="From your plan" value={`${usage.downloadedCount} / ${summary.total}`} hint="downloaded at least once" />
    </>
  );
}

function LibraryStat({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'default',
  small = false,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: keyof typeof STAT_TONE;
  small?: boolean;
}) {
  return (
    <div className="min-w-0 bg-surface px-4 py-4 sm:px-5">
      <div className="flex items-center gap-1.5 eyebrow">
        <Icon className="h-3.5 w-3.5" aria-hidden />
        <span className="truncate">{label}</span>
      </div>
      <div className={['mt-1.5 truncate font-mono font-bold', small ? 'text-base sm:text-lg' : 'text-2xl', STAT_TONE[tone]].join(' ')}>{value}</div>
      {hint ? <div className="mt-0.5 truncate text-xs2 text-muted2">{hint}</div> : null}
    </div>
  );
}

function LibraryListSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading your library">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="glass flex flex-col overflow-hidden sm:flex-row">
          <Skeleton className="aspect-[16/9] w-full shrink-0 rounded-none sm:aspect-auto sm:min-h-[11rem] sm:w-64 lg:w-80" />
          <div className="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
            <Skeleton className={index % 2 ? 'h-5 w-40' : 'h-5 w-56'} />
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-full max-w-md" />
            <div className="mt-auto flex gap-2 pt-2">
              <Skeleton className="h-8 w-36 rounded-full" />
              <Skeleton className="h-8 w-24 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function LibrarySkeleton() {
  return (
    <div data-library-grid className="grid gap-5 md:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading your library">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="glass flex flex-col overflow-hidden">
          {/* Cover, matching the real card's 16:9 image */}
          <Skeleton className="aspect-[16/9] w-full rounded-none" />
          <div className="flex flex-1 flex-col gap-3 p-4">
            <div className="space-y-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-16 w-full rounded-2xl" />
            <div className="mt-auto flex gap-2 border-t border-line pt-4">
              <Skeleton className="h-8 flex-1 rounded-full" />
              <Skeleton className="h-8 flex-1 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
