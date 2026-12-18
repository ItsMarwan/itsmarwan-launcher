'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

interface SelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  portal?: boolean;
  ariaLabel?: string;
}

/** Custom-styled dropdown that replaces the browser's native <select>, so admin forms get
 *  a consistent look (and a proper dark theme) instead of the OS's own select popup. */
export function Select<T extends string = string>({
  value,
  onChange,
  options,
  placeholder = 'Select…',
  disabled,
  size = 'md',
  className,
  portal = false,
  ariaLabel,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{left:number; width:number; top?:number; bottom?:number}>();
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      if (!rootRef.current || !portal) return;
      const bounds = rootRef.current.getBoundingClientRect();
      setPosition({ left:bounds.left, width:bounds.width, ...(window.innerHeight - bounds.bottom < 260 ? { bottom:window.innerHeight-bounds.top+6 } : { top:bounds.bottom+6 }) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    const handleClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node) && !menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Stop this Escape from also reaching a parent popup (e.g. a Drawer) and closing
        // it too - this dropdown should be the only thing that closes.
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, portal]);

  const menu = open ? (
    <div ref={menuRef} role="listbox" aria-label={ariaLabel} style={portal ? { ...position, top:position?.top ?? 'auto', bottom:position?.bottom ?? 'auto', position:'fixed', zIndex:10000, minWidth:0, marginTop:0 } : undefined} className="absolute left-0 top-full z-30 mt-1.5 max-h-64 w-full min-w-max overflow-y-auto rounded-2xl border border-line bg-surface backdrop-blur-xl py-1 shadow-lift">
      {options.map(option => <button key={option.value} type="button" role="option" aria-selected={option.value === value} onClick={() => {onChange(option.value);setOpen(false);}} className={cn('flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors', option.value === value ? 'bg-blueDim text-blueBright' : 'text-muted hover:bg-white/[0.11] hover:text-paper')}><span className="min-w-0"><span className="block truncate">{option.label}</span>{option.description && <span className="text-xs text-muted2">{option.description}</span>}</span>{option.value === value && <Check className="h-3.5 w-3.5 shrink-0"/>}</button>)}
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        type="button"
        disabled={disabled}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((current) => !current)}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-full border border-line bg-white/[0.04] text-left text-paper backdrop-blur-sm transition-colors focus:border-lineBright focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
          size === 'sm' ? 'px-3.5 py-2 text-xs' : 'px-4 py-2.5 text-sm',
          open ? 'border-lineBright' : 'hover:border-lineBright',
        )}
      >
        <span className={cn('truncate', !selected && 'text-muted2')}>{selected?.label ?? placeholder}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-muted transition-transform', open ? 'rotate-180' : '')} />
      </button>

      {portal ? (menu && createPortal(menu, document.body)) : open ? (
        <div className="absolute left-0 top-full z-30 mt-1.5 w-full min-w-max overflow-hidden rounded-2xl border border-line bg-surface backdrop-blur-xl py-1 shadow-lift">
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors',
                  isSelected ? 'bg-blueDim text-blueBright' : 'text-muted hover:bg-white/[0.11] hover:text-paper',
                )}
              >
                <span>
                  {option.label}
                  {option.description ? <span className="ml-1.5 text-xs text-muted2">{option.description}</span> : null}
                </span>
                {isSelected ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
