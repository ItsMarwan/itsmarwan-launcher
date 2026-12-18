import type { ComponentType, ReactNode } from 'react';
import { PackageOpen } from 'lucide-react';

import { IconBadge } from '@/components/Callout';

interface EmptyStateProps {
  title: string;
  description: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  /** Next steps under the message. */
  actions?: ReactNode;
}

export function EmptyState({ title, description, icon = PackageOpen, actions }: EmptyStateProps) {
  return (
    <div className="glass border-dashed p-8 text-center">
      <IconBadge icon={icon} size="lg" className="mx-auto mb-4" />
      <h3 className="font-display text-xl text-paper">{title}</h3>
      <div className="mx-auto mt-2 max-w-sm text-sm text-muted">{description}</div>
      {actions ? <div className="mt-5 flex flex-wrap justify-center gap-2.5">{actions}</div> : null}
    </div>
  );
}
