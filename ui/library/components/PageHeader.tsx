import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface PageHeaderProps {
  /** Small label above the title (optional). */
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Buttons or links under the description. */
  children?: ReactNode;
  className?: string;
}

/**
 * The site's page heading, the same one Help & FAQ uses: centred, a small label, the display title and
 * one muted line. Every top-level page should open with this so the site reads as one product.
 */
export function PageHeader({ eyebrow, title, description, children, className }: PageHeaderProps) {
  return (
    <header className={cn('mx-auto max-w-2xl text-center', className)}>
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h1 className={cn('page-title', eyebrow ? 'mt-2' : null)}>{title}</h1>
      {description ? <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted">{description}</p> : null}
      {children ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{children}</div> : null}
    </header>
  );
}
