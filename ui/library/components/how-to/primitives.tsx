'use client';

import { Fragment, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Check, Copy, Info, Lightbulb } from 'lucide-react';

import type { Block, CalloutBlock, CalloutTone } from '@/lib/how-to-content';
import { EASE } from '@/lib/motion';
import { cn } from '@/lib/utils';

/* -------------------------------------------------------------------------------------------
 * Inline text: **UI label** and `code`
 * ----------------------------------------------------------------------------------------- */

const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`)/g;

/** A button, tab or field name exactly as it appears on the site. */
export function UiLabel({ children }: { children: ReactNode }) {
  return (
    <span className="box-decoration-clone rounded border border-lineBright bg-white/[0.08] px-1.5 py-0.5 text-[0.9em] font-medium text-paper">
      {children}
    </span>
  );
}

export function RichText({ text }: { text: string }) {
  const parts = text.split(TOKEN);
  return (
    <>
      {parts.map((part, index) => {
        if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
          return <UiLabel key={index}>{part.slice(2, -2)}</UiLabel>;
        }
        if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
          return (
            <code key={index} className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[0.85em] text-blueSoft">
              {part.slice(1, -1)}
            </code>
          );
        }
        return <Fragment key={index}>{part}</Fragment>;
      })}
    </>
  );
}

/** Plain-text version of a marked-up string, used for search matching. */
export function stripMarkup(text: string): string {
  return text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
}

/* -------------------------------------------------------------------------------------------
 * Callout
 * ----------------------------------------------------------------------------------------- */

const CALLOUT_STYLES: Record<CalloutTone, { box: string; icon: string; Icon: typeof Info }> = {
  tip: { box: 'border-blue/25 bg-blueDim', icon: 'text-blueBright', Icon: Lightbulb },
  warn: { box: 'border-amber/30 bg-amberDim', icon: 'text-amber', Icon: AlertTriangle },
  note: { box: 'border-line bg-white/[0.05]', icon: 'text-muted', Icon: Info },
};

export function Callout({ tone, title, body }: Omit<CalloutBlock, 'type'>) {
  const { box, icon, Icon } = CALLOUT_STYLES[tone];
  return (
    <div className={cn('flex gap-3 rounded-2xl border px-4 py-3.5', box)}>
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', icon)} aria-hidden="true" />
      <div className="min-w-0 text-sm leading-relaxed text-paper/80">
        {title ? <p className="font-semibold text-paper">{title}</p> : null}
        <p className={title ? 'mt-0.5' : undefined}>
          <RichText text={body} />
        </p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------------------------
 * Steps
 * ----------------------------------------------------------------------------------------- */

export function Steps({ title, items }: { title?: string; items: string[] }) {
  return (
    <div>
      {title ? <h3 className="font-display text-base text-paper">{title}</h3> : null}
      <ol className={cn('space-y-3', title && 'mt-3')}>
        {items.map((item, index) => (
          <li key={index} className="flex gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-lineBright bg-white/[0.05] font-mono text-xs2 text-muted"
            >
              {index + 1}
            </span>
            <p className="min-w-0 text-sm leading-[1.75] text-paper/85">
              <RichText text={item} />
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Renders a list of content blocks (steps and callouts) with even spacing. */
export function Blocks({ blocks }: { blocks: Block[] }) {
  if (blocks.length === 0) return null;
  return (
    <div className="space-y-5">
      {blocks.map((block, index) =>
        block.type === 'steps' ? (
          <Steps key={index} title={block.title} items={block.items} />
        ) : (
          <Callout key={index} tone={block.tone} title={block.title} body={block.body} />
        ),
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------------------------
 * Copy button
 * ----------------------------------------------------------------------------------------- */

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? 'Copied' : `${label}: ${value}`}
      className="flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2 text-xs text-muted transition-colors hover:border-lineBright hover:text-paper"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-green" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

/* -------------------------------------------------------------------------------------------
 * Tabs (WAI-ARIA tab pattern: arrow keys move between tabs, one tab stop in the list)
 * ----------------------------------------------------------------------------------------- */

export interface TabItem<T extends string> {
  id: T;
  label: string;
  /** Small secondary line under the label. */
  tag?: string;
  tagTone?: 'instant' | 'manual' | 'neutral';
}

const TAG_STYLES = {
  instant: 'text-blueBright',
  manual: 'text-amber',
  neutral: 'text-muted',
} as const;

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  idBase,
  className,
}: {
  items: Array<TabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  /** Shared with <TabPanel> (from `useId`) so each tab can point at the panel it controls. */
  idBase: string;
  className?: string;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);

  const focusTab = (index: number) => {
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[index]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = items.findIndex((item) => item.id === value);
    let next = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % items.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    if (next === -1) return;
    event.preventDefault();
    onChange(items[next].id);
    focusTab(next);
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={cn('grid gap-2', className)}
    >
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            id={`${idBase}-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idBase}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={cn(
              'rounded-2xl border px-3.5 py-2.5 text-left transition-colors',
              selected ? 'border-blue bg-blueDim' : 'border-line bg-white/[0.03] hover:border-lineBright',
            )}
          >
            <span className={cn('block text-sm font-semibold', selected ? 'text-paper' : 'text-paper/85')}>
              {item.label}
            </span>
            {item.tag ? (
              <span className={cn('mt-0.5 block text-xs', TAG_STYLES[item.tagTone ?? 'neutral'])}>{item.tag}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Panel that pairs with <Tabs>. Render it as `<TabPanel key={active} ...>` so it remounts (and
 * fades in) whenever the active tab changes. The fade is skipped for reduced-motion users.
 */
export function TabPanel({
  idBase,
  activeId,
  children,
  className,
}: {
  idBase: string;
  activeId: string;
  children: ReactNode;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      id={`${idBase}-panel`}
      role="tabpanel"
      aria-labelledby={`${idBase}-tab-${activeId}`}
      tabIndex={0}
      initial={reduceMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
