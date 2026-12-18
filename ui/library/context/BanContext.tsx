'use client';

import { createContext, useContext } from 'react';

export interface ActiveBan {
  reason: string | null;
  bannedAt: string;
  /** Browse-only ban: the site and library stay viewable, every action is disabled. */
  allowBrowsing: boolean;
}

/** The signed-in account's ban (live from /api/me, or cached in this browser while it re-checks). Provided by Layout. */
export const BanContext = createContext<ActiveBan | null>(null);

export function useBan(): ActiveBan | null {
  return useContext(BanContext);
}
