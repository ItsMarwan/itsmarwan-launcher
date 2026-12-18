'use client';

import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

interface TooltipProps {
  content: ReactNode;
  /** A single element (button, div, span, ...) - the tooltip attaches directly to it
   *  rather than wrapping it in an extra DOM node, so layout (truncate, flex, etc.)
   *  on the child is never affected. */
  children: ReactElement;
  placement?: TooltipPlacement;
  /** ms of hover before showing. Keyboard focus and touch show instantly. */
  delay?: number;
}

const TOUCH_AUTO_HIDE_MS = 2500;
/** Must match the `duration-150` class on the tooltip below. */
const FADE_MS = 150;
const GAP = 8;
const EDGE = 8;

const OPPOSITE: Record<TooltipPlacement, TooltipPlacement> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

// useLayoutEffect warns during SSR; fall back to useEffect there (it never runs on the server anyway).
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Works out the tooltip's final top/left from its *measured* size, so it can be placed
 * correctly in one go: flips to the opposite side if the preferred one doesn't fit, then
 * clamps inside the viewport.
 */
function computePosition(trigger: DOMRect, width: number, height: number, preferred: TooltipPlacement) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const fits: Record<TooltipPlacement, boolean> = {
    top: trigger.top - GAP - height >= EDGE,
    bottom: trigger.bottom + GAP + height <= vh - EDGE,
    left: trigger.left - GAP - width >= EDGE,
    right: trigger.right + GAP + width <= vw - EDGE,
  };

  let side = preferred;
  if (!fits[side] && fits[OPPOSITE[side]]) side = OPPOSITE[side];

  let top: number;
  let left: number;
  if (side === 'top' || side === 'bottom') {
    top = side === 'top' ? trigger.top - GAP - height : trigger.bottom + GAP;
    left = trigger.left + trigger.width / 2 - width / 2;
  } else {
    left = side === 'left' ? trigger.left - GAP - width : trigger.right + GAP;
    top = trigger.top + trigger.height / 2 - height / 2;
  }

  return {
    top: clamp(top, EDGE, vh - height - EDGE),
    left: clamp(left, EDGE, vw - width - EDGE),
  };
}

/**
 * Site-wide replacement for the native `title="..."` browser tooltip (which is slow to
 * appear, unstyled, and doesn't show on touch devices at all). Renders via a portal to
 * `document.body` so it's never clipped by a parent's `overflow-hidden` (e.g. cards,
 * table rows).
 *
 * It mounts invisible, is measured and positioned before the first visible frame, and only
 * then fades in - so it never appears in one spot and jumps to another. It fades out the
 * same way before unmounting.
 */
export function Tooltip({ content, children, placement = 'top', delay = 200 }: TooltipProps) {
  const [open, setOpen] = useState(false); // intent: should the tooltip be showing?
  const [mounted, setMounted] = useState(false); // in the DOM (stays true during fade-out)
  const [visible, setVisible] = useState(false); // opacity 1 (set only after positioning)
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const elRef = useRef<HTMLElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const unmountTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);
  const id = useId();

  const reposition = useCallback(() => {
    const trigger = elRef.current;
    const tip = tipRef.current;
    if (!trigger || !tip) return;
    setCoords(computePosition(trigger.getBoundingClientRect(), tip.offsetWidth, tip.offsetHeight, placement));
  }, [placement]);

  const clearTimers = () => {
    if (showTimer.current) clearTimeout(showTimer.current);
    if (hideTimer.current) clearTimeout(hideTimer.current);
  };

  const open_ = () => {
    if (unmountTimer.current) clearTimeout(unmountTimer.current);
    setMounted(true);
    setOpen(true);
  };

  const show = (immediate = false) => {
    clearTimers();
    if (immediate) {
      open_();
      return;
    }
    showTimer.current = setTimeout(open_, delay);
  };

  const hide = () => {
    clearTimers();
    setOpen(false);
    setVisible(false);
    if (unmountTimer.current) clearTimeout(unmountTimer.current);
    // Keep it mounted just long enough for the fade-out, then drop it (and its stale position).
    unmountTimer.current = setTimeout(() => {
      setMounted(false);
      setCoords(null);
    }, FADE_MS);
  };

  const showForTouch = () => {
    show(true);
    hideTimer.current = setTimeout(hide, TOUCH_AUTO_HIDE_MS);
  };

  // Measure + position before the browser paints, then start the fade on the next frame.
  useIsoLayoutEffect(() => {
    if (!open || !mounted) return;
    reposition();
    // Force a reflow so the opacity-0 state is committed before we flip to opacity-1.
    void tipRef.current?.offsetWidth;
    frame.current = requestAnimationFrame(() => setVisible(true));
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [open, mounted, reposition]);

  // Scrolling closes it: scrolling with a still mouse never fires mouseleave, so a tooltip that only
  // followed its trigger stayed on screen (clamped to the edge) after the trigger scrolled away.
  // Resizing keeps it attached to the trigger.
  const hideRef = useRef<() => void>(() => {});
  hideRef.current = hide;
  useEffect(() => {
    if (!mounted) return;
    const onScroll = () => hideRef.current();
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', reposition);
    return () => {
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', reposition);
    };
  }, [mounted, reposition]);

  useEffect(
    () => () => {
      clearTimers();
      if (unmountTimer.current) clearTimeout(unmountTimer.current);
      if (frame.current) cancelAnimationFrame(frame.current);
    },
    [],
  );

  if (!isValidElement(children)) return children;

  const child = children as ReactElement<Record<string, unknown>>;
  const childProps = child.props as Record<string, unknown> & {
    onMouseEnter?: (e: unknown) => void;
    onMouseLeave?: (e: unknown) => void;
    onFocus?: (e: unknown) => void;
    onBlur?: (e: unknown) => void;
    onTouchStart?: (e: unknown) => void;
    ref?: unknown;
  };

  const cloned = cloneElement(child, {
    ref: (node: HTMLElement | null) => {
      elRef.current = node;
      const originalRef = childProps.ref;
      if (typeof originalRef === 'function') originalRef(node);
      else if (originalRef && typeof originalRef === 'object') {
        (originalRef as { current: HTMLElement | null }).current = node;
      }
    },
    onMouseEnter: (e: unknown) => {
      childProps.onMouseEnter?.(e);
      show();
    },
    onMouseLeave: (e: unknown) => {
      childProps.onMouseLeave?.(e);
      hide();
    },
    onFocus: (e: unknown) => {
      childProps.onFocus?.(e);
      show(true);
    },
    onBlur: (e: unknown) => {
      childProps.onBlur?.(e);
      hide();
    },
    onTouchStart: (e: unknown) => {
      childProps.onTouchStart?.(e);
      showForTouch();
    },
    'aria-describedby': open ? id : (childProps['aria-describedby'] as string | undefined),
  } as Record<string, unknown>);

  return (
    <>
      {cloned}
      {mounted && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={tipRef}
              role="tooltip"
              id={id}
              className={[
                'pointer-events-none fixed z-[2147483000] max-w-[240px] rounded-lg border border-line bg-surface2/95 px-2.5 py-1.5 text-xs leading-snug text-paper shadow-lift backdrop-blur-md',
                'transition-opacity duration-150 ease-out motion-reduce:transition-none',
                visible ? 'opacity-100' : 'opacity-0',
              ].join(' ')}
              // Parked at 0,0 (invisible) for the one frame it takes to measure, then moved to its
              // final spot before it's ever visible. No CSS transform, so no animation can fight it.
              style={{ top: coords?.top ?? 0, left: coords?.left ?? 0 }}
            >
              {content}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}