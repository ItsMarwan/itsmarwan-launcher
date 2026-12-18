import type { CurrencyCode } from '@/types';

/** Currencies a shopper can choose to *view* prices in. This is a display-only preference -
 *  every item is still actually priced (and charged) in its own catalog `CurrencyCode`, since
 *  the Direct Payment flow matches a donation to an exact snapshotted amount in that currency.
 *  Converting the amount actually due would break that matching, so nothing here ever touches
 *  a checkout/payment amount - only how a price is *displayed* while browsing. */
export const DISPLAY_CURRENCIES = [
  // Core storefront currencies first - the ones items can actually be priced in.
  'USD', 'EUR', 'GBP', 'EGP',
  // Middle East & Africa
  'AED', 'SAR', 'QAR', 'KWD', 'BHD', 'OMR', 'JOD', 'TRY', 'MAD', 'ZAR', 'NGN', 'KES',
  // Americas
  'CAD', 'MXN', 'BRL', 'ARS', 'CLP', 'COP',
  // Europe
  'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'UAH', 'RUB',
  // Asia & Pacific
  'JPY', 'CNY', 'HKD', 'SGD', 'KRW', 'INR', 'PKR', 'BDT', 'IDR', 'MYR', 'THB', 'PHP', 'VND', 'AUD', 'NZD',
] as const;
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];

export function isDisplayCurrency(value: string | null | undefined): value is DisplayCurrency {
  return Boolean(value) && (DISPLAY_CURRENCIES as readonly string[]).includes(value as string);
}

/** Symbol/prefix used when rendering a converted price. Only used for the switcher UI and
 *  the EGP special case below - every other currency is formatted via Intl. */
export const CURRENCY_SYMBOLS: Record<DisplayCurrency, string> = {
  USD: '$', EUR: '€', GBP: '£', EGP: 'ج.م.',
  AED: 'د.إ', SAR: 'ر.س', QAR: 'ر.ق', KWD: 'د.ك', BHD: '.د.ب', OMR: 'ر.ع.', JOD: 'د.ا', TRY: '₺', MAD: 'د.م.', ZAR: 'R', NGN: '₦', KES: 'KSh',
  CAD: 'CA$', MXN: 'MX$', BRL: 'R$', ARS: 'AR$', CLP: 'CL$', COP: 'CO$',
  CHF: 'CHF', SEK: 'kr', NOK: 'kr', DKK: 'kr', PLN: 'zł', CZK: 'Kč', HUF: 'Ft', RON: 'lei', UAH: '₴', RUB: '₽',
  JPY: '¥', CNY: 'CN¥', HKD: 'HK$', SGD: 'S$', KRW: '₩', INR: '₹', PKR: '₨', BDT: '৳', IDR: 'Rp', MYR: 'RM', THB: '฿', PHP: '₱', VND: '₫', AUD: 'A$', NZD: 'NZ$',
};

/** Units of each currency per 1 USD. Used only as a last-resort fallback when live rates
 *  (see /api/fx-rates) haven't loaded yet or the fetch failed. Approximate on purpose (snapshot
 *  of the live feed on 2026-11-04) and always superseded by a live rate the moment one is available. */
export const FALLBACK_USD_RATES: Record<DisplayCurrency, number> = {
  USD: 1, EUR: 0.8934, GBP: 0.7454, EGP: 55.37,
  AED: 3.672, SAR: 3.75, QAR: 3.64, KWD: 0.3112, BHD: 0.376, OMR: 0.3845, JOD: 0.709, TRY: 50.04, MAD: 9.823, ZAR: 16.62, NGN: 1346, KES: 130,
  CAD: 1.399, MXN: 18.74, BRL: 5.486, ARS: 1550, CLP: 978.1, COP: 3221,
  CHF: 0.82, SEK: 9.791, NOK: 9.281, DKK: 6.68, PLN: 3.945, CZK: 21.76, HUF: 325.9, RON: 4.772, UAH: 45.68, RUB: 81.42,
  JPY: 158.4, CNY: 6.684, HKD: 7.846, SGD: 1.281, KRW: 1344, INR: 94.83, PKR: 276.5, BDT: 124.5, IDR: 18140, MYR: 4.077, THB: 33.76, PHP: 63.52, VND: 25770, AUD: 1.434, NZD: 1.784,
};

export type RateTable = Record<DisplayCurrency, number>;

/** Overlays a (possibly partial or older) rate table on the fallback table so every display
 *  currency always has a usable rate - e.g. a rate table cached before a currency was added. */
export function withFallbackRates(rates: Partial<Record<DisplayCurrency, number>> | null | undefined): RateTable {
  const merged = { ...FALLBACK_USD_RATES };
  if (!rates) return merged;
  for (const currency of DISPLAY_CURRENCIES) {
    const value = rates[currency];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      merged[currency] = value;
    }
  }
  return merged;
}

/** Converts an amount from its native catalog currency into a display currency using a
 *  USD-based rate table. Native catalog currencies are always USD/EUR/GBP (a subset of the
 *  display currencies), so this can reuse the same table both ways. */
