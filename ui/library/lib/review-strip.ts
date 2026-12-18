'use client';

import { useCallback, useSyncExternalStore } from 'react';

import type { CatalogItem, LicenseRecord } from '@/types';

export const REVIEW_STRIP_DELAY_MS = 1000 * 60 * 60 * 24 * 3;

export function canShowReviewStrip(
  item: Pick<CatalogItem, 'isFree'> | null | undefined,
  license: Pick<LicenseRecord, 'status' | 'gifted' | 'hasReviewed' | 'createdAt' | 'acquisition'> | null | undefined,
  now = Date.now(),
): boolean {
  if (!license || !item) return false;
  // Free claims are asked too (they're allowed to review, and they're most of the downloads). Subscription
  // licenses aren't: the review API only accepts bought or claimed licenses.
  if (license.acquisition === 'subscription') return false;
  if (license.status !== 'active' || license.gifted || license.hasReviewed === true) return false;

  const createdAt = Date.parse(license.createdAt);
  if (Number.isNaN(createdAt)) return false;

  return now - createdAt >= REVIEW_STRIP_DELAY_MS;
}

/**
 * Which "Leave a review" strips the user has closed, kept per browser in localStorage so a closed
 * strip stays closed on both the library and the shop cards. Dismissal is per asset: closing one
 * strip never hides the reminder on other assets. (Reviewing an asset hides its strip on its own.)
 */
const STORAGE_KEY = 'im_review_strip_dismissed_v1';
const CHANGE_EVENT = 'im-review-strip-dismissed';

let dismissed: ReadonlySet<string> | null = null;
const listeners = new Set<() => void>();

function readStorage(): Set<string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      dismissed = readStorage();
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getSnapshot(): ReadonlySet<string> {
  if (dismissed === null) dismissed = readStorage();
  return dismissed;
}

// During server render / hydration nothing is known yet; treat every strip as hidden so a strip the
// user already closed never flashes back in.
function getServerSnapshot(): null {
  return null;
}

function dismissStrip(itemId: string) {
  const next = new Set(getSnapshot());
  next.add(itemId);
  dismissed = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(next)));
  } catch {
    // Private browsing / quota: it still stays closed for this page view (the in-memory set above).
  }
  emit();
}

export function useReviewStripDismissals() {
  const snapshot = useSyncExternalStore<ReadonlySet<string> | null>(subscribe, getSnapshot, getServerSnapshot);
  const isHidden = useCallback((itemId: string) => snapshot === null || snapshot.has(itemId), [snapshot]);
  return { isHidden, dismiss: dismissStrip };
}
