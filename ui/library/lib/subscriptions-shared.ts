import type { CurrencyCode } from '@/types';

export type SubscriptionInterval = 'month' | 'year';

export type SubscriptionSource = 'direct' | 'bmc' | 'patreon' | 'admin';

export type PlanRuleType = 'all' | 'categories' | 'recent' | 'none';

export interface PublicPlan {
  id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  perks: string[];
  currency: CurrencyCode;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  ruleType: PlanRuleType;
  ruleCategories: string[];
  ruleRecentDays: number | null;
  earlyAccess: boolean;
  downloadCooldownMinutes: number;
  dailyDownloadLimit: number | null;
  monthlyDownloadLimit: number | null;
  memberDiscountPercent: number;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  imageUrl?: string | null;
}
