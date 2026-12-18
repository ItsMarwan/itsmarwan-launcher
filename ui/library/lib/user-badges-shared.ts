export interface UserBadges {
  verified: boolean;
  partner: boolean;
  /** Active plan, shown as a badge. null = none (or hidden by an admin). */
  plan: { id: string; name: string } | null;
}
