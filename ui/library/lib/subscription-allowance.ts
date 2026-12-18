'use client';

import { useSyncExternalStore } from 'react';

/**
 * The subscription's download allowance on /library, shown once in a tab under the navbar (AllowanceTab) instead of
 * on every Download button. SubscriptionLibrary publishes it while the plan gives access and clears it on leave.
 */
export interface AllowanceInfo {
  /** 'period': new assets per 2-week period (re-downloads are free). 'daily': downloads per day. */
  kind: 'period' | 'daily';
  remaining: number;
  /** The plan's limit plus any approved refills this period. */
  limit: number;
  /** ISO date the allowance refills. */
  resetsAt: string | null;
  /** Latest refill request this period (period allowances only). */
  refill: 'pending' | 'approved' | 'denied' | null;
}

let current: AllowanceInfo | null = null;
const listeners = new Set<() => void>();

const same = (a: AllowanceInfo, b: AllowanceInfo) =>
  a.kind === b.kind && a.remaining === b.remaining && a.limit === b.limit && a.resetsAt === b.resetsAt && a.refill === b.refill;

export function publishAllowance(next: AllowanceInfo | null) {
  if (current === next || (current && next && same(current, next))) return;
  current = next;
  listeners.forEach((listener) => listener());
}

// The tab's "Request a refill" button calls whatever the library registered (it owns the popup and the data).
let refillOpener: (() => void) | null = null;
export function setRefillOpener(open: (() => void) | null) {
  refillOpener = open;
}
export function openRefillRequest() {
  refillOpener?.();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useAllowance(): AllowanceInfo | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
