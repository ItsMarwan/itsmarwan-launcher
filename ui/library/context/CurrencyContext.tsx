'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { apiFetch } from '@/lib/api';
import {
  DEFAULT_DISPLAY_CURRENCY,
  DISPLAY_CURRENCIES,
  FALLBACK_USD_RATES,
  convertPrice,
  formatDisplayPrice,
  isDisplayCurrency,
  withFallbackRates,
  type DisplayCurrency,
  type RateTable,
} from '@/lib/currency';
import type { CurrencyCode } from '@/types';
import { readSharedPref, writeSharedPref } from '@/lib/shared-storage';

const CURRENCY_STORAGE_KEY = 'im_display_currency_v1';
const RATES_STORAGE_KEY = 'im_fx_rates_v2';
/** How long a locally-cached rate table is trusted before this tab re-fetches, independent
 *  of the server's own 6h cache - keeps most page loads from hitting /api/fx-rates at all. */
const RATES_CLIENT_TTL_MS = 6 * 60 * 60 * 1000;

interface StoredRates {
  rates: RateTable;
  cachedAt: number;
}

/** The currency this visitor has on record - either one they picked or the one we detected on
 *  their first visit - or null if they've never had one (i.e. first visit). */
function readStoredCurrency(): DisplayCurrency | null {
  if (typeof window === 'undefined') return null;
  try {
    // Shared with the other itsmarwan.xyz domain (store + landing page show the same currency).
    const raw = readSharedPref(CURRENCY_STORAGE_KEY);
    return isDisplayCurrency(raw) ? raw : null;
  } catch {
    return null;
  }
}

function writeStoredCurrency(currency: DisplayCurrency) {
  if (typeof window === 'undefined') return;
  try {
    writeSharedPref(CURRENCY_STORAGE_KEY, currency);
  } catch {
    // best-effort only - the choice still applies for this page view
  }
}

function readStoredRates(): StoredRates | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(RATES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredRates;
    if (!parsed?.rates || typeof parsed.cachedAt !== 'number') return null;
    return { rates: withFallbackRates(parsed.rates), cachedAt: parsed.cachedAt };
  } catch {
    return null;
  }
}

function writeStoredRates(rates: RateTable) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RATES_STORAGE_KEY, JSON.stringify({ rates, cachedAt: Date.now() } satisfies StoredRates));
  } catch {
    // best-effort only
  }
}

interface CurrencyContextValue {
  displayCurrency: DisplayCurrency;
  setDisplayCurrency: (currency: DisplayCurrency) => void;
  /** True once a live (or at least previously-cached) rate table is in place - before that,
   *  conversions silently use the static fallback table so prices never just disappear. */
  ratesReady: boolean;
  convert: (amount: number, fromCurrency: CurrencyCode | string) => number;
  format: (amount: number, fromCurrency: CurrencyCode | string) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({
  children,
  initialRates = null,
}: {
  children: ReactNode;
  /** Fresh live rates fetched on the server (see app/layout.tsx). When present, prices are
   *  correct on first paint and the browser doesn't need to fetch rates itself. */
  initialRates?: RateTable | null;
}) {
  const [displayCurrency, setDisplayCurrencyState] = useState<DisplayCurrency>(DEFAULT_DISPLAY_CURRENCY);
  const [rates, setRates] = useState<RateTable>(initialRates ?? FALLBACK_USD_RATES);
  const [ratesReady, setRatesReady] = useState(initialRates !== null);
  const userPickedRef = useRef(false);

  // Which currency to show: what the visitor chose (or we detected) before, otherwise - on a
  // first visit - the one for their country, falling back to EUR if that can't be worked out.
  useEffect(() => {
    const stored = readStoredCurrency();
    if (stored) {
      setDisplayCurrencyState(stored);
      return;
    }

    let cancelled = false;
    void apiFetch<{ currency?: string }>('/api/geo-currency').then((result) => {
      if (cancelled || !result.ok) return; // Lookup failed: stay on EUR for now, try again next visit.
      // The visitor may have picked a currency while this request was in flight - theirs wins.
      if (userPickedRef.current || readStoredCurrency()) return;
      const candidate = result.data?.currency;
      const detected = isDisplayCurrency(candidate) ? candidate : DEFAULT_DISPLAY_CURRENCY;
      setDisplayCurrencyState(detected);
      writeStoredCurrency(detected);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Exchange rates: server-provided ones are already fresh; otherwise use the locally cached
  // table if it's recent, else fetch.
  useEffect(() => {
    if (initialRates) return;

    const stored = readStoredRates();
    if (stored) {
      setRates(stored.rates);
      setRatesReady(true);
      if (Date.now() - stored.cachedAt < RATES_CLIENT_TTL_MS) {
        return; // Fresh enough - skip the network round trip entirely.
      }
    }

    let cancelled = false;
    void apiFetch<{ rates: RateTable }>('/api/fx-rates').then((result) => {
      if (cancelled || !result.ok || !result.data?.rates) return;
      const nextRates = withFallbackRates(result.data.rates);
      setRates(nextRates);
      setRatesReady(true);
      writeStoredRates(nextRates);
    });

    return () => {
      cancelled = true;
    };
  }, [initialRates]);

  const setDisplayCurrency = (currency: DisplayCurrency) => {
    userPickedRef.current = true;
    setDisplayCurrencyState(currency);
    writeStoredCurrency(currency);
  };

  const value = useMemo<CurrencyContextValue>(
    () => ({
      displayCurrency,
      setDisplayCurrency,
      ratesReady,
      convert: (amount, fromCurrency) => convertPrice(amount, fromCurrency, displayCurrency, rates),
      format: (amount, fromCurrency) => formatDisplayPrice(convertPrice(amount, fromCurrency, displayCurrency, rates), displayCurrency),
    }),
    [displayCurrency, rates, ratesReady],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  const context = useContext(CurrencyContext);
  if (!context) {
    throw new Error('useCurrency must be used within a CurrencyProvider');
  }
  return context;
}

export { DISPLAY_CURRENCIES };
export type { DisplayCurrency };
