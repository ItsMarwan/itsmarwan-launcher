'use client';

import type { CatalogItem } from '@/types';
import { apiUrl } from './api';

const CATALOG_CACHE_TTL_MS = 60_000;

let cachedItems: CatalogItem[] | null = null;
let cachedAt = 0;
let inflight: Promise<CatalogItem[]> | null = null;

function isCatalogFresh(): boolean {
  return cachedItems !== null && Date.now() - cachedAt < CATALOG_CACHE_TTL_MS;
}

async function fetchAllItemsFromApi(): Promise<CatalogItem[]> {
  const response = await fetch(apiUrl('/api/catalog'));
  const json = (await response.json().catch(() => ({}))) as { ok?: boolean; items?: CatalogItem[]; message?: string };

  if (!response.ok || !json.ok || !json.items) {
    throw new Error(json.message ?? 'Failed to load catalog items.');
  }

  return json.items;
}

export async function fetchAllCatalogItems(): Promise<CatalogItem[]> {
  if (isCatalogFresh()) {
    return cachedItems!;
  }

  if (inflight) {
    return inflight;
  }

  inflight = fetchAllItemsFromApi()
    .then((items) => {
      cachedItems = items;
      cachedAt = Date.now();
      return items;
    })
    .finally(() => {
      inflight = null;
    });

  return inflight;
}
