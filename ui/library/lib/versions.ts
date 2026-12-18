import type { AssetVersion, CatalogItem } from '@/types';

/** "v1.2.0" -> "1.2.0" */
export function normalizeVersionLabel(label: string): string {
  return label.trim().replace(/^v/i, '');
}

/** Numeric-aware compare: 1.10.0 > 1.9.0. Returns <0, 0, >0 like a sort comparator. */
export function compareVersionLabels(a: string, b: string): number {
  const pa = normalizeVersionLabel(a).split('.');
  const pb = normalizeVersionLabel(b).split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const x = pa[i] ?? '0';
    const y = pb[i] ?? '0';
    const nx = Number(x);
    const ny = Number(y);
    if (Number.isFinite(nx) && Number.isFinite(ny)) {
      if (nx !== ny) return nx - ny;
    } else {
      const c = x.localeCompare(y, undefined, { numeric: true });
      if (c !== 0) return c;
    }
  }
  return 0;
}

/** Newest first: by release date, ties broken by version number. */
export function sortVersionsNewestFirst(versions: AssetVersion[] | undefined | null): AssetVersion[] {
  return [...(versions ?? [])].sort((a, b) => {
    const byDate = new Date(b.releasedAt).getTime() - new Date(a.releasedAt).getTime();
    return byDate !== 0 && Number.isFinite(byDate) ? byDate : compareVersionLabels(b.version, a.version);
  });
}

export function getCurrentVersion(item: Pick<CatalogItem, 'versions'> | undefined | null): AssetVersion | null {
  return sortVersionsNewestFirst(item?.versions)[0] ?? null;
}

export function formatVersion(label: string | null | undefined): string {
  return label ? `v${normalizeVersionLabel(label)}` : '';
}

/** True only when the buyer has downloaded before AND a newer version exists. */
export function isUpdateAvailable(lastDownloaded: string | null | undefined, current: string | null | undefined): boolean {
  if (!lastDownloaded || !current) return false;
  return compareVersionLabels(lastDownloaded, current) < 0;
}

/** Suggests the next patch number for the admin form, e.g. 1.2.0 -> 1.2.1. */
export function suggestNextVersion(versions: AssetVersion[] | undefined | null): string {
  const latest = sortVersionsNewestFirst(versions)[0];
  if (!latest) return '1.0.0';
  const parts = normalizeVersionLabel(latest.version).split('.');
  const last = Number(parts[parts.length - 1]);
  if (!Number.isFinite(last)) return '';
  parts[parts.length - 1] = String(last + 1);
  return parts.join('.');
}
