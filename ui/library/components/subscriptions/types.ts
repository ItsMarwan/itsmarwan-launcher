import type { PublicPlan, SubscriptionInterval, SubscriptionSource } from '@/lib/subscriptions-shared';

/** GET /api/subscriptions/plans */
export interface PlanSummary extends PublicPlan {
  yearlySavingPercent: number | null;
  sale: { name: string; endsAt: string | null; discountType: 'percent' | 'fixed'; discountValue: number; monthlyPrice: number | null; yearlyPrice: number | null } | null;
  includedCount: number;
  upcomingCount: number;
  preview: Array<{ id: string; title: string; thumbnail: string; upcoming: boolean }>;
}

/** GET /api/subscriptions/me and /library */
export interface MySubscription {
  planId: string;
  planName: string;
  /** Just the plan settings the UI needs (early access on cards, the download cooldown in the library). */
  plan: Pick<PublicPlan, 'earlyAccess' | 'downloadCooldownMinutes'>;
  source: SubscriptionSource;
  sourceLabel: string;
  active: boolean;
  /** The account is banned: the subscription gives no access. */
  disabled?: boolean;
  /** When the current subscription period started (missing on older responses). */
  currentPeriodStart?: string;
  currentPeriodEnd: string;
  daysLeft: number;
  renewUrl: string;
}

export interface MyPeriod {
  id: string;
  interval: SubscriptionInterval | 'custom';
  startsAt: string;
  endsAt: string;
  amount: number;
  currency: string | null;
  source: SubscriptionSource;
  refundedAt: string | null;
  reference: string | null;
}

/** GET /api/subscriptions/library */
export interface SubscriptionLibraryItem {
  id: string;
  title: string;
  thumbnail: string;
  shortDescription: string;
  /** For items with several versions, the one a subscription download gives (null = only one version). */
  versionLabel?: string | null;
  version: string | null;
  publicReleaseAt: string | null;
  subscriptionOnly: boolean;
  upcoming: boolean;
  outOfStock: boolean;
  owned: boolean;
  locked: boolean;
  lockReason: 'ended' | 'not_released' | null;
  lastDownloadedAt: string | null;
  cooldownSeconds: number;
  zipPassword: string | null;
}

/** POST /api/subscriptions/quote */
export interface SubscriptionQuote {
  planId: string;
  planName: string;
  interval: SubscriptionInterval;
  currency: string;
  basePrice: number;
  listPrice: number;
  sale: { name: string; endsAt: string | null } | null;
  switchCredit: number;
  tax: { subtotal: number; taxRate: number; taxAmount: number; total: number };
  kind: 'extend' | 'start' | 'switch';
  currentPlanName: string | null;
  currentEndsAt: string | null;
  newEndsAt: string;
  /** 'switch' only: assets the current plan has that the new one doesn't. Older responses may omit it. */
  losesItems?: string[];
}

export function formatLongDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** GET /api/subscriptions/library -> usage */
export interface SubscriptionDownloadUsage {
  downloadsToday: number;
  dailyLimit: number | null;
  remainingToday: number | null;
  resetsAt: string;
  cooldownMinutes: number;
  downloadedCount: number;
  /** Monthly cap on NEW assets (null = none). Older API responses don't send these. */
  assetsThisMonth?: number;
  monthlyLimit?: number | null;
  remainingThisMonth?: number | null;
  monthResetsAt?: string;
  /** Items already taken through the subscription (any month): downloading them again is free. */
  itemsTaken?: string[];
  /** Extra downloads from approved refill requests this period (already counted in remainingThisMonth). */
  refillBonus?: number;
  /** Latest refill request for this period. */
  refill?: { id: string; status: 'pending' | 'approved' | 'denied'; extra: number; createdAt: string } | null;
}
