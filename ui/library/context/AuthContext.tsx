import { createContext, useContext } from 'react';
import type { UserBadges } from '@/lib/user-badges-shared';
import type { AuthUser } from '@/types';

export interface MeProfile {
  discordUsername: string;
  discordAvatarUrl: string | null;
  hasDiscord?: boolean;
  badges?: UserBadges;
  sessionStrength: 'full' | 'limited';
}

export interface AuthContextValue {
  user: AuthUser | null;
  profile: MeProfile | null;
  signInWithDiscord: (returnTo?: string) => Promise<void>;
  signInWithProvider: (provider: 'discord' | 'github', returnTo?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('Missing launcher authentication context');
  return context;
}
