'use client';

import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, History } from 'lucide-react';
import type { AssetVersion } from '@/types';
import { formatVersion, sortVersionsNewestFirst } from '@/lib/versions';
import { EASE } from '@/lib/motion';

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
}

/**
 * "Current version" line plus a collapsible, newest-first history. Pass `ownedVersion` (library)
 * to tag the version the buyer last downloaded.
 */
export default function VersionHistory({
  versions,
  ownedVersion,
  defaultOpen = false,
  compact = false,
}: {
  versions: AssetVersion[] | undefined;
  ownedVersion?: string | null;
  defaultOpen?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const reduceMotion = useReducedMotion();
  const sorted = sortVersionsNewestFirst(versions);
  if (sorted.length === 0) return null;
  const current = sorted[0];

  return (
    <div className={compact ? '' : 'mt-4 glass-soft p-4'}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-left">
        <span className="flex items-center gap-1.5 eyebrow">
          <History className="h-3 w-3" />
          Version history
        </span>
        <span className="flex items-center gap-2 text-xs text-paper">
          <span className="font-mono font-semibold">{formatVersion(current.version)}</span>
          <span className="rounded-full bg-blueDim px-2 py-0.5 text-2xs font-semibold uppercase text-blueBright">Current</span>
          <ChevronDown className={['h-3.5 w-3.5 text-muted transition-transform duration-200', open ? 'rotate-180' : ''].join(' ')} />
        </span>
      </button>

      <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="versions"
          className="overflow-hidden"
          initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={reduceMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={{ duration: 0.25, ease: EASE }}
        >
        {/* Timeline: each version has its own dot in a fixed 12px column, and the connecting line is drawn per item
            from just under its dot to the next dot, so dots always sit centred on the line and the line stops at
            the oldest version. */}
        <ol className="pt-3">
          {sorted.map((v, i) => {
            const last = i === sorted.length - 1;
            return (
              <li key={v.version} className={['relative grid grid-cols-[12px_1fr] gap-x-3', last ? '' : 'pb-4'].join(' ')}>
                {!last ? <span aria-hidden="true" className="absolute left-[5.5px] top-[14px] bottom-0 w-px bg-line" /> : null}
                <span
                  aria-hidden="true"
                  className={[
                    'relative mt-[3px] h-3 w-3 rounded-full border-2',
                    i === 0 ? 'border-blueBright bg-blueBright shadow-[0_0_0_3px_rgba(59,130,246,0.18)]' : 'border-muted2 bg-surface',
                  ].join(' ')}
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-paper">{formatVersion(v.version)}</span>
                    {i === 0 ? <span className="rounded-full bg-blueDim px-2 py-0.5 text-2xs font-semibold uppercase text-blueBright">Current</span> : null}
                    {ownedVersion && ownedVersion.replace(/^v/i, '') === v.version ? (
                      <span className="rounded-full bg-green/15 px-2 py-0.5 text-2xs font-semibold uppercase text-green">You have this</span>
                    ) : null}
                    <span className="text-muted2">{formatDate(v.releasedAt)}</span>
                  </div>
                  {v.changelog ? <p className="mt-1 whitespace-pre-line text-xs leading-5 text-muted">{v.changelog}</p> : null}
                </div>
              </li>
            );
          })}
        </ol>
        </motion.div>
      ) : null}
      </AnimatePresence>
    </div>
  );
}
