export type CurrencyCode = 'USD' | 'EUR' | 'GBP';

export type SaleDiscountType = 'percent' | 'fixed';

export interface ActiveSale {
  price: number;
  originalPrice: number;
  percentOff: number;
  startsAt: string | null;
  endsAt: string | null;
  source: 'item' | 'group';
  siteWide?: boolean;
  campaignId?: string;
  campaignName?: string;
  bannerText?: string | null;
}

export interface AssetVersion {
  version: string;
  releasedAt: string;
  changelog: string;
  silent?: boolean;
}

export interface DiscordFreeConfig {
  enabled: boolean;
  postUrl: string;
  channelName?: string;
  postTitle?: string;
  messageUrl?: string;
}

export interface StorefrontBundleConfig {
  enabled: boolean;
  assetIds: string[];
  discountType: SaleDiscountType;
  discountValue: number;
  allowSales: boolean;
  cardOnly: boolean;
  note?: string;
  createdAt?: string;
}

export interface CatalogItem {
  id: string;
  title: string;
  shortDescription: string;
  description: string;
  thumbnail: string;
  gallery: string[];
  videoUrl?: string;
  category?: string;
  categories?: string[];
  featured: boolean;
  markedNew?: boolean;
  hideNewTag?: boolean;
  assetTestable?: boolean;
  createdAt?: string | null;
  badge?: 'hot' | 'new';
  reviewStats?: { count: number; average: number | null };
  price: number;
  currency: CurrencyCode;
  isFree?: boolean;
  lockFreeClaims?: boolean;
  discordFree?: DiscordFreeConfig;
  spec?: {
    formats?: string[];
    includedAssets?: string[];
    size?: string | number | null;
    notes?: string;
    instructions?: string[];
    instructionsUrl?: string;
    bundle?: StorefrontBundleConfig;
  };
  outOfStock?: boolean;
  slotLimit?: number | null;
  activeSale?: ActiveSale;
  versions?: AssetVersion[];
  subscriptionOnly?: boolean;
  publicReleaseAt?: string | null;
  subscriptionPlanIds?: string[];
  includedInPlans?: string[];
  includedInPlanNames?: string[];
}

export type LicenseAcquisition = 'paid' | 'free_claim' | 'granted' | 'subscription';

export type PurchaseChannel = 'bmc' | 'bmc_instant' | 'patreon' | 'card' | 'credit' | 'gift' | 'admin' | 'free' | 'paypal' | 'subscription' | 'other';

export interface LicenseRecord {
  id: string;
  userId: string;
  itemId: string;
  source: 'bmc' | 'patreon' | 'manual';
  status: 'active' | 'revoked';
  revokeReason?: string | null;
  revokedAt?: string | null;
  createdAt: string;
  amount: number;
  currency: CurrencyCode;
  encryptedZipPassword: string;
  itemTitle?: string | null;
  variantKey?: string | null;
  gifted?: boolean;
  hasReviewed?: boolean;
  lastDownloadedVersion?: string | null;
  lastDownloadedAt?: string | null;
  acquisition?: LicenseAcquisition;
  freeClaimedAt?: string | null;
  freeClaimVersion?: string | null;
  upgradedAt?: string | null;
  purchaseChannel?: PurchaseChannel | null;
  redeemNote?: string | null;
  hasExtraDownload?: boolean;
  extraDownloadLabel?: string | null;
  transactionId?: string | null;
  locked?: boolean;
}

export interface AuthUser {
  uid: string;
  displayName: string;
  avatarUrl?: string;
  isAdmin: boolean;
}
