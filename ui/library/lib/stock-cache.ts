'use client';

/**
 * Shared client-side cache for item stock/availability checks.
 *
 * The storefront grid and the item detail page both hit /api/item-availability
 * to find out whether an item's file is actually present in storage. Without
 * this cache, every page load re-checks every item from scratch, even if we
 * already know the answer from a few seconds/minutes ago.
 *
 * This cache is intentionally dumb and storage-backed (localStorage) rather
 * than an in-memory singleton, so it survives full page loads/refreshes, not
 * just client-side navigations. Each entry carries its own timestamp; callers
 * decide what counts as "fresh" by passing a maxAgeMs when reading, since the
 * storefront (1 hour) and item page (10 minutes) use different windows.
 */

export type StockCacheEntry = {
  available: boolean | null;
  slotsLeft: number | null;
  checkedAt: number;
};

const STORAGE_KEY = 'im_stock_cache_v1';

/** How long the item detail page will trust a cached result before treating it as stale. */
export const ITEM_PAGE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/** How long the storefront grid will trust cached results before re-checking. */
export const STORE_PAGE_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

type CacheShape = Record<string, StockCacheEntry>;

function cacheKey(itemId: string, variant?: string): string {
  return `${itemId}::${variant ?? 'default'}`;
}

function readCache(): CacheShape {
  if (typeof window === 'undefined') return {};

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as CacheShape) : {};
  } catch {
    return {};
  }
}

function writeCache(cache: CacheShape) {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Best-effort only (private browsing, quota, etc.) - a failed write just
    // means we re-check next time instead of serving a cached result.
  }
}

/** Returns the cached entry for (itemId, variant), or null if missing/older than maxAgeMs. */
export function getStockCache(itemId: string, variant: string | undefined, maxAgeMs: number): StockCacheEntry | null {
  const entry = readCache()[cacheKey(itemId, variant)];
  if (!entry) return null;
  if (Date.now() - entry.checkedAt > maxAgeMs) return null;
  return entry;
}

export function setStockCache(itemId: string, variant: string | undefined, available: boolean | null, slotsLeft: number | null = null) {
  const cache = readCache();
  cache[cacheKey(itemId, variant)] = { available, slotsLeft, checkedAt: Date.now() };
  writeCache(cache);
}

export function setStockCacheBulk(entries: Array<{ id: string; variant?: string; available: boolean | null; slotsLeft?: number | null }>) {
  const cache = readCache();
  const now = Date.now();
  for (const entry of entries) {
    cache[cacheKey(entry.id, entry.variant)] = { available: entry.available, slotsLeft: entry.slotsLeft ?? null, checkedAt: now };
  }
  writeCache(cache);
}

/** Wipes every cached stock result. Used by the manual "Refresh stock" action. */
export function clearStockCache() {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
