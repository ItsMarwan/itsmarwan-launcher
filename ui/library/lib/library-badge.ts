'use client';

import { useEffect, useState } from 'react';

import { fetchAllCatalogItems } from './catalog-client';
import { LICENSES_CHANGED_EVENT } from './checks/shared';
import { fetchLibrary } from './library-cache';
import { getCurrentVersion, isUpdateAvailable } from './versions';
import type { CatalogItem, LicenseRecord } from '@/types';

/**
 * Drives the red dot on the navbar's Library button.
 *
 * The dot shows when, for any license the buyer can actually use, either:
 *  - a newer version of the asset exists than the one they last downloaded (same rule as the
 *    "Update available" pill on the library card, so it only fires for assets they've downloaded before), or
 *  - the license has an additional zip they haven't opened yet.
 *
 * Updates clear themselves (downloading records the new version server-side). The extra zip has no
 * server-side "seen" state, so that part is remembered per account in localStorage and cleared once the
 * buyer opens the extra panel on their library card.
 */

/** Fired on `window` when the badge inputs changed without the license list itself being refetched
 *  (e.g. an extra zip was marked seen, or a download just recorded a new version). */
export const LIBRARY_BADGE_EVENT = 'library:badge-changed';

const SEEN_EXTRAS_PREFIX = 'library:seen-extras:';
const REFRESH_INTERVAL_MS = 5 * 60_000;

function readSeenExtras(userId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(`${SEEN_EXTRAS_PREFIX}${userId}`);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    // Storage blocked/corrupt: treat as nothing seen yet.
    return new Set();
  }
}

/** Call when the buyer has opened/used a license's additional zip. */
export function markExtraSeen(userId: string, licenseId: string): void {
  try {
    const seen = readSeenExtras(userId);
    if (seen.has(licenseId)) return;
    seen.add(licenseId);
    window.localStorage.setItem(`${SEEN_EXTRAS_PREFIX}${userId}`, JSON.stringify([...seen]));
  } catch {
    // Best-effort: worst case the dot reappears next session.
  }
  window.dispatchEvent(new Event(LIBRARY_BADGE_EVENT));
}

export function computeLibraryBadge(
  licenses: LicenseRecord[],
  itemsById: Record<string, CatalogItem>,
  seenExtras: Set<string>,
): boolean {
  return licenses.some((license) => {
    // Revoked, gifted-away and locked free claims can't download, so there's nothing to act on.
    if (license.status !== 'active' || license.gifted || license.locked) return false;

    const currentVersion = getCurrentVersion(itemsById[license.itemId])?.version ?? null;
    if (isUpdateAvailable(license.lastDownloadedVersion, currentVersion)) return true;

    return Boolean(license.hasExtraDownload) && !seenExtras.has(license.id);
  });
}

export function useLibraryBadge(userId: string | undefined, pathname: string): boolean {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!userId) {
      setShow(false);
      return undefined;
    }

    let cancelled = false;

    const refresh = async () => {
      try {
        // Both reads go through shared caches, so this is usually free.
        const [library, items] = await Promise.all([fetchLibrary(userId), fetchAllCatalogItems()]);
        if (cancelled || !library.ok) return;
        const itemsById = Object.fromEntries(items.map((item) => [item.id, item]));
        setShow(computeLibraryBadge(library.licenses, itemsById, readSeenExtras(userId)));
      } catch {
        // Non-fatal: keep whatever the dot currently shows.
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const onChange = () => void refresh();

    void refresh();
    window.addEventListener(LICENSES_CHANGED_EVENT, onChange);
    window.addEventListener(LIBRARY_BADGE_EVENT, onChange);
    window.addEventListener('focus', onChange);
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(onChange, REFRESH_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.removeEventListener(LICENSES_CHANGED_EVENT, onChange);
      window.removeEventListener(LIBRARY_BADGE_EVENT, onChange);
      window.removeEventListener('focus', onChange);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  }, [userId, pathname]);

  return show;
}
