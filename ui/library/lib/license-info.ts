import type { PurchaseChannel } from '@/types';

export const REVOKE_NOTICE =
  'This license was revoked because the License & Usage Terms were broken. A revoked license is not eligible for a refund.';

export const PURCHASE_CHANNEL_LABELS: Record<PurchaseChannel, string> = {
  bmc: 'Buy Me a Coffee',
  bmc_instant: 'Buy Me a Coffee (instant)',
  patreon: 'Patreon',
  card: 'Direct payment (card)',
  credit: 'Wallet',
  gift: 'Gift',
  admin: 'Granted by admin',
  free: 'Free claim',
  paypal: 'PayPal',
  subscription: 'Subscription',
  other: 'Other',
};

export function purchaseChannelLabel(channel: PurchaseChannel | null | undefined): string {
  return channel ? PURCHASE_CHANNEL_LABELS[channel] : 'Unknown';
}
