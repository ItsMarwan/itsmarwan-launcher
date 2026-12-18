'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, LifeBuoy, ListChecks, RotateCcw } from 'lucide-react';

import { RichText } from '@/components/how-to/primitives';
import { MODAL_BUTTON, ModalActions, ModalHeader, ModalShell } from '@/components/ui/Modal';

/**
 * An item's setup steps (item page + library). Same header, buttons and padding as every other popup; the steps
 * read as a checklist (tap one to tick it off) with a progress bar, and only the steps scroll on small screens.
 * Ticks are only kept while the popup is open.
 */
export default function InstructionsModal({
  open,
  title,
  steps,
  onClose,
}: {
  open: boolean;
  title: string;
  steps: string[];
  onClose: () => void;
}) {
  const [done, setDone] = useState<Set<number>>(() => new Set());

  // Fresh checklist each time it opens (or opens for another item).
  useEffect(() => {
    if (open) setDone(new Set());
  }, [open, title]);

  const toggle = (index: number) =>
    setDone((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const total = steps.length;
  const doneCount = done.size;
  const allDone = total > 0 && doneCount === total;

  return (
    <ModalShell open={open} onClose={onClose} labelledBy="instructions-modal-title" size="md" padded={false}>
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <div className="px-6 pb-5 pt-6">
          <ModalHeader
            id="instructions-modal-title"
            icon={allDone ? <Check className="h-5 w-5" aria-hidden /> : <ListChecks className="h-5 w-5" aria-hidden />}
            tone={allDone ? 'green' : 'blue'}
            title={title}
            subtitle="Setup steps"
          />

          {total > 0 ? (
            <div className="mt-5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>{allDone ? 'All done' : 'Tap a step to tick it off'}</span>
                <span className="font-mono text-paper/80">
                  {doneCount}/{total}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className={['h-full rounded-full transition-[width,background-color] duration-300 ease-out', allDone ? 'bg-green' : 'bg-blue'].join(' ')}
                  style={{ width: `${(doneCount / total) * 100}%` }}
                />
              </div>
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto border-y border-line px-4 py-4 sm:px-5">
          {total === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted">This item has no setup steps yet.</p>
          ) : (
            <ol className="space-y-1">
              {steps.map((step, index) => {
                const checked = done.has(index);
                const last = index === total - 1;
                return (
                  <li key={index} className="relative">
                    {/* Line joining this step's number to the next one. */}
                    {!last ? <span aria-hidden className="absolute bottom-[-0.25rem] left-[1.6rem] top-10 w-px bg-line" /> : null}
                    <button
                      type="button"
                      onClick={() => toggle(index)}
                      aria-pressed={checked}
                      className="flex w-full gap-3.5 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
                    >
                      <span
                        aria-hidden
                        className={[
                          'relative z-[1] mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs2 transition-colors',
                          checked ? 'border-green/30 bg-greenDim text-green' : 'border-lineBright bg-surface text-muted',
                        ].join(' ')}
                      >
                        {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
                      </span>
                      <span className={['min-w-0 text-sm leading-[1.75] transition-colors', checked ? 'text-muted line-through decoration-white/20' : 'text-paper/90'].join(' ')}>
                        <span className="sr-only">{`Step ${index + 1}${checked ? ', done' : ''}: `}</span>
                        <RichText text={step} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="px-6 pb-6">
          <ModalActions className="sm:items-center sm:justify-between">
            <Link href="/help-center" prefetch={false} onClick={onClose} className="inline-flex items-center justify-center gap-1.5 py-2 text-sm text-muted transition-colors hover:text-paper">
              <LifeBuoy className="h-4 w-4" aria-hidden />
              Stuck? Get help
            </Link>
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
              {doneCount > 0 ? (
                <button type="button" onClick={() => setDone(new Set())} className={MODAL_BUTTON.secondary}>
                  <RotateCcw className="h-4 w-4" aria-hidden />
                  Reset
                </button>
              ) : null}
              <button type="button" onClick={onClose} className={allDone ? MODAL_BUTTON.primary : MODAL_BUTTON.secondary}>
                {allDone ? 'Done' : 'Close'}
              </button>
            </div>
          </ModalActions>
        </div>
      </div>
    </ModalShell>
  );
}
