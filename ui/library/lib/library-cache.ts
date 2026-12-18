'use client';

import { apiFetch } from './api';
import { LICENSES_CHANGED_EVENT } from './checks/shared';
import type { LicenseRecord } from '@/types';

// Share one in-flight library request per account without writing browser storage.

const CACHE_TTL_MS = 30_000;

interface CacheEntry {
  userId: string;
  licenses: LicenseRecord[];
  fetchedAt: number;
}

let cache: CacheEntry | null = null;
let inflight: { userId: string; promise: Promise<LibraryFetchResult> } | null = null;

export interface LibraryFetchResult {
  ok: boolean;
  licenses: LicenseRecord[];
  message?: string;
}

function isFresh(userId: string): boolean {
  return cache !== null && cache.userId === userId && Date.now() - cache.fetchedAt < CACHE_TTL_MS;
}

/** Synchronous read of whatever's cached for this user right now (fresh or not) - use this to
 *  seed state instantly on mount, then call `fetchLibrary` alongside to confirm/refresh it. */
export function getCachedLibrary(userId: string): LicenseRecord[] | null {
  if (!cache || cache.userId !== userId) return null;
  return cache.licenses;
}

export function isCachedLibraryFresh(userId: string): boolean {
  return isFresh(userId);
}

/** Fetches the caller's licenses, reusing a fresh cached result or an already in-flight
 *  request for the same user instead of firing a new one. Pass `force: true` to bypass the
 *  freshness check (e.g. after an action that's known to have changed licenses). */
export function fetchLibrary(userId: string, opts: { force?: boolean } = {}): Promise<LibraryFetchResult> {
  if (!opts.force && isFresh(userId)) {
    return Promise.resolve({ ok: true, licenses: cache!.licenses });
  }

  if (inflight && inflight.userId === userId) {
    return inflight.promise;
  }

  const promise = apiFetch<{ licenses: LicenseRecord[] }>('/api/library').then((result) => {
    if (result.ok && result.data) {
      cache = { userId, licenses: result.data.licenses, fetchedAt: Date.now() };
      return { ok: true, licenses: result.data.licenses };
    }
    // A failed refresh keeps serving whatever's already cached for this user, if anything.
    return { ok: false, licenses: cache?.userId === userId ? cache.licenses : [], message: result.message };
  });

  inflight = { userId, promise };
  void promise.finally(() => {
    if (inflight?.promise === promise) inflight = null;
  });

  return promise;
}

/** Fires the request now (if not already fresh/in-flight) without waiting on it - used to warm
 *  the cache on link hover, e.g. the Library nav item, so the data is likely already there by
 *  the time the click lands. */
export function prefetchLibrary(userId: string): void {
  void fetchLibrary(userId).catch(() => {
    // Best-effort - a real caller will surface the error when it actually needs the data.
  });
}

/** Patches one cached license in place (no refetch) - e.g. after a download records a new
 *  `lastDownloadedVersion`, so other screens like the navbar badge see it right away. */
export function patchCachedLicense(userId: string, licenseId: string, patch: Partial<LicenseRecord>): void {
  if (!cache || cache.userId !== userId) return;
  cache = {
    ...cache,
    licenses: cache.licenses.map((license) => (license.id === licenseId ? { ...license, ...patch } : license)),
  };
}

export function invalidateLibraryCache(): void {
  cache = null;
}

if (typeof window !== 'undefined') {
  // Something (instant-purchase popup, gift claim, admin revoke seen via polling) just
  // changed the buyer's licenses - drop the cache so the next read/fetch goes to the network
  // instead of serving the now-stale list.
  window.addEventListener(LICENSES_CHANGED_EVENT, invalidateLibraryCache);
}
