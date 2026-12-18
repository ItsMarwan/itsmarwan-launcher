import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/** Base shimmering placeholder block. Compose these into page-specific skeletons
 *  instead of a bare spinner so the layout doesn't "pop" once real data arrives. */
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cn('vk-skeleton rounded-lg', className)} style={style} aria-hidden="true" />;
}
