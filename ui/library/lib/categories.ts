/**
 * Single source of truth for asset categories.
 * Stored in the existing `category` text column as a comma-separated list of ids (e.g. "vfx,ui"),
 * so no database migration is needed. Add or rename entries here and both the admin picker and the
 * storefront filters pick them up. Never change an existing `id` once items use it.
 */
export const CATEGORIES = [
  { id: 'vfx', label: 'VFX' },
  { id: 'ui', label: 'UI' },
  { id: 'meshes', label: 'Meshes' },
  { id: 'animations', label: 'Animations' },
  { id: 'verse', label: 'Verse scripts' },
  { id: 'devices', label: 'Devices' },
  { id: 'textures', label: 'Textures & materials' },
  { id: 'audio', label: 'Audio' },
  { id: 'maps', label: 'Maps & builds' },
  { id: 'tools', label: 'Tools' },
  { id: 'other', label: 'Other' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];

const BY_ID = new Map<string, string>(CATEGORIES.map((c) => [c.id, c.label]));
const BY_LABEL = new Map<string, string>(CATEGORIES.map((c) => [c.label.toLowerCase(), c.id]));

export function categoryLabel(id: string): string {
  return BY_ID.get(id) ?? id;
}

/** Keeps only known ids (also accepts labels), de-duplicated, in catalog order. */
export function normalizeCategoryIds(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : typeof input === 'string' ? input.split(',') : [];
  const found = new Set<string>();
  for (const entry of raw) {
    const value = String(entry ?? '').trim().toLowerCase();
    if (!value) continue;
    if (BY_ID.has(value)) found.add(value);
    else if (BY_LABEL.has(value)) found.add(BY_LABEL.get(value) as string);
  }
  return CATEGORIES.map((c) => c.id as string).filter((id) => found.has(id));
}

export function parseCategories(stored: string | null | undefined): string[] {
  return normalizeCategoryIds(stored ?? '');
}

export function serializeCategories(ids: string[] | undefined | null): string {
  return normalizeCategoryIds(ids ?? []).join(',');
}

export function categoriesLabelText(ids: string[]): string {
  return ids.map(categoryLabel).join(', ');
}
