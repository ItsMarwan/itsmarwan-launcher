'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

/**
 * The site's one popup look, taken from the free-asset (Discord) popup:
 *   - glass card, close ✕ in the corner, tinted icon badge + title + subtitle
 *   - optional detail card, tinted status lines, full-size pill buttons (stacked on phones)
 *   - Escape / backdrop closes, focus is trapped inside and restored after, page scroll is locked
 * Every popup (confirms included) is built from these pieces so they all match.
 */

export type ModalTone = 'blue' | 'green' | 'amber' | 'red' | 'discord';

const BADGE: Record<ModalTone, string> = {
  blue: 'border border-blue/30 bg-blueDim/60 text-blueBright backdrop-blur-sm',
  green: 'border border-green/30 bg-greenDim/60 text-green backdrop-blur-sm',
  amber: 'border border-amber/40 bg-amberDim/60 text-amber backdrop-blur-sm',
  red: 'border border-red/40 bg-redDim/60 text-red backdrop-blur-sm',
  discord: 'bg-discord text-white shadow-lift',
};

const PILL = 'inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition-[filter,transform,background-color,border-color] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60';

/** Pill buttons used inside popups. */
export const MODAL_BUTTON = {
  primary: `${PILL} bg-blue text-white shadow-lift hover:brightness-110`,
  danger: `${PILL} bg-red text-ink shadow-[0_18px_40px_-18px_rgba(240,87,107,0.65)] hover:brightness-110`,
  discord: `${PILL} bg-discord text-white shadow-lift hover:brightness-110`,
  secondary: `${PILL} border border-line bg-white/[0.04] text-paper hover:border-lineBright hover:bg-white/[0.07]`,
} as const;

const WIDTH = {
  sm: 'w-[min(30rem,calc(100%-2rem))]',
  md: 'w-[min(36rem,calc(100%-2rem))]',
  lg: 'w-[min(48rem,calc(100%-2rem))]',
  xl: 'w-[min(64rem,calc(100%-2rem))]',
} as const;

export function ModalShell({
  open,
  onClose,
  label,
  labelledBy,
  size = 'sm',
  padded = true,
  showClose = true,
  dismissible = true,
  className = '',
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Accessible name when there is no visible heading to point at. */
  label?: string;
  labelledBy?: string;
  size?: keyof typeof WIDTH;
  padded?: boolean;
  showClose?: boolean;
  /** false: Escape and the backdrop don't close it (e.g. while something is saving). */
  dismissible?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;

  // Escape, focus trap, scroll lock, focus restore.
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => dialogRef.current?.focus(), 0);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (dismissibleRef.current) onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (typeof document === 'undefined') return null;
  const duration = reduceMotion ? 0 : 0.18;

  return createPortal(
    <AnimatePresence>
      {open ? (
        // Plain layer on purpose: fading a shared parent while children use backdrop-filter makes the blur pop in at
        // the end of the fade (flicker). The backdrop and the card animate as independent siblings instead.
        <div key="modal-layer" className="vk-modal-root vk-modal-center fixed inset-0 z-50 flex items-center justify-center">
          <motion.div
            className="glass-backdrop absolute inset-0"
            onClick={() => dismissible && onClose()}
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration }}
          />
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={labelledBy ? undefined : label}
            aria-labelledby={labelledBy}
            tabIndex={-1}
            className={`glass-modal relative z-10 max-h-[calc(100dvh-2rem)] overflow-y-auto outline-none ${WIDTH[size]} ${padded ? 'p-6' : ''} ${className}`}
            initial={{ opacity: 0, y: reduceMotion ? 0 : 12, scale: reduceMotion ? 1 : 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : 8, scale: reduceMotion ? 1 : 0.99 }}
            transition={{ duration, ease: 'easeOut' }}
          >
            {showClose ? (
              <button
                type="button"
                onClick={onClose}
                disabled={!dismissible}
                aria-label="Close"
                className="absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-white/[0.08] hover:text-paper disabled:opacity-40"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
            {children}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

/** Icon badge + title + optional subtitle, with room on the right for the close button. */
export function ModalHeader({
  icon,
  title,
  subtitle,
  tone = 'blue',
  id,
}: {
  icon: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  tone?: ModalTone;
  id?: string;
}) {
  return (
    <div className="flex items-start gap-4 pr-8">
      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${BADGE[tone]}`}>{icon}</div>
      <div className="min-w-0">
        <h3 id={id} className="text-lg font-semibold leading-snug text-paper">
          {title}
        </h3>
        {subtitle ? <div className="mt-0.5 text-sm text-muted">{subtitle}</div> : null}
      </div>
    </div>
  );
}

/** The bordered card under the header (e.g. "which item, which channel"). */
export function ModalCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-white/[0.03] p-3 ${className}`}>{children}</div>;
}

/** One tinted status line: icon + text. */
export function ModalStatus({ tone, icon, children }: { tone: 'green' | 'amber' | 'blue' | 'red' | 'muted'; icon: ReactNode; children: ReactNode }) {
  const toneClass =
    tone === 'green'
      ? 'border-green/30 bg-greenDim/50 text-green'
      : tone === 'amber'
        ? 'border-amber/40 bg-amberDim/50 text-amber'
        : tone === 'blue'
          ? 'border-blue/30 bg-blueDim/50 text-blueBright'
          : tone === 'red'
            ? 'border-red/40 bg-redDim/50 text-red'
            : 'border-line bg-white/[0.03] text-muted';
  return (
    <div className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-sm ${toneClass}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
    </div>
  );
}

/** Button row: right-aligned on desktop, stacked (primary on top) on phones. */
export function ModalActions({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end ${className}`}>{children}</div>;
}
