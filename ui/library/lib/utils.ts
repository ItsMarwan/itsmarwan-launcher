export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function formatPrice(value: number, currency: string): string {
  return new Intl.NumberFormat('en-IE', {
    style: 'currency',
    currency,
    // Without this, en-IE renders USD as the disambiguated "US$123.45" instead of "$123.45".
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/** Same as formatPrice, but returns "Free" for free items instead of "€0". */
export function formatPriceOrFree(value: number, currency: string, isFree?: boolean): string {
  if (isFree) {
    return 'Free';
  }

  return formatPrice(value, currency);
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}

/** Short "time remaining" label for a sale end date, e.g. "Ends in 3d", "Ends in 4h",
 *  "Ends in 12m", or "Ends soon" once it's down to the wire. Returns null once it's passed
 *  (callers should already be filtering expired sales out, but this keeps the label honest
 *  if it's ever called with a stale timestamp). */
export function formatSaleCountdown(endsAt: string, now: Date = new Date()): string | null {
  const diffMs = new Date(endsAt).getTime() - now.getTime();
  if (diffMs <= 0) return null;

  const totalSeconds = Math.max(1, Math.ceil(diffMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalSeconds / 3_600);
  const days = Math.floor(totalSeconds / 86_400);

  if (totalSeconds < 60) return `Ends in ${totalSeconds}s`;
  if (minutes < 60) return `Ends in ${minutes}m ${totalSeconds % 60}s`;
  if (hours < 24) return `Ends in ${hours}h ${Math.floor((totalSeconds % 3_600) / 60)}m`;
  if (days < 30) return `Ends in ${days}d ${Math.floor((totalSeconds % 86_400) / 3_600)}h`;
  return `Ends ${formatDate(endsAt)}`;
}

/** Short "time remaining" label for the direct-payment payment code, e.g. "Expires in 3h 20m"
 *  or "Expires in 8m". Codes only ever live 2h, so unlike `formatSaleCountdown` this never
 *  needs a days bucket. Returns null once it's passed. */
export function formatCodeExpiry(expiresAt: string, now: Date = new Date()): string | null {
  const diffMs = new Date(expiresAt).getTime() - now.getTime();
  if (diffMs <= 0) return null;

  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours < 1) return `Expires in ${Math.max(1, minutes)}m`;
  return `Expires in ${hours}h ${minutes}m`;
}