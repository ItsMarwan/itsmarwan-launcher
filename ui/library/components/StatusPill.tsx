import type { ReactNode } from 'react';
import { Check, CheckCircle2, Clock3, Loader2, XCircle } from 'lucide-react';

import { cn } from '../lib/utils';

type StatusTone = 'instant' | 'pending' | 'active' | 'revoked' | 'checking' | 'warn';

interface StatusPillProps {
  tone: StatusTone;
  children: ReactNode;
}

const toneStyles: Record<StatusTone, { classes: string; icon: typeof Check; iconClassName?: string }> = {
  instant: { classes: 'bg-blueDim/70 text-blueBright border-blue/30', icon: Check },
  pending: { classes: 'bg-amberDim/70 text-amber border-amber/25', icon: Clock3 },
  active: { classes: 'bg-greenDim/70 text-green border-green/25', icon: CheckCircle2 },
  revoked: { classes: 'bg-redDim/70 text-red border-red/25', icon: XCircle },
  // Neutral/grey and separate from `pending` on purpose - `pending` (amber)
  // historically reserved for manual-review elsewhere in the app. `checking`
  // is the neutral loader; `warn` is an amber/warning variant for rate-limited
  // checks to communicate a temporary pause in checking.
  checking: { classes: 'bg-white/[0.05] text-muted border-line', icon: Loader2, iconClassName: 'animate-spin' },
  warn: { classes: 'bg-amberDim/70 text-amber border-amber/25', icon: Clock3 },
};

export function StatusPill({ tone, children }: StatusPillProps) {
  const { classes, icon: Icon, iconClassName } = toneStyles[tone];

  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs2 font-semibold uppercase backdrop-blur-sm', classes)}>
      <Icon className={cn('h-3 w-3', iconClassName)} strokeWidth={2.5} />
      {children}
    </span>
  );
}