export function convertPrice(amount: number, fromCurrency: CurrencyCode | string, toCurrency: DisplayCurrency, rates: RateTable): number {
  if ((fromCurrency as string) === toCurrency) {
    return amount;
  }
  const fromRate = rates[fromCurrency as DisplayCurrency] ?? FALLBACK_USD_RATES[fromCurrency as DisplayCurrency] ?? 1;
  const toRate = rates[toCurrency] ?? FALLBACK_USD_RATES[toCurrency];
  const amountInUsd = amount / fromRate;
  return amountInUsd * toRate;
}

/** Convert-and-format in one step - what most components actually want. */
export function formatConvertedPrice(amount: number, fromCurrency: CurrencyCode | string, toCurrency: DisplayCurrency, rates: RateTable): string {
  return formatDisplayPrice(convertPrice(amount, fromCurrency, toCurrency, rates), toCurrency);
}

/** Symbols shared by several currencies - ambiguous on their own (a "$" could be USD, CAD, MXN...). */
const AMBIGUOUS_NARROW_SYMBOLS = new Set(['$', '¥', 'kr']);

const formatterCache = new Map<DisplayCurrency, Intl.NumberFormat>();

function getFormatter(currency: DisplayCurrency): Intl.NumberFormat {
  const cached = formatterCache.get(currency);
  if (cached) return cached;

  const narrow = new Intl.NumberFormat('en-IE', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' });
  const narrowSymbol = narrow.formatToParts(0).find((part) => part.type === 'currency')?.value ?? currency;
  const formatter =
    currency === 'USD' || !AMBIGUOUS_NARROW_SYMBOLS.has(narrowSymbol)
      ? narrow
      : new Intl.NumberFormat('en-IE', { style: 'currency', currency });
  formatterCache.set(currency, formatter);
  return formatter;
}

/**
 * Formats an already-converted amount for display.
 *
 * Everything is formatted with Intl using each currency's own decimal places (e.g. 0 for JPY,
 * 3 for KWD). USD/EUR/GBP use the compact narrow symbol; other currencies use it too unless it
 * would be ambiguous (shared "$", "¥", "kr"), in which case the disambiguated symbol is used
 * (CA$, JP¥, SEK...). EGP is displayed as "EGP 1,234.45".
 */
export function formatDisplayPrice(
  amount: number,
  currency: DisplayCurrency
): string {
  if (currency === 'EGP') {
    // Latin "EGP 1,659.00" instead of the Arabic-script symbol, which read oddly inside the English UI.
    const rounded = (Math.round(amount * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `EGP ${rounded}`;
  }

  return getFormatter(currency).format(amount);
}

/** Display currency to default to for each visitor country (ISO 3166-1 alpha-2). Only countries
 *  whose currency is in `DISPLAY_CURRENCIES` are listed - everyone else (including every euro
 *  country) gets EUR, the site-wide default. */
const COUNTRIES_BY_CURRENCY: Partial<Record<DisplayCurrency, string>> = {
  USD: 'US PR GU VI AS MP UM EC SV PA TL PW FM MH',
  GBP: 'GB GG JE IM',
  EGP: 'EG',
  AED: 'AE', SAR: 'SA', QAR: 'QA', KWD: 'KW', BHD: 'BH', OMR: 'OM', JOD: 'JO', TRY: 'TR', MAD: 'MA EH', ZAR: 'ZA', NGN: 'NG', KES: 'KE',
  CAD: 'CA', MXN: 'MX', BRL: 'BR', ARS: 'AR', CLP: 'CL', COP: 'CO',
  CHF: 'CH LI', SEK: 'SE', NOK: 'NO SJ', DKK: 'DK FO GL', PLN: 'PL', CZK: 'CZ', HUF: 'HU', RON: 'RO', UAH: 'UA', RUB: 'RU',
  JPY: 'JP', CNY: 'CN', HKD: 'HK', SGD: 'SG', KRW: 'KR', INR: 'IN', PKR: 'PK', BDT: 'BD', IDR: 'ID', MYR: 'MY', THB: 'TH', PHP: 'PH', VND: 'VN',
  AUD: 'AU CX CC NF KI NR TV', NZD: 'NZ CK NU TK',
};

const CURRENCY_BY_COUNTRY: ReadonlyMap<string, DisplayCurrency> = new Map(
  (Object.entries(COUNTRIES_BY_CURRENCY) as [DisplayCurrency, string][]).flatMap(([currency, countries]) =>
    countries.split(' ').map((country) => [country, currency] as const),
  ),
);

export const DEFAULT_DISPLAY_CURRENCY: DisplayCurrency = 'EUR';

/** The display currency for a visitor's country code, or EUR if the country is missing,
 *  malformed, or uses a currency we don't offer. */
export function currencyForCountry(country: string | null | undefined): DisplayCurrency {
  if (!country) return DEFAULT_DISPLAY_CURRENCY;
  return CURRENCY_BY_COUNTRY.get(country.trim().toUpperCase()) ?? DEFAULT_DISPLAY_CURRENCY;
}
