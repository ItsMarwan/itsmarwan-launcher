import type { CatalogItem, StorefrontBundleConfig } from '@/types';

export function getBundleConfig(item: CatalogItem): StorefrontBundleConfig | undefined {
  const bundle = item.spec?.bundle;
  if (!bundle || !bundle.enabled || bundle.assetIds.length === 0) return undefined;
  return bundle;
}
